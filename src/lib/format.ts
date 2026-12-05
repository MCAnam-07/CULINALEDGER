import { D, DecimalInput } from "./decimal";

export const DEFAULT_TIMEZONE = "Asia/Makassar"; // WITA (UTC+8)

/**
 * Format mata uang Rupiah sesuai standar Indonesia (contoh: Rp 1.250.000 atau Rp 12.500,50)
 */
export function formatRupiah(
  value: DecimalInput,
  options?: { showDecimals?: boolean; withPrefix?: boolean }
): string {
  const num = D(value).toNumber();
  const withPrefix = options?.withPrefix ?? true;
  const hasCents = Math.abs(num - Math.trunc(num)) > 0.001;
  const showDecimals = options?.showDecimals ?? hasCents;

  const formatted = new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(Math.abs(num));

  const prefix = withPrefix ? "Rp " : "";
  if (num < -0.004) {
    return `-${prefix}${formatted}`;
  }
  return `${prefix}${formatted}`;
}

/**
 * Format angka Indonesia (titik ribuan, koma desimal)
 */
export function formatNumber(value: DecimalInput, maxDecimals = 2): string {
  const num = D(value).toNumber();
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(num);
}

/**
 * Format persentase Indonesia (contoh: 45,25%)
 */
export function formatPercent(value: DecimalInput, decimals = 1): string {
  const num = D(value).toNumber();
  return `${new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num)}%`;
}

/**
 * Format tanggal DD-MM-YYYY sesuai zona waktu WITA (Asia/Makassar)
 */
export function formatDateID(
  date: Date | string | null | undefined,
  timezone = DEFAULT_TIMEZONE
): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";

  const parts = new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(d);

  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  return `${day}-${month}-${year}`;
}

/**
 * Format tanggal & waktu DD-MM-YYYY HH:mm WITA
 */
export function formatDateTimeID(
  date: Date | string | null | undefined,
  timezone = DEFAULT_TIMEZONE
): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";

  const datePart = formatDateID(d, timezone);
  const timeParts = new Intl.DateTimeFormat("id-ID", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const hour = timeParts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = timeParts.find((p) => p.type === "minute")?.value ?? "00";
  const tzLabel =
    timezone === "Asia/Makassar"
      ? "WITA"
      : timezone === "Asia/Jakarta"
      ? "WIB"
      : timezone === "Asia/Jayapura"
      ? "WIT"
      : timezone;

  return `${datePart} ${hour}:${minute} ${tzLabel}`;
}

/**
 * Format YYYY-MM-DD untuk input HTML type="date" dalam zona waktu WITA
 */
export function toInputDate(
  date: Date | string = new Date(),
  timezone = DEFAULT_TIMEZONE
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${day}`;
}

/**
 * Generator nomor dokumen berurutan berbasis timestamp + suffix unik
 */
export function generateDocNumber(prefix: string, date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  const ms = String(date.getTime()).slice(-3);
  return `${prefix}-${y}${m}${d}-${ms}${rand}`;
}
