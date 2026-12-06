import { test, expect } from "@playwright/test";

test.describe("E2E CulinaLedger: Autentikasi, Dashboard, POS, Laporan Keuangan & PWA", () => {
  test("Alur lengkap Pemilik UMKM: Login -> Dashboard -> Transaksi Kasir POS -> Laporan Keuangan", async ({
    page,
    request,
  }) => {
    // 1. Verifikasi Web App Manifest PWA Android & /api/health tersedia
    const manifestRes = await request.get("/manifest.json");
    expect(manifestRes.ok()).toBeTruthy();
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe("CulinaLedger");
    expect(manifest.display).toBe("standalone");

    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBeTruthy();
    const health = await healthRes.json();
    expect(health.status).toBe("OK");
    expect(health.schemaReady).toBe(true);
    expect(health.initialized).toBe(true);

    // 2. Proteksi halaman tanpa login diarahkan ke /login
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);

    // 3. Login sebagai Pemilik Usaha (uji case-insensitive username/email)
    await page.fill("#input-login-id", "Pemilik@CulinaLedger.id");
    await page.fill("#input-login-password", "culina123");
    await page.click("#btn-login-submit");

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.locator("h1")).toContainText("Ringkasan Kondisi Usaha Real-Time");
    await expect(page.getByText("Neraca Seimbang")).toBeVisible();

    // 4. Buka Kasir (POS) dan lakukan transaksi penjualan tunai
    await page.goto("/pos");
    await expect(page.locator("h1")).toContainText("Point of Sale (POS)");

    await page.click("#pos-item-MNU-001"); // Nasi Goreng Spesial Nusantara
    await page.click("#btn-pos-checkout");

    await expect(page.getByText(/berhasil! Stok resep & jurnal otomatis/)).toBeVisible();

    // 5. Buka Laporan Keuangan & verifikasi Neraca (Posisi Keuangan) seimbang
    await page.goto("/reports");
    await expect(page.locator("h1")).toContainText("12 Laporan Keuangan");
    await page.selectOption("#select-report-type", "balance-sheet");
    await expect(page.getByText("SEIMBANG (Selisih Rp 0)")).toBeVisible();

    // 6. Logout dan pastikan akses /dashboard kembali diarahkan ke /login
    await page.click("#btn-sidebar-logout");
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });
});
