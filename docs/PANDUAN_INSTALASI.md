# Panduan Instalasi, Deployment Docker & Informasi Hosting

## 1. Instalasi pada Komputer / Server Pribadi (Biaya Rp 0)

CulinaLedger menggunakan 100% perangkat lunak *open-source* dan **tidak membutuhkan API berbayar**. Anda dapat memasangnya pada laptop kasir, Mini-PC di kedai, atau server lokal jaringan Wi-Fi usaha tanpa biaya langganan bulanan.

### Opsi A: Menggunakan Docker & Docker Compose (Paling Mudah)
1. Pastikan **Docker** dan **Docker Compose** telah terpasang.
2. Jalankan perintah berikut pada folder proyek `CULINALEDGER`:
   ```bash
   docker compose up -d --build
   ```
3. Inisialisasi daftar akun (CoA) dan data awal pada instalasi pertama:
   ```bash
   docker compose exec app npx tsx prisma/seed.ts
   ```
4. Data PostgreSQL disimpan pada *named volume* `culinaledger_pgdata` sehingga **data transaksi tidak hilang** meskipun aplikasi diperbarui (`docker compose up -d --build`).

### Opsi B: Instalasi Manual (Node.js + PostgreSQL)
1. Buat database PostgreSQL bernama `culinaledger`.
2. Salin `.env.example` menjadi `.env` dan sesuaikan `DATABASE_URL` serta `JWT_SECRET` (minimal 32 karakter acak).
3. Jalankan:
   ```bash
   npm install
   npx prisma migrate deploy
   npm run db:seed
   npm run build
   npm start
   ```

---

## 2. Pemasangan PWA pada Smartphone Android

1. Buka alamat CulinaLedger melalui browser **Google Chrome** di perangkat Android.
2. Ketuk tombol **"Pasang Aplikasi"** pada bilah atas aplikasi, atau buka menu titik tiga Chrome lalu pilih **"Tambahkan ke Layar Utama" (*Add to Home Screen* / *Install App*)**.
3. Ikon **CulinaLedger** akan muncul di daftar aplikasi Android dan berjalan layar penuh layaknya aplikasi *native*.

---

## 3. Panduan Hosting Gratis & Penjelasan Biaya Tambahan Opsional

Apabila pemilik usaha ingin mengakses CulinaLedger dari luar lokasi warung/kafe melalui internet publik:

### Alternatif Hosting Gratis (*Free Tier* — Selama Memenuhi Ketentuan Penyedia)
1. **Aplikasi Next.js**: Dapat di-*deploy* pada tier gratis **Vercel** (Hobby) atau **Render Web Service** (Free).
2. **Database PostgreSQL**: Dapat menggunakan tier gratis **Neon Serverless Postgres** atau **Supabase** (Free Project) dengan menyalin `DATABASE_URL` SSL ke variabel environment hosting.
   - *Catatan Ketentuan*: Layanan *free tier* memiliki batas kapasitas penyimpanan (umumnya 500 MB) dan jeda tidur otomatis (*cold start*) jika tidak diakses beberapa menit. Untuk skala transaksi UMKM mikro/kecil (ribuan transaksi per tahun), kapasitas 500 MB sangat memadai; lakukan unduh **Backup JSON** secara rutin dari menu **Pengaturan**.

### Kapan Biaya Tambahan Dibutuhkan?
Fungsi inti CulinaLedger **tidak memungut biaya lisensi maupun biaya API**. Namun, biaya pihak ketiga akan timbul apabila Anda memilih layanan opsional berikut:
- **Nama Domain Khusus** (misal `kasir.namausahaanda.id` / `.com`): membutuhkan biaya sewa domain ke registrar sekitar Rp 150.000 – Rp 250.000 per tahun.
- **VPS / Cloud Server Eksternal Dedikasi 24 Jam** (misal VPS Linux pribadi tanpa batas *free tier*): membutuhkan biaya sewa server ke penyedia infrastruktur sekitar Rp 60.000 – Rp 120.000 per bulan.
