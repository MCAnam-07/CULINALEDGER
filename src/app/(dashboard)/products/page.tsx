"use client";

import React, { useEffect, useState } from "react";
import Papa from "papaparse";
import {
  Plus,
  Calculator,
  Upload,
  Download,
  AlertTriangle,
  Edit3,
  Tag,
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
import { formatPercent, formatRupiah } from "@/lib/format";

export default function ProductsPage() {
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [categories, setCategories] = useState<Array<Record<string, unknown>>>([]);
  const [units, setUnits] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Form produk
  const [editId, setEditId] = useState<string | null>(null);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [productType, setProductType] = useState<"FOOD" | "BEVERAGE" | "ADDON">("FOOD");
  const [sellingPrice, setSellingPrice] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE">("ACTIVE");

  // Form kategori cepat
  const [catCode, setCatCode] = useState("");
  const [catName, setCatName] = useState("");

  // Simulator Harga Jual & Margin (Bagian 6)
  const [simHpp, setSimHpp] = useState("12000");
  const [simTargetMargin, setSimTargetMargin] = useState("45");
  const [simSellingPrice, setSimSellingPrice] = useState("22000");

  const loadData = async () => {
    const res = await fetch("/api/products");
    if (!res.ok) return;
    const data = await res.json();
    setProducts(data.products || []);
    setCategories(data.categories || []);
    setUnits(data.units || []);
    if (data.categories?.length && !categoryId) setCategoryId(data.categories[0].id);
    if (data.units?.length && !unitId) {
      const porsi = data.units.find((u: Record<string, unknown>) => u.code === "porsi");
      setUnitId(porsi ? String(porsi.id) : String(data.units[0].id));
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const method = editId ? "PUT" : "POST";
    const res = await fetch("/api/products", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editId,
        sku,
        name,
        categoryId,
        unitId,
        productType,
        sellingPrice,
        imageUrl: imageUrl || null,
        status,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Gagal menyimpan produk." });
      return;
    }
    setMsg({
      type: "ok",
      text: editId ? "Produk berhasil diperbarui." : "Menu baru berhasil ditambahkan.",
    });
    setEditId(null);
    setSku("");
    setName("");
    setSellingPrice("");
    setImageUrl("");
    await loadData();
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catCode.trim() || !catName.trim()) return;
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_CATEGORY",
        code: catCode,
        name: catName,
        type: "FOOD",
      }),
    });
    if (res.ok) {
      setCatCode("");
      setCatName("");
      setMsg({ type: "ok", text: "Kategori produk berhasil ditambahkan." });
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
          body: JSON.stringify({ action: "IMPORT_PRODUCTS", rows: results.data }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMsg({ type: "err", text: data.error || "Gagal mengimpor CSV." });
        } else {
          setMsg({ type: "ok", text: data.message });
          await loadData();
        }
      },
    });
    e.target.value = "";
  };

  // Perhitungan Simulator Harga Langsung
  const hppNum = Math.max(0, Number(simHpp || 0));
  const targetM = Math.min(95, Math.max(0, Number(simTargetMargin || 0)));
  const recPrice = targetM > 0 ? Math.round(hppNum / (1 - targetM / 100)) : hppNum;
  const sellNum = Number(simSellingPrice || 0);
  const simProfit = sellNum - hppNum;
  const simActualMargin = sellNum > 0 ? (simProfit / sellNum) * 100 : 0;
  const simBelowHpp = sellNum < hppNum;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Menu, Produk & Simulasi Margin</h1>
          <p className="text-xs text-[var(--muted-text)]">
            Kelola daftar makanan, minuman, barang tambahan, beserta pemantauan HPP dan margin
            keuntungan per porsi.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/api/backup?template=products">
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" />
              Template CSV
            </Button>
          </a>
          <label className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--surface)] px-3 h-8 text-xs font-medium hover:bg-[var(--surface-muted)] cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-emerald-600" />
            <span>Impor CSV Produk</span>
            <input type="file" accept=".csv" onChange={handleCsvImport} className="hidden" />
          </label>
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

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Form Tambah / Edit Produk */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>{editId ? "Ubah Data Menu / Produk" : "Tambah Menu / Produk Baru"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveProduct} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium mb-1">Kode SKU</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editId)}
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="MNU-005"
                    className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Jenis Produk</label>
                  <select
                    value={productType}
                    onChange={(e) =>
                      setProductType(e.target.value as "FOOD" | "BEVERAGE" | "ADDON")
                    }
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="FOOD">Makanan</option>
                    <option value="BEVERAGE">Minuman</option>
                    <option value="ADDON">Barang Tambahan / Topping</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Nama Menu / Produk</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Mie Goreng Jawa Spesial"
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium mb-1">Kategori</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  >
                    {categories.map((c) => (
                      <option key={String(c.id)} value={String(c.id)}>
                        {String(c.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Satuan Jual</label>
                  <select
                    value={unitId}
                    onChange={(e) => setUnitId(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  >
                    {units.map((u) => (
                      <option key={String(u.id)} value={String(u.id)}>
                        {String(u.name)} ({String(u.code)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium mb-1">Harga Jual (Rp)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    placeholder="25000"
                    className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status Penjualan</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as "ACTIVE" | "INACTIVE")}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="ACTIVE">Aktif Dijual</option>
                    <option value="INACTIVE">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">URL Foto Produk (Opsional)</label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... atau /icons/icon-192.png"
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
              </div>

              <div className="flex gap-2 pt-1">
                {editId && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditId(null);
                      setSku("");
                      setName("");
                      setSellingPrice("");
                    }}
                  >
                    Batal
                  </Button>
                )}
                <Button type="submit" variant="emerald" size="sm" className="flex-1">
                  <Plus className="h-3.5 w-3.5" />
                  {editId ? "Simpan Perubahan" : "Simpan Produk"}
                </Button>
              </div>
            </form>

            {/* Tambah Kategori Cepat */}
            <form onSubmit={handleCreateCategory} className="mt-5 pt-4 border-t space-y-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-emerald-600" />
                Tambah Kategori Produk Baru
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={catCode}
                  onChange={(e) => setCatCode(e.target.value)}
                  placeholder="Kode (CAT-SNACK)"
                  className="w-28 rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                />
                <input
                  type="text"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Nama Kategori"
                  className="flex-1 rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                />
                <Button type="submit" variant="outline" size="sm">
                  Tambah
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Simulator Harga Jual & Margin Keuntungan */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-emerald-600" />
              <span>Simulator Harga Jual, HPP & Target Margin</span>
              <AccountingTooltip text={ACCOUNTING_TOOLTIPS.hpp} />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">HPP per Porsi (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={simHpp}
                  onChange={(e) => setSimHpp(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Target Margin (%)</label>
                <input
                  type="number"
                  min={0}
                  max={95}
                  value={simTargetMargin}
                  onChange={(e) => setSimTargetMargin(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Rencana Harga Jual (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={simSellingPrice}
                  onChange={(e) => setSimSellingPrice(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            {simBelowHpp && (
              <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/50 dark:border-red-800 p-3 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <strong>PERINGATAN HARGA RUGI:</strong> Harga jual ({formatRupiah(sellNum)}) lebih
                  rendah daripada HPP ({formatRupiah(hppNum)}). Usaha mengalami kerugian langsung{" "}
                  <strong>{formatRupiah(hppNum - sellNum)}</strong> setiap porsi terjual!
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 rounded-xl bg-[var(--surface-muted)] p-4">
              <div>
                <p className="text-[11px] text-[var(--muted-text)]">
                  Rekomendasi Harga ({simTargetMargin}%)
                </p>
                <p className="text-base font-bold font-mono tabular-nums mt-0.5">
                  {formatRupiah(recPrice)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--muted-text)]">Keuntungan Kotor / Porsi</p>
                <p
                  className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                    simProfit >= 0 ? "text-emerald-600" : "text-red-600"
                  }`}
                >
                  {formatRupiah(simProfit)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--muted-text)]">Margin Aktual</p>
                <p
                  className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                    simActualMargin >= 30
                      ? "text-emerald-600"
                      : simActualMargin >= 0
                      ? "text-amber-600"
                      : "text-red-600"
                  }`}
                >
                  {formatPercent(simActualMargin)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabel Daftar Produk */}
      <Card>
        <CardHeader>
          <CardTitle>Daftar Menu & Produk ({products.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-3 font-semibold">Kode</th>
                <th className="px-4 py-3 font-semibold">Nama Menu</th>
                <th className="px-4 py-3 font-semibold">Kategori</th>
                <th className="px-4 py-3 font-semibold text-right">Harga Jual</th>
                <th className="px-4 py-3 font-semibold text-right">HPP Resep</th>
                <th className="px-4 py-3 font-semibold text-right">Laba / Porsi</th>
                <th className="px-4 py-3 font-semibold text-right">Margin</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {products.map((p) => {
                const sell = Number(p.sellingPrice);
                const hpp = Number(p.estimatedHpp);
                const profit = sell - hpp;
                const margin = Number(p.profitMargin);
                const cat = p.category as Record<string, string>;
                const unit = p.unit as Record<string, string>;
                const belowHpp = sell < hpp && hpp > 0;

                return (
                  <tr key={String(p.id)} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-4 py-2.5 font-mono">{String(p.sku)}</td>
                    <td className="px-4 py-2.5 font-semibold">
                      {String(p.name)}
                      <span className="ml-1.5 text-[11px] font-normal text-[var(--muted-text)]">
                        /{unit?.code}
                      </span>
                      {belowHpp && (
                        <span className="ml-2 text-[10px] text-red-600 font-bold">
                          ⚠ Di Bawah HPP!
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">{cat?.name}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatRupiah(sell)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatRupiah(hpp)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                        profit >= 0 ? "text-emerald-600" : "text-red-600"
                      }`}
                    >
                      {formatRupiah(profit)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      <Badge
                        variant={
                          belowHpp ? "negative" : margin >= 35 ? "positive" : "warning"
                        }
                      >
                        {formatPercent(margin, 1)}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={p.status === "ACTIVE" ? "positive" : "neutral"}>
                        {p.status === "ACTIVE" ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditId(String(p.id));
                          setSku(String(p.sku));
                          setName(String(p.name));
                          setCategoryId(String(p.categoryId));
                          setUnitId(String(p.unitId));
                          setProductType(p.productType as "FOOD" | "BEVERAGE" | "ADDON");
                          setSellingPrice(String(Number(p.sellingPrice)));
                          setStatus(p.status as "ACTIVE" | "INACTIVE");
                          setSimHpp(String(hpp));
                          setSimSellingPrice(String(sell));
                        }}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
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
