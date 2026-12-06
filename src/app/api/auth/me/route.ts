import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { formatApiError } from "@/lib/db-errors";
import {
  getRequestSession,
  getSessionCookieOptions,
  hashPassword,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    if (!session) {
      return NextResponse.json({ error: "Belum masuk." }, { status: 401 });
    }

    const [user, business, settings] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          email: true,
          username: true,
          name: true,
          phone: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
        },
      }),
      prisma.businessProfile.findFirst(),
      prisma.setting.findMany(),
    ]);

    if (!user || !user.isActive) {
      const res = NextResponse.json(
        { error: "Sesi pengguna tidak valid atau akun telah diperbarui. Silakan login kembali." },
        { status: 401 }
      );
      res.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(req, 0));
      return res;
    }

    const settingsMap = Object.fromEntries(settings.map((s) => [s.key, s.value]));

    return NextResponse.json({ user, business, settings: settingsMap });
  } catch (err) {
    const formatted = formatApiError(err, "Gagal memuat profil pengguna.");
    return NextResponse.json(
      { error: formatted.error, code: formatted.code, hint: formatted.hint },
      { status: formatted.status }
    );
  }
}

const updateProfileSchema = z.object({
  action: z.enum(["UPDATE_PROFILE", "CHANGE_PASSWORD"]),
  name: z.string().optional(),
  email: z.string().email("Format email tidak valid").optional(),
  username: z.string().min(3).optional(),
  phone: z.string().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(6, "Password baru minimal 6 karakter").optional(),
});

export async function PUT(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    if (!session) {
      return NextResponse.json({ error: "Akses ditolak." }, { status: 401 });
    }

    const body = await req.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Input tidak valid." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user || !user.isActive) {
      const res = NextResponse.json(
        { error: "Sesi pengguna tidak valid. Silakan login kembali." },
        { status: 401 }
      );
      res.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(req, 0));
      return res;
    }

    if (data.action === "CHANGE_PASSWORD") {
      if (!data.currentPassword || !data.newPassword) {
        return NextResponse.json(
          { error: "Password saat ini dan password baru wajib diisi." },
          { status: 400 }
        );
      }
      const match = await verifyPassword(data.currentPassword, user.passwordHash);
      if (!match) {
        return NextResponse.json({ error: "Password saat ini tidak sesuai." }, { status: 400 });
      }
      const newHash = await hashPassword(data.newPassword);
      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: { passwordHash: newHash },
        }),
        prisma.auditLog.create({
          data: {
            userId: user.id,
            action: "UPDATE",
            module: "AUTH",
            entityType: "User",
            entityId: user.id,
            description: "Password akun pemilik berhasil diperbarui.",
          },
        }),
      ]);
      return NextResponse.json({ success: true, message: "Password berhasil diubah." });
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: data.name ?? user.name,
        email: data.email ? data.email.trim().toLowerCase() : user.email,
        username: data.username ? data.username.trim().toLowerCase() : user.username,
        phone: data.phone ?? user.phone,
      },
    });

    const newToken = await signSessionToken({
      userId: updated.id,
      email: updated.email,
      username: updated.username,
      name: updated.name,
      role: updated.role,
    });

    const res = NextResponse.json({
      success: true,
      message: "Profil pemilik berhasil diperbarui.",
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        username: updated.username,
        phone: updated.phone,
      },
    });

    res.cookies.set(SESSION_COOKIE_NAME, newToken, getSessionCookieOptions(req));

    return res;
  } catch (err) {
    const formatted = formatApiError(err, "Gagal memperbarui profil.");
    return NextResponse.json(
      { error: formatted.error, code: formatted.code, hint: formatted.hint },
      { status: formatted.status }
    );
  }
}
