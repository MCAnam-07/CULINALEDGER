import { PrismaClient } from "@prisma/client";

/**
 * Menormalkan URL koneksi PostgreSQL/Supabase agar kompatibel dengan:
 * - Supabase Transaction Pooler (PgBouncer port 6543 -> wajib pgbouncer=true)
 * - Supabase SSL (wajib sslmode=require)
 * - Alias environment Vercel-Supabase Marketplace (POSTGRES_PRISMA_URL / POSTGRES_URL)
 */
export function resolveDatabaseUrl(rawUrl?: string): string | undefined {
  const candidate = (
    rawUrl ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.SUPABASE_DB_URL ||
    process.env.POSTGRES_URL ||
    ""
  ).trim();

  if (!candidate) return undefined;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const isSupabase = host.endsWith(".supabase.co") || host.endsWith(".supabase.com");
    const isPoolerPort = parsed.port === "6543" || host.includes("pooler.supabase.com");

    if (isSupabase && !parsed.searchParams.has("sslmode")) {
      parsed.searchParams.set("sslmode", "require");
    }

    if (isPoolerPort && parsed.port === "6543") {
      if (!parsed.searchParams.has("pgbouncer")) {
        parsed.searchParams.set("pgbouncer", "true");
      }
      if (!parsed.searchParams.has("pool_timeout")) {
        parsed.searchParams.set("pool_timeout", "20");
      }
    }

    return parsed.toString();
  } catch {
    return candidate;
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const normalizedUrl = resolveDatabaseUrl();
  return new PrismaClient({
    ...(normalizedUrl ? { datasources: { db: { url: normalizedUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    // Timeout transaksi lebih longgar agar aman terhadap latensi jaringan cloud (Supabase/Neon)
    transactionOptions: {
      maxWait: 15000,
      timeout: 30000,
    },
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Simpan singleton pada globalThis (termasuk produksi serverless) untuk mencegah kebocoran koneksi
globalForPrisma.prisma = prisma;

export type PrismaTx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
