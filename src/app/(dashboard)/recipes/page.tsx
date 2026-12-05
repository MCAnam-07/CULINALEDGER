"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2, Save, ChefHat, RefreshCw } from "lucide-react";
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
import { formatNumber, formatPercent, formatRupiah } from "@/lib/format";

interface RecipeRowDraft {
  ingredientId: string;
  substituteIngredientId: string;
  useSubstitute: boolean;
  quantity: string;
  unitId: string;
}

export default function RecipesPage() {
  const [recipes, setRecipes] = useState<Array<Record<string, unknown>>>([]);
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [ingredients, setIngredients] = useState<Array<Record<string, unknown>>>([]);
  const [units, setUnits] = useState<Array<Record<string, unknown>>>([]);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [recipeName, setRecipeName] = useState("");
  const [portionYield, setPortionYield] = useState("1");
  const [packagingCost, setPackagingCost] = useState("0");
  const [overheadCost, setOverheadCost] = useState("0");
  const [rows, setRows] = useState<RecipeRowDraft[]>([]);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    const res = await fetch("/api/recipes");
    if (!res.ok) return;
    const data = await res.json();
    setRecipes(data.recipes || []);
    setProducts(data.products || []);
    setIngredients(data.ingredients || []);
    setUnits(data.units || []);

    if (data.products?.length && !selectedProductId) {
      selectProductRecipe(String(data.products[0].id), data.recipes || [], data.products || [], data.ingredients || []);
    }
  };

  const selectProductRecipe = (
    prodId: string,
    allRecipes = recipes,
    allProducts = products,
    allIngs = ingredients
  ) => {
    setSelectedProductId(prodId);
    const found = allRecipes.find((r) => String(r.productId) === prodId);
    const prod = allProducts.find((p) => String(p.id) === prodId);

    if (found) {
      setRecipeName(String(found.name));
      setPortionYield(String(Number(found.portionYield)));
      setPackagingCost(String(Number(found.packagingCost)));
      setOverheadCost(String(Number(found.overheadCost)));
      const items = (found.items as Array<Record<string, unknown>>) || [];
      setRows(
        items.map((it) => ({
          ingredientId: String(it.ingredientId),
          substituteIngredientId: it.substituteIngredientId ? String(it.substituteIngredientId) : "",
          useSubstitute: Boolean(it.useSubstitute),
          quantity: String(Number(it.quantity)),
          unitId: String(it.unitId),
        }))
      );
    } else {
      setRecipeName(`Resep ${prod ? String(prod.name) : "Menu"}`);
      setPortionYield("1");
      setPackagingCost("0");
      setOverheadCost("500");
      if (allIngs.length > 0) {
        const firstIng = allIngs[0];
        setRows([
          {
            ingredientId: String(firstIng.id),
            substituteIngredientId: "",
            useSubstitute: false,
            quantity: "100",
            unitId: String(firstIng.baseUnitId),
          },
        ]);
      } else {
        setRows([]);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const addIngredientRow = () => {
    if (!ingredients.length) return;
    const ing = ingredients[0];
    setRows((prev) => [
      ...prev,
      {
        ingredientId: String(ing.id),
        substituteIngredientId: "",
        useSubstitute: false,
        quantity: "50",
        unitId: String(ing.baseUnitId),
      },
    ]);
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId || rows.length === 0) return;
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProductId,
          name: recipeName,
          portionYield,
          packagingCost,
          overheadCost,
          items: rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal menyimpan resep." });
      } else {
        setFeedback({
          type: "ok",
          text: `Resep berhasil disimpan! HPP otomatis diperbarui menjadi ${formatRupiah(
            data.hppPerPortion
          )} / porsi.`,
        });
        await loadData();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
          <ChefHat className="h-5 w-5 text-emerald-600" />
          <span>Manajemen Resep & Perhitungan HPP Otomatis</span>
          <AccountingTooltip text={ACCOUNTING_TOOLTIPS.hpp} />
        </h1>
        <p className="text-xs text-[var(--muted-text)] mt-0.5">
          Hubungkan setiap menu dengan komposisi bahan baku, bahan pengganti (substitute), kemasan,
          dan alokasi biaya produksi langsung.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Editor Resep */}
      <Card>
        <CardHeader>
          <CardTitle>Pengaturan Komposisi Resep Menu</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveRecipe} className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium mb-1">Pilih Menu / Produk</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => selectProductRecipe(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs font-medium"
                >
                  {products.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {String(p.name)} (Jual: {formatRupiah(String(p.sellingPrice))})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Hasil Porsi Resep</label>
                <input
                  type="number"
                  min={0.1}
                  step="any"
                  value={portionYield}
                  onChange={(e) => setPortionYield(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Biaya Kemasan Non-Stok (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={packagingCost}
                  onChange={(e) => setPackagingCost(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Biaya Produksi Tambahan (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={overheadCost}
                  onChange={(e) => setOverheadCost(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold">Komposisi Bahan Baku & Bahan Pengganti</p>
                <Button type="button" variant="outline" size="sm" onClick={addIngredientRow}>
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Bahan
                </Button>
              </div>

              <div className="space-y-2">
                {rows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid sm:grid-cols-12 gap-2 items-center rounded-lg border p-2.5 bg-[var(--background)]"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-[var(--muted-text)]">
                        Bahan Utama
                      </label>
                      <select
                        value={row.ingredientId}
                        onChange={(e) => {
                          const nextIng = ingredients.find((i) => String(i.id) === e.target.value);
                          const copy = [...rows];
                          copy[idx] = {
                            ...copy[idx],
                            ingredientId: e.target.value,
                            unitId: nextIng ? String(nextIng.baseUnitId) : copy[idx].unitId,
                          };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-2 py-1.5 text-xs"
                      >
                        {ingredients.map((i) => {
                          const u = i.baseUnit as Record<string, string>;
                          return (
                            <option key={String(i.id)} value={String(i.id)}>
                              {String(i.name)} ({formatRupiah(String(i.averageCost))}/{u?.code})
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[var(--muted-text)]">Kuantitas</label>
                      <input
                        type="number"
                        min={0.001}
                        step="any"
                        required
                        value={row.quantity}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...copy[idx], quantity: e.target.value };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-2 py-1.5 text-xs font-mono"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[var(--muted-text)]">Satuan</label>
                      <select
                        value={row.unitId}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...copy[idx], unitId: e.target.value };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-2 py-1.5 text-xs"
                      >
                        {units.map((u) => (
                          <option key={String(u.id)} value={String(u.id)}>
                            {String(u.name)} ({String(u.code)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[10px] text-[var(--muted-text)]">
                        Bahan Pengganti (Opsional)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={row.substituteIngredientId}
                          onChange={(e) => {
                            const copy = [...rows];
                            copy[idx] = {
                              ...copy[idx],
                              substituteIngredientId: e.target.value,
                              useSubstitute: e.target.value ? copy[idx].useSubstitute : false,
                            };
                            setRows(copy);
                          }}
                          className="flex-1 rounded border bg-[var(--surface)] px-2 py-1.5 text-xs"
                        >
                          <option value="">-- Tidak Ada --</option>
                          {ingredients
                            .filter((i) => String(i.id) !== row.ingredientId)
                            .map((i) => (
                              <option key={String(i.id)} value={String(i.id)}>
                                {String(i.name)}
                              </option>
                            ))}
                        </select>
                        {row.substituteIngredientId && (
                          <label
                            title="Aktifkan bahan pengganti"
                            className="inline-flex items-center gap-1 text-[10px] cursor-pointer shrink-0"
                          >
                            <input
                              type="checkbox"
                              checked={row.useSubstitute}
                              onChange={(e) => {
                                const copy = [...rows];
                                copy[idx] = { ...copy[idx], useSubstitute: e.target.checked };
                                setRows(copy);
                              }}
                              className="accent-amber-600"
                            />
                            Pakai
                          </label>
                        )}
                      </div>
                    </div>

                    <div className="sm:col-span-1 flex justify-end pt-3">
                      <button
                        type="button"
                        onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                        className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="emerald" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? "Menghitung HPP..." : "Simpan Resep & Hitung HPP"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Daftar Seluruh Resep & Rincian HPP */}
      <div className="grid md:grid-cols-2 gap-4">
        {recipes.map((r) => {
          const prod = r.product as Record<string, unknown>;
          const items = (r.items as Array<Record<string, unknown>>) || [];
          const sellPrice = Number(prod.sellingPrice);
          const hpp = Number(r.hppPerPortion);
          const margin = sellPrice > 0 ? ((sellPrice - hpp) / sellPrice) * 100 : 0;

          return (
            <Card key={String(r.id)}>
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle>{String(prod.name)}</CardTitle>
                  <p className="text-xs text-[var(--muted-text)] mt-0.5">
                    Harga Jual: <strong>{formatRupiah(sellPrice)}</strong> • Hasil:{" "}
                    {formatNumber(String(r.portionYield))} porsi
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectProductRecipe(String(r.productId))}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sesuaikan
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="divide-y text-xs border rounded-lg overflow-hidden">
                  {items.map((it) => {
                    const ing = (
                      it.useSubstitute && it.substituteIngredient
                        ? it.substituteIngredient
                        : it.ingredient
                    ) as Record<string, unknown>;
                    const unit = it.unit as Record<string, string>;
                    return (
                      <div key={String(it.id)} className="flex justify-between px-3 py-1.5">
                        <span>
                          {String(ing?.name)}
                          {Boolean(it.useSubstitute) && (
                            <Badge variant="warning" className="ml-1.5">
                              Pengganti
                            </Badge>
                          )}
                        </span>
                        <span className="font-mono text-[var(--muted-text)]">
                          {formatNumber(String(it.quantity))} {unit?.code}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-lg bg-[var(--surface-muted)] p-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-[10.5px] text-[var(--muted-text)]">Biaya Bahan</p>
                    <p className="font-mono font-semibold">{formatRupiah(String(r.materialCost))}</p>
                  </div>
                  <div>
                    <p className="text-[10.5px] text-[var(--muted-text)]">Kemasan + Produksi</p>
                    <p className="font-mono font-semibold">
                      {formatRupiah(Number(r.packagingCost) + Number(r.overheadCost))}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10.5px] text-[var(--muted-text)]">HPP / Porsi</p>
                    <p className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(hpp)} ({formatPercent(margin, 0)})
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
