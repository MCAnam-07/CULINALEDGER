// Kode Akun Standar Sistem (Chart of Accounts SAK EMKM UMKM Kuliner)
export const SYSTEM_ACCOUNTS = {
  CASH_MAIN: "1-1101", // Kas Tunai Kasir
  PETTY_CASH: "1-1102", // Kas Kecil Dapur
  BANK_MAIN: "1-1201", // Bank Operasional Utama
  BANK_QRIS: "1-1202", // Rekening QRIS & E-Wallet
  ACCOUNTS_RECEIVABLE: "1-1301", // Piutang Usaha
  INVENTORY_RAW: "1-1401", // Persediaan Bahan Baku & Kemasan
  PREPAID_EXPENSE: "1-1501", // Biaya Dibayar di Muka
  FIXED_ASSET_KITCHEN: "1-2101", // Peralatan Dapur & Produksi
  FIXED_ASSET_POS: "1-2102", // Peralatan Kasir & Furnitur
  ACCUM_DEPRECIATION: "1-2199", // Akumulasi Penyusutan Aset Tetap (Contra-Asset)

  ACCOUNTS_PAYABLE: "2-1101", // Utang Usaha Pemasok
  TAX_PAYABLE: "2-1201", // Utang Pajak / PB1 Restoran
  ACCRUED_EXPENSE: "2-1301", // Beban yang Masih Harus Dibayar
  BANK_LOAN: "2-2101", // Pinjaman Usaha Jangka Panjang

  OWNER_CAPITAL: "3-1101", // Modal Pemilik
  OWNER_DRAWING: "3-1201", // Prive / Penarikan Pemilik (Contra-Equity)
  RETAINED_EARNINGS: "3-1301", // Saldo Laba Ditahan
  INCOME_SUMMARY: "3-1401", // Ikhtisar Laba Rugi

  SALES_REVENUE: "4-1101", // Pendapatan Penjualan Makanan & Minuman
  SALES_DISCOUNT: "4-1201", // Potongan / Diskon Penjualan (Contra-Revenue)
  SALES_RETURN: "4-1202", // Retur Penjualan (Contra-Revenue)

  COGS_MAIN: "5-1101", // Harga Pokok Penjualan (HPP)
  INVENTORY_SHRINKAGE: "5-1201", // Beban Selisih / Kerusakan Persediaan
  ALLOCATED_DIRECT_COST_RECOVERY: "6-1198", // Alokasi Kemasan & Produksi Langsung ke HPP (Kontra-Beban Operasional)

  EXPENSE_SALARY: "6-1101", // Beban Gaji & Upah Karyawan
  EXPENSE_ELECTRICITY: "6-1102", // Beban Listrik
  EXPENSE_WATER: "6-1103", // Beban Air (PDAM)
  EXPENSE_INTERNET: "6-1104", // Beban Internet & Komunikasi
  EXPENSE_RENT: "6-1105", // Beban Sewa Tempat
  EXPENSE_TRANSPORT: "6-1106", // Beban Transportasi & Bahan Bakar
  EXPENSE_PACKAGING: "6-1107", // Beban Kemasan Tambahan
  EXPENSE_PLATFORM_FEE: "6-1108", // Beban Komisi Platform Pesan-Antar
  EXPENSE_MAINTENANCE: "6-1109", // Beban Perawatan Peralatan
  EXPENSE_ADMIN: "6-1110", // Beban Administrasi & Umum
  EXPENSE_DEPRECIATION: "6-1111", // Beban Penyusutan Aset Tetap
  EXPENSE_OTHER: "6-1199", // Beban Operasional Lainnya

  OTHER_INCOME: "7-1101", // Pendapatan Lain-lain
  OTHER_EXPENSE_BANK: "7-2101", // Beban Administrasi Bank & Bunga
} as const;

