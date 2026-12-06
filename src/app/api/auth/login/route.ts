import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { formatApiError } from "@/lib/db-errors";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Email atau username wajib diisi"),
  password: z.string().min(1, "Password wajib diisi"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data login tidak valid." },
        { status: 400 }
      );
    }

    const { identifier, password } = parsed.data;
    const normalizedId = identifier.trim();

    // Pencarian case-insensitive untuk email dan username (mencegah gagal login akibat auto-kapital di HP)
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: normalizedId, mode: "insensitive" } },
          { username: { equals: normalizedId, mode: "insensitive" } },
        ],
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: "Email/username atau password tidak sesuai." },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Email/username atau password tidak sesuai." },
        { status: 401 }
      );
    }

    // Perbarui lastLoginAt & catat audit log tanpa menggagalkan login jika terjadi latensi minor
    await prisma
      .$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        }),
        prisma.auditLog.create({
          data: {
            userId: user.id,
            action: "LOGIN",
            module: "AUTH",
            entityType: "User",
            entityId: user.id,
            description: `Pengguna ${user.name} (${user.email}) berhasil masuk ke sistem.`,
          },
        }),
      ])
      .catch(() => null);

    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      username: user.username,
      name: user.name,
      role: user.role,
    });

    const res = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        username: user.username,
        role: user.role,
      },
    });

    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req));

    return res;
  } catch (err) {
    const formatted = formatApiError(err, "Terjadi kesalahan saat proses masuk.");
    return NextResponse.json(
      { error: formatted.error, code: formatted.code, hint: formatted.hint },
      { status: formatted.status }
    );
  }
}
