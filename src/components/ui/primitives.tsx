"use client";

import React, { useState } from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { HelpCircle, AlertTriangle, X, BookOpen } from "lucide-react";
import { formatDateID, formatRupiah } from "@/lib/format";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-[var(--surface)] text-[var(--foreground)] shadow-xs transition-colors print-card",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("flex flex-col gap-1 border-b px-5 py-4", className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2 className={cn("text-base font-semibold tracking-tight", className)} {...props}>
      {children}
    </h2>
  );
}

export function CardContent({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("p-5", className)} {...props}>
      {children}
    </div>
  );
}

type ButtonVariant = "primary" | "emerald" | "amber" | "outline" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const variantClasses: Record<ButtonVariant, string> = {
    primary:
      "bg-[#0F2942] text-white hover:bg-[#163A5F] dark:bg-sky-700 dark:hover:bg-sky-600 shadow-xs",
    emerald:
      "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 shadow-xs",
    amber:
      "bg-amber-600 text-white hover:bg-amber-700 shadow-xs",
    outline:
      "border bg-[var(--surface)] text-[var(--foreground)] hover:bg-[var(--surface-muted)]",
    ghost:
      "text-[var(--foreground)] hover:bg-[var(--surface-muted)]",
    danger:
      "bg-red-600 text-white hover:bg-red-700 shadow-xs",
  };

  const sizeClasses: Record<ButtonSize, string> = {
    sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
    md: "h-9.5 px-4 text-sm rounded-lg gap-2",
    lg: "h-11 px-5 text-sm rounded-xl gap-2",
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({
  variant = "neutral",
  className,
  children,
}: {
  variant?: "positive" | "negative" | "warning" | "navy" | "neutral";
  className?: string;
  children: React.ReactNode;
}) {
  const styles = {
    positive:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
    negative:
      "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800",
    warning:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
    navy:
      "bg-slate-100 text-[#0F2942] border-slate-300 dark:bg-slate-800 dark:text-sky-300 dark:border-slate-700",
    neutral:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

/**
 * Tooltip Edukasi Istilah Akuntansi untuk pemilik UMKM non-akuntan
 */
export function AccountingTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center align-middle ml-1">
      <button
        type="button"
        aria-label="Penjelasan istilah akuntansi"
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span className="absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-lg border bg-[#0F2942] p-2.5 text-xs font-normal leading-relaxed text-slate-100 shadow-lg">
          {text}
        </span>
      )}
    </span>
  );
}

/**
 * Tampilan kosong (Empty State) informatif dengan panduan langkah selanjutnya
 */
export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed py-12 px-6 text-center">
      {icon && (
        <div className="mb-3 rounded-full bg-[var(--surface-muted)] p-3 text-slate-500">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--muted-text)] leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button variant="emerald" size="sm" className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

/**
 * Modal Konfirmasi Pembatalan / Retur dengan input alasan wajib demi Audit Log
 */
export function ReasonConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Konfirmasi Pembatalan",
  onClose,
  onConfirm,
  loading,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  loading?: boolean;
}) {
  const [reason, setReason] = useState("");

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border bg-[var(--surface)] p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h3 className="text-base font-semibold text-[var(--foreground)]">{title}</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--muted-text)] leading-relaxed">{description}</p>
        <div className="mt-4">
          <label className="block text-xs font-medium mb-1">
            Alasan Pembatalan / Koreksi (Wajib untuk Jejak Audit)
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: Salah input jumlah pesanan meja 04..."
            className="w-full rounded-lg border bg-[var(--background)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Kembali
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={!reason.trim() || loading}
            onClick={() => {
              onConfirm(reason.trim());
              setReason("");
            }}
          >
            {loading ? "Memproses..." : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Modal Pemeriksaan Jurnal Akuntansi (Debit & Kredit) dari suatu Transaksi
 */
export function JournalInspectorModal({
  open,
  onClose,
  journals,
  title = "Rincian Jurnal Otomatis",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  journals: Array<{
    journalNumber: string;
    transactionDate: string;
    description: string;
    totalDebit: string | number;
    totalCredit: string | number;
    entries: Array<{
      id?: string;
      description?: string | null;
      debit: string | number;
      credit: string | number;
      account: { code: string; name: string };
    }>;
  }>;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-xl border bg-[var(--surface)] p-5 shadow-xl">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-600" />
            <h3 className="text-base font-semibold">{title}</h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {journals.map((j, idx) => (
            <div key={idx} className="rounded-lg border overflow-hidden">
              <div className="bg-[var(--surface-muted)] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-semibold">{j.journalNumber}</span>
                  <span className="mx-2 text-slate-400">•</span>
                  <span>{formatDateID(j.transactionDate)}</span>
                </div>
                <Badge variant="positive">Seimbang (Debit = Kredit)</Badge>
              </div>
              <p className="px-3.5 py-2 text-xs text-[var(--muted-text)] border-b">
                {j.description}
              </p>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-[var(--surface-muted)]/50 text-left">
                    <th className="px-3.5 py-2 font-medium">Akun</th>
                    <th className="px-3.5 py-2 font-medium text-right">Debit</th>
                    <th className="px-3.5 py-2 font-medium text-right">Kredit</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {j.entries.map((e, i) => (
                    <tr key={i}>
                      <td className="px-3.5 py-2">
                        <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                          {e.account.code}
                        </span>
                        <span className={Number(e.credit) > 0 ? "pl-3" : "font-medium"}>
                          {e.account.name}
                        </span>
                      </td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums">
                        {Number(e.debit) > 0 ? formatRupiah(e.debit) : "-"}
                      </td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums">
                        {Number(e.credit) > 0 ? formatRupiah(e.credit) : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-[var(--surface-muted)]/60 font-semibold">
                    <td className="px-3.5 py-2">Total</td>
                    <td className="px-3.5 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(j.totalDebit)}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(j.totalCredit)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ))}
        </div>

        <div className="mt-4 flex justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </div>
  );
}
