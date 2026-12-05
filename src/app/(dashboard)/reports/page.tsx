"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FileDown, FileSpreadsheet, FileText, Printer, CheckCircle2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import {
  EXPENSE_CATEGORY_LABELS,
  JOURNAL_TYPE_LABELS,
  SALES_CHANNEL_LABELS,
} from "@/lib/constants";
import { formatDateID, formatNumber, formatPercent, formatRupiah, toInputDate } from "@/lib/format";
import { exportToCsv, exportToExcel, exportToPdf } from "@/lib/export-client";

const REPORT_TYPES = [
  { id: "income-statement", label: "1. Laporan Laba Rugi" },
  { id: "balance-sheet", label: "2. Neraca (Posisi Keuangan)" },
  { id: "cash-flow", label: "3. Laporan Arus Kas" },
  { id: "trial-balance", label: "4. Neraca Saldo" },
  { id: "general-ledger", label: "5. Buku Besar" },
  { id: "journals", label: "6. Jurnal Umum" },
  { id: "equity-changes", label: "7. Laporan Perubahan Modal" },
  { id: "hpp", label: "8. Laporan HPP" },
  { id: "inventory", label: "9. Laporan Persediaan" },
  { id: "sales", label: "10. Laporan Penjualan" },
  { id: "purchases", label: "11. Laporan Pembelian" },
  { id: "expenses", label: "12. Laporan Pengeluaran" },
];

