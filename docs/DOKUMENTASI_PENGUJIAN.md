# Dokumentasi Pengujian & Validasi Akuntansi CulinaLedger

CulinaLedger dilengkapi rangkaian pengujian berlapis (**Unit Test**, **Integration Test PostgreSQL**, dan **End-to-End Browser Test**) untuk menjamin ketepatan perhitungan akuntansi SAK EMKM dan integritas stok persediaan.

---

## Cara Menjalankan Pengujian

```bash
# 1. Menjalankan seluruh Unit Test & Integration Test (Vitest)
npm test

# 2. Menjalankan hanya Unit Test
npm run test:unit

# 3. Menjalankan hanya Integration Test terhadap Database PostgreSQL
npm run test:integration

# 4. Menjalankan End-to-End Test (Playwright - pastikan server berjalan di port 3000)
npm run test:e2e
```

---

## Cakupan 16 Skenario Validasi Wajib

| No | Skenario Validasi | Lokasi Berkas Uji | Hasil Validasi |
| :--- | :--- | :--- | :--- |
| 1 | Pencatatan penjualan tunai | `tests/integration/accounting-and-erp.test.ts` | Kas bertambah, Pendapatan bertambah, Jurnal seimbang |
| 2 | Pencatatan penjualan kredit | `tests/integration/accounting-and-erp.test.ts` | Piutang usaha tercatat, HPP tetap diakui secara akrual |
| 3 | Pembelian bahan baku tunai | `tests/integration/accounting-and-erp.test.ts` | Persediaan bertambah, Kas berkurang, konversi `kg -> g` akurat |
| 4 | Pembelian bahan baku kredit | `tests/integration/accounting-and-erp.test.ts` | Persediaan bertambah dan Utang usaha bertambah seimbang |
| 5 | Pengurangan stok berdasarkan resep | `tests/integration/accounting-and-erp.test.ts` | Penjualan 2 porsi mengalikan konsumsi setiap bahan resep $\times 2$ |
| 6 | Penyesuaian stok (Stok Opname) | `tests/integration/accounting-and-erp.test.ts` | Selisih fisik mengoreksi stok dan memposting Jurnal Penyesuaian |
| 7 | Perhitungan HPP otomatis | `tests/unit/hpp-and-format.test.ts` & Integration | $\text{HPP} = \text{Bahan Baku} + \text{Kemasan} + \text{Alokasi Produksi}$ |
| 8 | Penghitungan Laba Kotor | `tests/integration/accounting-and-erp.test.ts` | $\text{Laba Kotor} = \text{Penjualan Bersih} - \text{HPP}$ (berbeda dari Saldo Kas) |
| 9 | Penghitungan Laba Bersih | `tests/integration/accounting-and-erp.test.ts` | $\text{Laba Bersih} = \text{Laba Kotor} - \text{Beban Operasional} \pm \text{Lainnya}$ |
| 10 | Jurnal otomatis terpisah | `tests/integration/accounting-and-erp.test.ts` | Jurnal Penjualan dan Jurnal HPP tercatat sebagai 2 jurnal terpisah |
| 11 | Neraca Saldo | `tests/integration/accounting-and-erp.test.ts` | Total Saldo Akhir Debit sama persis dengan Total Saldo Akhir Kredit |
| 12 | Laporan Keuangan & Persamaan Neraca | `tests/integration/accounting-and-erp.test.ts` & E2E | $\text{Total Aset} = \text{Total Liabilitas} + \text{Total Ekuitas}$ (Selisih Rp 0) |
| 13 | Pembatalan penjualan (*Void*) | `tests/integration/accounting-and-erp.test.ts` | Jurnal pembalik dibuat & stok bahan baku dikembalikan utuh |
| 14 | Pengembalian barang (*Sales Return*) | `tests/integration/accounting-and-erp.test.ts` | Akun Retur Penjualan didebit, HPP dibalik, stok dikembalikan |
| 15 | Ekspor laporan (PDF / Excel / CSV) | `src/lib/export-client.ts` & Halaman Laporan | Struktur kolom, ringkasan, dan berkas unduhan valid |
| 16 | Backup dan Restore Database | `tests/integration/accounting-and-erp.test.ts` | Ekspor & pemulihan transaksional 28 tabel mengembalikan Neraca identik |
