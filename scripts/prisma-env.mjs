#!/usr/bin/env node
/**
 * Helper CLI lintas-lingkungan (Lokal, Docker, Supabase, Vercel, Render)
 * untuk menormalkan DATABASE_URL & DIRECT_URL sebelum menjalankan Prisma / Next.js.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function loadDotEnvIfPresent() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key === "NODE_ENV") continue;
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function normalizeUrl(rawUrl, isPoolerRuntime = false) {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isSupabase = host.endsWith(".supabase.co") || host.endsWith(".supabase.com");

    if (isSupabase && !parsed.searchParams.has("sslmode")) {
      parsed.searchParams.set("sslmode", "require");
    }

    if (isPoolerRuntime && parsed.port === "6543") {
      if (!parsed.searchParams.has("pgbouncer")) {
        parsed.searchParams.set("pgbouncer", "true");
      }
      if (!parsed.searchParams.has("pool_timeout")) {
        parsed.searchParams.set("pool_timeout", "20");
      }
    }

    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function buildNormalizedEnv() {
  loadDotEnvIfPresent();
  const env = { ...process.env };

  const resolvedDbUrl = normalizeUrl(
    env.DATABASE_URL ||
      env.POSTGRES_PRISMA_URL ||
      env.SUPABASE_DB_URL ||
      env.POSTGRES_URL ||
      "",
    true
  );

  const resolvedDirectUrl = normalizeUrl(
    env.DIRECT_URL ||
      env.POSTGRES_URL_NON_POOLING ||
      env.POSTGRES_URL ||
      resolvedDbUrl ||
      "",
    false
  );

  if (resolvedDbUrl) env.DATABASE_URL = resolvedDbUrl;
  if (resolvedDirectUrl) env.DIRECT_URL = resolvedDirectUrl;

  return env;
}

function runCommand(cmd, args, env, { capture = false } = {}) {
  const result = spawnSync(cmd, args, {
    env,
    stdio: capture ? "pipe" : "inherit",
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  return result;
}

const [, , action, ...extraArgs] = process.argv;
const env = buildNormalizedEnv();

// Placeholder aman hanya untuk prisma generate saat image Docker dibangun tanpa koneksi DB
const generateEnv = {
  ...env,
  DATABASE_URL:
    env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/culinaledger?schema=public",
  DIRECT_URL:
    env.DIRECT_URL ||
    env.DATABASE_URL ||
    "postgresql://postgres:postgres@localhost:5432/culinaledger?schema=public",
};

// Env khusus migrasi Prisma: prioritaskan DIRECT_URL / POSTGRES_URL_NON_POOLING (port 5432)
// agar aman dari batasan PgBouncer Supabase, sekaligus tetap berjalan jika hanya DATABASE_URL yang diset.
const migrationEnv = {
  ...env,
  ...(env.DIRECT_URL ? { DATABASE_URL: env.DIRECT_URL } : {}),
};

if (action === "generate") {
  const res = runCommand("npx", ["prisma", "generate", ...extraArgs], generateEnv);
  process.exit(res.status ?? 1);
}

if (action === "migrate-deploy") {
  if (!migrationEnv.DATABASE_URL) {
    console.error(
      "❌ DATABASE_URL belum dikonfigurasi. Atur DATABASE_URL dan DIRECT_URL pada .env atau Environment Variables hosting."
    );
    process.exit(1);
  }
  const res = runCommand("npx", ["prisma", "migrate", "deploy", ...extraArgs], migrationEnv);
  process.exit(res.status ?? 1);
}

if (action === "migrate-dev") {
  const res = runCommand("npx", ["prisma", "migrate", "dev", ...extraArgs], migrationEnv);
  process.exit(res.status ?? 1);
}

if (action === "db-push") {
  const res = runCommand("npx", ["prisma", "db", "push", ...extraArgs], migrationEnv);
  process.exit(res.status ?? 1);
}

if (action === "seed") {
  const res = runCommand("npx", ["tsx", "prisma/seed.ts", ...extraArgs], env);
  process.exit(res.status ?? 1);
}

if (action === "setup") {
  const mig = runCommand("npx", ["prisma", "migrate", "deploy"], migrationEnv);
  if ((mig.status ?? 1) !== 0) process.exit(mig.status ?? 1);
  const seed = runCommand("npx", ["tsx", "prisma/seed.ts", ...extraArgs], env);
  process.exit(seed.status ?? 1);
}

if (action === "build") {
  const gen = runCommand("npx", ["prisma", "generate"], generateEnv);
  if ((gen.status ?? 1) !== 0) process.exit(gen.status ?? 1);

  const isCloudBuild = Boolean(
    env.VERCEL || env.RENDER || env.RAILWAY_ENVIRONMENT || env.AUTO_MIGRATE === "true"
  );

  if (isCloudBuild && migrationEnv.DATABASE_URL) {
    console.log("🔄 Mendeteksi deployment cloud: menjalankan migrasi database otomatis (prisma migrate deploy)...");
    const mig = runCommand("npx", ["prisma", "migrate", "deploy"], migrationEnv, { capture: true });
    if (mig.stdout) process.stdout.write(mig.stdout);
    if (mig.stderr) process.stderr.write(mig.stderr);

    if ((mig.status ?? 1) === 0) {
      console.log("✅ Migrasi skema database CulinaLedger selesai.");
    } else {
      const combined = `${mig.stdout || ""}\n${mig.stderr || ""}`;
      if (combined.includes("P3005")) {
        console.warn(
          "⚠️ Skema database sudah terisi (kemungkinan dibuat via Supabase SQL Editor). Melanjutkan proses build Next.js..."
        );
      } else {
        console.warn(
          "⚠️ Migrasi otomatis saat build belum berhasil. Pastikan DIRECT_URL (port 5432) valid atau jalankan supabase/schema.sql pada Supabase SQL Editor."
        );
      }
    }
  }

  const nextBuildEnv = { ...env };
  delete nextBuildEnv.NODE_ENV;
  const nextBuild = runCommand("npx", ["next", "build", ...extraArgs], nextBuildEnv);
  process.exit(nextBuild.status ?? 1);
}

console.error(`Perintah tidak dikenal: ${action}`);
process.exit(1);
