# Panduan Penggunaan CulinaLedger untuk Pemilik UMKM

Anda **tidak perlu menguasai rumus debit dan kredit** untuk memakai CulinaLedger sehari-hari. Cukup catat transaksi operasional seperti biasa, dan sistem akan menyusun pembukuan otomatis di belakang layar.

---

## Urutan Persiapan Awal Usaha Baru

1. **Pengaturan Profil Usaha & Pajak (`/settings`)**:
   - Isi nama warung/kafe, alamat, zona waktu (`WITA`, `WIB`, atau `WIT`), catatan struk, serta tarif pajak restoran (bisa diatur `0%` jika belum memungut PB1, atau `10%` sesuai perda setempat).
2. **Saldo Awal Kas & Bank (`/cash-bank` atau `/settings`)**:
   - Masukkan modal awal kas tunai di laci kasir dan saldo rekening bank usaha melalui menu **Kas & Bank -> Kas Masuk (Lawan: Modal Pemilik)** atau melalui fitur **Impor CSV Saldo Awal**.
3. **Daftarkan Bahan Baku (`/inventory`)**:
   - Masukkan bahan baku dapur (misal: Beras dalam satuan dasar `g`, Susu dalam `mL`, Telur dalam `butir`, Kemasan Box dalam `buah`) beserta batas stok minimum.
   - Anda tetap bisa membeli bahan dalam satuan besar (`kg`, `L`, `dus`) karena sistem mengonversinya otomatis!
4. **Daftarkan Menu & Resep (`/products` & `/recipes`)**:
   - Tambahkan menu makanan/minuman beserta harga jualnya di **Menu & Produk**.
   - Buka **Manajemen Resep & HPP**, pilih menu, lalu masukkan takaran bahan per porsi. Sistem langsung menghitung **HPP per porsi** dan memberi peringatan jika harga jual terlalu rendah.

---

## Operasional Harian

- **Belanja Bahan Baku (`/purchases`)**: Pilih pemasok, masukkan bahan yang dibeli, lalu pilih **Tunai/Transfer** (mengurangi kas/bank) atau **Kredit/Tempo** (mencatat utang usaha).
- **Melayani Pelanggan di Kasir (`/pos`)**: Klik menu yang dipesan pelanggan, pilih **Makan di Tempat** atau **Bungkus**, pilih metode bayar (**Tunai, QRIS, Transfer, atau Kredit**), lalu klik **Proses Pembayaran**. Struk siap dicetak atau diunduh PDF!
- **Pesanan GoFood / GrabFood / ShopeeFood (`/sales`)**: Catat rekap pesanan harian melalui form input manual cepat atau unggah berkas CSV dari *template* yang disediakan.
- **Bayar Listrik, Gaji, Sewa (`/expenses`)**: Catat pengeluaran operasional harian/bulanan beserta nomor bukti/kwitansi.
- **Setor Uang Kasir ke Bank (`/cash-bank`)**: Gunakan fitur **Transfer Antar Rekening**. Uang berpindah dari Kas Tunai ke Bank tanpa terhitung sebagai omzet ganda.
- **Cek Stok Fisik Dapur (`/inventory` -> Tab Stok Opname)**: Masukkan jumlah fisik bahan di gudang; jika ada bahan susut/tumpah, sistem otomatis menyesuaikan stok dan mencatat beban selisih.

---

## Pemeriksaan Laporan & Keamanan Data

- **12 Laporan Keuangan (`/reports`)**: Kapan pun dibutuhkan (harian, bulanan, tahunan), buka menu **Laporan Keuangan** untuk melihat **Laba Rugi**, **Neraca**, **Arus Kas**, maupun **Laporan HPP**, lalu ekspor ke **PDF** atau **Excel**.
- **Membatalkan Transaksi Salah Input**: Klik ikon **Batal** atau **Retur** pada riwayat transaksi dan isi alasannya. Sistem akan mengembalikan stok bahan baku dan membuat jurnal koreksi secara aman.
- **Cadangkan Data Rutin (`/settings`)**: Klik **Unduh Backup (`.json`)** setiap akhir minggu/bulan untuk menyimpan cadangan pembukuan Anda.
