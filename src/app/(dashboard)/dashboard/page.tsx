"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  TrendingUp,
  Wallet,
  Landmark,
  Package,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight,
  ShoppingCart,
  FileBarChart2,
  CheckCircle2,
  RefreshCw,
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
import {
  DailySeriesPoint,
  HorizontalRankList,
  ProfitTrendChart,
  RevenueVsExpenseChart,
} from "@/components/ui/charts";
import { ACCOUNTING_TOOLTIPS } from "@/lib/constants";
import { formatDateID, formatNumber, formatPercent, formatRupiah } from "@/lib/format";

interface DashboardPayload {
  kpis: {
    todaySales: number;
    todayOrderCount: number;
    monthNetSales: number;
    monthTotalExpenses: number;
    monthCogs: number;
    monthGrossProfit: number;
    monthGrossMargin: number;
    monthNetProfit: number;
    cashBalance: number;
    bankBalance: number;
    inventoryValue: number;
    accountsPayable: number;
    accountsReceivable: number;
    isBalanceSheetBalanced: boolean;
  };
  charts: {
    dailySeries: DailySeriesPoint[];
    topProducts: Array<{
      productId: string;
      name: string;
      qty: number;
      revenue: number;
      profit: number;
    }>;
    inventoryLevels: Array<{
      name: string;
      stock: number;
      minStock: number;
      unit: string;
    }>;
  };
  recentMovements: Array<{
    id: string;
    date: string;
    ingredientName: string;
    type: string;
    baseQuantity: number;
    unit: string;
    balanceAfter: number;
  }>;
  notifications: Array<{
    id: string;
    severity: "danger" | "warning" | "info";
    title: string;
    message: string;
    href: string;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-64 rounded-lg bg-[var(--surface-muted)]" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-[var(--surface)] border" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return <p className="text-sm text-red-600">Gagal memuat ringkasan dashboard.</p>;
  }

  const { kpis, charts, notifications, recentMovements } = data;

