"use client";

import React, { useEffect, useState } from "react";
import Papa from "papaparse";
import {
  Package,
  ClipboardCheck,
  History,
  Layers,
  Upload,
  Download,
  Plus,
} from "lucide-react";
import {
  AccountingTooltip,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import { ACCOUNTING_TOOLTIPS } from "@/lib/constants";
import { formatDateID, formatDateTimeID, formatNumber, formatRupiah } from "@/lib/format";

export default function InventoryPage() {
  const [tab, setTab] = useState<"STOCK" | "OPNAME" | "CARD" | "BATCH_UNIT">("STOCK");
  const [ingredients, setIngredients] = useState<Array<Record<string, unknown>>>([]);
  const [units, setUnits] = useState<Array<Record<string, unknown>>>([]);
  const [conversions, setConversions] = useState<Array<Record<string, unknown>>>([]);
  const [batches, setBatches] = useState<Array<Record<string, unknown>>>([]);
  const [movements, setMovements] = useState<Array<Record<string, unknown>>>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Form Bahan Baru
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Bahan Utama");
  const [baseUnitId, setBaseUnitId] = useState("");
  const [minimumStock, setMinimumStock] = useState("1000");
  const [openingStock, setOpeningStock] = useState("0");
  const [openingUnitCost, setOpeningUnitCost] = useState("0");

  // Form Stok Opname
  const [opnameMap, setOpnameMap] = useState<Record<string, string>>({});
  const [opnameNotes, setOpnameNotes] = useState("");

  // Form Konversi Satuan
  const [fromUnitId, setFromUnitId] = useState("");
  const [toUnitId, setToUnitId] = useState("");
  const [factor, setFactor] = useState("1000");

  // Filter Kartu Persediaan
  const [filterIngredientId, setFilterIngredientId] = useState("");

  const loadData = async (ingFilter = filterIngredientId) => {
    const q = ingFilter ? `?ingredientId=${ingFilter}` : "";
    const res = await fetch(`/api/inventory${q}`);
    if (!res.ok) return;
    const data = await res.json();
    setIngredients(data.ingredients || []);
    setUnits(data.units || []);
    setConversions(data.conversions || []);
    setBatches(data.batches || []);
    setMovements(data.movements || []);
    setSettings(data.settings || {});

    if (data.units?.length && !baseUnitId) {
      setBaseUnitId(String(data.units[0].id));
      setFromUnitId(String(data.units[0].id));
      setToUnitId(String(data.units[Math.min(1, data.units.length - 1)].id));
    }

    const mapInit: Record<string, string> = {};
    for (const i of data.ingredients || []) {
      mapInit[String(i.id)] = String(Number(i.currentStock));
    }
    setOpnameMap(mapInit);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_INGREDIENT",
        code,
        name,
        category,
        baseUnitId,
        minimumStock,
        openingStock,
        openingUnitCost,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Gagal menambah bahan baku." });
      return;
    }
    setCode("");
    setName("");
    setOpeningStock("0");
    setOpeningUnitCost("0");
    setMsg({ type: "ok", text: "Bahan baku berhasil ditambahkan." });
    await loadData();
  };

  const handleStockOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const items = ingredients
      .map((ing) => ({
        ingredientId: String(ing.id),
        physicalStockBase: opnameMap[String(ing.id)] ?? String(ing.currentStock),
      }))
      .filter((it, idx) => Number(it.physicalStockBase) !== Number(ingredients[idx].currentStock));

    if (items.length === 0) {
      setMsg({ type: "err", text: "Tidak ada perubahan stok fisik dibanding stok sistem." });
      return;
    }

    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "STOCK_OPNAME",
        items,
        notes: opnameNotes || "Stok opname berkala gudang dapur",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Stok opname gagal diproses." });
      return;
    }
    setMsg({
      type: "ok",
      text: `Stok opname berhasil! ${data.adjustedDetails?.length || 0} bahan disesuaikan beserta Jurnal Penyesuaian Persediaan.`,
    });
    setOpnameNotes("");
    await loadData();
  };

  const handleCreateConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_CONVERSION",
        fromUnitId,
        toUnitId,
        factor,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Gagal menambah konversi satuan." });
    } else {
      setMsg({ type: "ok", text: "Rasio konversi satuan berhasil disimpan." });
      await loadData();
    }
  };

  const handleCsvImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const res = await fetch("/api/backup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "IMPORT_INGREDIENTS", rows: results.data }),
        });
        const data = await res.json();
        if (!res.ok) setMsg({ type: "err", text: data.error || "Gagal impor CSV." });
        else {
          setMsg({ type: "ok", text: data.message });
          await loadData();
        }
      },
    });
    e.target.value = "";
  };

  const totalValuation = ingredients.reduce(
    (sum, i) => sum + Number(i.currentStock) * Number(i.averageCost),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <span>Manajemen Persediaan Bahan Baku</span>
            <AccountingTooltip text={ACCOUNTING_TOOLTIPS.weightedAverage} />
          </h1>
          <p className="text-xs text-[var(--muted-text)] mt-0.5">
            Metode Penilaian Aktif:{" "}
            <strong>
              {settings.inventory_valuation_method === "FIFO"
                ? "FIFO (First-In, First-Out)"
                : "Rata-rata Tertimbang Bergerak"}
            </strong>{" "}
            • Total Nilai Persediaan: <strong>{formatRupiah(totalValuation)}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a href="/api/backup?template=ingredients">
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" />
              Template CSV
            </Button>
          </a>
          <label className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--surface)] px-3 h-8 text-xs font-medium hover:bg-[var(--surface-muted)] cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-emerald-600" />
            <span>Impor Bahan Baku</span>
            <input type="file" accept=".csv" onChange={handleCsvImport} className="hidden" />
          </label>
        </div>
      </div>

      {/* Navigasi Sub-Tab Persediaan */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          variant={tab === "STOCK" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("STOCK")}
        >
          <Package className="h-3.5 w-3.5" />
          Daftar Stok & Bahan Baru
        </Button>
        <Button
          variant={tab === "OPNAME" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("OPNAME")}
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          Stok Opname & Penyesuaian
        </Button>
        <Button
          variant={tab === "CARD" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("CARD")}
        >
          <History className="h-3.5 w-3.5" />
          Kartu Persediaan (Mutasi)
        </Button>
        <Button
          variant={tab === "BATCH_UNIT" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("BATCH_UNIT")}
        >
          <Layers className="h-3.5 w-3.5" />
          Batch Kedaluwarsa & Konversi Satuan
        </Button>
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

      {tab === "STOCK" && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Tambah Bahan Baku & Stok Awal</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateIngredient} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium mb-1">Kode Bahan</label>
                    <input
                      type="text"
                      required
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="ING-012"
                      className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Kategori</label>
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Nama Bahan Baku</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Bawang Merah Kupas"
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium mb-1">Satuan Dasar</label>
                    <select
                      value={baseUnitId}
                      onChange={(e) => setBaseUnitId(e.target.value)}
                      className="w-full rounded-lg border bg-[var(--background)] px-2 py-1.5 text-xs"
                    >
                      {units.map((u) => (
                        <option key={String(u.id)} value={String(u.id)}>
                          {String(u.name)} ({String(u.code)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Stok Minimum</label>
                    <input
                      type="number"
                      min={0}
                      value={minimumStock}
                      onChange={(e) => setMinimumStock(e.target.value)}
                      className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t">
                  <div>
                    <label className="block text-[11px] text-[var(--muted-text)] mb-1">
                      Stok Awal (Opsional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={openingStock}
                      onChange={(e) => setOpeningStock(e.target.value)}
                      className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--muted-text)] mb-1">
                      Harga / Satuan Dasar (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={openingUnitCost}
                      onChange={(e) => setOpeningUnitCost(e.target.value)}
                      className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>
                <Button type="submit" variant="emerald" size="sm" className="w-full">
                  <Plus className="h-3.5 w-3.5" />
                  Simpan Bahan Baku
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Posisi Stok & Nilai Persediaan Saat Ini</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                    <th className="px-4 py-3 font-semibold">Kode</th>
                    <th className="px-4 py-3 font-semibold">Bahan Baku</th>
                    <th className="px-4 py-3 font-semibold text-right">Stok Saat Ini</th>
                    <th className="px-4 py-3 font-semibold text-right">Minimum</th>
                    <th className="px-4 py-3 font-semibold text-right">Biaya Rata-Rata</th>
                    <th className="px-4 py-3 font-semibold text-right">Total Nilai</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ingredients.map((i) => {
                    const stock = Number(i.currentStock);
                    const min = Number(i.minimumStock);
                    const cost = Number(i.averageCost);
                    const u = i.baseUnit as Record<string, string>;
                    const isLow = stock <= min && min > 0;
                    return (
                      <tr key={String(i.id)} className="hover:bg-[var(--surface-muted)]/40">
                        <td className="px-4 py-2.5 font-mono">{String(i.code)}</td>
                        <td className="px-4 py-2.5 font-semibold">{String(i.name)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatNumber(stock)} {u?.code}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--muted-text)]">
                          {formatNumber(min)} {u?.code}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {formatRupiah(cost, { showDecimals: cost < 100 })}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                          {formatRupiah(stock * cost)}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={isLow ? "negative" : "positive"}>
                            {isLow ? "Stok Menipis" : "Aman"}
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
      )}

      {tab === "OPNAME" && (
        <Card>
          <CardHeader>
            <CardTitle>Formulir Stok Opname Fisik Gudang & Dapur</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleStockOpname} className="space-y-4">
              <p className="text-xs text-[var(--muted-text)]">
                Masukkan hasil perhitungan fisik di dapur. Selisih lebih/kurang akan otomatis
                memperbarui kartu persediaan dan memposting Jurnal Penyesuaian ke akun Beban Selisih
                Persediaan.
              </p>
              <div className="overflow-x-auto border rounded-xl">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-[var(--surface-muted)] text-left">
                      <th className="px-4 py-2.5">Nama Bahan</th>
                      <th className="px-4 py-2.5 text-right">Stok Sistem</th>
                      <th className="px-4 py-2.5 text-right w-44">Stok Fisik Aktual</th>
                      <th className="px-4 py-2.5 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {ingredients.map((i) => {
                      const sys = Number(i.currentStock);
                      const phys = Number(opnameMap[String(i.id)] ?? sys);
                      const diff = phys - sys;
                      const u = i.baseUnit as Record<string, string>;
                      return (
                        <tr key={String(i.id)}>
                          <td className="px-4 py-2 font-medium">{String(i.name)}</td>
                          <td className="px-4 py-2 text-right font-mono">
                            {formatNumber(sys)} {u?.code}
                          </td>
                          <td className="px-4 py-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={opnameMap[String(i.id)] ?? String(sys)}
                              onChange={(e) =>
                                setOpnameMap((prev) => ({
                                  ...prev,
                                  [String(i.id)]: e.target.value,
                                }))
                              }
                              className="w-32 rounded border bg-[var(--background)] px-2 py-1 text-right font-mono"
                            />
                          </td>
                          <td
                            className={`px-4 py-2 text-right font-mono font-semibold ${
                              diff > 0
                                ? "text-emerald-600"
                                : diff < 0
                                ? "text-red-600"
                                : "text-slate-400"
                            }`}
                          >
                            {diff > 0 ? "+" : ""}
                            {formatNumber(diff)} {u?.code}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-end justify-between">
                <input
                  type="text"
                  value={opnameNotes}
                  onChange={(e) => setOpnameNotes(e.target.value)}
                  placeholder="Catatan stok opname (misal: Pemeriksaan rutin akhir pekan)..."
                  className="w-full sm:max-w-md rounded-lg border bg-[var(--background)] px-3 py-2 text-xs"
                />
                <Button type="submit" variant="emerald">
                  <ClipboardCheck className="h-4 w-4" />
                  Simpan Stok Opname & Posting Jurnal
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === "CARD" && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Kartu Persediaan & Riwayat Perubahan Stok</CardTitle>
            <select
              value={filterIngredientId}
              onChange={(e) => {
                setFilterIngredientId(e.target.value);
                loadData(e.target.value);
              }}
              className="rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
            >
              <option value="">Semua Bahan Baku</option>
              {ingredients.map((i) => (
                <option key={String(i.id)} value={String(i.id)}>
                  {String(i.name)}
                </option>
              ))}
            </select>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                  <th className="px-4 py-3 font-semibold">Tanggal</th>
                  <th className="px-4 py-3 font-semibold">Bahan Baku</th>
                  <th className="px-4 py-3 font-semibold">Jenis Mutasi</th>
                  <th className="px-4 py-3 font-semibold text-right">Perubahan</th>
                  <th className="px-4 py-3 font-semibold text-right">Nilai</th>
                  <th className="px-4 py-3 font-semibold text-right">Saldo Stok</th>
                  <th className="px-4 py-3 font-semibold">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {movements.map((m) => {
                  const ing = m.ingredient as Record<string, unknown>;
                  const baseUnit = ing?.baseUnit as Record<string, string>;
                  const qty = Number(m.baseQuantity);
                  return (
                    <tr key={String(m.id)} className="hover:bg-[var(--surface-muted)]/40">
                      <td className="px-4 py-2.5">{formatDateTimeID(String(m.movementDate))}</td>
                      <td className="px-4 py-2.5 font-semibold">{String(ing?.name)}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant={qty >= 0 ? "positive" : "warning"}>
                          {String(m.movementType)}
                        </Badge>
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold ${
                          qty >= 0 ? "text-emerald-600" : "text-red-600"
                        }`}
                      >
                        {qty >= 0 ? "+" : ""}
                        {formatNumber(qty)} {baseUnit?.code}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {formatRupiah(String(m.totalCost))}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold">
                        {formatNumber(String(m.balanceAfter))} {baseUnit?.code}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--muted-text)] max-w-xs truncate">
                        {String(m.reason || m.referenceCode || "-")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {tab === "BATCH_UNIT" && (
        <div className="grid lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Pelacakan Nomor Batch & Tanggal Kedaluwarsa</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                    <th className="px-4 py-2.5">Batch</th>
                    <th className="px-4 py-2.5">Bahan</th>
                    <th className="px-4 py-2.5 text-right">Sisa</th>
                    <th className="px-4 py-2.5">Kedaluwarsa</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {batches.map((b) => {
                    const ing = b.ingredient as Record<string, unknown>;
                    const u = ing?.baseUnit as Record<string, string>;
                    return (
                      <tr key={String(b.id)}>
                        <td className="px-4 py-2 font-mono">{String(b.batchNumber)}</td>
                        <td className="px-4 py-2 font-medium">{String(ing?.name)}</td>
                        <td className="px-4 py-2 text-right font-mono">
                          {formatNumber(String(b.remainingQty))} {u?.code}
                        </td>
                        <td className="px-4 py-2">
                          {b.expiryDate ? formatDateID(String(b.expiryDate)) : "Non-Perishable"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Satuan & Konversi Satuan Otomatis</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleCreateConversion} className="grid grid-cols-3 gap-2 items-end">
                <div>
                  <label className="block text-[11px] mb-1">1 Satuan Asal</label>
                  <select
                    value={fromUnitId}
                    onChange={(e) => setFromUnitId(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2 py-1.5 text-xs"
                  >
                    {units.map((u) => (
                      <option key={String(u.id)} value={String(u.id)}>
                        1 {String(u.name)} ({String(u.code)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] mb-1">Sama Dengan</label>
                  <input
                    type="number"
                    min={0.0001}
                    step="any"
                    value={factor}
                    onChange={(e) => setFactor(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div className="flex gap-1.5">
                  <select
                    value={toUnitId}
                    onChange={(e) => setToUnitId(e.target.value)}
                    className="flex-1 rounded-lg border bg-[var(--background)] px-2 py-1.5 text-xs"
                  >
                    {units.map((u) => (
                      <option key={String(u.id)} value={String(u.id)}>
                        {String(u.code)}
                      </option>
                    ))}
                  </select>
                  <Button type="submit" variant="emerald" size="sm">
                    Simpan
                  </Button>
                </div>
              </form>

              <div className="divide-y border rounded-lg text-xs">
                {conversions.map((c) => {
                  const f = c.fromUnit as Record<string, string>;
                  const t = c.toUnit as Record<string, string>;
                  return (
                    <div key={String(c.id)} className="flex justify-between px-3.5 py-2">
                      <span>
                        1 <strong>{f?.name}</strong> ({f?.code})
                      </span>
                      <span className="font-mono font-semibold">
                        = {formatNumber(String(c.factor), 4)} {t?.name} ({t?.code})
                      </span>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
