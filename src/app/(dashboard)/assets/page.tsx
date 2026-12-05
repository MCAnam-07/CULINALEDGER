"use client";

import React, { useEffect, useState } from "react";
import { Building2, Calculator, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import { formatDateID, formatRupiah, toInputDate } from "@/lib/format";

export default function FixedAssetsPage() {
  const [assets, setAssets] = useState<Array<Record<string, unknown>>>([]);
  const [cashAccounts, setCashAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("Peralatan Dapur");
  const [purchaseDate, setPurchaseDate] = useState(toInputDate());
  const [acquisitionCost, setAcquisitionCost] = useState("");
  const [usefulLifeMonths, setUsefulLifeMonths] = useState("48");
  const [salvageValue, setSalvageValue] = useState("0");
  const [cashAccountId, setCashAccountId] = useState("");

  const now = new Date();
  const [depPeriod, setDepPeriod] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  );

  const loadData = async () => {
    const res = await fetch("/api/assets");
    if (!res.ok) return;
    const data = await res.json();
    setAssets(data.assets || []);
    setCashAccounts(data.cashAccounts || []);
    if (data.cashAccounts?.length && !cashAccountId)
      setCashAccountId(String(data.cashAccounts[0].id));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_ASSET",
        name,
        category,
        purchaseDate,
        acquisitionCost,
        usefulLifeMonths,
        salvageValue,
        cashAccountId,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setName("");
      setAcquisitionCost("");
      setSalvageValue("0");
      setMsg({
        type: "ok",
        text: `Aset tetap "${data.asset.name}" berhasil didaftarkan beserta jurnal perolehan.`,
      });
      await loadData();
    }
  };

  const handleRunDepreciation = async () => {
    setMsg(null);
    const res = await fetch("/api/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RUN_DEPRECIATION",
        periodMonth: depPeriod,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      const count = data.depreciated?.length || 0;
      setMsg({
        type: "ok",
        text:
          count > 0
            ? `Penyusutan garis lurus periode ${depPeriod} berhasil diposting untuk ${count} aset tetap.`
            : `Seluruh aset aktif sudah disusutkan untuk periode ${depPeriod}.`,
      });
      await loadData();
    }
  };

  const totalBookValue = assets.reduce((s, a) => s + Number(a.bookValue), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Building2 className="h-5 w-5 text-emerald-600" />
            <span>Manajemen Aset Tetap & Penyusutan Garis Lurus</span>
          </h1>
          <p className="text-xs text-[var(--muted-text)] mt-0.5">
            Total Nilai Buku Aset Tetap Saat Ini: <strong>{formatRupiah(totalBookValue)}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={depPeriod}
            onChange={(e) => setDepPeriod(e.target.value)}
            className="rounded-lg border bg-[var(--surface)] px-3 py-1.5 text-xs font-mono"
          />
          <Button variant="amber" size="sm" onClick={handleRunDepreciation}>
            <Calculator className="h-3.5 w-3.5" />
            Posting Penyusutan Bulanan
          </Button>
        </div>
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

      <Card>
        <CardHeader>
          <CardTitle>Daftarkan Perolehan Aset Tetap Baru</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateAsset} className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium mb-1">Nama Aset Tetap</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Showcase Chiller 2 Pintu"
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tanggal Beli</label>
              <input
                type="date"
                required
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Harga Perolehan (Rp)</label>
              <input
                type="number"
                required
                min={1}
                value={acquisitionCost}
                onChange={(e) => setAcquisitionCost(e.target.value)}
                placeholder="6000000"
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Umur Ekonomis (Bulan)</label>
              <input
                type="number"
                required
                min={1}
                value={usefulLifeMonths}
                onChange={(e) => setUsefulLifeMonths(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Nilai Residu (Rp)</label>
              <input
                type="number"
                min={0}
                value={salvageValue}
                onChange={(e) => setSalvageValue(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2 py-1.5 text-xs font-mono"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium mb-1">Kategori Aset</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium mb-1">Sumber Dana Pembayaran</label>
              <select
                value={cashAccountId}
                onChange={(e) => setCashAccountId(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                {cashAccounts.map((ca) => (
                  <option key={String(ca.id)} value={String(ca.id)}>
                    {String(ca.name)}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <Button type="submit" variant="emerald" size="sm" className="w-full">
                <Plus className="h-3.5 w-3.5" />
                Daftarkan Aset Tetap
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daftar Aset Tetap & Nilai Buku</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Nama Aset</th>
                <th className="px-4 py-3">Tgl Beli</th>
                <th className="px-4 py-3 text-right">Harga Perolehan</th>
                <th className="px-4 py-3 text-right">Nilai Residu</th>
                <th className="px-4 py-3 text-right">Umur</th>
                <th className="px-4 py-3 text-right">Penyusutan/Bln</th>
                <th className="px-4 py-3 text-right">Akumulasi Penyusutan</th>
                <th className="px-4 py-3 text-right">Nilai Buku</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {assets.map((a) => {
                const cost = Number(a.acquisitionCost);
                const salv = Number(a.salvageValue);
                const life = Number(a.usefulLifeMonths);
                const monthly = life > 0 ? (cost - salv) / life : 0;
                return (
                  <tr key={String(a.id)} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-4 py-2.5 font-mono">{String(a.assetCode)}</td>
                    <td className="px-4 py-2.5 font-semibold">{String(a.name)}</td>
                    <td className="px-4 py-2.5">{formatDateID(String(a.purchaseDate))}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatRupiah(cost)}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatRupiah(salv)}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{life} bln</td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatRupiah(monthly)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                      {formatRupiah(String(a.accumulatedDepreciation))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(String(a.bookValue))}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={a.status === "ACTIVE" ? "positive" : "neutral"}>
                        {a.status === "ACTIVE" ? "Aktif" : "Habis Susut"}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
