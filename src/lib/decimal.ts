import Decimal from "decimal.js";

// Konfigurasi Decimal.js untuk presisi tinggi akuntansi
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export type DecimalInput = Decimal | number | string | { toString(): string } | null | undefined;

export function D(val: DecimalInput): Decimal {
  if (val === null || val === undefined || val === "") {
    return new Decimal(0);
  }
  if (val instanceof Decimal) {
    return val;
  }
  return new Decimal(val.toString());
}

export function roundMoney(val: DecimalInput): Decimal {
  return D(val).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function roundQty(val: DecimalInput): Decimal {
  return D(val).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export function toNumber(val: DecimalInput): number {
  return D(val).toNumber();
}

export function moneyStr(val: DecimalInput): string {
  return roundMoney(val).toFixed(2);
}

export function qtyStr(val: DecimalInput): string {
  return roundQty(val).toFixed(4);
}

export { Decimal };
