"use client";

import React, { useEffect, useState } from "react";
import {
  BookOpenCheck,
  ListTree,
  Scale,
  Lock,
  Plus,
  Trash2,
  RotateCcw,
  Eye,
} from "lucide-react";
import {
  AccountingTooltip,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ReasonConfirmModal,
} from "@/components/ui/primitives";
import {
  ACCOUNTING_TOOLTIPS,
  ACCOUNT_TYPE_LABELS,
  JOURNAL_TYPE_LABELS,
} from "@/lib/constants";
import { formatDateID, formatRupiah, toInputDate } from "@/lib/format";

interface ManualJournalLine {
  accountId: string;
  description: string;
  debit: string;
  credit: string;
}

export default function AccountingSystemPage() {
  const [tab, setTab] = useState<"JOURNALS" | "COA" | "LEDGER" | "TRIAL_CLOSING">("JOURNALS");
  const [accounts, setAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [journals, setJournals] = useState<Array<Record<string, unknown>>>([]);
  const [trialBalance, setTrialBalance] = useState<Record<string, unknown> | null>(null);
  const [ledgers, setLedgers] = useState<Array<Record<string, unknown>>>([]);

  const now = new Date();
  const firstDay = toInputDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const lastDay = toInputDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  const [startDate, setStartDate] = useState(firstDay);
  const [endDate, setEndDate] = useState(lastDay);
  const [journalTypeFilter, setJournalTypeFilter] = useState("");
  const [ledgerAccountId, setLedgerAccountId] = useState("");

  // Form Jurnal Umum / Penyesuaian + Pratinjau sebelum Posting
  const [jType, setJType] = useState<"GENERAL" | "ADJUSTMENT">("GENERAL");
  const [jDate, setJDate] = useState(toInputDate());
  const [jDesc, setJDesc] = useState("");
  const [jLines, setJLines] = useState<ManualJournalLine[]>([]);
  const [previewMode, setPreviewMode] = useState(false);

  // Form Tambah Akun CoA
  const [accCode, setAccCode] = useState("");
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState("EXPENSE");
  const [accNormal, setAccNormal] = useState<"DEBIT" | "CREDIT">("DEBIT");

  const [reverseTarget, setReverseTarget] = useState<{ id: string; num: string } | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadOverview = async () => {
    const q = new URLSearchParams({ startDate, endDate });
    if (journalTypeFilter) q.set("journalType", journalTypeFilter);
    const res = await fetch(`/api/accounting?${q.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    setAccounts(data.accounts || []);
    setJournals(data.journals || []);
    setTrialBalance(data.trialBalance || null);

    if (data.accounts?.length >= 2 && jLines.length === 0) {
      setJLines([
        { accountId: String(data.accounts[0].id), description: "", debit: "0", credit: "0" },
        { accountId: String(data.accounts[1].id), description: "", debit: "0", credit: "0" },
      ]);
    }
  };

  const loadLedger = async (accId = ledgerAccountId) => {
    const q = new URLSearchParams({ view: "ledger", startDate, endDate });
    if (accId) q.set("accountId", accId);
    const res = await fetch(`/api/accounting?${q.toString()}`);
    if (!res.ok) return;
    const data = await res.json();
    setLedgers(data.ledgers || []);
  };

  useEffect(() => {
    loadOverview();
  }, [startDate, endDate, journalTypeFilter]);

  useEffect(() => {
    if (tab === "LEDGER") loadLedger();
  }, [tab, startDate, endDate, ledgerAccountId]);

  const totalDraftDebit = jLines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalDraftCredit = jLines.reduce((s, l) => s + Number(l.credit || 0), 0);
  const isDraftBalanced =
    totalDraftDebit > 0 && Math.abs(totalDraftDebit - totalDraftCredit) < 0.01;

  const handlePostManualJournal = async () => {
    setMsg(null);
    const res = await fetch("/api/accounting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_JOURNAL",
        journalType: jType,
        transactionDate: jDate,
        description: jDesc,
        lines: jLines,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Gagal memposting jurnal." });
    } else {
      setMsg({
        type: "ok",
        text: `Jurnal ${data.journal.journalNumber} berhasil diposting secara seimbang.`,
      });
      setJDesc("");
      setPreviewMode(false);
      setJLines(jLines.map((l) => ({ ...l, debit: "0", credit: "0", description: "" })));
      await loadOverview();
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/accounting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_ACCOUNT",
        code: accCode,
        name: accName,
        type: accType,
        normalBalance: accNormal,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setAccCode("");
      setAccName("");
      setMsg({ type: "ok", text: "Akun baru berhasil ditambahkan ke Daftar Akun." });
      await loadOverview();
    }
  };

  const handleClosePeriod = async () => {
    setMsg(null);
    const res = await fetch("/api/accounting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CLOSE_PERIOD",
        startDate,
        endDate,
        notes: `Penutupan buku periode ${startDate} s/d ${endDate}`,
      }),
    });
    const data = await res.json();
    if (!res.ok) setMsg({ type: "err", text: data.error });
    else {
      setMsg({
        type: "ok",
        text: `Jurnal Penutup ${data.journal.journalNumber} berhasil diposting ke Saldo Laba Ditahan.`,
      });
      await loadOverview();
    }
  };

  const tbTotals = (trialBalance?.totals as Record<string, unknown>) || {};
  const tbRows = (trialBalance?.rows as Array<Record<string, unknown>>) || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <span>Sistem Akuntansi Berpasangan (Double-Entry)</span>
            <AccountingTooltip text={ACCOUNTING_TOOLTIPS.neracaSaldo} />
          </h1>
          <p className="text-xs text-[var(--muted-text)]">
            Daftar Akun SAK EMKM, Jurnal Umum & Khusus, Buku Besar, Neraca Saldo, dan Jurnal Penutup.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border bg-[var(--surface)] px-2.5 py-1.5"
          />
          <span>s/d</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border bg-[var(--surface)] px-2.5 py-1.5"
          />
        </div>
      </div>

      {/* Sub-Navigasi Modul Akuntansi */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          variant={tab === "JOURNALS" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("JOURNALS")}
        >
          <BookOpenCheck className="h-3.5 w-3.5" />
          Jurnal Umum & Khusus
        </Button>
        <Button
          variant={tab === "COA" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("COA")}
        >
          <ListTree className="h-3.5 w-3.5" />
          Daftar Akun (CoA)
        </Button>
        <Button
          variant={tab === "LEDGER" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("LEDGER")}
        >
          <BookOpenCheck className="h-3.5 w-3.5" />
          Buku Besar
        </Button>
        <Button
          variant={tab === "TRIAL_CLOSING" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("TRIAL_CLOSING")}
        >
          <Scale className="h-3.5 w-3.5" />
          Neraca Saldo & Jurnal Penutup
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

      {tab === "JOURNALS" && (
        <div className="space-y-5">
          {/* Input Jurnal Umum / Penyesuaian Manual dengan Fitur Pratinjau */}
          <Card>
            <CardHeader>
              <CardTitle>Input Jurnal Umum / Jurnal Penyesuaian</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Jenis Jurnal</label>
                  <select
                    value={jType}
                    onChange={(e) => setJType(e.target.value as "GENERAL" | "ADJUSTMENT")}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="GENERAL">Jurnal Umum</option>
                    <option value="ADJUSTMENT">Jurnal Penyesuaian</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={jDate}
                    onChange={(e) => setJDate(e.target.value)}
                    className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Keterangan Transaksi</label>
                  <input
                    type="text"
                    value={jDesc}
                    onChange={(e) => setJDesc(e.target.value)}
                    placeholder="Contoh: Penyesuaian beban sewa dibayar di muka..."
                    className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {jLines.map((l, idx) => (
                  <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-5">
                      <select
                        value={l.accountId}
                        onChange={(e) => {
                          const copy = [...jLines];
                          copy[idx] = { ...copy[idx], accountId: e.target.value };
                          setJLines(copy);
                        }}
                        className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                      >
                        {accounts.map((a) => (
                          <option key={String(a.id)} value={String(a.id)}>
                            {String(a.code)} - {String(a.name)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        min={0}
                        placeholder="Debit (Rp)"
                        value={l.debit}
                        onChange={(e) => {
                          const copy = [...jLines];
                          copy[idx] = {
                            ...copy[idx],
                            debit: e.target.value,
                            credit: Number(e.target.value) > 0 ? "0" : copy[idx].credit,
                          };
                          setJLines(copy);
                        }}
                        className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        min={0}
                        placeholder="Kredit (Rp)"
                        value={l.credit}
                        onChange={(e) => {
                          const copy = [...jLines];
                          copy[idx] = {
                            ...copy[idx],
                            credit: e.target.value,
                            debit: Number(e.target.value) > 0 ? "0" : copy[idx].debit,
                          };
                          setJLines(copy);
                        }}
                        className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      {jLines.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setJLines(jLines.filter((_, i) => i !== idx))}
                          className="text-red-500 p-1 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t text-xs">
                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setJLines([
                        ...jLines,
                        {
                          accountId: String(accounts[0]?.id || ""),
                          description: "",
                          debit: "0",
                          credit: "0",
                        },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </Button>
                  <span className="font-mono">
                    Debit: <strong>{formatRupiah(totalDraftDebit)}</strong> | Kredit:{" "}
                    <strong>{formatRupiah(totalDraftCredit)}</strong>
                  </span>
                  <Badge variant={isDraftBalanced ? "positive" : "warning"}>
                    {isDraftBalanced ? "Seimbang" : "Belum Seimbang"}
                  </Badge>
                </div>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!isDraftBalanced || !jDesc.trim()}
                    onClick={() => setPreviewMode(!previewMode)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Tinjau Jurnal
                  </Button>
                  <Button
                    type="button"
                    variant="emerald"
                    size="sm"
                    disabled={!isDraftBalanced || !jDesc.trim()}
                    onClick={handlePostManualJournal}
                  >
                    Posting Jurnal
                  </Button>
                </div>
              </div>

              {previewMode && isDraftBalanced && (
                <div className="rounded-lg border bg-[var(--surface-muted)] p-3 text-xs space-y-1.5">
                  <p className="font-semibold">Pratinjau Sebelum Diposting:</p>
                  {jLines
                    .filter((l) => Number(l.debit) > 0 || Number(l.credit) > 0)
                    .map((l, i) => {
                      const acc = accounts.find((a) => String(a.id) === l.accountId);
                      return (
                        <div key={i} className="flex justify-between font-mono">
                          <span>
                            {String(acc?.code)} - {String(acc?.name)}
                          </span>
                          <span>
                            {Number(l.debit) > 0
                              ? `D: ${formatRupiah(l.debit)}`
                              : `K: ${formatRupiah(l.credit)}`}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Daftar Jurnal Terposting */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Daftar Jurnal ({journals.length})</CardTitle>
              <select
                value={journalTypeFilter}
                onChange={(e) => setJournalTypeFilter(e.target.value)}
                className="rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
              >
                <option value="">Semua Jenis Jurnal</option>
                {Object.entries(JOURNAL_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </CardHeader>
            <CardContent className="space-y-3">
              {journals.map((j) => {
                const entries = (j.entries as Array<Record<string, unknown>>) || [];
                const isReversed = j.status === "REVERSED";
                return (
                  <div key={String(j.id)} className="rounded-xl border overflow-hidden text-xs">
                    <div className="bg-[var(--surface-muted)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold">{String(j.journalNumber)}</span>
                        <Badge variant="navy">
                          {JOURNAL_TYPE_LABELS[String(j.journalType)] || String(j.journalType)}
                        </Badge>
                        <span>{formatDateID(String(j.transactionDate))}</span>
                        {isReversed && <Badge variant="negative">Telah Dibalik</Badge>}
                      </div>
                      {!isReversed && j.journalType !== "REVERSAL" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setReverseTarget({
                              id: String(j.id),
                              num: String(j.journalNumber),
                            })
                          }
                        >
                          <RotateCcw className="h-3 w-3 text-amber-600" />
                          Jurnal Koreksi / Pembalik
                        </Button>
                      )}
                    </div>
                    <p className="px-4 py-2 border-b text-[var(--muted-text)]">
                      {String(j.description)}
                    </p>
                    <table className="w-full">
                      <tbody className="divide-y">
                        {entries.map((e) => {
                          const acc = e.account as Record<string, string>;
                          return (
                            <tr key={String(e.id)}>
                              <td className="px-4 py-1.5">
                                <span className="font-mono text-slate-500 mr-2">{acc?.code}</span>
                                <span className={Number(e.credit) > 0 ? "pl-4" : "font-medium"}>
                                  {acc?.name}
                                </span>
                              </td>
                              <td className="px-4 py-1.5 text-right font-mono w-36">
                                {Number(e.debit) > 0 ? formatRupiah(String(e.debit)) : "-"}
                              </td>
                              <td className="px-4 py-1.5 text-right font-mono w-36">
                                {Number(e.credit) > 0 ? formatRupiah(String(e.credit)) : "-"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "COA" && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Tambah Akun Baru</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateAccount} className="space-y-3">
                <input
                  type="text"
                  required
                  value={accCode}
                  onChange={(e) => setAccCode(e.target.value)}
                  placeholder="Kode Akun (contoh: 6-1115)"
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs font-mono"
                />
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Nama Akun (contoh: Beban Promosi Media Sosial)"
                  className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
                />
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value)}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={accNormal}
                  onChange={(e) => setAccNormal(e.target.value as "DEBIT" | "CREDIT")}
                  className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
                >
                  <option value="DEBIT">Saldo Normal: DEBIT</option>
                  <option value="CREDIT">Saldo Normal: KREDIT</option>
                </select>
                <Button type="submit" variant="emerald" size="sm" className="w-full">
                  Simpan Akun
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Daftar Akun Standar UMKM (Chart of Accounts)</CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                    <th className="px-4 py-2.5">Kode</th>
                    <th className="px-4 py-2.5">Nama Akun</th>
                    <th className="px-4 py-2.5">Kelompok</th>
                    <th className="px-4 py-2.5">Saldo Normal</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {accounts.map((a) => (
                    <tr key={String(a.id)}>
                      <td className="px-4 py-2 font-mono font-semibold">{String(a.code)}</td>
                      <td className="px-4 py-2">{String(a.name)}</td>
                      <td className="px-4 py-2">
                        {ACCOUNT_TYPE_LABELS[String(a.type)] || String(a.type)}
                      </td>
                      <td className="px-4 py-2">
                        <Badge variant={a.normalBalance === "DEBIT" ? "navy" : "positive"}>
                          {String(a.normalBalance)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "LEDGER" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[var(--muted-text)]">
              Menampilkan mutasi Buku Besar dan saldo berjalan setiap akun.
            </p>
            <select
              value={ledgerAccountId}
              onChange={(e) => setLedgerAccountId(e.target.value)}
              className="rounded-lg border bg-[var(--surface)] px-3 py-1.5 text-xs"
            >
              <option value="">Semua Akun Aktif Bermutasi</option>
              {accounts.map((a) => (
                <option key={String(a.id)} value={String(a.id)}>
                  {String(a.code)} - {String(a.name)}
                </option>
              ))}
            </select>
          </div>

          {ledgers.map((lg) => {
            const acc = lg.account as Record<string, string>;
            const lines = (lg.lines as Array<Record<string, unknown>>) || [];
            return (
              <Card key={acc.id}>
                <CardHeader className="py-3 flex flex-row items-center justify-between">
                  <CardTitle className="text-sm">
                    <span className="font-mono mr-2">{acc.code}</span>
                    {acc.name}
                  </CardTitle>
                  <span className="text-xs font-mono">
                    Saldo Akhir: <strong>{formatRupiah(Number(lg.endingBalance))}</strong>
                  </span>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-[var(--surface-muted)]/50 text-left">
                        <th className="px-4 py-2">Tanggal</th>
                        <th className="px-4 py-2">No. Jurnal</th>
                        <th className="px-4 py-2">Uraian</th>
                        <th className="px-4 py-2 text-right">Debit</th>
                        <th className="px-4 py-2 text-right">Kredit</th>
                        <th className="px-4 py-2 text-right">Saldo Berjalan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      <tr className="bg-[var(--surface-muted)]/20 italic">
                        <td className="px-4 py-1.5" colSpan={5}>
                          Saldo Awal Periode
                        </td>
                        <td className="px-4 py-1.5 text-right font-mono">
                          {formatRupiah(Number(lg.openingBalance))}
                        </td>
                      </tr>
                      {lines.map((ln) => (
                        <tr key={String(ln.entryId)}>
                          <td className="px-4 py-1.5">{formatDateID(String(ln.transactionDate))}</td>
                          <td className="px-4 py-1.5 font-mono">{String(ln.journalNumber)}</td>
                          <td className="px-4 py-1.5">{String(ln.description)}</td>
                          <td className="px-4 py-1.5 text-right font-mono">
                            {Number(ln.debit) > 0 ? formatRupiah(Number(ln.debit)) : "-"}
                          </td>
                          <td className="px-4 py-1.5 text-right font-mono">
                            {Number(ln.credit) > 0 ? formatRupiah(Number(ln.credit)) : "-"}
                          </td>
                          <td className="px-4 py-1.5 text-right font-mono font-semibold">
                            {formatRupiah(Number(ln.runningBalance))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {tab === "TRIAL_CLOSING" && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CardTitle>Neraca Saldo (Trial Balance)</CardTitle>
                <Badge variant={tbTotals.isBalanced ? "positive" : "negative"}>
                  {tbTotals.isBalanced ? "Total Debit = Total Kredit" : "Tidak Seimbang"}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <AccountingTooltip text={ACCOUNTING_TOOLTIPS.jurnalPenutup} />
                <Button variant="amber" size="sm" onClick={handleClosePeriod}>
                  <Lock className="h-3.5 w-3.5" />
                  Posting Jurnal Penutup Akhir Periode
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-[var(--surface-muted)]/60 text-left">
                    <th className="px-4 py-3">Kode</th>
                    <th className="px-4 py-3">Nama Akun</th>
                    <th className="px-4 py-3 text-right">Mutasi Debit</th>
                    <th className="px-4 py-3 text-right">Mutasi Kredit</th>
                    <th className="px-4 py-3 text-right">Saldo Akhir Debit</th>
                    <th className="px-4 py-3 text-right">Saldo Akhir Kredit</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tbRows
                    .filter(
                      (r) =>
                        Number(r.mutationDebit) > 0 ||
                        Number(r.mutationCredit) > 0 ||
                        Number(r.endingDebit) > 0 ||
                        Number(r.endingCredit) > 0
                    )
                    .map((r) => (
                      <tr key={String(r.accountId)}>
                        <td className="px-4 py-2 font-mono">{String(r.code)}</td>
                        <td className="px-4 py-2 font-medium">{String(r.name)}</td>
                        <td className="px-4 py-2 text-right font-mono">
                          {formatRupiah(Number(r.mutationDebit))}
                        </td>
                        <td className="px-4 py-2 text-right font-mono">
                          {formatRupiah(Number(r.mutationCredit))}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-semibold">
                          {Number(r.endingDebit) > 0 ? formatRupiah(Number(r.endingDebit)) : "-"}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-semibold">
                          {Number(r.endingCredit) > 0 ? formatRupiah(Number(r.endingCredit)) : "-"}
                        </td>
                      </tr>
                    ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 bg-[var(--surface-muted)] font-bold">
                    <td className="px-4 py-3" colSpan={2}>
                      TOTAL KESEIMBANGAN NERACA SALDO
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {formatRupiah(Number(tbTotals.mutationDebit || 0))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {formatRupiah(Number(tbTotals.mutationCredit || 0))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(Number(tbTotals.endingDebit || 0))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(Number(tbTotals.endingCredit || 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      <ReasonConfirmModal
        open={Boolean(reverseTarget)}
        title={`Buat Jurnal Pembalik atas ${reverseTarget?.num || ""}`}
        description="Jurnal yang sudah diposting tidak boleh dihapus langsung. Sistem akan membuat Jurnal Pembalik resmi dengan jejak audit."
        confirmLabel="Posting Jurnal Pembalik"
        onClose={() => setReverseTarget(null)}
        onConfirm={async (reason) => {
          if (!reverseTarget) return;
          const res = await fetch("/api/accounting", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "REVERSE_JOURNAL",
              journalId: reverseTarget.id,
              reason,
            }),
          });
          const data = await res.json();
          if (!res.ok) setMsg({ type: "err", text: data.error });
          else {
            setMsg({
              type: "ok",
              text: `Jurnal pembalik ${data.journal.journalNumber} berhasil diposting.`,
            });
            await loadOverview();
          }
          setReverseTarget(null);
        }}
      />
    </div>
  );
}
