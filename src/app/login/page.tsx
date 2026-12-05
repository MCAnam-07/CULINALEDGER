"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, User, ArrowRight, ShieldCheck, CheckCircle2 } from "lucide-react";
import { Button, Card, CardContent } from "@/components/ui/primitives";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("pemilik@culinaledger.id");
  const [password, setPassword] = useState("culina123");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal masuk ke sistem.");
        setLoading(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server aplikasi.");
      setLoading(false);
    }
  };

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
          <span>100% Open-Source • Data tersimpan aman di server Anda sendiri</span>
        </div>
      </div>

      {/* Sisi Kanan Formulir Login */}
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
            <h2 className="text-2xl font-bold tracking-tight">Masuk ke Akun Pemilik</h2>
            <p className="mt-1 text-xs text-[var(--muted-text)]">
              Masukkan email atau username Anda untuk mengelola pembukuan usaha.
            </p>
          </div>

          <Card>
            <CardContent className="pt-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                    {error}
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
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="pemilik@culinaledger.id"
                      className="w-full rounded-lg border bg-[var(--background)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="input-login-password" className="block text-xs font-medium mb-1.5">
                    Kata Sandi (Password)
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="input-login-password"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg border bg-[var(--background)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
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

              <div className="mt-4 rounded-lg bg-[var(--surface-muted)] p-3 text-xs text-[var(--muted-text)]">
                <p className="font-medium text-[var(--foreground)] mb-1">Akun Demonstrasi UMKM:</p>
                <p>
                  Email: <code className="font-mono">pemilik@culinaledger.id</code> (atau username:{" "}
                  <code className="font-mono">pemilik</code>)
                </p>
                <p>
                  Password: <code className="font-mono">culina123</code>
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
