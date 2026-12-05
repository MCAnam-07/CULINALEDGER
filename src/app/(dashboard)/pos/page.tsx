"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  Download,
  BookOpen,
  RotateCcw,
  XCircle,
  ShoppingBag,
  Utensils,
  CheckCircle2,
} from "lucide-react";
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
import { formatDateTimeID, formatPercent, formatRupiah } from "@/lib/format";
import { downloadReceiptPdf } from "@/lib/export-client";
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";

interface PosProduct {
  id: string;
  sku: string;
  name: string;
  sellingPrice: string;
  estimatedHpp: string;
  profitMargin: string;
  categoryId: string;
  category: { id: string; name: string };
  unit: { code: string };
}

interface CartItem {
  productId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  notes: string;
}

export default function PosPage() {
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [cashAccounts, setCashAccounts] = useState<
    Array<{ id: string; name: string; accountType: string }>
  >([]);
  const [recentSales, setRecentSales] = useState<Array<Record<string, unknown>>>([]);
  const [business, setBusiness] = useState<Record<string, string> | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<"DINE_IN" | "TAKE_AWAY">("DINE_IN");
  const [customerName, setCustomerName] = useState("");
  const [discountAmount, setDiscountAmount] = useState<string>("0");
  const [applyTax, setApplyTax] = useState(true);
  const [taxRate, setTaxRate] = useState<number>(10);
  const [taxName, setTaxName] = useState<string>("PB1 Restoran");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "QRIS" | "CREDIT">("CASH");
  const [cashAccountId, setCashAccountId] = useState<string>("");
  const [paidAmount, setPaidAmount] = useState<string>("");
  const [orderNotes, setOrderNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [receiptModalSale, setReceiptModalSale] = useState<Record<string, unknown> | null>(null);
  const [inspectJournals, setInspectJournals] = useState<Array<Record<string, unknown>> | null>(
    null
  );
  const [cancelTarget, setCancelTarget] = useState<{
    saleId: string;
    saleNumber: string;
    mode: "VOID" | "RETURN";
  } | null>(null);

  const loadPosData = async () => {
    const res = await fetch("/api/sales");
    if (!res.ok) return;
    const data = await res.json();
    setProducts(data.products || []);
    setCategories(data.categories || []);
    setCashAccounts(data.cashAccounts || []);
    setRecentSales(data.sales || []);
    setBusiness(data.business || null);
    if (data.settings) {
      setApplyTax(data.settings.tax_enabled === "true");
      setTaxRate(Number(data.settings.tax_rate || 0));
      setTaxName(data.settings.tax_name || "PB1 Restoran");
    }
    if (data.cashAccounts?.length && !cashAccountId) {
      setCashAccountId(data.cashAccounts[0].id);
    }
  };

  useEffect(() => {
    loadPosData();
  }, []);

  // Sesuaikan rekening kas/bank default saat metode pembayaran berganti
  useEffect(() => {
    if (!cashAccounts.length) return;
    if (paymentMethod === "CASH") {
      const ca = cashAccounts.find((c) => c.accountType === "CASH");
      if (ca) setCashAccountId(ca.id);
    } else if (paymentMethod === "QRIS") {
      const qr = cashAccounts.find((c) => c.accountType === "EWALLET" || c.accountType === "BANK");
      if (qr) setCashAccountId(qr.id);
    } else if (paymentMethod === "TRANSFER") {
      const bk = cashAccounts.find((c) => c.accountType === "BANK");
      if (bk) setCashAccountId(bk.id);
    }
  }, [paymentMethod, cashAccounts]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat = selectedCategory === "ALL" || p.categoryId === selectedCategory;
      const matchSearch =
        !searchQuery.trim() ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  const addToCart = (prod: PosProduct) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = { ...clone[idx], quantity: clone[idx].quantity + 1 };
        return clone;
      }
      return [
        ...prev,
        {
          productId: prod.id,
          name: prod.name,
          unitPrice: Number(prod.sellingPrice),
          quantity: 1,
          notes: "",
        },
      ];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const subtotal = cart.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const disc = Math.max(0, Number(discountAmount || 0));
  const netSales = Math.max(0, subtotal - disc);
  const taxVal = applyTax ? Math.round((netSales * taxRate) / 100) : 0;
  const grandTotal = netSales + taxVal;
  const effectivePaid =
    paymentMethod === "CREDIT"
      ? Number(paidAmount || 0)
      : paidAmount === ""
      ? grandTotal
      : Number(paidAmount);
  const changeAmount = Math.max(0, effectivePaid - grandTotal);

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_SALE",
          customerName: customerName.trim() || "Pelanggan Umum",
          orderType,
          channel: orderType,
          discountAmount: disc,
          applyTax,
          paymentMethod,
          paidAmount: effectivePaid,
          cashAccountId,
          isPos: true,
          notes: orderNotes,
          items: cart.map((c) => ({
            productId: c.productId,
            quantity: c.quantity,
            unitPrice: c.unitPrice,
            notes: c.notes,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Transaksi gagal disimpan." });
        setSubmitting(false);
        return;
      }

      setCart([]);
      setCustomerName("");
      setDiscountAmount("0");
      setPaidAmount("");
      setOrderNotes("");
      setReceiptModalSale(data.sale);
      setFeedback({
        type: "ok",
        msg: `Transaksi ${data.sale.saleNumber} berhasil! Stok resep & jurnal otomatis telah diposting.`,
      });
      await loadPosData();
    } catch {
      setFeedback({ type: "err", msg: "Terjadi gangguan jaringan." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoidOrReturn = async (reason: string) => {
    if (!cancelTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: cancelTarget.mode === "RETURN" ? "RETURN_SALE" : "VOID_SALE",
          saleId: cancelTarget.saleId,
          reason,
          restoreInventory: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: data.error || "Gagal membatalkan transaksi." });
      } else {
        setFeedback({
          type: "ok",
          msg: `Transaksi ${cancelTarget.saleNumber} berhasil dikoreksi beserta jurnal & stok bahan baku.`,
        });
        await loadPosData();
      }
    } finally {
      setSubmitting(false);
      setCancelTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Sistem Kasir — Point of Sale (POS)</h1>
          <p className="text-xs text-[var(--muted-text)]">
            Pilih menu pesanan. Pengurangan bahan baku resep, perhitungan HPP, dan jurnal akuntansi
            berjalan otomatis.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300"
              : "bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300"
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)} className="font-semibold ml-3 cursor-pointer">
            Tutup
          </button>
        </div>
      )}

      {/* Grid Utama Kasir: Kiri Katalog Menu, Kanan Keranjang & Pembayaran */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Katalog Menu (7 Kolom) */}
        <div className="lg:col-span-7 space-y-3.5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="pos-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama makanan, minuman, atau kode SKU..."
                className="w-full rounded-xl border bg-[var(--surface)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                selectedCategory === "ALL"
                  ? "bg-[#0F2942] text-white dark:bg-emerald-600"
                  : "bg-[var(--surface)] border hover:bg-[var(--surface-muted)]"
              }`}
            >
              Semua Menu ({products.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                  selectedCategory === cat.id
                    ? "bg-[#0F2942] text-white dark:bg-emerald-600"
                    : "bg-[var(--surface)] border hover:bg-[var(--surface-muted)]"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredProducts.map((prod) => {
              const inCart = cart.find((c) => c.productId === prod.id);
              const margin = Number(prod.profitMargin);
              return (
                <button
                  key={prod.id}
                  id={`pos-item-${prod.sku}`}
                  type="button"
                  onClick={() => addToCart(prod)}
                  className={`text-left rounded-xl border p-3.5 transition-all hover:border-emerald-500 hover:shadow-sm cursor-pointer bg-[var(--surface)] relative ${
                    inCart ? "ring-2 ring-emerald-600 border-emerald-600" : ""
                  }`}
                >
                  {inCart && (
                    <span className="absolute top-2.5 right-2.5 h-5 min-w-5 px-1.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center">
                      {inCart.quantity}
                    </span>
                  )}
                  <p className="text-[10.5px] font-mono text-[var(--muted-text)]">{prod.sku}</p>
                  <p className="mt-0.5 text-sm font-semibold leading-snug line-clamp-2">
                    {prod.name}
                  </p>
                  <p className="mt-2.5 text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatRupiah(prod.sellingPrice)}
                  </p>
                  <div className="mt-1 flex items-center justify-between text-[10.5px] text-[var(--muted-text)]">
                    <span>HPP: {formatRupiah(prod.estimatedHpp)}</span>
                    <span className={margin < 0 ? "text-red-600 font-semibold" : ""}>
                      {formatPercent(margin, 0)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Keranjang Belanja & Pembayaran (5 Kolom) */}
        <Card className="lg:col-span-5 sticky top-18">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle>Keranjang Pesanan</CardTitle>
              <div className="flex rounded-lg border p-0.5 bg-[var(--surface-muted)] text-xs">
                <button
                  type="button"
                  onClick={() => setOrderType("DINE_IN")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                    orderType === "DINE_IN" ? "bg-[var(--surface)] shadow-xs" : "text-slate-500"
                  }`}
                >
                  <Utensils className="h-3 w-3" />
                  Makan di Tempat
                </button>
                <button
                  type="button"
                  onClick={() => setOrderType("TAKE_AWAY")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                    orderType === "TAKE_AWAY" ? "bg-[var(--surface)] shadow-xs" : "text-slate-500"
                  }`}
                >
                  <ShoppingBag className="h-3 w-3" />
                  Bungkus
                </button>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nama Pelanggan / Nomor Meja (Opsional)"
              className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
            />

            {/* Daftar Item Keranjang */}
            {cart.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--muted-text)] border border-dashed rounded-lg">
                Klik menu di sebelah kiri untuk menambahkan ke pesanan.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {cart.map((item) => (
                  <div
                    key={item.productId}
                    className="rounded-lg border p-2.5 bg-[var(--background)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{item.name}</span>
                      <span className="text-xs font-mono font-semibold tabular-nums">
                        {formatRupiah(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateQty(item.productId, -1)}
                          className="h-6 w-6 rounded border flex items-center justify-center hover:bg-[var(--surface-muted)] cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-7 text-center text-xs font-mono font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.productId, 1)}
                          className="h-6 w-6 rounded border flex items-center justify-center hover:bg-[var(--surface-muted)] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateQty(item.productId, -item.quantity)}
                        className="text-red-500 hover:text-red-700 p-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Diskon, Pajak, Catatan */}
            <div className="grid grid-cols-2 gap-2.5 pt-1 border-t">
              <div>
                <label className="block text-[11px] text-[var(--muted-text)] mb-1">
                  Diskon Pesanan (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <div className="flex flex-col justify-end">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer py-1.5">
                  <input
                    type="checkbox"
                    checked={applyTax}
                    onChange={(e) => setApplyTax(e.target.checked)}
                    className="rounded accent-emerald-600"
                  />
                  <span>
                    {taxName} ({taxRate}%)
                  </span>
                </label>
              </div>
            </div>

            <input
              type="text"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Catatan pesanan (misal: pedas sedang, tanpa bawang)..."
              className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
            />

            {/* Ringkasan Kalkulasi */}
            <div className="rounded-xl bg-[var(--surface-muted)] p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--muted-text)]">Subtotal</span>
                <span className="font-mono tabular-nums">{formatRupiah(subtotal)}</span>
              </div>
              {disc > 0 && (
                <div className="flex justify-between text-amber-700 dark:text-amber-400">
                  <span>Potongan Diskon</span>
                  <span className="font-mono tabular-nums">-{formatRupiah(disc)}</span>
                </div>
              )}
              {applyTax && taxVal > 0 && (
                <div className="flex justify-between">
                  <span className="text-[var(--muted-text)]">
                    {taxName} ({taxRate}%)
                  </span>
                  <span className="font-mono tabular-nums">{formatRupiah(taxVal)}</span>
                </div>
              )}
              <div className="flex justify-between border-t pt-2 text-sm font-bold">
                <span>Total Tagihan</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(grandTotal)}
                </span>
              </div>
            </div>

            {/* Metode Pembayaran */}
            <div className="space-y-2.5">
              <label className="block text-xs font-medium">Metode Pembayaran</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(["CASH", "QRIS", "TRANSFER", "CREDIT"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`py-2 px-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                      paymentMethod === m
                        ? "bg-[#0F2942] text-white border-[#0F2942] dark:bg-emerald-600 dark:border-emerald-600"
                        : "bg-[var(--background)] hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    {m === "CREDIT" ? "Kredit" : m === "TRANSFER" ? "Transfer" : m === "CASH" ? "Tunai" : "QRIS"}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--muted-text)] mb-1">
                    {paymentMethod === "CREDIT" ? "Uang Muka / DP (Rp)" : "Uang Diterima (Rp)"}
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder={paymentMethod === "CREDIT" ? "0" : String(grandTotal)}
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted-text)] mb-1">
                    Rekening Tujuan
                  </label>
                  <select
                    value={cashAccountId}
                    onChange={(e) => setCashAccountId(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2 py-1.5 text-xs"
                  >
                    {cashAccounts.map((ca) => (
                      <option key={ca.id} value={ca.id}>
                        {ca.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {paymentMethod === "CASH" && grandTotal > 0 && (
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="text-[var(--muted-text)]">Uang Kembalian:</span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {formatRupiah(changeAmount)}
                  </span>
                </div>
              )}
            </div>

            <Button
              id="btn-pos-checkout"
              variant="emerald"
              size="lg"
              disabled={cart.length === 0 || submitting}
              onClick={handleCheckout}
              className="w-full"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? "Memproses Transaksi..." : `Proses Pembayaran (${formatRupiah(grandTotal)})`}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Riwayat Penjualan Kasir Terakhir */}
      <Card>
        <CardHeader>
          <CardTitle>Riwayat Transaksi Kasir Terbaru</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-3 font-semibold">No. Struk</th>
                <th className="px-4 py-3 font-semibold">Waktu (WITA)</th>
                <th className="px-4 py-3 font-semibold">Pelanggan</th>
                <th className="px-4 py-3 font-semibold">Pembayaran</th>
                <th className="px-4 py-3 font-semibold text-right">Total</th>
                <th className="px-4 py-3 font-semibold text-right">HPP</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {recentSales.slice(0, 12).map((s) => {
                const status = String(s.status);
                const payStatus = String(s.paymentStatus);
                return (
                  <tr key={String(s.id)} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-4 py-2.5 font-mono font-semibold">{String(s.saleNumber)}</td>
                    <td className="px-4 py-2.5">{formatDateTimeID(String(s.saleDate))}</td>
                    <td className="px-4 py-2.5">{String(s.customerName || "Umum")}</td>
                    <td className="px-4 py-2.5">
                      {PAYMENT_METHOD_LABELS[String(s.paymentMethod)] || String(s.paymentMethod)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatRupiah(String(s.totalAmount))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--muted-text)]">
                      {formatRupiah(String(s.totalCogs))}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={
                          payStatus === "PAID"
                            ? "positive"
                            : payStatus === "VOID" || payStatus === "REFUNDED"
                            ? "negative"
                            : "warning"
                        }
                      >
                        {PAYMENT_STATUS_LABELS[payStatus] || payStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          title="Cetak / Unduh Struk"
                          onClick={() => setReceiptModalSale(s)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          title="Periksa Jurnal Akuntansi"
                          onClick={() => {
                            const jList = [];
                            if (s.journal) jList.push(s.journal as Record<string, unknown>);
                            if (s.cogsJournal) jList.push(s.cogsJournal as Record<string, unknown>);
                            setInspectJournals(jList);
                          }}
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                        </Button>
                        {status === "COMPLETED" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Retur Barang"
                              onClick={() =>
                                setCancelTarget({
                                  saleId: String(s.id),
                                  saleNumber: String(s.saleNumber),
                                  mode: "RETURN",
                                })
                              }
                            >
                              <RotateCcw className="h-3.5 w-3.5 text-amber-600" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Batalkan Transaksi"
                              onClick={() =>
                                setCancelTarget({
                                  saleId: String(s.id),
                                  saleNumber: String(s.saleNumber),
                                  mode: "VOID",
                                })
                              }
                            >
                              <XCircle className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          </>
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

      {/* Modal Struk Kasir */}
      {receiptModalSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border bg-white text-slate-900 p-5 shadow-2xl">
            <div className="text-center font-mono text-xs border-b border-dashed pb-3">
              <p className="font-bold text-sm">{business?.name || "DAPUR NUSANTARA"}</p>
              <p className="text-[11px] text-slate-600">{business?.address || ""}</p>
              <p className="mt-1 text-[11px]">No: {String(receiptModalSale.saleNumber)}</p>
              <p className="text-[11px]">{formatDateTimeID(String(receiptModalSale.saleDate))}</p>
            </div>

            <div className="py-3 space-y-1.5 font-mono text-xs border-b border-dashed">
              {((receiptModalSale.items as Array<Record<string, unknown>>) || []).map((it, i) => (
                <div key={i} className="flex justify-between gap-2">
                  <span>
                    {Number(it.quantity)}x {String(it.productName)}
                  </span>
                  <span>{formatRupiah(String(it.subtotal))}</span>
                </div>
              ))}
            </div>

            <div className="py-3 space-y-1 font-mono text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatRupiah(String(receiptModalSale.subtotal))}</span>
              </div>
              {Number(receiptModalSale.discountAmount) > 0 && (
                <div className="flex justify-between">
                  <span>Diskon</span>
                  <span>-{formatRupiah(String(receiptModalSale.discountAmount))}</span>
                </div>
              )}
              {Number(receiptModalSale.taxAmount) > 0 && (
                <div className="flex justify-between">
                  <span>Pajak</span>
                  <span>{formatRupiah(String(receiptModalSale.taxAmount))}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1 border-t">
                <span>TOTAL</span>
                <span>{formatRupiah(String(receiptModalSale.totalAmount))}</span>
              </div>
              <div className="flex justify-between">
                <span>Bayar ({String(receiptModalSale.paymentMethod)})</span>
                <span>{formatRupiah(String(receiptModalSale.paidAmount))}</span>
              </div>
              <div className="flex justify-between">
                <span>Kembali</span>
                <span>{formatRupiah(String(receiptModalSale.changeAmount))}</span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 justify-end no-print">
              <Button variant="outline" size="sm" onClick={() => setReceiptModalSale(null)}>
                Tutup
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Cetak
              </Button>
              <Button
                variant="emerald"
                size="sm"
                onClick={() =>
                  downloadReceiptPdf({
                    saleNumber: String(receiptModalSale.saleNumber),
                    saleDate: String(receiptModalSale.saleDate),
                    customerName: String(receiptModalSale.customerName || "Umum"),
                    orderType: String(receiptModalSale.orderType),
                    paymentMethod: String(receiptModalSale.paymentMethod),
                    subtotal: String(receiptModalSale.subtotal),
                    discountAmount: String(receiptModalSale.discountAmount),
                    taxAmount: String(receiptModalSale.taxAmount),
                    totalAmount: String(receiptModalSale.totalAmount),
                    paidAmount: String(receiptModalSale.paidAmount),
                    changeAmount: String(receiptModalSale.changeAmount),
                    items: (receiptModalSale.items as never[]) || [],
                    businessName: business?.name,
                    businessAddress: business?.address,
                    receiptFooter: business?.receiptFooter,
                  })
                }
              >
                <Download className="h-3.5 w-3.5" />
                Unduh PDF
              </Button>
            </div>
          </div>
        </div>
      )}

      <JournalInspectorModal
        open={Boolean(inspectJournals)}
        onClose={() => setInspectJournals(null)}
        journals={(inspectJournals as never[]) || []}
        title="Jurnal Penjualan & Pengakuan HPP Otomatis"
      />

      <ReasonConfirmModal
        open={Boolean(cancelTarget)}
        title={
          cancelTarget?.mode === "RETURN"
            ? `Retur Penjualan ${cancelTarget.saleNumber}`
            : `Batalkan Transaksi ${cancelTarget?.saleNumber || ""}`
        }
        description="Sistem akan membuat Jurnal Pembalik/Retur secara seimbang dan mengembalikan stok bahan baku resep ke gudang tanpa menghapus jejak histori."
        confirmLabel={cancelTarget?.mode === "RETURN" ? "Proses Retur" : "Batalkan Transaksi"}
        loading={submitting}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleVoidOrReturn}
      />
    </div>
  );
}
