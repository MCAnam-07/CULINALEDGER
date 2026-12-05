"use client";

import React, { useEffect, useState } from "react";
import { Plus, BookOpen, XCircle, CheckCircle } from "lucide-react";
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
  EXPENSE_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from "@/lib/constants";
import { formatDateID, formatRupiah, toInputDate } from "@/lib/format";

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Array<Record<string, unknown>>>([]);
  const [cashAccounts, setCashAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [expenseDate, setExpenseDate] = useState(toInputDate());
  const [category, setCategory] = useState("ELECTRICITY");
  const [description, setDescription] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "CREDIT">("CASH");
  const [cashAccountId, setCashAccountId] = useState("");
  const [receiptRef, setReceiptRef] = useState("");

  const [inspectJournal, setInspectJournal] = useState<Record<string, unknown> | null>(null);
  const [voidTarget, setVoidTarget] = useState<{ id: string; num: string } | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadData = async () => {
    const res = await fetch("/api/expenses");
    if (!res.ok) return;
    const data = await res.json();
    setExpenses(data.expenses || []);
    setCashAccounts(data.cashAccounts || []);
    if (data.cashAccounts?.length && !cashAccountId)
      setCashAccountId(String(data.cashAccounts[0].id));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_EXPENSE",
        expenseDate,
        category,
        description,
        vendorName,
        amount,
        paymentMethod,
        cashAccountId,
        receiptRef,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Gagal menyimpan pengeluaran." });
      return;
    }
    setDescription("");
    setVendorName("");
    setAmount("");
    setReceiptRef("");
    setMsg({
      type: "ok",
      text: `Pengeluaran ${data.expense.expenseNumber} berhasil dicatat dan dijurnal otomatis.`,
    });
    await loadData();
  };

  const handlePayAccrued = async (expenseId: string) => {
    const res = await fetch("/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "PAY_EXPENSE",
        expenseId,
        cashAccountId,
      }),
    });
    if (res.ok) {
      setMsg({ type: "ok", text: "Utang beban berhasil dilunasi." });
      await loadData();
    }
  };

  const totalPosted = expenses
    .filter((e) => e.status === "POSTED")
    .reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Manajemen Pengeluaran Operasional</h1>
          <p className="text-xs text-[var(--muted-text)]">
            Catat biaya listrik, air, gaji, sewa, komisi platform pesan-antar, transportasi, dan
            biaya usaha lainnya.
          </p>
        </div>
        <Badge variant="warning" className="text-xs px-3 py-1">
          Total Tercatat: {formatRupiah(totalPosted)}
        </Badge>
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
          <CardTitle>Catat Pengeluaran Usaha Baru</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Tanggal Transaksi</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Kategori Biaya</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Deskripsi Pengeluaran</label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Contoh: Pembayaran tagihan air PDAM bulan berjalan"
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Nominal (Rp)</label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="350000"
                className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Metode Pembayaran</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as "CASH" | "TRANSFER" | "CREDIT")}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                <option value="CASH">Kas Tunai</option>
                <option value="TRANSFER">Transfer Bank</option>
                <option value="CREDIT">Belum Dibayar (Utang Beban)</option>
              </select>
            </div>

            {paymentMethod !== "CREDIT" && (
              <div>
                <label className="block text-xs font-medium mb-1">Akun Kas / Bank</label>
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

            <div>
              <label className="block text-xs font-medium mb-1">No. Bukti / Kwitansi</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={receiptRef}
                  onChange={(e) => setReceiptRef(e.target.value)}
                  placeholder="KW-0012"
                  className="flex-1 rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                />
                <Button type="submit" variant="emerald" size="sm">
                  <Plus className="h-3.5 w-3.5" />
                  Simpan
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Riwayat Pengeluaran Biaya</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-3 font-semibold">No. Bukti</th>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">Kategori</th>
                <th className="px-4 py-3 font-semibold">Deskripsi</th>
                <th className="px-4 py-3 font-semibold">Pembayaran</th>
                <th className="px-4 py-3 font-semibold text-right">Nominal</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {expenses.map((e) => {
                const payStatus = String(e.paymentStatus);
                return (
                  <tr key={String(e.id)} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-4 py-2.5 font-mono font-semibold">
                      {String(e.expenseNumber)}
                    </td>
                    <td className="px-4 py-2.5">{formatDateID(String(e.expenseDate))}</td>
                    <td className="px-4 py-2.5">
                      {EXPENSE_CATEGORY_LABELS[String(e.category)] || String(e.category)}
                    </td>
                    <td className="px-4 py-2.5">{String(e.description)}</td>
                    <td className="px-4 py-2.5">
                      {PAYMENT_METHOD_LABELS[String(e.paymentMethod)]}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">
                      {formatRupiah(String(e.amount))}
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
                        {payStatus === "UNPAID" && e.status === "POSTED" && (
                          <Button
                            variant="emerald"
                            size="sm"
                            onClick={() => handlePayAccrued(String(e.id))}
                          >
                            <CheckCircle className="h-3.5 w-3.5" />
                            Bayar
                          </Button>
                        )}
                        {Boolean(e.journal) && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setInspectJournal(e.journal as Record<string, unknown>)}
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        {e.status === "POSTED" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setVoidTarget({ id: String(e.id), num: String(e.expenseNumber) })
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

      <JournalInspectorModal
        open={Boolean(inspectJournal)}
        onClose={() => setInspectJournal(null)}
        journals={inspectJournal ? [inspectJournal as never] : []}
      />

      <ReasonConfirmModal
        open={Boolean(voidTarget)}
        title={`Batalkan Pengeluaran ${voidTarget?.num || ""}`}
        description="Sistem akan membuat jurnal pembalik atas beban operasional ini."
        onClose={() => setVoidTarget(null)}
        onConfirm={async (reason) => {
          if (!voidTarget) return;
          await fetch("/api/expenses", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "VOID_EXPENSE",
              expenseId: voidTarget.id,
              reason,
            }),
          });
          setVoidTarget(null);
          await loadData();
        }}
      />
    </div>
  );
}
