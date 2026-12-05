"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeftRight, CheckSquare, PlusCircle, Landmark, Wallet } from "lucide-react";
import {
  AccountingTooltip,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import { ACCOUNTING_TOOLTIPS } from "@/lib/constants";
import { formatDateID, formatRupiah, toInputDate } from "@/lib/format";

export default function CashAndBankPage() {
  const [cashAccounts, setCashAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [mutations, setMutations] = useState<Array<Record<string, unknown>>>([]);
  const [reconciliations, setReconciliations] = useState<Array<Record<string, unknown>>>([]);
  const [counterAccounts, setCounterAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Form Transfer Antar Rekening
  const [fromAccountId, setFromAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [adminFee, setAdminFee] = useState("0");
  const [transferDesc, setTransferDesc] = useState("");

  // Form Mutasi Kas Masuk / Keluar Non-Operasional (Modal / Prive)
  const [mutDirection, setMutDirection] = useState<"IN" | "OUT">("IN");
  const [mutCashId, setMutCashId] = useState("");
  const [mutCounterId, setMutCounterId] = useState("");
  const [mutAmount, setMutAmount] = useState("");
  const [mutDesc, setMutDesc] = useState("");

  // Form Rekonsiliasi Bank
  const [recCashId, setRecCashId] = useState("");
  const [recDate, setRecDate] = useState(toInputDate());
  const [statementBalance, setStatementBalance] = useState("");
  const [autoAdjust, setAutoAdjust] = useState(true);
  const [recNotes, setRecNotes] = useState("");

  const loadData = async () => {
    const res = await fetch("/api/cash-bank");
    if (!res.ok) return;
    const data = await res.json();
    setCashAccounts(data.cashAccounts || []);
    setMutations(data.mutations || []);
    setReconciliations(data.reconciliations || []);
    setCounterAccounts(data.counterAccounts || []);

    if (data.cashAccounts?.length >= 2 && !fromAccountId) {
      setFromAccountId(String(data.cashAccounts[0].id));
      setToAccountId(String(data.cashAccounts[2]?.id || data.cashAccounts[1].id));
      setMutCashId(String(data.cashAccounts[0].id));
      setRecCashId(String(data.cashAccounts[2]?.id || data.cashAccounts[0].id));
    }
    if (data.counterAccounts?.length && !mutCounterId) {
      const modalAcc = data.counterAccounts.find(
        (a: Record<string, string>) => a.code === "3-1101"
      );
      setMutCounterId(modalAcc ? String(modalAcc.id) : String(data.counterAccounts[0].id));
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/cash-bank", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "TRANSFER",
        fromAccountId,
        toAccountId,
        amount: transferAmount,
        adminFee,
        description: transferDesc || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error || "Gagal memproses transfer." });
    else {
      setMsg({
        type: "ok",
        text: "Transfer antar rekening berhasil dicatat tanpa memengaruhi pendapatan/beban usaha.",
      });
      setTransferAmount("");
      setAdminFee("0");
      setTransferDesc("");
      await loadData();
    }
  };

  const handleManualMutation = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/cash-bank", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "MANUAL_MUTATION",
        direction: mutDirection,
        cashAccountId: mutCashId,
        counterAccountId: mutCounterId,
        amount: mutAmount,
        description: mutDesc,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setMsg({ type: "ok", text: "Mutasi kas/bank berhasil diposting ke Buku Besar." });
      setMutAmount("");
      setMutDesc("");
      await loadData();
    }
  };

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/cash-bank", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "RECONCILE",
        cashAccountId: recCashId,
        statementDate: recDate,
        statementBalance,
        autoAdjust,
        notes: recNotes,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setMsg({
        type: "ok",
        text: "Rekonsiliasi rekening berhasil dicatat.",
      });
      setStatementBalance("");
      setRecNotes("");
      await loadData();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
          <span>Manajemen Kas, Rekening Bank & Rekonsiliasi</span>
          <AccountingTooltip text={ACCOUNTING_TOOLTIPS.rekonsiliasi} />
        </h1>
        <p className="text-xs text-[var(--muted-text)] mt-0.5">
          Pantau saldo akhir tiap rekening kas/bank, transfer antar rekening, setoran modal/prive,
          dan rekonsiliasi mutasi bank.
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

      {/* Kartu Saldo Kas & Bank */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {cashAccounts.map((ca) => {
          const isCash = ca.accountType === "CASH";
          return (
            <Card key={String(ca.id)}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-[var(--muted-text)]">
                  <span className="font-mono">{String(ca.code)}</span>
                  {isCash ? (
                    <Wallet className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Landmark className="h-4 w-4 text-[#0F2942] dark:text-sky-400" />
                  )}
                </div>
                <p className="mt-1 text-sm font-semibold truncate">{String(ca.name)}</p>
                <p className="mt-2 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(String(ca.currentBalance))}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted-text)] truncate">
                  {String(ca.accountNumber || "Kas Fisik Usaha")}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* 3 Modul Aksi Kas & Bank */}
      <div className="grid lg:grid-cols-3 gap-4">
        {/* Transfer Antar Rekening */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-emerald-600" />
              <span>Transfer Antar Rekening</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleTransfer} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Dari Rekening Asal</label>
                <select
                  value={fromAccountId}
                  onChange={(e) => setFromAccountId(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  {cashAccounts.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Ke Rekening Tujuan</label>
                <select
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  {cashAccounts.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium mb-1">Nominal (Rp)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="1000000"
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Biaya Admin (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={adminFee}
                    onChange={(e) => setAdminFee(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>
              <input
                type="text"
                value={transferDesc}
                onChange={(e) => setTransferDesc(e.target.value)}
                placeholder="Keterangan (Setor uang kasir ke bank)"
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
              <Button type="submit" variant="emerald" size="sm" className="w-full">
                Proses Transfer
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Penerimaan / Pengeluaran Kas Manual */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PlusCircle className="h-4 w-4 text-emerald-600" />
              <span>Penerimaan / Pengeluaran Kas Lainnya</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleManualMutation} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMutDirection("IN")}
                  className={`py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    mutDirection === "IN"
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-[var(--background)]"
                  }`}
                >
                  Kas Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setMutDirection("OUT")}
                  className={`py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    mutDirection === "OUT"
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-[var(--background)]"
                  }`}
                >
                  Kas Keluar
                </button>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Rekening Kas / Bank</label>
                <select
                  value={mutCashId}
                  onChange={(e) => setMutCashId(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  {cashAccounts.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Akun Lawan (Modal/Prive/Lain)</label>
                <select
                  value={mutCounterId}
                  onChange={(e) => setMutCounterId(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  {counterAccounts.map((a) => (
                    <option key={String(a.id)} value={String(a.id)}>
                      {String(a.code)} - {String(a.name)}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="number"
                required
                min={1}
                value={mutAmount}
                onChange={(e) => setMutAmount(e.target.value)}
                placeholder="Nominal (Rp)"
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
              />
              <input
                type="text"
                required
                value={mutDesc}
                onChange={(e) => setMutDesc(e.target.value)}
                placeholder="Contoh: Tambahan modal pemilik / Prive"
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
              <Button type="submit" variant="primary" size="sm" className="w-full">
                Posting Mutasi Kas
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Rekonsiliasi Bank */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-emerald-600" />
              <span>Rekonsiliasi Rekening Bank</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleReconcile} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Pilih Rekening</label>
                <select
                  value={recCashId}
                  onChange={(e) => setRecCashId(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  {cashAccounts.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.name)} (Sistem: {formatRupiah(String(c.currentBalance))})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tanggal Rekening Koran</label>
                <input
                  type="date"
                  value={recDate}
                  onChange={(e) => setRecDate(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Saldo Akhir di Rekening Koran (Rp)
                </label>
                <input
                  type="number"
                  required
                  value={statementBalance}
                  onChange={(e) => setStatementBalance(e.target.value)}
                  placeholder="Masukkan saldo mutasi bank"
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAdjust}
                  onChange={(e) => setAutoAdjust(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Buat jurnal koreksi otomatis jika ada selisih bunga/admin</span>
              </label>
              <input
                type="text"
                value={recNotes}
                onChange={(e) => setRecNotes(e.target.value)}
                placeholder="Catatan rekonsiliasi..."
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              />
              <Button type="submit" variant="outline" size="sm" className="w-full">
                Simpan Rekonsiliasi ({reconciliations.length} riwayat)
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Riwayat Mutasi Kas & Bank */}
      <Card>
        <CardHeader>
          <CardTitle>Riwayat Mutasi Kas & Bank</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                <th className="px-4 py-3 font-semibold">Tanggal</th>
                <th className="px-4 py-3 font-semibold">No. Jurnal</th>
                <th className="px-4 py-3 font-semibold">Rekening</th>
                <th className="px-4 py-3 font-semibold">Keterangan</th>
                <th className="px-4 py-3 font-semibold text-right">Masuk (Debit)</th>
                <th className="px-4 py-3 font-semibold text-right">Keluar (Kredit)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {mutations.map((m) => {
                const j = m.journal as Record<string, string>;
                const acc = m.account as Record<string, string>;
                const deb = Number(m.debit);
                const cred = Number(m.credit);
                return (
                  <tr key={String(m.id)} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-4 py-2.5">{formatDateID(j?.transactionDate)}</td>
                    <td className="px-4 py-2.5 font-mono">{j?.journalNumber}</td>
                    <td className="px-4 py-2.5 font-medium">{acc?.name}</td>
                    <td className="px-4 py-2.5">{String(m.description || j?.description)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-600 font-semibold">
                      {deb > 0 ? `+${formatRupiah(deb)}` : "-"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-red-600 font-semibold">
                      {cred > 0 ? `-${formatRupiah(cred)}` : "-"}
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
