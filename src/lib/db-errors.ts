import { Prisma } from "@prisma/client";

export type AppErrorCode =
  | "DB_SCHEMA_MISSING"
  | "DB_CONNECTION_ERROR"
  | "DB_AUTH_ERROR"
  | "DB_POOL_TIMEOUT"
  | "DB_PGBOUNCER_ERROR"
  | "DB_UNIQUE_VIOLATION"
  | "DB_FK_VIOLATION"
  | "INTERNAL_ERROR";

export interface FormattedApiError {
  error: string;
  code: AppErrorCode;
  status: number;
  hint?: string;
}

/**
 * Mengklasifikasikan error Prisma / PostgreSQL / Supabase menjadi pesan Bahasa Indonesia
 * yang jelas dan aman tanpa membocorkan detail kredensial database.
 */
export function formatApiError(
  err: unknown,
  fallbackMessage = "Terjadi kesalahan pada server aplikasi."
): FormattedApiError {
  const message = err instanceof Error ? err.message : String(err ?? "");

  // Prisma Known Request Errors (P2xxx)
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2021") {
      return {
        error: "Tabel database CulinaLedger belum tersedia (schema belum dimigrasi).",
        code: "DB_SCHEMA_MISSING",
        status: 503,
        hint:
          "Jalankan 'npm run db:deploy' dengan DIRECT_URL Supabase (port 5432), atau jalankan isi berkas supabase/schema.sql pada Supabase SQL Editor.",
      };
    }

    if (err.code === "P2024") {
      return {
        error: "Koneksi database sedang padat (connection pool timeout). Silakan coba lagi beberapa saat.",
        code: "DB_POOL_TIMEOUT",
        status: 503,
        hint:
          "Pastikan DATABASE_URL Supabase menggunakan Transaction Pooler (port 6543) dengan parameter ?pgbouncer=true.",
      };
    }

    if (err.code === "P2002") {
      const target = Array.isArray(err.meta?.target)
        ? (err.meta.target as string[]).join(", ")
        : String(err.meta?.target ?? "");
      return {
        error: target
          ? `Data duplikat terdeteksi pada kolom (${target}). Gunakan nilai yang berbeda.`
          : "Data sudah terdaftar di database (duplikat).",
        code: "DB_UNIQUE_VIOLATION",
        status: 409,
      };
    }

    if (err.code === "P2003") {
      return {
        error: "Referensi data tidak valid atau sesi pengguna perlu diperbarui. Silakan muat ulang atau login kembali.",
        code: "DB_FK_VIOLATION",
        status: 400,
      };
    }

    if (err.code === "P1000") {
      return {
        error: "Autentikasi ke database PostgreSQL/Supabase gagal. Periksa username dan password pada DATABASE_URL.",
        code: "DB_AUTH_ERROR",
        status: 503,
      };
    }

    if (err.code === "P1001" || err.code === "P1002" || err.code === "P1017") {
      return {
        error: "Tidak dapat terhubung ke server database PostgreSQL/Supabase.",
        code: "DB_CONNECTION_ERROR",
        status: 503,
        hint:
          "Periksa apakah proyek Supabase aktif (tidak dalam status paused), DATABASE_URL benar, dan sslmode=require diaktifkan.",
      };
    }
  }

  // Prisma Initialization Error (gagal koneksi saat startup/query pertama)
  if (err instanceof Prisma.PrismaClientInitializationError) {
    if (err.errorCode === "P1000") {
      return {
        error: "Autentikasi ke database Supabase/PostgreSQL gagal. Periksa kembali password DATABASE_URL Anda.",
        code: "DB_AUTH_ERROR",
        status: 503,
      };
    }
    return {
      error: "Gagal menginisialisasi koneksi ke database Supabase/PostgreSQL.",
      code: "DB_CONNECTION_ERROR",
      status: 503,
      hint:
        "Pastikan variabel environment DATABASE_URL dan DIRECT_URL sudah dikonfigurasi dengan benar.",
    };
  }

  // Fallback pencocokan pesan teks (misalnya error PgBouncer 42P05 atau tabel hilang)
  if (
    message.includes("does not exist in the current database") ||
    /relation "public\.\w+" does not exist/i.test(message)
  ) {
    return {
      error: "Tabel database CulinaLedger belum dibuat di database yang sedang aktif.",
      code: "DB_SCHEMA_MISSING",
      status: 503,
      hint:
        "Jalankan 'npm run db:deploy' atau tempel isi berkas supabase/schema.sql ke Supabase SQL Editor lalu klik Run.",
    };
  }

  if (message.includes("prepared statement") && message.includes("already exists")) {
    return {
      error: "Konflik prepared statement pada Supabase PgBouncer terdeteksi.",
      code: "DB_PGBOUNCER_ERROR",
      status: 503,
      hint:
        "Tambahkan parameter ?pgbouncer=true pada DATABASE_URL Supabase Transaction Pooler (port 6543).",
    };
  }

  if (
    message.includes("Can't reach database server") ||
    message.includes("ECONNREFUSED") ||
    message.includes("ETIMEDOUT")
  ) {
    return {
      error: "Server database PostgreSQL/Supabase tidak dapat dijangkau.",
      code: "DB_CONNECTION_ERROR",
      status: 503,
      hint: "Periksa koneksi jaringan, status proyek Supabase, dan URL database pada environment variable.",
    };
  }

  return {
    error: message || fallbackMessage,
    code: "INTERNAL_ERROR",
    status: 500,
  };
}

export function isDatabaseMissingOrUnreachable(err: unknown): boolean {
  const formatted = formatApiError(err);
  return (
    formatted.code === "DB_SCHEMA_MISSING" ||
    formatted.code === "DB_CONNECTION_ERROR" ||
    formatted.code === "DB_AUTH_ERROR" ||
    formatted.code === "DB_PGBOUNCER_ERROR"
  );
}
