import { PrismaClient } from "@prisma/client";
import { resolveDatabaseUrl } from "../src/lib/db";
import { seedDemoWorkspace } from "../src/lib/services/bootstrap.service";

const normalizedUrl = resolveDatabaseUrl();
const prisma = new PrismaClient({
  ...(normalizedUrl ? { datasources: { db: { url: normalizedUrl } } } : {}),
  transactionOptions: {
    maxWait: 20000,
    timeout: 60000,
  },
});

export async function seedDatabase(
  client: PrismaClient = prisma,
  options: { reset?: boolean } = {}
) {
  console.log("🌱 Memulai inisialisasi data CulinaLedger...");
  const result = await seedDemoWorkspace(client, options);
  if (result.skipped) {
    console.log(
      "ℹ️ Database sudah memiliki pengguna aktif — seed dilewati agar data tidak tertimpa. Gunakan '--force' jika ingin mereset ulang data demo."
    );
    return result;
  }
  console.log("✅ Seed selesai! Akun login demo: pemilik@culinaledger.id / culina123");
  return result;
}

if (require.main === module || process.argv[1]?.endsWith("seed.ts")) {
  const forceReset = process.argv.includes("--force") || process.env.FORCE_SEED === "true";
  seedDatabase(prisma, { reset: forceReset })
    .catch((err) => {
      console.error("❌ Gagal menjalankan seed:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