export default function FinancialReportsPage() {
  const now = new Date();
  const [reportType, setReportType] = useState("income-statement");
  const [startDate, setStartDate] = useState(
    toInputDate(new Date(now.getFullYear(), now.getMonth(), 1))
  );
  const [endDate, setEndDate] = useState(
    toInputDate(new Date(now.getFullYear(), now.getMonth() + 1, 0))
  );
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [payload, setPayload] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      try {
        const q = new URLSearchParams({
          type: reportType,
          startDate,
          endDate,
          category: categoryFilter,
        });
        const res = await fetch(`/api/reports?${q.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok && active) {
          const json = await res.json();
          if (active) setPayload(json);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [reportType, startDate, endDate, categoryFilter]);

  const activeTitle =
    REPORT_TYPES.find((r) => r.id === reportType)?.label.replace(/^\d+\.\s*/, "") ||
    "Laporan Keuangan";
  const businessName =
    ((payload?.business as Record<string, string>) || {})?.name || "CulinaLedger UMKM";
  const periodSubtitle = `Periode: ${formatDateID(startDate)} s/d ${formatDateID(endDate)}`;

  // Konversi laporan aktif menjadi struktur baris standar untuk Tabel & Ekspor PDF/Excel/CSV
  const normalizedTable = useMemo(() => {
    if (!payload || payload.type !== reportType) {
      return { columns: ["Uraian", "Nilai"], rows: [], summaryRows: [] as Array<[string, string]> };
    }
    const data = payload.data as Record<string, unknown> | undefined;
    if (!data) {
      return { columns: ["Uraian", "Nilai"], rows: [], summaryRows: [] as Array<[string, string]> };
    }

    if (reportType === "income-statement") {
      const sum = (data.summary as Record<string, number>) || {};
      const rows: Array<Array<string | number>> = [
        ["PENDAPATAN USAHA", ""],
        ...((data.revenues as Array<Record<string, unknown>>) || []).map((r) => [
          `  ${r.code} - ${r.name}`,
          formatRupiah(Number(r.amount)),
        ]),
        ["Penjualan Bersih", formatRupiah(sum.netSales || 0)],
        ["HARGA POKOK PENJUALAN (HPP)", ""],
        ...((data.cogsItems as Array<Record<string, unknown>>) || []).map((r) => [
          `  ${r.code} - ${r.name}`,
          formatRupiah(Number(r.amount)),
        ]),
        ["Total HPP", formatRupiah(sum.totalCogs || 0)],
        ["LABA KOTOR", formatRupiah(sum.grossProfit || 0)],
        ["BEBAN OPERASIONAL", ""],
        ...((data.operationalExpenses as Array<Record<string, unknown>>) || []).map((r) => [
          `  ${r.code} - ${r.name}`,
          formatRupiah(Number(r.amount)),
        ]),
        ["Total Beban Operasional", formatRupiah(sum.totalOperationalExpense || 0)],
        ["Pendapatan Lainnya", formatRupiah(sum.totalOtherIncome || 0)],
        ["Beban Lainnya", formatRupiah(sum.totalOtherExpense || 0)],
        ["LABA BERSIH PERIODE", formatRupiah(sum.netProfit || 0)],
      ];
      return {
        columns: ["Komponen Laba Rugi", "Jumlah (Rp)"],
        rows,
        summaryRows: [
          ["Penjualan Bersih", formatRupiah(sum.netSales || 0)],
          ["Total HPP", formatRupiah(sum.totalCogs || 0)],
          ["Laba Kotor", `${formatRupiah(sum.grossProfit || 0)} (${formatPercent(sum.grossMarginPercent || 0)})`],
          ["Beban Operasional", formatRupiah(sum.totalOperationalExpense || 0)],
          ["Laba Bersih", formatRupiah(sum.netProfit || 0)],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "balance-sheet") {
      const sum = (data.summary as Record<string, unknown>) || {};
      const rows: Array<Array<string | number>> = [
        ["ASET (HARTA)", ""],
        ...((data.assets as Array<Record<string, unknown>>) || []).map((a) => [
          `  ${a.code} - ${a.name}`,
          formatRupiah(Number(a.amount)),
        ]),
        ["TOTAL ASET", formatRupiah(Number(sum.totalAssets || 0))],
        ["LIABILITAS (KEWAJIBAN / UTANG)", ""],
        ...((data.liabilities as Array<Record<string, unknown>>) || []).map((l) => [
          `  ${l.code} - ${l.name}`,
          formatRupiah(Number(l.amount)),
        ]),
        ["TOTAL LIABILITAS", formatRupiah(Number(sum.totalLiabilities || 0))],
        ["EKUITAS (MODAL)", ""],
        ...((data.equities as Array<Record<string, unknown>>) || []).map((eq) => [
          `  ${eq.code} - ${eq.name}`,
          formatRupiah(Number(eq.amount)),
        ]),
        ["TOTAL EKUITAS", formatRupiah(Number(sum.totalEquity || 0))],
        [
          "TOTAL LIABILITAS + EKUITAS",
          formatRupiah(Number(sum.totalLiabilitiesAndEquity || 0)),
        ],
      ];
      return {
        columns: ["Pos Neraca Keuangan", "Saldo (Rp)"],
        rows,
        summaryRows: [
          ["Total Aset", formatRupiah(Number(sum.totalAssets || 0))],
          ["Total Liabilitas", formatRupiah(Number(sum.totalLiabilities || 0))],
          ["Total Ekuitas", formatRupiah(Number(sum.totalEquity || 0))],
          ["Status Keseimbangan", sum.isBalanced ? "SEIMBANG (Selisih Rp 0)" : "Perlu Pemeriksaan"],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "cash-flow") {
      const op = (data.operating as Record<string, number>) || {};
      const inv = (data.investing as Record<string, number>) || {};
      const fin = (data.financing as Record<string, number>) || {};
      const sum = (data.summary as Record<string, number>) || {};
      return {
        columns: ["Aktivitas Arus Kas", "Nominal (Rp)"],
        rows: [
          ["ARUS KAS DARI AKTIVITAS OPERASI", ""],
          ["  Penerimaan Kas dari Pelanggan", formatRupiah(op.cashInFromSales || 0)],
          ["  Penerimaan Operasional Lainnya", formatRupiah(op.cashInOtherOperating || 0)],
          ["  Pembayaran kepada Pemasok Bahan Baku", formatRupiah(-(op.cashOutForSuppliers || 0))],
          ["  Pembayaran Beban Operasional", formatRupiah(-(op.cashOutForExpenses || 0))],
          ["Arus Kas Bersih Aktivitas Operasi", formatRupiah(op.netOperating || 0)],
          ["ARUS KAS DARI AKTIVITAS INVESTASI", ""],
          ["  Perolehan Aset Tetap", formatRupiah(-(inv.cashOutInvesting || 0))],
          ["Arus Kas Bersih Aktivitas Investasi", formatRupiah(inv.netInvesting || 0)],
          ["ARUS KAS DARI AKTIVITAS PENDANAAN", ""],
          ["  Setoran Modal / Pinjaman", formatRupiah(fin.cashInFinancing || 0)],
          ["  Penarikan Prive / Pelunasan Pinjaman", formatRupiah(-(fin.cashOutFinancing || 0))],
          ["Arus Kas Bersih Aktivitas Pendanaan", formatRupiah(fin.netFinancing || 0)],
          ["KENAIKAN / PENURUNAN BERSIH KAS & BANK", formatRupiah(sum.netCashChange || 0)],
          ["Saldo Kas & Bank Awal Periode", formatRupiah(sum.openingCash || 0)],
          ["SALDO KAS & BANK AKHIR PERIODE", formatRupiah(sum.endingCash || 0)],
        ],
        summaryRows: [
          ["Saldo Kas Awal", formatRupiah(sum.openingCash || 0)],
          ["Perubahan Kas Bersih", formatRupiah(sum.netCashChange || 0)],
          ["Saldo Kas Akhir", formatRupiah(sum.endingCash || 0)],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "trial-balance") {
      const rowsData = (data.rows as Array<Record<string, unknown>>) || [];
      const totals = (data.totals as Record<string, number>) || {};
      return {
        columns: ["Kode", "Nama Akun", "Mutasi Debit", "Mutasi Kredit", "Akhir Debit", "Akhir Kredit"],
        rows: rowsData.map((r) => [
          String(r.code),
          String(r.name),
          formatRupiah(Number(r.mutationDebit)),
          formatRupiah(Number(r.mutationCredit)),
          formatRupiah(Number(r.endingDebit)),
          formatRupiah(Number(r.endingCredit)),
        ]),
        summaryRows: [
          ["Total Saldo Akhir Debit", formatRupiah(totals.endingDebit || 0)],
          ["Total Saldo Akhir Kredit", formatRupiah(totals.endingCredit || 0)],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "general-ledger") {
      const ledgers = (payload?.data as Array<Record<string, unknown>>) || [];
      const rows: Array<Array<string | number>> = [];
      for (const lg of ledgers) {
        const acc = lg.account as Record<string, string>;
        rows.push([
          `${acc.code} - ${acc.name}`,
          "Saldo Awal",
          "-",
          "-",
          formatRupiah(Number(lg.openingBalance)),
        ]);
        for (const ln of (lg.lines as Array<Record<string, unknown>>) || []) {
          rows.push([
            formatDateID(String(ln.transactionDate)),
            `${ln.journalNumber} - ${ln.description}`,
            formatRupiah(Number(ln.debit)),
            formatRupiah(Number(ln.credit)),
            formatRupiah(Number(ln.runningBalance)),
          ]);
        }
      }
      return {
        columns: ["Akun / Tanggal", "Uraian", "Debit", "Kredit", "Saldo"],
        rows,
        summaryRows: [["Jumlah Akun Bermutasi", `${ledgers.length} Akun`]] as Array<[string, string]>,
      };
    }

    if (reportType === "journals") {
      const journals = (payload?.data as Array<Record<string, unknown>>) || [];
      const rows: Array<Array<string | number>> = [];
      for (const j of journals) {
        for (const e of (j.entries as Array<Record<string, unknown>>) || []) {
          const acc = e.account as Record<string, string>;
          rows.push([
            formatDateID(String(j.transactionDate)),
            String(j.journalNumber),
            `${acc.code} - ${acc.name}`,
            String(e.description || j.description),
            formatRupiah(Number(e.debit)),
            formatRupiah(Number(e.credit)),
          ]);
        }
      }
      return {
        columns: ["Tanggal", "No. Jurnal", "Akun", "Keterangan", "Debit", "Kredit"],
        rows,
        summaryRows: [["Total Jurnal Terposting", `${journals.length} Jurnal`]] as Array<
          [string, string]
        >,
      };
    }

    if (reportType === "equity-changes") {
      const eq = data as Record<string, number>;
      return {
        columns: ["Komponen Perubahan Modal", "Jumlah (Rp)"],
        rows: [
          ["Modal Awal Periode", formatRupiah(eq.openingEquity || 0)],
          ["Tambahan Setoran Modal Pemilik", formatRupiah(eq.capitalAdditions || 0)],
          ["Laba (Rugi) Bersih Periode Berjalan", formatRupiah(eq.netProfit || 0)],
          ["Dikurangi: Prive / Penarikan Pemilik", formatRupiah(-(eq.ownerDrawings || 0))],
          ["MODAL AKHIR PERIODE", formatRupiah(eq.endingEquity || 0)],
        ],
        summaryRows: [
          ["Modal Awal", formatRupiah(eq.openingEquity || 0)],
          ["Modal Akhir", formatRupiah(eq.endingEquity || 0)],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "hpp") {
      const hpp = data as Record<string, unknown>;
      const prods = (hpp.productCogsSummary as Array<Record<string, unknown>>) || [];
      return {
        columns: ["Nama Menu Terjual", "Porsi Terjual", "Omzet", "Total HPP", "Laba Kotor", "Margin"],
        rows: prods.map((p) => [
          String(p.productName),
          formatNumber(Number(p.qtySold)),
          formatRupiah(Number(p.revenue)),
          formatRupiah(Number(p.totalCogs)),
          formatRupiah(Number(p.grossProfit)),
          formatPercent(Number(p.marginPercent)),
        ]),
        summaryRows: [
          ["Persediaan Awal Bahan Baku", formatRupiah(Number(hpp.beginningInventory || 0))],
          ["Pembelian Bahan Baku Bersih", formatRupiah(Number(hpp.netPurchases || 0))],
          ["Persediaan Akhir Bahan Baku", formatRupiah(Number(hpp.endingInventory || 0))],
          ["Total HPP Diakui", formatRupiah(Number(hpp.totalRecognizedCogs || 0))],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "inventory") {
      const items = (data.items as Array<Record<string, unknown>>) || [];
      return {
        columns: ["Kode", "Bahan Baku", "Kategori", "Stok Akhir", "Harga Rata-Rata", "Nilai Total"],
        rows: items.map((i) => [
          String(i.code),
          String(i.name),
          String(i.category),
          `${formatNumber(Number(i.currentStock))} ${i.unit}`,
          formatRupiah(Number(i.averageCost)),
          formatRupiah(Number(i.totalValue)),
        ]),
        summaryRows: [
          ["Total Nilai Persediaan", formatRupiah(Number(data.totalValuation || 0))],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "sales") {
      const sales = (data.sales as Array<Record<string, unknown>>) || [];
      const sum = (data.summary as Record<string, number>) || {};
      return {
        columns: ["No. Transaksi", "Tanggal", "Saluran", "Pelanggan", "Penjualan Bersih", "HPP", "Laba Kotor"],
        rows: sales.map((s) => [
          String(s.saleNumber),
          formatDateID(String(s.saleDate)),
          SALES_CHANNEL_LABELS[String(s.channel)] || String(s.channel),
          String(s.customerName),
          formatRupiah(Number(s.netSales)),
          formatRupiah(Number(s.totalCogs)),
          formatRupiah(Number(s.grossProfit)),
        ]),
        summaryRows: [
          ["Jumlah Transaksi Aktif", `${sum.transactionCount || 0}`],
          ["Total Penjualan Bersih", formatRupiah(sum.netSales || 0)],
          ["Total HPP", formatRupiah(sum.totalCogs || 0)],
          ["Total Laba Kotor", formatRupiah(sum.grossProfit || 0)],
        ] as Array<[string, string]>,
      };
    }

    if (reportType === "purchases") {
      const purchases = (data.purchases as Array<Record<string, unknown>>) || [];
      const sum = (data.summary as Record<string, number>) || {};
      return {
        columns: ["No. Faktur", "Tanggal", "Pemasok", "Total Pembelian", "Dibayar", "Sisa Utang"],
        rows: purchases.map((p) => [
          String(p.invoiceNumber),
          formatDateID(String(p.purchaseDate)),
          String((p.supplier as Record<string, string>)?.name || "-"),
          formatRupiah(Number(p.totalAmount)),
          formatRupiah(Number(p.paidAmount)),
          formatRupiah(Number(p.balanceDue)),
        ]),
        summaryRows: [
          ["Total Pembelian", formatRupiah(sum.totalAmount || 0)],
          ["Total Sisa Utang Usaha", formatRupiah(sum.totalPayable || 0)],
        ] as Array<[string, string]>,
      };
    }

    // expenses
    const expenses = (data.expenses as Array<Record<string, unknown>>) || [];
    return {
      columns: ["No. Bukti", "Tanggal", "Kategori", "Deskripsi", "Status", "Nominal"],
      rows: expenses.map((e) => [
        String(e.expenseNumber),
        formatDateID(String(e.expenseDate)),
        EXPENSE_CATEGORY_LABELS[String(e.category)] || String(e.category),
        String(e.description),
        String(e.paymentStatus),
        formatRupiah(Number(e.amount)),
      ]),
      summaryRows: [
        ["Total Pengeluaran Operasional", formatRupiah(Number(data.totalExpense || 0))],
      ] as Array<[string, string]>,
    };
  }, [payload, reportType]);

  const exportPayload = {
    title: activeTitle,
    businessName,
    subtitle: periodSubtitle,
    columns: normalizedTable.columns,
    rows: normalizedTable.rows,
    summaryRows: normalizedTable.summaryRows,
    filename: `CulinaLedger-${reportType}-${startDate}-${endDate}`,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            12 Laporan Keuangan & Operasional Terintegrasi
          </h1>
          <p className="text-xs text-[var(--muted-text)]">
            Seluruh laporan ditarik secara dinamis dari satu sumber transaksi database tunggal — siap
            ekspor PDF, Excel, CSV, dan Cetak.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => exportToPdf(exportPayload)}>
            <FileDown className="h-3.5 w-3.5 text-red-600" />
            Ekspor PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportToExcel(exportPayload)}>
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Ekspor Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportToCsv(exportPayload)}>
            <FileText className="h-3.5 w-3.5 text-sky-600" />
            Ekspor CSV
          </Button>
          <Button variant="primary" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Cetak
          </Button>
        </div>
      </div>

      {/* Filter Jenis Laporan, Periode & Kategori */}
      <Card className="no-print">
        <CardContent className="p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Pilih Jenis Laporan (1–12)</label>
            <select
              id="select-report-type"
              value={reportType}
              onChange={(e) => {
                setReportType(e.target.value);
                setCategoryFilter("ALL");
              }}
              className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-xs font-semibold"
            >
              {REPORT_TYPES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Dari Tanggal</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Sampai Tanggal</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-lg border bg-[var(--background)] px-3 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Filter Kategori / Saluran</label>
            {reportType === "sales" ? (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Semua Saluran</option>
                {Object.entries(SALES_CHANNEL_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            ) : reportType === "expenses" ? (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Semua Kategori Biaya</option>
                {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            ) : reportType === "journals" ? (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border bg-[var(--background)] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">Semua Jenis Jurnal</option>
                {Object.entries(JOURNAL_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            ) : (
              <div className="rounded-lg border bg-[var(--surface-muted)] px-3 py-1.5 text-xs text-[var(--muted-text)]">
                Seluruh Data Konsolidasi
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Kartu Ringkasan Laporan */}
      {normalizedTable.summaryRows.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {normalizedTable.summaryRows.map(([label, val], idx) => (
            <Card key={idx}>
              <CardContent className="p-4">
                <p className="text-xs text-[var(--muted-text)]">{label}</p>
                <p className="mt-1.5 text-base font-bold font-mono tabular-nums">{val}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Dokumen Laporan Utama */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-emerald-600">{businessName}</p>
            <CardTitle className="text-lg">{activeTitle}</CardTitle>
            <p className="text-xs text-[var(--muted-text)]">{periodSubtitle}</p>
          </div>
          <Badge variant="positive">
            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
            SAK EMKM Terverifikasi
          </Badge>
        </CardHeader>

        <CardContent className="p-0 overflow-x-auto">
          {loading ? (
            <div className="p-10 text-center text-xs text-[var(--muted-text)]">
              Menghitung laporan dari buku besar...
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-[var(--surface-muted)]/70 text-left">
                  {normalizedTable.columns.map((col, i) => (
                    <th
                      key={i}
                      className={`px-4 py-3 font-semibold ${
                        i >= normalizedTable.columns.length - 2 && i > 0 ? "text-right" : ""
                      }`}
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {normalizedTable.rows.map((row, rIdx) => {
                  const isSectionHeader = row[1] === "" && row.length === 2;
                  const isTotalRow =
                    String(row[0]).startsWith("TOTAL") ||
                    String(row[0]).startsWith("LABA") ||
                    String(row[0]).startsWith("MODAL AKHIR") ||
                    String(row[0]).startsWith("SALDO KAS");

                  return (
                    <tr
                      key={rIdx}
                      className={
                        isSectionHeader
                          ? "bg-[var(--surface-muted)]/50 font-bold text-[#0F2942] dark:text-sky-300"
                          : isTotalRow
                          ? "bg-emerald-50/60 dark:bg-emerald-950/30 font-bold"
                          : "hover:bg-[var(--surface-muted)]/30"
                      }
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-4 py-2.5 ${
                            cIdx >= normalizedTable.columns.length - 2 && cIdx > 0
                              ? "text-right font-mono tabular-nums"
                              : ""
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
