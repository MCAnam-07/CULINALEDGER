import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { formatApiError } from "@/lib/db-errors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // 1. Uji koneksi dasar ke PostgreSQL / Supabase
    await prisma.$queryRaw`SELECT 1`;

    // 2. Uji keberadaan tabel public.users & apakah sudah ada akun pemilik
    const userCount = await prisma.user.count();
    if (userCount === 0) {
      return NextResponse.json({
        status: "NEEDS_SETUP",
        dbConnected: true,
        schemaReady: true,
        initialized: false,
        hasDemoAccount: false,
        message: "Tabel database sudah siap, tetapi belum ada akun pemilik terdaftar.",
      });
    }

    const demoUser = await prisma.user.findFirst({
      where: { email: "pemilik@culinaledger.id", isActive: true },
      select: { id: true },
    });

    return NextResponse.json({
      status: "OK",
      dbConnected: true,
      schemaReady: true,
      initialized: true,
      hasDemoAccount: Boolean(demoUser),
    });
  } catch (err) {
    const formatted = formatApiError(err, "Gagal memeriksa koneksi database.");
    const isSchemaMissing = formatted.code === "DB_SCHEMA_MISSING";

    return NextResponse.json(
      {
        status: isSchemaMissing ? "NEEDS_MIGRATION" : "DB_UNREACHABLE",
        dbConnected: isSchemaMissing,
        schemaReady: false,
        initialized: false,
        hasDemoAccount: false,
        code: formatted.code,
        message: formatted.error,
        hint: formatted.hint,
      },
      { status: 200 }
    );
  }
}
