"use client";

import React, { useState } from "react";
import { formatDateID, formatNumber, formatRupiah } from "@/lib/format";

export interface DailySeriesPoint {
  date: string;
  sales: number;
  expense: number;
  profit: number;
}

/**
 * Grafik Perbandingan Pendapatan & Pengeluaran Harian (SVG Interaktif)
 */
export function RevenueVsExpenseChart({ data }: { data: DailySeriesPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return <p className="text-xs text-slate-500 py-8 text-center">Belum ada data transaksi harian.</p>;
  }

  const maxVal = Math.max(
    100000,
    ...data.map((d) => Math.max(d.sales, d.expense))
  );

  const width = 640;
  const height = 210;
  const padLeft = 12;
  const padRight = 12;
  const padTop = 16;
  const padBottom = 28;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const slotW = chartW / data.length;

  return (
    <div className="relative w-full">
      <div className="flex items-center justify-between text-xs mb-2">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
            Penjualan Bersih
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
            Pengeluaran
          </span>
        </div>
        {hoverIdx !== null && data[hoverIdx] && (
          <div className="text-[11px] font-mono tabular-nums bg-[var(--surface-muted)] px-2.5 py-1 rounded-md">
            {formatDateID(data[hoverIdx].date)} • Omzet:{" "}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {formatRupiah(data[hoverIdx].sales)}
            </strong>{" "}
            | Biaya:{" "}
            <strong className="text-amber-600 dark:text-amber-400">
              {formatRupiah(data[hoverIdx].expense)}
            </strong>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
        aria-label="Grafik perbandingan penjualan dan pengeluaran harian"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
          const y = padTop + chartH * (1 - ratio);
          return (
            <line
              key={idx}
              x1={padLeft}
              x2={width - padRight}
              y1={y}
              y2={y}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
              strokeDasharray="3 3"
            />
          );
        })}

        {data.map((d, i) => {
          const xCenter = padLeft + i * slotW + slotW / 2;
          const barW = Math.max(6, Math.min(14, slotW * 0.34));
          const salesH = (d.sales / maxVal) * chartH;
          const expH = (d.expense / maxVal) * chartH;

          return (
            <g
              key={d.date}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={padLeft + i * slotW}
                y={padTop}
                width={slotW}
                height={chartH}
                fill="transparent"
              />
              <rect
                x={xCenter - barW - 1}
                y={padTop + chartH - salesH}
                width={barW}
                height={Math.max(salesH, d.sales > 0 ? 2 : 0)}
                rx={2.5}
                className="fill-emerald-600 dark:fill-emerald-500 transition-opacity hover:opacity-85"
              />
              <rect
                x={xCenter + 1}
                y={padTop + chartH - expH}
                width={barW}
                height={Math.max(expH, d.expense > 0 ? 2 : 0)}
                rx={2.5}
                className="fill-amber-500 dark:fill-amber-400 transition-opacity hover:opacity-85"
              />
              {(i % 2 === 0 || i === data.length - 1) && (
                <text
                  x={xCenter}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-500 text-[9.5px] font-mono"
                >
                  {d.date.slice(8, 10)}/{d.date.slice(5, 7)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * Grafik Tren Keuntungan Harian (Garis & Titik)
 */
export function ProfitTrendChart({ data }: { data: DailySeriesPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!data || data.length === 0) return null;

  const vals = data.map((d) => d.profit);
  const minVal = Math.min(0, ...vals);
  const maxVal = Math.max(100000, ...vals);
  const span = Math.max(1, maxVal - minVal);

  const width = 560;
  const height = 180;
  const padX = 16;
  const padY = 20;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const getCoord = (val: number, idx: number) => {
    const x = padX + (idx / Math.max(1, data.length - 1)) * chartW;
    const y = padY + chartH - ((val - minVal) / span) * chartH;
    return { x, y };
  };

  const zeroY = padY + chartH - ((0 - minVal) / span) * chartH;
  const points = data.map((d, i) => getCoord(d.profit, i));
  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1.5 h-5">
        <span className="text-[var(--muted-text)]">Tren Laba Harian (14 Hari)</span>
        {hoverIdx !== null && data[hoverIdx] && (
          <span className="font-mono text-[11px] tabular-nums">
            {formatDateID(data[hoverIdx].date)}:{" "}
            <strong
              className={
                data[hoverIdx].profit >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-600 dark:text-red-400"
              }
            >
              {formatRupiah(data[hoverIdx].profit)}
            </strong>
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44">
        <line
          x1={padX}
          x2={width - padX}
          y1={zeroY}
          y2={zeroY}
          stroke="currentColor"
          className="text-slate-300 dark:text-slate-700"
          strokeDasharray="4 3"
        />
        <polyline
          fill="none"
          stroke="#059669"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
        />
        {points.map((p, idx) => (
          <circle
            key={idx}
            cx={p.x}
            cy={p.y}
            r={hoverIdx === idx ? 5 : 3.2}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            className={
              data[idx].profit >= 0
                ? "fill-emerald-600 stroke-white dark:stroke-slate-900 cursor-pointer"
                : "fill-red-600 stroke-white dark:stroke-slate-900 cursor-pointer"
            }
            strokeWidth={1.5}
          />
        ))}
      </svg>
    </div>
  );
}

/**
 * Grafik Batang Horizontal Produk Terlaris & Pergerakan Stok
 */
export function HorizontalRankList({
  items,
}: {
  items: Array<{
    label: string;
    sublabel?: string;
    value: number;
    formattedValue: string;
    status?: "normal" | "warning" | "danger";
  }>;
}) {
  if (!items || items.length === 0) {
    return <p className="text-xs text-slate-500 py-6 text-center">Belum ada data tercatat.</p>;
  }

  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="space-y-3">
      {items.map((item, idx) => {
        const pct = Math.min(100, Math.max(4, (item.value / maxVal) * 100));
        const barColor =
          item.status === "danger"
            ? "bg-red-500"
            : item.status === "warning"
            ? "bg-amber-500"
            : "bg-[#0F2942] dark:bg-emerald-500";

        return (
          <div key={idx} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <div className="truncate font-medium">
                {item.label}
                {item.sublabel && (
                  <span className="ml-1.5 text-[11px] font-normal text-[var(--muted-text)]">
                    ({item.sublabel})
                  </span>
                )}
              </div>
              <span className="font-mono tabular-nums font-semibold shrink-0">
                {item.formattedValue}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${barColor}`}
                style={{ width: `${formatNumber(pct, 0).replace(",", ".")}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
