# CulinaLedger

**Sistem Akuntansi Keuangan & Manajemen Usaha Kuliner Terintegrasi (UMKM Indonesia)**

CulinaLedger adalah aplikasi ERP ringan berbasis **Progressive Web Application (PWA)** yang dirancang khusus untuk warung makan, rumah makan, kafe/coffee shop, restoran kecil, katering, serta usaha makanan & minuman kemasan di Indonesia dengan berpedoman pada **SAK EMKM** (*Standar Akuntansi Keuangan Entitas Mikro, Kecil, dan Menengah*).

---

## Fitur Utama

1. **Dashboard Eksekutif Real-Time**: Pemantauan omzet hari ini, omzet bulan berjalan, pengeluaran, laba kotor, laba bersih, saldo kas, saldo bank, nilai persediaan, utang, piutang, 5 grafik interaktif, serta 6 peringatan dini otomatis.
2. **Point of Sale (POS / Kasir)**: Antarmuka kasir responsif untuk desktop, tablet, dan ponsel Android. Mendukung Makan di Tempat & Dibawa Pulang, diskon, pajak konfigurabel, pembayaran Tunai/Transfer/QRIS/Kredit, serta cetak/unduh struk PDF 80mm.
3. **Manajemen Menu, Resep & HPP Otomatis**: Setiap menu terhubung ke resep bahan baku (lengkap dengan fitur bahan pengganti/*substitute* dan simulator harga jual/target margin). Penjualan otomatis memotong stok bahan sesuai resep $\times$ jumlah porsi.
4. **Manajemen Persediaan (Weighted Average & FIFO)**: Konversi satuan otomatis (`1 kg = 1.000 g`, `1 L = 1.000 mL`, dll.), pelacakan nomor *batch* & tanggal kedaluwarsa, kartu persediaan, dan Stok Opname fisik berjurnal penyesuaian otomatis.
5. **Pembelian & Manajemen Pemasok**: Pembelian tunai maupun kredit/tempo, alokasi biaya angkut & diskon ke harga pokok bahan (*landed cost*), serta pelunasan utang usaha.
6. **Penjualan Multi-Saluran & Impor CSV**: Pencatatan penjualan Makan di Tempat, Bungkus, Penjualan Langsung/Katering, GoFood, GrabFood, ShopeeFood (melalui input manual & impor CSV resmi tanpa bergantung API berbayar).
7. **Pengeluaran Operasional, Kas & Bank**: 12 kategori biaya operasional UMKM, transfer antar rekening kas/bank (tanpa mendistorsi laba rugi), serta fitur Rekonsiliasi Bank.
8. **Sistem Akuntansi Double-Entry**: Daftar Akun (CoA), Jurnal Umum & Jurnal Khusus otomatis dengan keseimbangan $\text{Debit} = \text{Kredit}$, pratinjau jurnal sebelum posting, Buku Besar, Neraca Saldo, Jurnal Pembalik/Koreksi (tanpa hapus langsung), dan Jurnal Penutup.
9. **12 Laporan Keuangan Terintegrasi**: Laporan Laba Rugi, Neraca, Arus Kas, Neraca Saldo, Buku Besar, Jurnal Umum, Perubahan Modal, Laporan HPP, Persediaan, Penjualan, Pembelian, dan Pengeluaran — mendukung filter periode/kategori, cetak, serta ekspor **PDF**, **Excel (`.xlsx`)**, dan **CSV**.
10. **Manajemen Aset Tetap**: Perhitungan & penjurnalan otomatis penyusutan metode garis lurus (*Straight-Line*).
11. **Backup, Restore & Audit Log**: Backup penuh 28 tabel database ke berkas `.json`, pemulihan transaksional atomik, impor CSV (bahan baku, produk, saldo awal), dan jejak audit aktivitas.
12. **PWA Android Installable**: Dapat dipasang ke layar utama ponsel Android (*Add to Home Screen*) dengan dukungan Mode Terang & Mode Gelap.

---

## Teknologi Open-Source (Tanpa Biaya API Berbayar)

- **Frontend & Backend**: Next.js (App Router), TypeScript, Tailwind CSS, komponen UI aksesibel bergaya shadcn/ui, Lucide Icons.
- **Database & ORM**: PostgreSQL 16 + Prisma ORM + `Decimal.js` (presisi `DECIMAL(18,2)` & `DECIMAL(18,4)` tanpa *floating-point*).
- **Keamanan**: `bcryptjs` password hashing + `jose` JWT `HttpOnly` session cookies + validasi `Zod`.
- **Ekspor Dokumen**: `jsPDF` + `jspdf-autotable`, `SheetJS (xlsx)`, `PapaParse`.
- **Deployment**: Docker & Docker Compose.

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- **Node.js** v20 atau v22+
- **PostgreSQL** v15 atau v16+ (atau **Docker**)

### Langkah Cepat (Lokal dengan Node.js)

```bash
# 1. Salin konfigurasi environment
cp .env.example .env
# Sesuaikan DATABASE_URL pada berkas .env dengan kredensial PostgreSQL lokal Anda

# 2. Instal seluruh dependensi
npm install

# 3. Jalankan migrasi database PostgreSQL & generate Prisma Client
npm run db:deploy
npm run db:generate

# 4. Isi data awal & demonstrasi UMKM kuliner
npm run db:seed

# 5. Jalankan server pengembangan
npm run dev
```

Untuk membangun dan menjalankan versi produksi:
```bash
npm run build
npm start
```

### Langkah Cepat Menggunakan Docker Compose (Direkomendasikan untuk PC/Server Pribadi)

```bash
docker compose up -d --build
# Setelah kontainer aktif, isi data awal (atau buat akun langsung di halaman /login):
docker compose exec app npm run db:seed
```

### Deployment Cloud dengan Supabase + Vercel
1. Atur Environment Variables pada hosting:
   - `DATABASE_URL` → Supabase **Transaction Pooler** (port `6543`, `?pgbouncer=true&sslmode=require`)
   - `DIRECT_URL` → Supabase **Session Pooler / Direct** (port `5432`, `?sslmode=require`)
   - `JWT_SECRET` → string acak minimal 32 karakter
   - `TZ` → `Asia/Makassar`
2. Migrasi tabel berjalan otomatis saat build di Vercel, atau Anda dapat menjalankan `npm run db:deploy` maupun menempel isi berkas [`supabase/schema.sql`](supabase/schema.sql) ke **Supabase SQL Editor**.
3. Buka `/login` untuk membuat akun pemilik usaha baru atau memuat data demo UMKM dalam 1 klik.

### Akun Login Demonstrasi
- **Email / Username**: `pemilik@culinaledger.id` (atau `pemilik`)
- **Password**: `culina123`

---

## Dokumentasi Lengkap
- [Panduan Instalasi, Docker & Hosting Gratis](docs/PANDUAN_INSTALASI.md)
- [Panduan Penggunaan untuk Pemilik UMKM](docs/PANDUAN_PENGGUNAAN.md)
- [Dokumentasi Pengujian & Validasi Akuntansi](docs/DOKUMENTASI_PENGUJIAN.md)
