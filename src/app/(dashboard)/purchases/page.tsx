"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2, BookOpen, CreditCard, XCircle, UserPlus } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  JournalInspectorModal,
  ReasonConfirmModal,
} from "@/components/ui/primitives";
import { formatDateID, formatNumber, formatRupiah, toInputDate } from "@/lib/format";
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";

interface PurchaseRowDraft {
  ingredientId: string;
  quantity: string;
  unitId: string;
  unitPrice: string;
  expiryDate: string;
}

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState<Array<Record<string, unknown>>>([]);
  const [suppliers, setSuppliers] = useState<Array<Record<string, unknown>>>([]);
  const [ingredients, setIngredients] = useState<Array<Record<string, unknown>>>([]);
  const [units, setUnits] = useState<Array<Record<string, unknown>>>([]);
  const [cashAccounts, setCashAccounts] = useState<Array<Record<string, unknown>>>([]);

  const [supplierId, setSupplierId] = useState("");
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(toInputDate());
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "QRIS" | "CREDIT">("CASH");
  const [cashAccountId, setCashAccountId] = useState("");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [additionalCost, setAdditionalCost] = useState("0");
  const [rows, setRows] = useState<PurchaseRowDraft[]>([]);

  // Form Pemasok Cepat
  const [supCode, setSupCode] = useState("");
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");

  // Modal Pelunasan Utang & Void
  const [payModal, setPayModal] = useState<Record<string, unknown> | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [voidTarget, setVoidTarget] = useState<{ id: string; inv: string } | null>(null);
  const [inspectJournal, setInspectJournal] = useState<Record<string, unknown> | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    const res = await fetch("/api/purchases");
    if (!res.ok) return;
    const data = await res.json();
    setPurchases(data.purchases || []);
    setSuppliers(data.suppliers || []);
    setIngredients(data.ingredients || []);
    setUnits(data.units || []);
    setCashAccounts(data.cashAccounts || []);

    if (data.suppliers?.length && !supplierId) setSupplierId(String(data.suppliers[0].id));
    if (data.cashAccounts?.length && !cashAccountId)
      setCashAccountId(String(data.cashAccounts[0].id));
    if (data.ingredients?.length && rows.length === 0) {
      const ing = data.ingredients[0];
      setRows([
        {
          ingredientId: String(ing.id),
          quantity: "5",
          unitId: String(ing.baseUnitId),
          unitPrice: "15000",
          expiryDate: "",
        },
      ]);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const itemsSubtotal = rows.reduce(
    (s, r) => s + Number(r.quantity || 0) * Number(r.unitPrice || 0),
    0
  );
  const totalPurchase = Math.max(
    0,
    itemsSubtotal - Number(discountAmount || 0) + Number(additionalCost || 0)
  );

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    try {
      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_PURCHASE",
          supplierId,
          supplierInvoiceRef,
          purchaseDate,
          discountAmount,
          additionalCost,
          paymentMethod,
          cashAccountId,
          items: rows.map((r) => ({
            ingredientId: r.ingredientId,
            quantity: r.quantity,
            unitId: r.unitId,
            unitPrice: r.unitPrice,
            expiryDate: r.expiryDate || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Gagal menyimpan pembelian." });
      } else {
        setMsg({
          type: "ok",
          text: `Faktur pembelian ${data.purchase.invoiceNumber} berhasil disimpan! Persediaan, HPP Resep & Jurnal telah diperbarui.`,
        });
        setSupplierInvoiceRef("");
        setDiscountAmount("0");
        setAdditionalCost("0");
        await loadData();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supCode.trim() || !supName.trim()) return;
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_SUPPLIER",
        code: supCode,
        name: supName,
        phone: supPhone,
        paymentTermDays: 14,
      }),
    });
    if (res.ok) {
      setSupCode("");
      setSupName("");
      setSupPhone("");
      setMsg({ type: "ok", text: "Pemasok baru berhasil ditambahkan." });
      await loadData();
    }
  };

  const handleSettlePayable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "SETTLE_PAYABLE",
        purchaseId: payModal.id,
        amount: payAmount,
        paymentMethod: "TRANSFER",
        cashAccountId,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Gagal melunasi utang." });
    } else {
      setMsg({ type: "ok", text: "Pembayaran utang pemasok berhasil dicatat dan dijurnal." });
      setPayModal(null);
      await loadData();
    }
  };

  const handleVoidPurchase = async (reason: string) => {
    if (!voidTarget) return;
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "VOID_PURCHASE",
        purchaseId: voidTarget.id,
        reason,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setMsg({ type: "ok", text: `Pembelian ${voidTarget.inv} berhasil dibatalkan.` });
      await loadData();
    }
    setVoidTarget(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Manajemen Pembelian & Utang Pemasok</h1>
        <p className="text-xs text-[var(--muted-text)]">
          Catat pembelian bahan baku secara tunai maupun kredit. Sistem otomatis mengonversi satuan,
          memperbarui stok & batch, serta mencatat jurnal pembelian.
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

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Formulir Transaksi Pembelian Bahan Baku</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSavePurchase} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Pemasok</label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  >
                    {suppliers.map((s) => (
                      <option key={String(s.id)} value={String(s.id)}>
                        {String(s.name)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">No. Nota Pemasok</label>
                  <input
                    type="text"
                    value={supplierInvoiceRef}
                    onChange={(e) => setSupplierInvoiceRef(e.target.value)}
                    placeholder="Contoh: NOTA-8821"
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Tanggal Pembelian</label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              {/* Daftar Item Pembelian */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Rincian Bahan Baku Dibeli</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!ingredients.length) return;
                      const ing = ingredients[0];
                      setRows([
                        ...rows,
                        {
                          ingredientId: String(ing.id),
                          quantity: "1",
                          unitId: String(ing.baseUnitId),
                          unitPrice: "10000",
                          expiryDate: "",
                        },
                      ]);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </Button>
                </div>

                {rows.map((r, idx) => (
                  <div
                    key={idx}
                    className="grid sm:grid-cols-12 gap-2 items-end rounded-lg border p-2.5 bg-[var(--background)]"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-[var(--muted-text)]">Bahan</label>
                      <select
                        value={r.ingredientId}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...copy[idx], ingredientId: e.target.value };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-2 py-1 text-xs"
                      >
                        {ingredients.map((i) => (
                          <option key={String(i.id)} value={String(i.id)}>
                            {String(i.name)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[var(--muted-text)]">Qty</label>
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        value={r.quantity}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...copy[idx], quantity: e.target.value };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-2 py-1 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[var(--muted-text)]">Satuan</label>
                      <select
                        value={r.unitId}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...copy[idx], unitId: e.target.value };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-2 py-1 text-xs"
                      >
                        {units.map((u) => (
                          <option key={String(u.id)} value={String(u.id)}>
                            {String(u.code)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-[var(--muted-text)]">
                        Harga Beli/Satuan
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={r.unitPrice}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...copy[idx], unitPrice: e.target.value };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-2 py-1 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center gap-1">
                      <input
                        type="date"
                        title="Tanggal kedaluwarsa batch"
                        value={r.expiryDate}
                        onChange={(e) => {
                          const copy = [...rows];
                          copy[idx] = { ...copy[idx], expiryDate: e.target.value };
                          setRows(copy);
                        }}
                        className="w-full rounded border bg-[var(--surface)] px-1.5 py-1 text-[11px]"
                      />
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                          className="text-red-500 p-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid sm:grid-cols-4 gap-3 pt-2 border-t">
                <div>
                  <label className="block text-xs font-medium mb-1">Diskon Faktur (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Ongkir / Biaya Lain (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={additionalCost}
                    onChange={(e) => setAdditionalCost(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Metode Pembayaran</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as "CASH" | "TRANSFER" | "QRIS" | "CREDIT")
                    }
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="CASH">Tunai (Lunas)</option>
                    <option value="TRANSFER">Transfer Bank (Lunas)</option>
                    <option value="CREDIT">Kredit / Tempo (Utang Usaha)</option>
                  </select>
                </div>
                {paymentMethod !== "CREDIT" && (
                  <div>
                    <label className="block text-xs font-medium mb-1">Sumber Dana</label>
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
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="text-sm">
                  Total Pembelian:{" "}
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                    {formatRupiah(totalPurchase)}
                  </strong>
                </div>
                <Button type="submit" variant="emerald" disabled={loading}>
                  {loading ? "Menyimpan..." : "Posting Pembelian Bahan"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Form Tambah Pemasok */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-emerald-600" />
              <span>Tambah Data Pemasok</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateSupplier} className="space-y-2.5">
              <input
                type="text"
                required
                value={supCode}
                onChange={(e) => setSupCode(e.target.value)}
                placeholder="Kode Pemasok (SUP-004)"
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs font-mono"
              />
              <input
                type="text"
                required
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Nama Toko / Agen Pemasok"
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                placeholder="No. Telepon / WhatsApp"
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
              />
              <Button type="submit" variant="outline" size="sm" className="w-full">
                Simpan Pemasok
              </Button>
            </form>

            <div className="border-t pt-3 space-y-1.5">
              <p className="text-xs font-semibold">Daftar Pemasok Aktif ({suppliers.length})</p>
              {suppliers.map((s) => (
                <div key={String(s.id)} className="text-xs flex justify-between py-1 border-b last:border-0">
                  <span className="font-medium">{String(s.name)}</span>
                  <span className="text-[var(--muted-text)] font-mono">{String(s.phone || "-")}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Riwayat Pembelian */}
      <Card>
        <CardHeader>
          <CardTitle>Riwayat Faktur Pembelian & Status Utang</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-3 font-semibold">No. Faktur</th>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Pemasok</th>
                <th className="px-4 py-3 font-semibold">Metode</th>
                <th className="px-4 py-3 font-semibold text-right">Total</th>
                <th className="px-4 py-3 font-semibold text-right">Sisa Utang</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {purchases.map((p) => {
                const sup = p.supplier as Record<string, string>;
                const due = Number(p.balanceDue);
                const payStatus = String(p.paymentStatus);
                return (
                  <tr key={String(p.id)} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      {String(p.invoiceNumber)}
                    </td>
                    <td className="px-4 py-2.5">{formatDateID(String(p.purchaseDate))}</td>
                    <td className="px-4 py-2.5">{sup?.name}</td>
                    <td className="px-4 py-2.5">
                      {PAYMENT_METHOD_LABELS[String(p.paymentMethod)]}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">
                      {formatRupiah(String(p.totalAmount))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-red-600">
                      {due > 0 ? formatRupiah(due) : "-"}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={
                          payStatus === "PAID"
                            ? "positive"
                            : payStatus === "VOID"
                            ? "negative"
                            : "warning"
                        }
                      >
                        {PAYMENT_STATUS_LABELS[payStatus] || payStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        {due > 0 && p.status === "POSTED" && (
                          <Button
                            variant="emerald"
                            size="sm"
                            onClick={() => {
                              setPayModal(p);
                              setPayAmount(String(due));
                            }}
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Lunasi
                          </Button>
                        )}
                        {Boolean(p.journal) && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setInspectJournal(p.journal as Record<string, unknown>)}
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {p.status === "POSTED" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setVoidTarget({ id: String(p.id), inv: String(p.invoiceNumber) })
                            }
                          >
                            <XCircle className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Modal Pelunasan Utang */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-[var(--surface)] p-5 space-y-4">
            <h3 className="text-base font-semibold">
              Pelunasan Utang {String(payModal.invoiceNumber)}
            </h3>
            <form onSubmit={handleSettlePayable} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Nominal Pembayaran (Rp)</label>
                <input
                  type="number"
                  required
                  max={Number(payModal.balanceDue)}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm font-mono"
                />
                <p className="text-[11px] text-[var(--muted-text)] mt-1">
                  Sisa tagihan: {formatRupiah(String(payModal.balanceDue))}
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Bayar dari Rekening</label>
                <select
                  value={cashAccountId}
                  onChange={(e) => setCashAccountId(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs"
                >
                  {cashAccounts.map((ca) => (
                    <option key={String(ca.id)} value={String(ca.id)}>
                      {String(ca.name)} ({formatNumber(String(ca.currentBalance))})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setPayModal(null)}>
                  Batal
                </Button>
                <Button type="submit" variant="emerald" size="sm">
                  Simpan Pelunasan
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <JournalInspectorModal
        open={Boolean(inspectJournal)}
        onClose={() => setInspectJournal(null)}
        journals={inspectJournal ? [inspectJournal as never] : []}
      />

      <ReasonConfirmModal
        open={Boolean(voidTarget)}
        title={`Batalkan Pembelian ${voidTarget?.inv || ""}`}
        description="Stok bahan baku dari pembelian ini akan dikurangi kembali dan jurnal pembelian akan dibalik secara seimbang."
        onClose={() => setVoidTarget(null)}
        onConfirm={handleVoidPurchase}
      />
    </div>
  );
}
