# Panduan Instalasi, Deployment Docker, Supabase & Informasi Hosting

## 1. Instalasi pada Komputer / Server Pribadi (Biaya Rp 0)

CulinaLedger menggunakan 100% perangkat lunak *open-source* dan **tidak membutuhkan API berbayar**. Anda dapat memasangnya pada laptop kasir, Mini-PC di kedai, atau server lokal jaringan Wi-Fi usaha tanpa biaya langganan bulanan.

### Opsi A: Menggunakan Docker & Docker Compose (Paling Mudah)
1. Pastikan **Docker** dan **Docker Compose** telah terpasang.
2. Jalankan perintah berikut pada folder proyek `CULINALEDGER`:
   ```bash
   docker compose up -d --build
   ```
3. Inisialisasi daftar akun (CoA) dan data awal pada instalasi pertama (bisa via halaman `/login` langsung di browser, atau melalui perintah):
   ```bash
   docker compose exec app npm run db:seed
   ```
4. Data PostgreSQL disimpan pada *named volume* `culinaledger_pgdata` sehingga **data transaksi tidak hilang** meskipun aplikasi diperbarui (`docker compose up -d --build`).

### Opsi B: Instalasi Manual (Node.js + PostgreSQL)
1. Buat database PostgreSQL bernama `culinaledger`.
2. Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL`, `DIRECT_URL`, serta `JWT_SECRET` (minimal 32 karakter acak).
3. Jalankan:
   ```bash
   npm install
   npm run db:deploy
   npm run db:seed
   npm run build
   npm start
   ```

---

## 2. Deployment Menggunakan Supabase + Vercel (Bebas Error `public.users does not exist`)

Jika Anda menggunakan **Supabase** sebagai database PostgreSQL cloud (misalnya bersama **Vercel** atau **Render**), ikuti konfigurasi berikut agar migrasi tabel dan login berjalan lancar:

### A. Pengaturan Environment Variables di Vercel / Hosting
Buka **Supabase Dashboard → Connect / Project Settings → Database** lalu salin **2 jenis koneksi**:

1. **`DATABASE_URL`** — gunakan **Transaction Pooler (port `6543`)** dengan parameter `?pgbouncer=true&sslmode=require`:
   ```env
   DATABASE_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require"
   ```
2. **`DIRECT_URL`** — gunakan **Session Pooler / Direct Connection (port `5432`)** dengan parameter `?sslmode=require` (**wajib** agar `prisma migrate deploy` tidak gagal oleh PgBouncer):
   ```env
   DIRECT_URL="postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
   ```
   *(Catatan: Jika Anda menghubungkan Supabase melalui integrasi resmi Vercel Marketplace yang membuat `POSTGRES_PRISMA_URL` dan `POSTGRES_URL_NON_POOLING`, CulinaLedger juga otomatis mengenali variabel tersebut).*
3. **`JWT_SECRET`** — isi dengan teks acak minimal 32 karakter (tanpa spasi di awal/akhir).
4. **`TZ`** — isi `Asia/Makassar` (WITA).

### B. Membuat Tabel Database di Supabase (Pilih Salah Satu Cara)
- **Cara 1 — Otomatis saat Deploy Vercel**: Saat `npm run build` berjalan di Vercel dengan `DATABASE_URL` dan `DIRECT_URL` yang valid, skrip `scripts/prisma-env.mjs` otomatis menjalankan `prisma migrate deploy` untuk membuat seluruh 28 tabel (`public.users`, dll.).
- **Cara 2 — Via CLI dari Komputer Lokal**:
  ```bash
  npm run db:deploy
  ```
- **Cara 3 — Via Supabase SQL Editor (Tanpa CLI)**:
  1. Buka **Supabase Dashboard → SQL Editor → New Query**.
  2. Salin seluruh isi berkas [`supabase/schema.sql`](../supabase/schema.sql).
  3. Klik **Run** (aman dijalankan ulang karena bersifat idempoten).

### C. Inisialisasi Akun Pemilik Pertama & Login
Setelah tabel terbentuk di Supabase:
1. Buka halaman `/login` di browser Anda.
2. Jika database masih kosong (belum ada akun), halaman `/login` otomatis menampilkan panel **Inisialisasi Awal CulinaLedger** dengan dua pilihan 1-klik:
   - **Mulai Usaha Baru**: Buat akun pemilik sendiri + profil usaha + 38 akun SAK EMKM + satuan + rekening kas/bank bersih.
   - **Data Demo UMKM**: Muat contoh data lengkap (`pemilik@culinaledger.id` / `culina123`) beserta resep HPP, transaksi, dan 12 laporan keuangan.
3. Setelah akun pertama dibuat, fitur setup awal otomatis terkunci demi keamanan.

---

## 3. Pemasangan PWA pada Smartphone Android

1. Buka alamat CulinaLedger melalui browser **Google Chrome** di perangkat Android.
2. Ketuk tombol **"Pasang Aplikasi"** pada bilah atas aplikasi, atau buka menu titik tiga Chrome lalu pilih **"Tambahkan ke Layar Utama" (*Add to Home Screen* / *Install App*)**.
3. Ikon **CulinaLedger** akan muncul di daftar aplikasi Android dan berjalan layar penuh layaknya aplikasi *native*.

---

## 4. Informasi Hosting Gratis & Penjelasan Biaya Tambahan Opsional

Apabila pemilik usaha ingin mengakses CulinaLedger dari luar lokasi warung/kafe melalui internet publik:

### Alternatif Hosting Gratis (*Free Tier* — Selama Memenuhi Ketentuan Penyedia)
1. **Aplikasi Next.js**: Dapat di-*deploy* pada tier gratis **Vercel** (Hobby) atau **Render Web Service** (Free).
2. **Database PostgreSQL**: Dapat menggunakan tier gratis **Supabase** (Free Project) atau **Neon Serverless Postgres**.
   - *Catatan Ketentuan*: Layanan *free tier* memiliki batas kapasitas penyimpanan (umumnya 500 MB) dan proyek Supabase gratis dapat otomatis jeda (*paused*) jika tidak ada aktivitas selama 7 hari. Lakukan unduh **Backup JSON** secara rutin dari menu **Pengaturan**.

### Kapan Biaya Tambahan Dibutuhkan?
Fungsi inti CulinaLedger **tidak memungut biaya lisensi maupun biaya API**. Namun, biaya pihak ketiga akan timbul apabila Anda memilih layanan opsional berikut:
- **Nama Domain Khusus** (misal `kasir.namausahaanda.id` / `.com`): membutuhkan biaya sewa domain ke registrar sekitar Rp 150.000 – Rp 250.000 per tahun.
- **VPS / Cloud Server Eksternal Dedikasi 24 Jam** (misal VPS Linux pribadi tanpa batas *free tier*): membutuhkan biaya sewa server ke penyedia infrastruktur sekitar Rp 60.000 – Rp 120.000 per bulan.
