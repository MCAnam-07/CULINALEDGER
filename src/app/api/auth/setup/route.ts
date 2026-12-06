import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { formatApiError } from "@/lib/db-errors";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import {
  initializeCleanWorkspace,
  seedDemoWorkspace,
} from "@/lib/services/bootstrap.service";

const cleanSetupSchema = z.object({
  mode: z.literal("CLEAN"),
  ownerName: z.string().min(2, "Nama pemilik minimal 2 karakter"),
  businessName: z.string().min(2, "Nama usaha minimal 2 karakter"),
  businessType: z.string().optional(),
  email: z.string().email("Format email tidak valid"),
  username: z
    .string()
    .min(3, "Username minimal 3 karakter")
    .regex(/^[a-zA-Z0-9._-]+$/, "Username hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung"),
  password: z.string().min(6, "Password minimal 6 karakter"),
});

const demoSetupSchema = z.object({
  mode: z.literal("DEMO"),
});

const setupSchema = z.discriminatedUnion("mode", [cleanSetupSchema, demoSetupSchema]);

export async function POST(req: NextRequest) {
  try {
    // Endpoint ini HANYA diizinkan apabila belum ada satupun pengguna di database
    const existingUsers = await prisma.user.count();
    if (existingUsers > 0) {
      return NextResponse.json(
        {
          error:
            "CulinaLedger sudah diinisialisasi. Fitur setup awal dinonaktifkan demi keamanan — silakan masuk melalui formulir login.",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data inisialisasi awal tidak valid." },
        { status: 400 }
      );
    }

    let owner: { id: string; email: string; username: string; name: string; role: string };

    if (parsed.data.mode === "DEMO") {
      const result = await seedDemoWorkspace(prisma, { reset: false });
      if (!result.owner) {
        return NextResponse.json(
          { error: "Database sudah memiliki pengguna. Silakan login." },
          { status: 403 }
        );
      }
      owner = result.owner;
    } else {
      const created = await initializeCleanWorkspace(prisma, parsed.data);
      owner = {
        id: created.id,
        email: created.email,
        username: created.username,
        name: created.name,
        role: created.role,
      };
    }

    const token = await signSessionToken({
      userId: owner.id,
      email: owner.email,
      username: owner.username,
      name: owner.name,
      role: owner.role,
    });

    const res = NextResponse.json({
      success: true,
      message:
        parsed.data.mode === "DEMO"
          ? "Data demonstrasi UMKM berhasil dimuat. Mengarahkan ke Dashboard..."
          : "Akun pemilik & ruang kerja usaha berhasil dibuat. Mengarahkan ke Dashboard...",
      user: owner,
    });

    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req));
    return res;
  } catch (err) {
    const formatted = formatApiError(err, "Gagal menjalankan inisialisasi awal database.");
    return NextResponse.json(
      { error: formatted.error, code: formatted.code, hint: formatted.hint },
      { status: formatted.status }
    );
  }
}