  return (
    <div className="space-y-6">
      {/* Header & Aksi Cepat */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Ringkasan Kondisi Usaha Real-Time</h1>
          <p className="text-xs text-[var(--muted-text)] mt-0.5 flex items-center gap-2">
            <span>Seluruh angka bersumber langsung dari jurnal akuntansi & mutasi persediaan</span>
            {kpis.isBalanceSheetBalanced && (
              <Badge variant="positive">
                <CheckCircle2 className="h-3 w-3 mr-1" />
                Neraca Seimbang
              </Badge>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchOverview}>
            <RefreshCw className="h-3.5 w-3.5" />
            Segarkan
          </Button>
          <Link href="/pos">
            <Button variant="emerald" size="sm">
              <ShoppingCart className="h-3.5 w-3.5" />
              Buka Kasir (POS)
            </Button>
          </Link>
          <Link href="/reports">
            <Button variant="primary" size="sm">
              <FileBarChart2 className="h-3.5 w-3.5" />
              Laporan Keuangan
            </Button>
          </Link>
        </div>
      </div>

      {/* Panel Notifikasi & Peringatan Dini */}
      {notifications.length > 0 && (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {notifications.map((notif) => (
            <Link
              key={notif.id}
              href={notif.href}
              className={`rounded-xl border p-3.5 transition-transform hover:-translate-y-0.5 ${
                notif.severity === "danger"
                  ? "border-red-200 bg-red-50/80 dark:border-red-900/60 dark:bg-red-950/30"
                  : notif.severity === "warning"
                  ? "border-amber-200 bg-amber-50/80 dark:border-amber-900/60 dark:bg-amber-950/30"
                  : "border-sky-200 bg-sky-50/80 dark:border-sky-900/60 dark:bg-sky-950/30"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className={`h-4 w-4 mt-0.5 shrink-0 ${
                    notif.severity === "danger"
                      ? "text-red-600 dark:text-red-400"
                      : notif.severity === "warning"
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-sky-600 dark:text-sky-400"
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold">{notif.title}</p>
                  <p className="text-[11px] text-[var(--muted-text)] mt-0.5 leading-relaxed">
                    {notif.message}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* 10 Kartu Informasi Keuangan Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center justify-between">
              <span>Penjualan Hari Ini</span>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums">
              {formatRupiah(kpis.todaySales)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">
              {kpis.todayOrderCount} transaksi hari ini
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center justify-between">
              <span>Penjualan Bulan Ini</span>
              <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            </p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums">
              {formatRupiah(kpis.monthNetSales)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">
              HPP: {formatRupiah(kpis.monthCogs)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center justify-between">
              <span>Total Pengeluaran</span>
              <ArrowDownRight className="h-4 w-4 text-amber-600" />
            </p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {formatRupiah(kpis.monthTotalExpenses)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">Beban operasional bulan ini</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center">
              <span>Laba Kotor</span>
              <AccountingTooltip text={ACCOUNTING_TOOLTIPS.labaKotor} />
            </p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatRupiah(kpis.monthGrossProfit)}
            </p>
            <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              Margin Kotor: {formatPercent(kpis.monthGrossMargin)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center">
              <span>Laba Bersih</span>
              <AccountingTooltip text={ACCOUNTING_TOOLTIPS.labaBersih} />
            </p>
            <p
              className={`mt-2 text-lg font-bold font-mono tabular-nums ${
                kpis.monthNetProfit >= 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {formatRupiah(kpis.monthNetProfit)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">Hasil bersih usaha bulan ini</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center justify-between">
              <span>Saldo Kas Tunai</span>
              <Wallet className="h-4 w-4 text-[#0F2942] dark:text-sky-400" />
            </p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums">
              {formatRupiah(kpis.cashBalance)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">Kas kasir & kas kecil</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center justify-between">
              <span>Saldo Bank & QRIS</span>
              <Landmark className="h-4 w-4 text-[#0F2942] dark:text-sky-400" />
            </p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums">
              {formatRupiah(kpis.bankBalance)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">Rekening bank & e-wallet</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)] flex items-center justify-between">
              <span>Nilai Persediaan</span>
              <Package className="h-4 w-4 text-emerald-600" />
            </p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums">
              {formatRupiah(kpis.inventoryValue)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">Stok bahan baku & kemasan</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)]">Utang Usaha</p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
              {formatRupiah(kpis.accountsPayable)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">Kewajiban ke pemasok</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[var(--muted-text)]">Piutang Usaha</p>
            <p className="mt-2 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {formatRupiah(kpis.accountsReceivable)}
            </p>
            <p className="mt-1 text-[11px] text-[var(--muted-text)]">Tagihan pelanggan belum lunas</p>
          </CardContent>
        </Card>
      </div>

      {/* Baris Grafik Utama */}
      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Penjualan Harian vs Pengeluaran (14 Hari Terakhir)</CardTitle>
          </CardHeader>
          <CardContent>
            <RevenueVsExpenseChart data={charts.dailySeries} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tren Keuntungan Harian</CardTitle>
          </CardHeader>
          <CardContent>
            <ProfitTrendChart data={charts.dailySeries} />
          </CardContent>
        </Card>
      </div>

      {/* Produk Paling Laris & Pergerakan Persediaan */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Produk Paling Laris Bulan Ini</CardTitle>
            <Link href="/products" className="text-xs text-emerald-600 hover:underline">
              Lihat Semua Menu
            </Link>
          </CardHeader>
          <CardContent>
            <HorizontalRankList
              items={charts.topProducts.map((p) => ({
                label: p.name,
                sublabel: `${formatNumber(p.qty, 0)} terjual`,
                value: p.revenue,
                formattedValue: formatRupiah(p.revenue),
                status: "normal",
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Pergerakan & Posisi Stok Bahan Baku</CardTitle>
            <Link href="/inventory" className="text-xs text-emerald-600 hover:underline">
              Kartu Persediaan
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <HorizontalRankList
              items={charts.inventoryLevels.slice(0, 5).map((ing) => ({
                label: ing.name,
                sublabel: `Min: ${formatNumber(ing.minStock)} ${ing.unit}`,
                value: ing.stock,
                formattedValue: `${formatNumber(ing.stock)} ${ing.unit}`,
                status:
                  ing.stock <= ing.minStock
                    ? "danger"
                    : ing.stock <= ing.minStock * 1.3
                    ? "warning"
                    : "normal",
              }))}
            />

            {recentMovements.length > 0 && (
              <div className="border-t pt-3">
                <p className="text-xs font-semibold mb-2">Mutasi Stok Terakhir</p>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {recentMovements.slice(0, 5).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between text-xs py-1 border-b border-dashed last:border-b-0"
                    >
                      <span className="truncate">
                        {formatDateID(m.date)} • <strong>{m.ingredientName}</strong>
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          m.baseQuantity >= 0 ? "text-emerald-600" : "text-amber-600"
                        }`}
                      >
                        {m.baseQuantity >= 0 ? "+" : ""}
                        {formatNumber(m.baseQuantity)} {m.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
