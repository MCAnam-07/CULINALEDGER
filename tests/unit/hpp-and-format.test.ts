import { describe, it, expect } from "vitest";
import { simulateProductPricing } from "@/lib/services/hpp.service";
import { formatRupiah, formatDateID, formatPercent } from "@/lib/format";
import { D, roundMoney } from "@/lib/decimal";

describe("Unit Tests: Rumus HPP, Margin, Simulasi Harga & Format Indonesia", () => {
  it("menghitung simulasi harga jual, laba per porsi, dan margin kotor dengan akurat", () => {
    // HPP = Rp 12.000, Harga Jual = Rp 20.000 -> Laba = Rp 8.000 -> Margin = (8.000 / 20.000) * 100% = 40%
    const res = simulateProductPricing({
      hpp: 12000,
      sellingPrice: 20000,
      targetMarginPercent: 50,
    });
    expect(res.hpp).toBe(12000);
    expect(res.sellingPrice).toBe(20000);
    expect(res.profitPerPortion).toBe(8000);
    expect(res.marginPercent).toBe(40);
    expect(res.recommendedPriceForTargetMargin).toBe(24000);
    expect(res.isBelowHpp).toBe(false);
    expect(res.warningMessage).toBeNull();
  });

  it("menampilkan peringatan tegas apabila Harga Jual lebih rendah daripada HPP", () => {
    const res = simulateProductPricing({
      hpp: 15500,
      sellingPrice: 14000,
    });
    expect(res.isBelowHpp).toBe(true);
    expect(res.profitPerPortion).toBe(-1500);
    expect(res.warningMessage).toContain("PERINGATAN RUGI");
  });

  it("menghindari kesalahan floating point menggunakan Decimal.js", () => {
    const sum = roundMoney(D(0.1).plus(D(0.2)));
    expect(sum.toFixed(2)).toBe("0.30");
  });

  it("memformat mata uang Rupiah, persentase koma, dan tanggal DD-MM-YYYY WITA", () => {
    expect(formatRupiah(1250000)).toBe("Rp 1.250.000");
    expect(formatRupiah(12500.5)).toBe("Rp 12.500,50");
    expect(formatPercent(42.75, 2)).toBe("42,75%");
    expect(formatDateID("2026-12-05T04:00:00Z", "Asia/Makassar")).toBe("05-12-2026");
  });
});
