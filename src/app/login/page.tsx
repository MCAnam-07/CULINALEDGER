"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  AlertTriangle,
  Database,
  RefreshCw,
  Sparkles,
  Store,
} from "lucide-react";
import { Button, Card, CardContent } from "@/components/ui/primitives";

interface HealthResponse {
  status: "OK" | "NEEDS_SETUP" | "NEEDS_MIGRATION" | "DB_UNREACHABLE";
  dbConnected: boolean;
  schemaReady: boolean;
  initialized: boolean;
  hasDemoAccount?: boolean;
  code?: string;
  message?: string;
  hint?: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("pemilik@culinaledger.id");
  const [password, setPassword] = useState("culina123");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Status database (Supabase / PostgreSQL)
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(true);

  // Form Inisialisasi Awal (saat tabel Supabase sudah ada tapi belum ada akun)
  const [setupMode, setSetupMode] = useState<"CLEAN" | "DEMO">("CLEAN");
  const [setupBusinessName, setSetupBusinessName] = useState("");
  const [setupOwnerName, setSetupOwnerName] = useState("");
  const [setupEmail, setSetupEmail] = useState("");
  const [setupUsername, setSetupUsername] = useState("pemilik");
  const [setupPassword, setSetupPassword] = useState("");
  const [setupLoading, setSetupLoading] = useState(false);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const data: HealthResponse = await res.json();
      setHealth(data);
      // Jika akun demo tidak ada di produksi, kosongkan nilai default agar tidak membingungkan
      if (data.status === "OK" && data.hasDemoAccount === false) {
        setIdentifier("");
        setPassword("");
      }
    } catch {
      setHealth({
        status: "DB_UNREACHABLE",
        dbConnected: false,
        schemaReady: false,
        initialized: false,
        message: "Tidak dapat menghubungi API server CulinaLedger.",
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reason") === "session_expired") {
      setInfoNotice("Sesi sebelumnya telah berakhir atau database diperbarui. Silakan masuk kembali.");
    } else if (params.get("error") === "db_not_ready") {
      setInfoNotice("Database belum siap digunakan. Periksa status koneksi & migrasi di bawah.");
    }
    void checkHealth();
  }, [checkHealth]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorHint(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal masuk ke sistem.");
        if (data.hint) setErrorHint(data.hint);
        if (data.code === "DB_SCHEMA_MISSING" || data.code === "DB_CONNECTION_ERROR") {
          void checkHealth();
        }
        setLoading(false);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server aplikasi. Periksa koneksi internet Anda.");
      setLoading(false);
    }
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorHint(null);
    setSetupLoading(true);
    try {
      const payload =
        setupMode === "DEMO"
          ? { mode: "DEMO" }
          : {
              mode: "CLEAN",
              businessName: setupBusinessName.trim(),
              ownerName: setupOwnerName.trim(),
              email: setupEmail.trim(),
              username: setupUsername.trim(),
              password: setupPassword,
            };

      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal melakukan inisialisasi awal.");
        if (data.hint) setErrorHint(data.hint);
        setSetupLoading(false);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server saat inisialisasi database.");
      setSetupLoading(false);
    }
  };

  const showMigrationAlert =
    health?.status === "NEEDS_MIGRATION" || health?.status === "DB_UNREACHABLE";
  const showSetupWizard = health?.status === "NEEDS_SETUP";

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[var(--background)]">
      {/* Sisi Kiri Branding Navy */}
      <div className="hidden lg:flex flex-col justify-between bg-[#0F2942] text-white p-12">
        <div className="flex items-center gap-3">
          <img
            src="/icons/icon-192.png"
            alt="Logo CulinaLedger"
            className="h-11 w-11 rounded-xl border border-white/15"
          />
          <div>
            <span className="text-lg font-bold tracking-tight">CulinaLedger</span>
            <p className="text-xs text-emerald-400">Sistem Akuntansi & ERP Kuliner UMKM</p>
          </div>
        </div>

        <div className="max-w-md space-y-5">
          <h1 className="text-3xl font-bold leading-snug tracking-tight">
            Kelola Kasir, Resep HPP, Stok Dapur & Laporan Keuangan dalam Satu Sistem.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Dirancang khusus untuk warung makan, kafe, restoran kecil, dan katering di Indonesia
            sesuai standar akuntansi SAK EMKM — tanpa perlu pusing menghitung debit & kredit
            secara manual.
          </p>
          <div className="space-y-2.5 pt-2 text-xs text-slate-200">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Perhitungan HPP per porsi otomatis dari resep & konversi satuan bahan</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Jurnal otomatis seimbang untuk penjualan tunai, QRIS, transfer & piutang</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>12 laporan keuangan siap cetak & ekspor PDF, Excel, dan CSV</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>100% Open-Source • Mendukung PostgreSQL Lokal, Docker & Supabase</span>
        </div>
      </div>

      {/* Sisi Kanan Formulir Login / Setup Awal */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <img src="/icons/icon-192.png" alt="CulinaLedger" className="h-10 w-10 rounded-xl" />
            <div>
              <h1 className="text-lg font-bold">CulinaLedger</h1>
              <p className="text-xs text-[var(--muted-text)]">Akuntansi & Kasir UMKM Kuliner</p>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              {showSetupWizard
                ? "Inisialisasi Awal CulinaLedger"
                : showMigrationAlert
                  ? "Konfigurasi Database Diperlukan"
                  : "Masuk ke Akun Pemilik"}
            </h2>
            <p className="mt-1 text-xs text-[var(--muted-text)]">
              {showSetupWizard
                ? "Database PostgreSQL/Supabase sudah siap. Buat akun pemilik usaha atau muat data demo."
                : showMigrationAlert
                  ? "Tabel database belum tersedia atau koneksi Supabase perlu diperiksa."
                  : "Masukkan email atau username Anda untuk mengelola pembukuan usaha."}
            </p>
          </div>

          {infoNotice && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              {infoNotice}
            </div>
          )}

          {/* Panel Diagnostik Supabase / Migrasi */}
          {showMigrationAlert && health && (
            <Card>
              <CardContent className="pt-6 space-y-4">
                <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-800 p-3.5 text-xs text-red-700 dark:text-red-300">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      {health.status === "NEEDS_MIGRATION"
                        ? "Tabel Database Belum Dibuat (public.users tidak ditemukan)"
                        : "Koneksi Database Gagal"}
                    </p>
                    <p>{health.message}</p>
                    {health.hint && <p className="opacity-90">{health.hint}</p>}
                  </div>
                </div>

                {health.status === "NEEDS_MIGRATION" && (
                  <div className="rounded-lg bg-[var(--surface-muted)] p-3.5 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                      <Database className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Langkah Cepat untuk Supabase:</span>
                    </div>
                    <ol className="list-decimal pl-4 space-y-1.5 text-[var(--muted-text)]">
                      <li>
                        <strong>Via Supabase SQL Editor (Termudah):</strong> Buka proyek Supabase
                        → <em>SQL Editor</em> → <em>New Query</em>, salin isi berkas{" "}
                        <code className="font-mono text-[var(--foreground)]">supabase/schema.sql</code>{" "}
                        lalu klik <strong>Run</strong>.
                      </li>
                      <li>
                        <strong>Via CLI Prisma:</strong> Pastikan variabel{" "}
                        <code className="font-mono text-[var(--foreground)]">DATABASE_URL</code>{" "}
                        (Pooler port 6543 + <code className="font-mono">?pgbouncer=true</code>) dan{" "}
                        <code className="font-mono text-[var(--foreground)]">DIRECT_URL</code>{" "}
                        (Direct/Session port 5432) terisi, lalu jalankan{" "}
                        <code className="font-mono text-[var(--foreground)]">npm run db:deploy</code>.
                      </li>
                      <li>
                        Setelah selesai, klik tombol <strong>Periksa Ulang Database</strong> di bawah
                        untuk langsung membuat akun pemilik dari halaman ini.
                      </li>
                    </ol>
                  </div>
                )}

                <Button
                  type="button"
                  variant="emerald"
                  size="lg"
                  disabled={checkingHealth}
                  onClick={() => void checkHealth()}
                  className="w-full"
                >
                  <RefreshCw className={`h-4 w-4 ${checkingHealth ? "animate-spin" : ""}`} />
                  {checkingHealth ? "Memeriksa Koneksi..." : "Periksa Ulang Database"}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Panel Setup Awal 1-Klik saat Tabel Sudah Siap tapi Belum Ada User */}
          {showSetupWizard && (
            <Card>
              <CardContent className="pt-6 space-y-4">
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-[var(--surface-muted)] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSetupMode("CLEAN");
                      setError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-2 font-medium transition-colors cursor-pointer ${
                      setupMode === "CLEAN"
                        ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                        : "text-[var(--muted-text)]"
                    }`}
                  >
                    <Store className="h-3.5 w-3.5" />
                    Mulai Usaha Baru
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupMode("DEMO");
                      setError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-2 font-medium transition-colors cursor-pointer ${
                      setupMode === "DEMO"
                        ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                        : "text-[var(--muted-text)]"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Data Demo UMKM
                  </button>
                </div>

                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 space-y-1">
                    <p>{error}</p>
                    {errorHint && <p className="opacity-90">{errorHint}</p>}
                  </div>
                )}

                <form onSubmit={handleInitialSetup} className="space-y-3.5">
                  {setupMode === "CLEAN" ? (
                    <>
                      <div>
                        <label className="block text-xs font-medium mb-1">Nama Usaha Kuliner</label>
                        <input
                          type="text"
                          required
                          value={setupBusinessName}
                          onChange={(e) => setSetupBusinessName(e.target.value)}
                          placeholder="Contoh: Warung Kopi & Makan Nusantara"
                          className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Nama Pemilik</label>
                        <input
                          type="text"
                          required
                          value={setupOwnerName}
                          onChange={(e) => setSetupOwnerName(e.target.value)}
                          placeholder="Contoh: Budi Santoso"
                          className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium mb-1">Email Login</label>
                          <input
                            type="email"
                            required
                            value={setupEmail}
                            onChange={(e) => setSetupEmail(e.target.value)}
                            placeholder="pemilik@usaha.id"
                            className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">Username</label>
                          <input
                            type="text"
                            required
                            value={setupUsername}
                            onChange={(e) => setSetupUsername(e.target.value)}
                            placeholder="pemilik"
                            className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Password (minimal 6 karakter)
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={setupPassword}
                          onChange={(e) => setSetupPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                      <Button
                        type="submit"
                        variant="emerald"
                        size="lg"
                        disabled={setupLoading}
                        className="w-full"
                      >
                        {setupLoading
                          ? "Menyiapkan Ruang Kerja & CoA..."
                          : "Buat Akun Pemilik & Masuk"}
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="rounded-lg bg-[var(--surface-muted)] p-3.5 text-xs text-[var(--muted-text)] space-y-1.5">
                        <p className="font-semibold text-[var(--foreground)]">
                          Muat Contoh Pembukuan UMKM Lengkap:
                        </p>
                        <p>
                          Sistem akan membuat akun demonstrasi{" "}
                          <code className="font-mono text-[var(--foreground)]">
                            pemilik@culinaledger.id
                          </code>{" "}
                          / <code className="font-mono text-[var(--foreground)]">culina123</code>{" "}
                          beserta 38 akun SAK EMKM, resep HPP, pembelian, transaksi POS, dan 12
                          laporan keuangan siap pakai.
                        </p>
                      </div>
                      <Button
                        type="submit"
                        variant="emerald"
                        size="lg"
                        disabled={setupLoading}
                        className="w-full"
                      >
                        {setupLoading
                          ? "Mengisi Data Demo ke Database..."
                          : "Muat Data Demo UMKM & Masuk"}
                        <Sparkles className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </form>
              </CardContent>
            </Card>
          )}

          {/* Formulir Login Normal */}
          {!showMigrationAlert && !showSetupWizard && (
            <Card>
              <CardContent className="pt-6">
                <form onSubmit={handleSubmit} className="space-y-4">
                  {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 space-y-1">
                      <p>{error}</p>
                      {errorHint && <p className="opacity-90">{errorHint}</p>}
                    </div>
                  )}

                  <div>
                    <label htmlFor="input-login-id" className="block text-xs font-medium mb-1.5">
                      Email atau Username
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-login-id"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="pemilik@culinaledger.id"
                        className="w-full rounded-lg border bg-[var(--background)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="input-login-password"
                      className="block text-xs font-medium mb-1.5"
                    >
                      Kata Sandi (Password)
                    </label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="input-login-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-lg border bg-[var(--background)] pl-9 pr-10 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <Button
                    id="btn-login-submit"
                    type="submit"
                    variant="emerald"
                    size="lg"
                    disabled={loading}
                    className="w-full"
                  >
                    {loading ? "Memverifikasi..." : "Masuk ke CulinaLedger"}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>

                {health?.hasDemoAccount !== false && (
                  <div className="mt-4 rounded-lg bg-[var(--surface-muted)] p-3 text-xs text-[var(--muted-text)]">
                    <p className="font-medium text-[var(--foreground)] mb-1">
                      Akun Demonstrasi UMKM:
                    </p>
                    <p>
                      Email: <code className="font-mono">pemilik@culinaledger.id</code> (atau
                      username: <code className="font-mono">pemilik</code>)
                    </p>
                    <p>
                      Password: <code className="font-mono">culina123</code>
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