export const EXPENSE_CATEGORY_TO_ACCOUNT: Record<string, string> = {
  RAW_MATERIAL: SYSTEM_ACCOUNTS.INVENTORY_SHRINKAGE,
  SALARY: SYSTEM_ACCOUNTS.EXPENSE_SALARY,
  ELECTRICITY: SYSTEM_ACCOUNTS.EXPENSE_ELECTRICITY,
  WATER: SYSTEM_ACCOUNTS.EXPENSE_WATER,
  INTERNET: SYSTEM_ACCOUNTS.EXPENSE_INTERNET,
  RENT: SYSTEM_ACCOUNTS.EXPENSE_RENT,
  TRANSPORT: SYSTEM_ACCOUNTS.EXPENSE_TRANSPORT,
  PACKAGING: SYSTEM_ACCOUNTS.EXPENSE_PACKAGING,
  PLATFORM_FEE: SYSTEM_ACCOUNTS.EXPENSE_PLATFORM_FEE,
  MAINTENANCE: SYSTEM_ACCOUNTS.EXPENSE_MAINTENANCE,
  ADMIN: SYSTEM_ACCOUNTS.EXPENSE_ADMIN,
  OTHER: SYSTEM_ACCOUNTS.EXPENSE_OTHER,
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  RAW_MATERIAL: "Pembelian Bahan Habis Pakai Non-Stok",
  SALARY: "Gaji Karyawan",
  ELECTRICITY: "Listrik",
  WATER: "Air",
  INTERNET: "Internet",
  RENT: "Sewa Tempat",
  TRANSPORT: "Transportasi",
  PACKAGING: "Kemasan",
  PLATFORM_FEE: "Biaya Platform Pesan-Antar",
  MAINTENANCE: "Perawatan Peralatan",
  ADMIN: "Biaya Administrasi",
  OTHER: "Pengeluaran Lainnya",
};

export const SALES_CHANNEL_LABELS: Record<string, string> = {
  DINE_IN: "Makan di Tempat",
  TAKE_AWAY: "Dibawa Pulang",
  DIRECT: "Penjualan Langsung",
  GOFOOD: "GoFood",
  GRABFOOD: "GrabFood",
  SHOPEEFOOD: "ShopeeFood",
  OTHER: "Saluran Lainnya",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Tunai",
  TRANSFER: "Transfer Bank",
  QRIS: "QRIS",
  CREDIT: "Belum Lunas (Kredit/Tempo)",
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  PAID: "Lunas",
  PARTIAL: "Dibayar Sebagian",
  UNPAID: "Belum Lunas",
  VOID: "Dibatalkan",
  REFUNDED: "Dikembalikan",
};

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  ASSET: "Aset (Harta)",
  LIABILITY: "Liabilitas (Utang)",
  EQUITY: "Ekuitas (Modal)",
  REVENUE: "Pendapatan Usaha",
  COGS: "Harga Pokok Penjualan (HPP)",
  EXPENSE: "Beban Operasional",
  OTHER_INCOME: "Pendapatan Lainnya",
  OTHER_EXPENSE: "Beban Lainnya",
};

export const JOURNAL_TYPE_LABELS: Record<string, string> = {
  GENERAL: "Jurnal Umum",
  SALES: "Jurnal Penjualan",
  PURCHASE: "Jurnal Pembelian",
  CASH_RECEIPT: "Jurnal Penerimaan Kas",
  CASH_DISBURSEMENT: "Jurnal Pengeluaran Kas",
  ADJUSTMENT: "Jurnal Penyesuaian",
  CLOSING: "Jurnal Penutup",
  REVERSAL: "Jurnal Pembalik / Koreksi",
};

export const ACCOUNTING_TOOLTIPS: Record<string, string> = {
  hpp: "Harga Pokok Penjualan (HPP) adalah total biaya bahan baku sesuai resep ditambah biaya kemasan dan biaya produksi langsung untuk membuat makanan/minuman yang terjual.",
  labaKotor: "Laba Kotor adalah Penjualan Bersih dikurangi HPP. Perhatian: Laba Kotor tidak sama dengan Saldo Kas karena belum dikurangi biaya operasional dan transaksi kredit.",
  labaBersih: "Laba Bersih adalah keuntungan akhir usaha setelah Laba Kotor dikurangi seluruh Beban Operasional (gaji, listrik, sewa, penyusutan, dll.) dan ditambah/dikurangi pendapatan/beban lain.",
  neracaSaldo: "Neraca Saldo memastikan total seluruh saldo Debit sama persis dengan total seluruh saldo Kredit pada pembukuan usaha Anda.",
  weightedAverage: "Metode Rata-rata Tertimbang Bergerak menghitung ulang harga pokok bahan baku secara otomatis setiap kali ada pembelian baru dengan harga berbeda.",
  fifo: "Metode FIFO (First-In, First-Out) mengeluarkan stok bahan baku yang dibeli lebih awal terlebih dahulu agar bahan tidak kedaluwarsa di gudang.",
  jurnalPenutup: "Jurnal Penutup memindahkan saldo Pendapatan, HPP, dan Beban pada akhir periode ke akun Saldo Laba Ditahan agar periode baru dimulai dari nol.",
  rekonsiliasi: "Rekonsiliasi mencocokkan catatan saldo Bank di CulinaLedger dengan mutasi rekening koran asli dari bank Anda.",
};
