"use client";

import React, { useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import {
  Plus,
  Upload,
  Download,
  CreditCard,
  RotateCcw,
  XCircle,
  BookOpen,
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
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  SALES_CHANNEL_LABELS,
} from "@/lib/constants";
import { formatDateTimeID, formatRupiah, toInputDate } from "@/lib/format";

export default function SalesManagementPage() {
  const [sales, setSales] = useState<Array<Record<string, unknown>>>([]);
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [cashAccounts, setCashAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [channelFilter, setChannelFilter] = useState("ALL");

  // Form Penjualan Manual (Katering / Pesanan Online / Kredit)
  const [saleDate, setSaleDate] = useState(toInputDate());
  const [customerName, setCustomerName] = useState("");
  const [channel, setChannel] = useState("GOFOOD");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "QRIS" | "CREDIT">("TRANSFER");
  const [cashAccountId, setCashAccountId] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("2");
  const [discountAmount, setDiscountAmount] = useState("0");

  // Pelunasan Piutang & Void/Return
  const [collectModal, setCollectModal] = useState<Record<string, unknown> | null>(null);
  const [collectAmt, setCollectAmt] = useState("");
  const [cancelTarget, setCancelTarget] = useState<{
    id: string;
    num: string;
    mode: "VOID" | "RETURN";
  } | null>(null);
  const [inspectJournals, setInspectJournals] = useState<Array<Record<string, unknown>> | null>(
    null
  );
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = async () => {
    const res = await fetch("/api/sales");
    if (!res.ok) return;
    const data = await res.json();
    setSales(data.sales || []);
    setProducts(data.products || []);
    setCashAccounts(data.cashAccounts || []);
    if (data.products?.length && !productId) setProductId(String(data.products[0].id));
    if (data.cashAccounts?.length && !cashAccountId)
      setCashAccountId(String(data.cashAccounts[0].id));
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredSales = useMemo(() => {
    if (channelFilter === "ALL") return sales;
    return sales.filter((s) => String(s.channel) === channelFilter);
  }, [sales, channelFilter]);

  const channelRecap = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const s of sales) {
      if (s.status !== "COMPLETED") continue;
      const ch = String(s.channel);
      const cur = map.get(ch) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(s.totalAmount);
      map.set(ch, cur);
    }
    return Array.from(map.entries());
  }, [sales]);

  const handleManualSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_SALE",
        saleDate,
        customerName: customerName || `Pesanan ${SALES_CHANNEL_LABELS[channel]}`,
        orderType: channel === "DINE_IN" ? "DINE_IN" : channel === "TAKE_AWAY" ? "TAKE_AWAY" : "DELIVERY",
        channel,
        discountAmount,
        applyTax: false,
        paymentMethod,
        paidAmount: paymentMethod === "CREDIT" ? 0 : undefined,
        cashAccountId,
        isPos: false,
        items: [{ productId, quantity }],
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error || "Gagal mencatat penjualan." });
    else {
      setMsg({
        type: "ok",
        text: `Penjualan manual ${data.sale.saleNumber} berhasil dicatat beserta pengurangan stok resep & jurnal HPP.`,
      });
      setCustomerName("");
      setDiscountAmount("0");
      await loadData();
    }
  };

  const handleCollectReceivable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectModal) return;
    const res = await fetch("/api/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "COLLECT_RECEIVABLE",
        saleId: collectModal.id,
        amount: collectAmt,
        paymentMethod: "TRANSFER",
        cashAccountId,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setMsg({ type: "ok", text: "Pelunasan piutang penjualan berhasil dicatat." });
      setCollectModal(null);
      await loadData();
    }
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const res = await fetch("/api/sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "IMPORT_SALES_CSV", rows: results.data }),
        });
        const data = await res.json();
        if (!res.ok) setMsg({ type: "err", text: data.error || "Gagal impor CSV penjualan." });
        else {
          setMsg({
            type: "ok",
            text: `${data.importedCount} transaksi penjualan online berhasil diimpor dari CSV.`,
          });
          await loadData();
        }
      },
    });
    e.target.value = "";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            Manajemen Penjualan, Katering & Pesanan Online
          </h1>
          <p className="text-xs text-[var(--muted-text)]">
            Rekap seluruh saluran penjualan (Makan di Tempat, Bungkus, GoFood, GrabFood, ShopeeFood,
            Katering). Untuk pesanan platform pihak ketiga tersedia pencatatan manual & impor CSV.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a href="/api/backup?template=sales">
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" />
              Template CSV Online
            </Button>
          </a>
          <label className="inline-flex items-center gap-1.5 rounded-lg border bg-[var(--surface)] px-3 h-8 text-xs font-medium hover:bg-[var(--surface-muted)] cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-emerald-600" />
            <span>Impor CSV Penjualan</span>
            <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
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

      {/* Rekap Penjualan per Saluran */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {channelRecap.map(([ch, stat]) => (
          <Card key={ch}>
            <CardContent className="p-4">
              <p className="text-xs text-[var(--muted-text)]">
                {SALES_CHANNEL_LABELS[ch] || ch}
              </p>
              <p className="mt-1.5 text-base font-bold font-mono tabular-nums">
                {formatRupiah(stat.total)}
              </p>
              <p className="text-[11px] text-[var(--muted-text)]">{stat.count} pesanan selesai</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Form Input Penjualan Manual / Pesanan Online / Kredit */}
      <Card>
        <CardHeader>
          <CardTitle>Input Cepat Penjualan Manual / Katering / Platform Online</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleManualSale} className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium mb-1">Tanggal</label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Saluran Penjualan</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                {Object.entries(SALES_CHANNEL_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pelanggan / Ket.</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Order #GF-12 / Katering"
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Menu & Jumlah</label>
              <div className="flex gap-1.5">
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="flex-1 rounded-lg border bg-[var(--background)] px-2 py-1.5 text-xs"
                >
                  {products.map((p) => (
                    <option key={String(p.id)} value={String(p.id)}>
                      {String(p.name)}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-16 rounded-lg border bg-[var(--background)] px-2 py-1.5 text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Pembayaran</label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as "CASH" | "TRANSFER" | "QRIS" | "CREDIT")
                }
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                <option value="TRANSFER">Transfer / Settlement</option>
                <option value="QRIS">QRIS</option>
                <option value="CASH">Tunai</option>
                <option value="CREDIT">Kredit (Piutang)</option>
              </select>
            </div>
            <Button type="submit" variant="emerald" size="md">
              <Plus className="h-3.5 w-3.5" />
              Simpan Penjualan
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Tabel Riwayat Penjualan */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Riwayat Seluruh Transaksi Penjualan</CardTitle>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
          >
            <option value="ALL">Semua Saluran</option>
            {Object.entries(SALES_CHANNEL_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-3 font-semibold">No. Transaksi</th>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Saluran</th>
                <th className="px-4 py-3 font-semibold">Pelanggan</th>
                <th className="px-4 py-3 font-semibold text-right">Total</th>
                <th className="px-4 py-3 font-semibold text-right">Sisa Piutang</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredSales.map((s) => {
                const due = Number(s.balanceDue);
                const payStatus = String(s.paymentStatus);
                return (
                  <tr key={String(s.id)} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-4 py-2.5 font-mono font-semibold">{String(s.saleNumber)}</td>
                    <td className="px-4 py-2.5">{formatDateTimeID(String(s.saleDate))}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant="navy">
                        {SALES_CHANNEL_LABELS[String(s.channel)] || String(s.channel)}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      {String(s.customerName)} ({PAYMENT_METHOD_LABELS[String(s.paymentMethod)]})
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">
                      {formatRupiah(String(s.totalAmount))}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                      {due > 0 ? formatRupiah(due) : "-"}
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
                      <div className="inline-flex gap-1">
                        {due > 0 && s.status === "COMPLETED" && (
                          <Button
                            variant="emerald"
                            size="sm"
                            onClick={() => {
                              setCollectModal(s);
                              setCollectAmt(String(due));
                            }}
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            Terima Bayar
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const j = [];
                            if (s.journal) j.push(s.journal as Record<string, unknown>);
                            if (s.cogsJournal) j.push(s.cogsJournal as Record<string, unknown>);
                            setInspectJournals(j);
                          }}
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                        </Button>
                        {s.status === "COMPLETED" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Retur Penjualan"
                              onClick={() =>
                                setCancelTarget({
                                  id: String(s.id),
                                  num: String(s.saleNumber),
                                  mode: "RETURN",
                                })
                              }
                            >
                              <RotateCcw className="h-3.5 w-3.5 text-amber-600" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Batalkan"
                              onClick={() =>
                                setCancelTarget({
                                  id: String(s.id),
                                  num: String(s.saleNumber),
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

      {collectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-[var(--surface)] p-5 space-y-3">
            <h3 className="text-base font-semibold">
              Terima Pelunasan Piutang {String(collectModal.saleNumber)}
            </h3>
            <form onSubmit={handleCollectReceivable} className="space-y-3">
              <input
                type="number"
                required
                max={Number(collectModal.balanceDue)}
                value={collectAmt}
                onChange={(e) => setCollectAmt(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm font-mono"
              />
              <select
                value={cashAccountId}
                onChange={(e) => setCashAccountId(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs"
              >
                {cashAccounts.map((ca) => (
                  <option key={String(ca.id)} value={String(ca.id)}>
                    {String(ca.name)}
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCollectModal(null)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="emerald" size="sm">
                  Simpan Penerimaan
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <JournalInspectorModal
        open={Boolean(inspectJournals)}
        onClose={() => setInspectJournals(null)}
        journals={(inspectJournals as never[]) || []}
      />

      <ReasonConfirmModal
        open={Boolean(cancelTarget)}
        title={`${cancelTarget?.mode === "RETURN" ? "Retur" : "Batalkan"} ${cancelTarget?.num || ""}`}
        description="Stok bahan baku akan dikembalikan ke gudang dan jurnal pendapatan serta HPP akan dikoreksi."
        onClose={() => setCancelTarget(null)}
        onConfirm={async (reason) => {
          if (!cancelTarget) return;
          await fetch("/api/sales", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: cancelTarget.mode === "RETURN" ? "RETURN_SALE" : "VOID_SALE",
              saleId: cancelTarget.id,
              reason,
            }),
          });
          setCancelTarget(null);
          await loadData();
        }}
      />
    </div>
  );
}
