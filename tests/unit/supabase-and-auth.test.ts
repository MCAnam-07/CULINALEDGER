import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { resolveDatabaseUrl } from "@/lib/db";
import { formatApiError, isDatabaseMissingOrUnreachable } from "@/lib/db-errors";
import { getSessionCookieOptions, isSecureRequest } from "@/lib/auth";

describe("Unit Tests: Kompatibilitas Supabase, Error Handling & Cookie Autentikasi", () => {
  it("menambahkan pgbouncer=true dan sslmode=require otomatis pada URL Supabase Transaction Pooler (port 6543)", () => {
    const raw =
      "postgresql://postgres.abcd1234:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres";
    const resolved = resolveDatabaseUrl(raw);
    expect(resolved).toBeDefined();
    const url = new URL(resolved!);
    expect(url.searchParams.get("pgbouncer")).toBe("true");
    expect(url.searchParams.get("sslmode")).toBe("require");
    expect(url.searchParams.get("pool_timeout")).toBe("20");
  });

  it("menambahkan sslmode=require pada URL Supabase Direct (port 5432) tanpa memaksa pgbouncer", () => {
    const raw = "postgresql://postgres:secret@db.abcd1234.supabase.co:5432/postgres";
    const resolved = resolveDatabaseUrl(raw);
    const url = new URL(resolved!);
    expect(url.searchParams.get("sslmode")).toBe("require");
    expect(url.searchParams.get("pgbouncer")).toBeNull();
  });

  it("membiarkan URL PostgreSQL lokal tetap utuh tanpa menambahkan sslmode", () => {
    const raw = "postgresql://postgres:culinaledger@localhost:5432/culinaledger?schema=public";
    const resolved = resolveDatabaseUrl(raw);
    const url = new URL(resolved!);
    expect(url.searchParams.get("sslmode")).toBeNull();
    expect(url.searchParams.get("pgbouncer")).toBeNull();
  });

  it("mengklasifikasikan error Prisma P2021 (public.users does not exist) dengan pesan jelas & status 503", () => {
    const err = new Prisma.PrismaClientKnownRequestError(
      "The table `public.users` does not exist in the current database.",
      { code: "P2021", clientVersion: "6.5.0" }
    );
    const formatted = formatApiError(err);
    expect(formatted.code).toBe("DB_SCHEMA_MISSING");
    expect(formatted.status).toBe(503);
    expect(formatted.hint).toContain("supabase/schema.sql");
    expect(isDatabaseMissingOrUnreachable(err)).toBe(true);
  });

  it("mengklasifikasikan konflik prepared statement PgBouncer menjadi DB_PGBOUNCER_ERROR", () => {
    const err = new Error('ConnectorError: prepared statement "s0" already exists');
    const formatted = formatApiError(err);
    expect(formatted.code).toBe("DB_PGBOUNCER_ERROR");
    expect(formatted.status).toBe(503);
    expect(formatted.hint).toContain("pgbouncer=true");
  });

  it("mengatur flag cookie secure sesuai protokol (HTTPS Vercel vs HTTP lokal/Docker)", () => {
    const httpsReq = new NextRequest("http://localhost:3000/api/auth/login", {
      headers: { "x-forwarded-proto": "https" },
    });
    expect(isSecureRequest(httpsReq)).toBe(true);
    expect(getSessionCookieOptions(httpsReq).secure).toBe(true);

    const httpReq = new NextRequest("http://localhost:3000/api/auth/login");
    expect(isSecureRequest(httpReq)).toBe(false);
    expect(getSessionCookieOptions(httpReq).secure).toBe(false);
  });
});
