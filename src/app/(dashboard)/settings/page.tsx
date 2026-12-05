"use client";

import React, { useEffect, useState } from "react";
import Papa from "papaparse";
import {
  Save,
  KeyRound,
  DatabaseBackup,
  Upload,
  Download,
  ShieldAlert,
  Store,
  Sliders,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import { formatDateTimeID } from "@/lib/format";

export default function SettingsPage() {
  const [business, setBusiness] = useState<Record<string, string>>({
    name: "",
    tagline: "",
    businessType: "Rumah Makan & Kafe",
    ownerName: "",
    logoUrl: "/icons/icon-192.png",
    address: "",
    city: "",
    phone: "",
    email: "",
    npwp: "",
    currency: "IDR",
    timezone: "Asia/Makassar",
    receiptHeader: "",
    receiptFooter: "",
  });

  const [settings, setSettings] = useState<Record<string, string>>({
    inventory_valuation_method: "WEIGHTED_AVERAGE",
    allow_negative_stock: "false",
    tax_enabled: "true",
    tax_name: "PB1 Restoran",
    tax_rate: "10",
    monthly_expense_budget: "12000000",
    receipt_width: "80mm",
  });

  const [userProfile, setUserProfile] = useState({ name: "", email: "", username: "", phone: "" });
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadAll = async () => {
    const [resSettings, resMe] = await Promise.all([
      fetch("/api/settings"),
      fetch("/api/auth/me"),
    ]);
    if (resSettings.ok) {
      const data = await resSettings.json();
      if (data.business) setBusiness(data.business);
      if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
      setAuditLogs(data.auditLogs || []);
    }
    if (resMe.ok) {
      const meData = await resMe.json();
      if (meData.user) {
        setUserProfile({
          name: meData.user.name || "",
          email: meData.user.email || "",
          username: meData.user.username || "",
          phone: meData.user.phone || "",
        });
      }
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ business, settings }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setMsg({ type: "ok", text: "Profil usaha, tarif pajak, dan pengaturan sistem berhasil disimpan." });
      await loadAll();
    }
  };

  const handleUpdateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/auth/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_PROFILE", ...userProfile }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else setMsg({ type: "ok", text: data.message });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/auth/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CHANGE_PASSWORD",
        currentPassword,
        newPassword,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setCurrentPassword("");
      setNewPassword("");
      setMsg({ type: "ok", text: data.message });
    }
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || "{}"));
        const res = await fetch("/api/backup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "RESTORE_BACKUP", backup: parsed }),
        });
        const data = await res.json();
        if (!res.ok) setMsg({ type: "err", text: data.error });
        else {
          setMsg({ type: "ok", text: data.message });
          await loadAll();
        }
      } catch {
        setMsg({ type: "err", text: "Berkas backup JSON tidak valid." });
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleImportOpeningBalances = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const res = await fetch("/api/backup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "IMPORT_OPENING_BALANCES",
            rows: results.data,
          }),
        });
        const data = await res.json();
        if (!res.ok) setMsg({ type: "err", text: data.error });
        else setMsg({ type: "ok", text: data.message });
      },
    });
    e.target.value = "";
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">
          Pengaturan Usaha, Pajak, Keamanan & Backup Database
        </h1>
        <p className="text-xs text-[var(--muted-text)]">
          Konfigurasi identitas usaha, zona waktu, metode penilaian persediaan, tarif pajak
          dinamis, serta pencadangan & pemulihan database.
        </p>
      </div>

      {msg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:text-red-300"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Form Profil Usaha & Konfigurasi Sistem/Pajak */}
      <form onSubmit={handleSaveSettings} className="grid lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="h-4 w-4 text-emerald-600" />
              <span>Profil & Identitas Usaha</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium mb-1">Nama Usaha</label>
                <input
                  type="text"
                  required
                  value={business.name || ""}
                  onChange={(e) => setBusiness({ ...business, name: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nama Pemilik</label>
                <input
                  type="text"
                  value={business.ownerName || ""}
                  onChange={(e) => setBusiness({ ...business, ownerName: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium mb-1">Jenis Usaha Kuliner</label>
                <input
                  type="text"
                  value={business.businessType || ""}
                  onChange={(e) => setBusiness({ ...business, businessType: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Telepon Usaha</label>
                <input
                  type="text"
                  value={business.phone || ""}
                  onChange={(e) => setBusiness({ ...business, phone: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Alamat Lengkap</label>
              <input
                type="text"
                value={business.address || ""}
                onChange={(e) => setBusiness({ ...business, address: e.target.value })}
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium mb-1">Zona Waktu</label>
                <select
                  value={business.timezone || "Asia/Makassar"}
                  onChange={(e) => setBusiness({ ...business, timezone: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                  <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                  <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Mata Uang</label>
                <input
                  type="text"
                  readOnly
                  value="IDR (Rupiah)"
                  className="w-full rounded-lg border bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Logo URL</label>
                <input
                  type="text"
                  value={business.logoUrl || ""}
                  onChange={(e) => setBusiness({ ...business, logoUrl: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Catatan Kaki Struk Kasir</label>
              <input
                type="text"
                value={business.receiptFooter || ""}
                onChange={(e) => setBusiness({ ...business, receiptFooter: e.target.value })}
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-emerald-600" />
              <span>Konfigurasi Pajak, Persediaan & Anggaran</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Metode Penilaian Persediaan</label>
                <select
                  value={settings.inventory_valuation_method}
                  onChange={(e) =>
                    setSettings({ ...settings, inventory_valuation_method: e.target.value })
                  }
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  <option value="WEIGHTED_AVERAGE">Rata-rata Tertimbang Bergerak (Default)</option>
                  <option value="FIFO">FIFO (Masuk Pertama, Keluar Pertama)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Izin Stok Negatif</label>
                <select
                  value={settings.allow_negative_stock}
                  onChange={(e) =>
                    setSettings({ ...settings, allow_negative_stock: e.target.value })
                  }
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  <option value="false">Tidak Diizinkan (Default Aman)</option>
                  <option value="true">Izinkan Stok Negatif</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-2.5 pt-2 border-t">
              <div>
                <label className="block text-xs font-medium mb-1">Status Pajak POS</label>
                <select
                  value={settings.tax_enabled}
                  onChange={(e) => setSettings({ ...settings, tax_enabled: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  <option value="true">Aktif</option>
                  <option value="false">Nonaktif (0%)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Nama Pajak</label>
                <input
                  type="text"
                  value={settings.tax_name || ""}
                  onChange={(e) => setSettings({ ...settings, tax_name: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tarif Pajak (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={settings.tax_rate || "0"}
                  onChange={(e) => setSettings({ ...settings, tax_rate: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Anggaran Pengeluaran Operasional Bulanan (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={settings.monthly_expense_budget || "0"}
                onChange={(e) =>
                  setSettings({ ...settings, monthly_expense_budget: e.target.value })
                }
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs font-mono"
              />
            </div>

            <div className="pt-2">
              <Button type="submit" variant="emerald" className="w-full">
                <Save className="h-4 w-4" />
                Simpan Seluruh Pengaturan Usaha & Pajak
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Profil Akun Pemilik & Ganti Password */}
      <div className="grid lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Profil Pengguna Pemilik</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpdateOwner} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={userProfile.name}
                    onChange={(e) => setUserProfile({ ...userProfile, name: e.target.value })}
                    className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={userProfile.username}
                    onChange={(e) => setUserProfile({ ...userProfile, username: e.target.value })}
                    className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Email Login</label>
                <input
                  type="email"
                  required
                  value={userProfile.email}
                  onChange={(e) => setUserProfile({ ...userProfile, email: e.target.value })}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>
              <Button type="submit" variant="outline" size="sm">
                Perbarui Profil Akun
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-emerald-600" />
              <span>Ganti Password Keamanan</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Password Saat Ini</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Password Baru (Minimal 6 Karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>
              <Button type="submit" variant="primary" size="sm">
                Ubah Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Backup, Restore & Impor Saldo Awal */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <DatabaseBackup className="h-4 w-4 text-emerald-600" />
            <span>Backup, Restore Database & Impor Saldo Awal</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-3 gap-4 text-xs">
          <div className="rounded-xl border p-4 space-y-2">
            <p className="font-semibold">1. Backup Database Lengkap</p>
            <p className="text-[var(--muted-text)]">
              Unduh salinan utuh seluruh 28 tabel (akun, jurnal, penjualan, stok, aset) ke komputer
              atau ponsel Anda.
            </p>
            <a href="/api/backup" className="inline-block pt-1">
              <Button type="button" variant="emerald" size="sm">
                <Download className="h-3.5 w-3.5" />
                Unduh Backup (.json)
              </Button>
            </a>
          </div>

          <div className="rounded-xl border p-4 space-y-2">
            <p className="font-semibold">2. Restore / Pulihkan Database</p>
            <p className="text-[var(--muted-text)]">
              Pulihkan seluruh transaksi dari berkas backup CulinaLedger secara atomik & aman.
            </p>
            <label className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 text-white px-3 h-8 text-xs font-medium hover:bg-amber-700 cursor-pointer mt-1">
              <Upload className="h-3.5 w-3.5" />
              <span>Unggah & Restore Backup</span>
              <input
                type="file"
                accept=".json"
                onChange={handleRestoreBackup}
                className="hidden"
              />
            </label>
          </div>

          <div className="rounded-xl border p-4 space-y-2">
            <p className="font-semibold">3. Impor CSV Saldo Awal Akun</p>
            <p className="text-[var(--muted-text)]">
              Pindahkan saldo awal pembukuan lama Anda menggunakan template CSV seimbang.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <a href="/api/backup?template=opening-balances">
                <Button type="button" variant="outline" size="sm">
                  Template CSV
                </Button>
              </a>
              <label className="inline-flex items-center gap-1.5 rounded-lg border px-3 h-8 text-xs font-medium hover:bg-[var(--surface-muted)] cursor-pointer">
                <Upload className="h-3.5 w-3.5 text-emerald-600" />
                <span>Impor CSV</span>
                <input
                  type="file"
                  accept=".csv"
                  onChange={handleImportOpeningBalances}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Riwayat Audit Log Keamanan */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-emerald-600" />
            <span>Jejak Audit Sistem (Audit Log)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-2.5">Waktu (WITA)</th>
                <th className="px-4 py-2.5">Modul</th>
                <th className="px-4 py-2.5">Aksi</th>
                <th className="px-4 py-2.5">Rincian Aktivitas</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {auditLogs.slice(0, 25).map((log) => (
                <tr key={String(log.id)}>
                  <td className="px-4 py-2 font-mono">{formatDateTimeID(String(log.createdAt))}</td>
                  <td className="px-4 py-2 font-semibold">{String(log.module)}</td>
                  <td className="px-4 py-2">
                    <Badge
                      variant={
                        String(log.action) === "VOID" || String(log.action) === "REVERSE"
                          ? "negative"
                          : "navy"
                      }
                    >
                      {String(log.action)}
                    </Badge>
                  </td>
                  <td className="px-4 py-2 text-[var(--muted-text)]">{String(log.description)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
