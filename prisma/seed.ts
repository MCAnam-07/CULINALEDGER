import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/auth";
import { SYSTEM_ACCOUNTS } from "../src/lib/constants";
import { createPostedJournal } from "../src/lib/services/accounting.service";
import { recalculateRecipeHpp } from "../src/lib/services/hpp.service";
import { createPurchaseTransaction } from "../src/lib/services/purchase.service";
import { createSaleTransaction } from "../src/lib/services/pos-sales.service";
import { createExpenseTransaction } from "../src/lib/services/expense.service";
import { createCashTransfer } from "../src/lib/services/cash-bank.service";
import { createFixedAsset, runMonthlyDepreciation } from "../src/lib/services/asset.service";

const prisma = new PrismaClient();

export async function seedDatabase(client: PrismaClient = prisma) {
  console.log("🌱 Memulai inisialisasi data demonstrasi CulinaLedger...");

  // Bersihkan data lama jika ada (urutan aman foreign key)
  await client.auditLog.deleteMany();
  await client.depreciationRecord.deleteMany();
  await client.fixedAsset.deleteMany();
  await client.bankReconciliation.deleteMany();
  await client.cashTransfer.deleteMany();
  await client.payment.deleteMany();
  await client.expense.deleteMany();
  await client.saleItem.deleteMany();
  await client.sale.deleteMany();
  await client.inventoryMovement.deleteMany();
  await client.inventoryBatch.deleteMany();
  await client.purchaseItem.deleteMany();
  await client.purchase.deleteMany();
  await client.journalEntry.deleteMany();
  await client.journal.updateMany({ data: { reversalOfJournalId: null } });
  await client.journal.deleteMany();
  await client.recipeItem.deleteMany();
  await client.recipe.deleteMany();
  await client.unitConversion.deleteMany();
  await client.ingredient.deleteMany();
  await client.product.deleteMany();
  await client.productCategory.deleteMany();
  await client.supplier.deleteMany();
  await client.cashAccount.deleteMany();
  await client.account.updateMany({ data: { parentId: null } });
  await client.account.deleteMany();
  await client.unit.deleteMany();
  await client.setting.deleteMany();
  await client.businessProfile.deleteMany();
  await client.user.deleteMany();

  // 1. Pengguna Pemilik Usaha
  const passwordHash = await hashPassword("culina123");
  const owner = await client.user.create({
    data: {
      email: "pemilik@culinaledger.id",
      username: "pemilik",
      name: "Budi Santoso",
      phone: "0812-3456-7890",
      passwordHash,
      role: "OWNER",
    },
  });

  // 2. Profil Usaha UMKM
  await client.businessProfile.create({
    data: {
      name: "Dapur Nusantara & Kopi Senja",
      tagline: "Hidangan Rumahan Otentik & Kopi Pilihan",
      businessType: "Rumah Makan & Kafe",
      ownerName: "Budi Santoso",
      logoUrl: "/icons/icon-192.png",
      address: "Jl. Ahmad Yani No. 48, Kec. Panakkukang",
      city: "Makassar",
      province: "Sulawesi Selatan",
      phone: "0812-3456-7890",
      email: "halo@dapurnusantara.id",
      npwp: "12.345.678.9-801.000",
      currency: "IDR",
      timezone: "Asia/Makassar",
      receiptHeader: "DAPUR NUSANTARA & KOPI SENJA\nJl. Ahmad Yani No. 48, Makassar",
      receiptFooter: "Terima kasih atas kunjungan Anda!\nSimpan struk ini sebagai bukti pembayaran sah.",
    },
  });

  // 3. Pengaturan Dinamis (Pajak, Persediaan, Anggaran, Format Struk)
  const defaultSettings = [
    { key: "inventory_valuation_method", value: "WEIGHTED_AVERAGE", group: "INVENTORY", description: "Metode penilaian persediaan (WEIGHTED_AVERAGE atau FIFO)" },
    { key: "allow_negative_stock", value: "false", group: "INVENTORY", description: "Izinkan penjualan saat stok sistem kurang dari nol" },
    { key: "tax_enabled", value: "true", group: "TAX", description: "Aktifkan pajak otomatis pada POS" },
    { key: "tax_name", value: "PB1 Restoran", group: "TAX", description: "Nama pajak pada struk dan faktur" },
    { key: "tax_rate", value: "10", group: "TAX", description: "Tarif pajak dalam persen (%)" },
    { key: "monthly_expense_budget", value: "12000000", group: "BUDGET", description: "Anggaran beban operasional bulanan (Rp)" },
    { key: "require_journal_preview", value: "false", group: "ACCOUNTING", description: "Tampilkan pratinjau jurnal sebelum transaksi diposting" },
    { key: "receipt_width", value: "80mm", group: "POS", description: "Ukuran kertas struk kasir (58mm atau 80mm)" },
  ];
  await client.setting.createMany({ data: defaultSettings });

  // 4. Master Satuan & Konversi Satuan
  const unitsData = [
    { code: "g", name: "Gram", category: "WEIGHT" as const, isBase: true },
    { code: "kg", name: "Kilogram", category: "WEIGHT" as const, isBase: false },
    { code: "mL", name: "Mililiter", category: "VOLUME" as const, isBase: true },
    { code: "L", name: "Liter", category: "VOLUME" as const, isBase: false },
    { code: "buah", name: "Buah / Pcs", category: "COUNT" as const, isBase: true },
    { code: "butir", name: "Butir", category: "COUNT" as const, isBase: true },
    { code: "porsi", name: "Porsi", category: "COUNT" as const, isBase: true },
    { code: "gelas", name: "Gelas / Cup", category: "COUNT" as const, isBase: true },
    { code: "paket", name: "Paket", category: "PACKAGE" as const, isBase: false },
    { code: "dus", name: "Dus (Isi 24)", category: "PACKAGE" as const, isBase: false },
  ];
  await client.unit.createMany({ data: unitsData });

  const allUnits = await client.unit.findMany();
  const unitByCode = new Map(allUnits.map((u) => [u.code, u]));

  await client.unitConversion.createMany({
    data: [
      { fromUnitId: unitByCode.get("kg")!.id, toUnitId: unitByCode.get("g")!.id, factor: "1000" },
      { fromUnitId: unitByCode.get("L")!.id, toUnitId: unitByCode.get("mL")!.id, factor: "1000" },
      { fromUnitId: unitByCode.get("dus")!.id, toUnitId: unitByCode.get("buah")!.id, factor: "24" },
      { fromUnitId: unitByCode.get("paket")!.id, toUnitId: unitByCode.get("buah")!.id, factor: "10" },
    ],
  });

  // 5. Chart of Accounts (SAK EMKM UMKM Kuliner)
  const coaList = [
    { code: SYSTEM_ACCOUNTS.CASH_MAIN, name: "Kas Tunai Kasir", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.PETTY_CASH, name: "Kas Kecil Operasional Dapur", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.BANK_MAIN, name: "Bank BCA Operasional", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.BANK_QRIS, name: "Bank Mandiri / Penampungan QRIS", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.ACCOUNTS_RECEIVABLE, name: "Piutang Usaha", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.INVENTORY_RAW, name: "Persediaan Bahan Baku & Kemasan", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.PREPAID_EXPENSE, name: "Biaya Dibayar di Muka", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: false, isContra: false },
    { code: SYSTEM_ACCOUNTS.FIXED_ASSET_KITCHEN, name: "Peralatan Dapur & Mesin Kuliner", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.FIXED_ASSET_POS, name: "Peralatan Kasir & Furnitur", type: "ASSET" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.ACCUM_DEPRECIATION, name: "Akumulasi Penyusutan Aset Tetap", type: "ASSET" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: true },

    { code: SYSTEM_ACCOUNTS.ACCOUNTS_PAYABLE, name: "Utang Usaha Pemasok", type: "LIABILITY" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.TAX_PAYABLE, name: "Utang Pajak Restoran (PB1)", type: "LIABILITY" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.ACCRUED_EXPENSE, name: "Beban yang Masih Harus Dibayar", type: "LIABILITY" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.BANK_LOAN, name: "Pinjaman Modal Kerja KUR", type: "LIABILITY" as const, normalBalance: "CREDIT" as const, isSystem: false, isContra: false },

    { code: SYSTEM_ACCOUNTS.OWNER_CAPITAL, name: "Modal Pemilik", type: "EQUITY" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.OWNER_DRAWING, name: "Prive / Penarikan Pemilik", type: "EQUITY" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: true },
    { code: SYSTEM_ACCOUNTS.RETAINED_EARNINGS, name: "Saldo Laba Ditahan", type: "EQUITY" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.INCOME_SUMMARY, name: "Ikhtisar Laba Rugi", type: "EQUITY" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },

    { code: SYSTEM_ACCOUNTS.SALES_REVENUE, name: "Pendapatan Penjualan Makanan & Minuman", type: "REVENUE" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.SALES_DISCOUNT, name: "Potongan / Diskon Penjualan", type: "REVENUE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: true },
    { code: SYSTEM_ACCOUNTS.SALES_RETURN, name: "Retur Penjualan", type: "REVENUE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: true },

    { code: SYSTEM_ACCOUNTS.COGS_MAIN, name: "Harga Pokok Penjualan (HPP)", type: "COGS" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.INVENTORY_SHRINKAGE, name: "Beban Selisih & Penyusutan Bahan Baku", type: "COGS" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.ALLOCATED_DIRECT_COST_RECOVERY, name: "Alokasi Biaya Kemasan & Produksi ke HPP", type: "EXPENSE" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: true },

    { code: SYSTEM_ACCOUNTS.EXPENSE_SALARY, name: "Beban Gaji & Upah Karyawan", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_ELECTRICITY, name: "Beban Listrik", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_WATER, name: "Beban Air (PDAM)", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_INTERNET, name: "Beban Internet & Telepon", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_RENT, name: "Beban Sewa Tempat Usaha", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_TRANSPORT, name: "Beban Transportasi & Pengiriman", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_PACKAGING, name: "Beban Kemasan Umum", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_PLATFORM_FEE, name: "Beban Komisi Aplikasi Pesan-Antar", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_MAINTENANCE, name: "Beban Perawatan Peralatan", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_ADMIN, name: "Beban Administrasi & Umum", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_DEPRECIATION, name: "Beban Penyusutan Aset Tetap", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.EXPENSE_OTHER, name: "Beban Operasional Lainnya", type: "EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },

    { code: SYSTEM_ACCOUNTS.OTHER_INCOME, name: "Pendapatan Lain-lain (Jasa Giro / Lainnya)", type: "OTHER_INCOME" as const, normalBalance: "CREDIT" as const, isSystem: true, isContra: false },
    { code: SYSTEM_ACCOUNTS.OTHER_EXPENSE_BANK, name: "Beban Administrasi Bank & Pajak Bunga", type: "OTHER_EXPENSE" as const, normalBalance: "DEBIT" as const, isSystem: true, isContra: false },
  ];
  await client.account.createMany({ data: coaList });

  const allAccounts = await client.account.findMany();
  const accByCode = new Map(allAccounts.map((a) => [a.code, a]));

  // 6. Rekening Kas & Bank (terhubung 1:1 ke akun GL)
  const cashKasir = await client.cashAccount.create({
    data: {
      code: "KAS-01",
      name: "Kas Tunai Kasir",
      accountType: "CASH",
      glAccountId: accByCode.get(SYSTEM_ACCOUNTS.CASH_MAIN)!.id,
      isDefault: true,
    },
  });
  const kasKecil = await client.cashAccount.create({
    data: {
      code: "KAS-02",
      name: "Kas Kecil Dapur",
      accountType: "CASH",
      glAccountId: accByCode.get(SYSTEM_ACCOUNTS.PETTY_CASH)!.id,
      isDefault: false,
    },
  });
  const bankBca = await client.cashAccount.create({
    data: {
      code: "BNK-01",
      name: "Bank BCA Usaha",
      accountType: "BANK",
      bankName: "Bank Central Asia (BCA)",
      accountNumber: "7890-1234-56",
      accountHolder: "Budi Santoso - Dapur Nusantara",
      glAccountId: accByCode.get(SYSTEM_ACCOUNTS.BANK_MAIN)!.id,
      isDefault: true,
    },
  });
  const bankQris = await client.cashAccount.create({
    data: {
      code: "EW-01",
      name: "Rekening QRIS & E-Wallet",
      accountType: "EWALLET",
      bankName: "QRIS Merchant Terpadu",
      accountNumber: "ID1020304050",
      accountHolder: "Dapur Nusantara & Kopi Senja",
      glAccountId: accByCode.get(SYSTEM_ACCOUNTS.BANK_QRIS)!.id,
      isDefault: true,
    },
  });

  // 7. Pemasok (Suppliers)
  const supSembako = await client.supplier.create({
    data: {
      code: "SUP-001",
      name: "UD Sumber Pangan Makmur",
      contactPerson: "H. Rahman",
      phone: "0811-4455-6677",
      address: "Pasar Terong Blok B No. 12, Makassar",
      paymentTermDays: 14,
    },
  });
  const supProtein = await client.supplier.create({
    data: {
      code: "SUP-002",
      name: "CV Segar Unggas & Telur",
      contactPerson: "Ibu Ratna",
      phone: "0813-5566-7788",
      address: "Jl. Perintis Kemerdekaan KM 9, Makassar",
      paymentTermDays: 7,
    },
  });
  const supKopi = await client.supplier.create({
    data: {
      code: "SUP-003",
      name: "Toraja Roastery & Dairy Supply",
      contactPerson: "Andi Pratama",
      phone: "0821-8899-0011",
      address: "Jl. Boulevard Ruko Jasper No. 5, Makassar",
      paymentTermDays: 14,
    },
  });

  // 8. Bahan Baku (Ingredients) — Satuan dasar presisi untuk resep (gram, mL, butir, buah)
  const ingBeras = await client.ingredient.create({
    data: { code: "ING-001", name: "Beras Pandan Wangi", category: "Bahan Pokok", baseUnitId: unitByCode.get("g")!.id, minimumStock: "5000", defaultShelfLifeDays: 180 },
  });
  const ingAyam = await client.ingredient.create({
    data: { code: "ING-002", name: "Daging Ayam Fillet Segar", category: "Protein", baseUnitId: unitByCode.get("g")!.id, minimumStock: "3000", defaultShelfLifeDays: 5 },
  });
  const ingTelur = await client.ingredient.create({
    data: { code: "ING-003", name: "Telur Ayam Negeri", category: "Protein", baseUnitId: unitByCode.get("butir")!.id, minimumStock: "30", defaultShelfLifeDays: 14 },
  });
  const ingMinyak = await client.ingredient.create({
    data: { code: "ING-004", name: "Minyak Goreng Sawit", category: "Bahan Pokok", baseUnitId: unitByCode.get("mL")!.id, minimumStock: "2000", defaultShelfLifeDays: 90 },
  });
  const ingBumbu = await client.ingredient.create({
    data: { code: "ING-005", name: "Bumbu Halus Nusantara", category: "Bumbu", baseUnitId: unitByCode.get("g")!.id, minimumStock: "1000", defaultShelfLifeDays: 10 },
  });
  const ingKopi = await client.ingredient.create({
    data: { code: "ING-006", name: "Biji Kopi Arabika Toraja", category: "Bahan Minuman", baseUnitId: unitByCode.get("g")!.id, minimumStock: "1500", defaultShelfLifeDays: 60 },
  });
  const ingSusu = await client.ingredient.create({
    data: { code: "ING-007", name: "Susu Segar Full Cream", category: "Bahan Minuman", baseUnitId: unitByCode.get("mL")!.id, minimumStock: "4000", defaultShelfLifeDays: 7 },
  });
  const ingAren = await client.ingredient.create({
    data: { code: "ING-008", name: "Gula Aren Cair Organik", category: "Bahan Minuman", baseUnitId: unitByCode.get("mL")!.id, minimumStock: "1000", defaultShelfLifeDays: 45 },
  });
  const ingTeh = await client.ingredient.create({
    data: { code: "ING-009", name: "Daun Teh Melati Pilihan", category: "Bahan Minuman", baseUnitId: unitByCode.get("g")!.id, minimumStock: "500", defaultShelfLifeDays: 120 },
  });
  const ingBox = await client.ingredient.create({
    data: { code: "ING-010", name: "Box Kemasan Makanan Kraft", category: "Kemasan", baseUnitId: unitByCode.get("buah")!.id, minimumStock: "50", isPerishable: false },
  });
  const ingCup = await client.ingredient.create({
    data: { code: "ING-011", name: "Cup Plastik 16oz + Tutup", category: "Kemasan", baseUnitId: unitByCode.get("buah")!.id, minimumStock: "50", isPerishable: false },
  });

  // 9. Kategori Produk & Produk Menu
  const catMakanan = await client.productCategory.create({
    data: { code: "CAT-FOOD", name: "Makanan Utama", type: "FOOD", sortOrder: 1 },
  });
  const catMinuman = await client.productCategory.create({
    data: { code: "CAT-DRINK", name: "Kopi & Minuman Segar", type: "BEVERAGE", sortOrder: 2 },
  });
  const catTambahan = await client.productCategory.create({
    data: { code: "CAT-ADDON", name: "Pelengkap & Camilan", type: "ADDON", sortOrder: 3 },
  });

  const prodNasgor = await client.product.create({
    data: {
      sku: "MNU-001",
      name: "Nasi Goreng Spesial Nusantara",
      categoryId: catMakanan.id,
      unitId: unitByCode.get("porsi")!.id,
      productType: "FOOD",
      sellingPrice: "28000",
      description: "Nasi goreng rempah pilihan dengan suwiran ayam dan telur mata sapi.",
    },
  });
  const prodAyamBakar = await client.product.create({
    data: {
      sku: "MNU-002",
      name: "Paket Nasi Ayam Bakar Madu",
      categoryId: catMakanan.id,
      unitId: unitByCode.get("porsi")!.id,
      productType: "FOOD",
      sellingPrice: "32000",
      description: "Ayam bakar bumbu rempah madu lengkap dengan nasi hangat dan sambal.",
    },
  });
  const prodKopiSusu = await client.product.create({
    data: {
      sku: "MNU-003",
      name: "Es Kopi Susu Gula Aren Senja",
      categoryId: catMinuman.id,
      unitId: unitByCode.get("gelas")!.id,
      productType: "BEVERAGE",
      sellingPrice: "20000",
      description: "Espresso Arabika Toraja berpadu susu segar dan gula aren asli.",
    },
  });
  const prodEsTeh = await client.product.create({
    data: {
      sku: "MNU-004",
      name: "Es Teh Melati Segar",
      categoryId: catMinuman.id,
      unitId: unitByCode.get("gelas")!.id,
      productType: "BEVERAGE",
      sellingPrice: "8000",
      description: "Seduhan teh melati wangi segar dingin.",
    },
  });
  const prodTelurTambah = await client.product.create({
    data: {
      sku: "ADD-001",
      name: "Tambahan Telur Dadar / Ceplok",
      categoryId: catTambahan.id,
      unitId: unitByCode.get("porsi")!.id,
      productType: "ADDON",
      sellingPrice: "6000",
      description: "Tambahan lauk telur goreng hangat.",
    },
  });

  // 10. Transaksi Operasional & Akuntansi Awal secara Atomik
  const now = new Date();
  const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
  const daysFromNow = (n: number) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);

  await client.$transaction(async (tx) => {
    // A. Jurnal Setoran Modal Awal Pemilik (Rp 45.000.000)
    await createPostedJournal(tx, {
      journalType: "CASH_RECEIPT",
      transactionDate: daysAgo(15),
      description: "Setoran Modal Awal Pemilik (Kas Tunai & Bank BCA)",
      referenceType: "OPENING_CAPITAL",
      createdById: owner.id,
      lines: [
        { accountCode: SYSTEM_ACCOUNTS.CASH_MAIN, debit: "10000000", credit: 0, description: "Setoran modal awal di Kas Tunai" },
        { accountCode: SYSTEM_ACCOUNTS.PETTY_CASH, debit: "2000000", credit: 0, description: "Dana awal Kas Kecil Dapur" },
        { accountCode: SYSTEM_ACCOUNTS.BANK_MAIN, debit: "33000000", credit: 0, description: "Setoran modal awal di Bank BCA" },
        { accountCode: SYSTEM_ACCOUNTS.OWNER_CAPITAL, debit: 0, credit: "45000000", description: "Modal awal Budi Santoso" },
      ],
    });

    // B. Perolehan Aset Tetap (Mesin Espresso & Kompor High Pressure) + Penyusutan Bulan Berjalan
    await createFixedAsset(tx, {
      assetCode: "AST-001",
      name: "Mesin Espresso Commercial 1 Group",
      category: "Peralatan Kafe",
      purchaseDate: daysAgo(14),
      acquisitionCost: "12600000",
      usefulLifeMonths: 36,
      salvageValue: "1800000", // Penyusutan per bulan = (12.600.000 - 1.800.000) / 36 = Rp 300.000
      assetAccountCode: SYSTEM_ACCOUNTS.FIXED_ASSET_KITCHEN,
      cashAccountId: bankBca.id,
      userId: owner.id,
    });

    const currentPeriodMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    await runMonthlyDepreciation(tx, {
      periodMonth: currentPeriodMonth,
      userId: owner.id,
    });

    // C. Pembelian Bahan Baku #1 (TUNAI via Bank BCA) — dengan konversi kg -> g dan L -> mL!
    await createPurchaseTransaction(tx, {
      supplierId: supSembako.id,
      supplierInvoiceRef: "SPM-2026-881",
      purchaseDate: daysAgo(10),
      paymentMethod: "TRANSFER",
      cashAccountId: bankBca.id,
      additionalCost: "20000", // Ongkos kirim
      userId: owner.id,
      items: [
        { ingredientId: ingBeras.id, quantity: "25", unitId: unitByCode.get("kg")!.id, unitPrice: "15000", expiryDate: daysFromNow(150) },
        { ingredientId: ingMinyak.id, quantity: "10", unitId: unitByCode.get("L")!.id, unitPrice: "18000", expiryDate: daysFromNow(80) },
        { ingredientId: ingBumbu.id, quantity: "5", unitId: unitByCode.get("kg")!.id, unitPrice: "45000", expiryDate: daysFromNow(5) }, // Mendekati kedaluwarsa (notifikasi!)
        { ingredientId: ingBox.id, quantity: "200", unitId: unitByCode.get("buah")!.id, unitPrice: "1200" },
      ],
    });

    // D. Pembelian Bahan Baku #2 (KREDIT / Utang Usaha jatuh tempo segera)
    await createPurchaseTransaction(tx, {
      supplierId: supProtein.id,
      supplierInvoiceRef: "SUT-902",
      purchaseDate: daysAgo(6),
      dueDate: daysFromNow(3), // Jatuh tempo 3 hari lagi (notifikasi utang jatuh tempo!)
      paymentMethod: "CREDIT",
      paidAmount: "0",
      userId: owner.id,
      items: [
        { ingredientId: ingAyam.id, quantity: "12", unitId: unitByCode.get("kg")!.id, unitPrice: "38000", expiryDate: daysFromNow(4) },
        { ingredientId: ingTelur.id, quantity: "150", unitId: unitByCode.get("butir")!.id, unitPrice: "2000", expiryDate: daysFromNow(12) },
      ],
    });

    // E. Pembelian Bahan Baku #3 (Kopi, Susu, Gula Aren, Teh, Cup)
    await createPurchaseTransaction(tx, {
      supplierId: supKopi.id,
      supplierInvoiceRef: "TRD-441",
      purchaseDate: daysAgo(5),
      paymentMethod: "CASH",
      cashAccountId: cashKasir.id,
      userId: owner.id,
      items: [
        { ingredientId: ingKopi.id, quantity: "3", unitId: unitByCode.get("kg")!.id, unitPrice: "160000", expiryDate: daysFromNow(60) },
        { ingredientId: ingSusu.id, quantity: "3", unitId: unitByCode.get("L")!.id, unitPrice: "22000", expiryDate: daysFromNow(6) }, // Sengaja kecil agar stok menipis setelah penjualan!
        { ingredientId: ingAren.id, quantity: "2", unitId: unitByCode.get("L")!.id, unitPrice: "40000", expiryDate: daysFromNow(40) },
        { ingredientId: ingTeh.id, quantity: "1", unitId: unitByCode.get("kg")!.id, unitPrice: "60000", expiryDate: daysFromNow(100) },
        { ingredientId: ingCup.id, quantity: "200", unitId: unitByCode.get("buah")!.id, unitPrice: "900" },
      ],
    });

    // F. Buat Resep Produk & Hitung HPP Otomatis
    const rNasgor = await tx.recipe.create({
      data: {
        productId: prodNasgor.id,
        name: "Resep Standar Nasi Goreng Spesial",
        portionYield: "1",
        packagingCost: "0",
        overheadCost: "1000", // Alokasi gas & listrik masak per porsi
        items: {
          create: [
            { ingredientId: ingBeras.id, quantity: "180", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingAyam.id, quantity: "75", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingTelur.id, quantity: "1", unitId: unitByCode.get("butir")!.id },
            { ingredientId: ingBumbu.id, quantity: "25", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingMinyak.id, quantity: "20", unitId: unitByCode.get("mL")!.id },
            { ingredientId: ingBox.id, quantity: "1", unitId: unitByCode.get("buah")!.id },
          ],
        },
      },
    });

    const rAyamBakar = await tx.recipe.create({
      data: {
        productId: prodAyamBakar.id,
        name: "Resep Paket Nasi Ayam Bakar Madu",
        portionYield: "1",
        packagingCost: "0",
        overheadCost: "1200",
        items: {
          create: [
            { ingredientId: ingBeras.id, quantity: "180", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingAyam.id, quantity: "150", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingBumbu.id, quantity: "35", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingMinyak.id, quantity: "15", unitId: unitByCode.get("mL")!.id },
            { ingredientId: ingBox.id, quantity: "1", unitId: unitByCode.get("buah")!.id },
          ],
        },
      },
    });

    const rKopiSusu = await tx.recipe.create({
      data: {
        productId: prodKopiSusu.id,
        name: "Resep Es Kopi Susu Gula Aren 16oz",
        portionYield: "1",
        packagingCost: "0",
        overheadCost: "500", // Es batu & sedotan
        items: {
          create: [
            { ingredientId: ingKopi.id, quantity: "18", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingSusu.id, quantity: "120", unitId: unitByCode.get("mL")!.id },
            { ingredientId: ingAren.id, quantity: "25", unitId: unitByCode.get("mL")!.id },
            { ingredientId: ingCup.id, quantity: "1", unitId: unitByCode.get("buah")!.id },
          ],
        },
      },
    });

    const rEsTeh = await tx.recipe.create({
      data: {
        productId: prodEsTeh.id,
        name: "Resep Es Teh Melati",
        portionYield: "1",
        packagingCost: "0",
        overheadCost: "400",
        items: {
          create: [
            { ingredientId: ingTeh.id, quantity: "5", unitId: unitByCode.get("g")!.id },
            { ingredientId: ingAren.id, quantity: "15", unitId: unitByCode.get("mL")!.id },
            { ingredientId: ingCup.id, quantity: "1", unitId: unitByCode.get("buah")!.id },
          ],
        },
      },
    });

    const rTelur = await tx.recipe.create({
      data: {
        productId: prodTelurTambah.id,
        name: "Resep Tambahan Telur Goreng",
        portionYield: "1",
        packagingCost: "0",
        overheadCost: "300",
        items: {
          create: [
            { ingredientId: ingTelur.id, quantity: "1", unitId: unitByCode.get("butir")!.id },
            { ingredientId: ingMinyak.id, quantity: "15", unitId: unitByCode.get("mL")!.id },
          ],
        },
      },
    });

    for (const r of [rNasgor, rAyamBakar, rKopiSusu, rEsTeh, rTelur]) {
      await recalculateRecipeHpp(tx, r.id);
    }

    // G. Transaksi Penjualan Historis & Hari Ini (Multi-saluran: Dine-In, QRIS, GoFood, Kredit Katering)
    await createSaleTransaction(tx, {
      saleDate: daysAgo(4),
      customerName: "Meja 03",
      orderType: "DINE_IN",
      channel: "DINE_IN",
      paymentMethod: "CASH",
      cashAccountId: cashKasir.id,
      userId: owner.id,
      items: [
        { productId: prodNasgor.id, quantity: 4 },
        { productId: prodKopiSusu.id, quantity: 4 },
      ],
    });

    await createSaleTransaction(tx, {
      saleDate: daysAgo(3),
      customerName: "Pesanan GoFood #GF-291",
      orderType: "DELIVERY",
      channel: "GOFOOD",
      paymentMethod: "TRANSFER",
      cashAccountId: bankQris.id,
      userId: owner.id,
      items: [
        { productId: prodAyamBakar.id, quantity: 5 },
        { productId: prodEsTeh.id, quantity: 5 },
      ],
    });

    await createSaleTransaction(tx, {
      saleDate: daysAgo(2),
      customerName: "Katering Rapat Kantor Kecamatan",
      customerPhone: "0812-9988-7766",
      dueDate: daysFromNow(5),
      orderType: "DELIVERY",
      channel: "DIRECT",
      paymentMethod: "CREDIT", // Piutang usaha belum lunas!
      paidAmount: "100000", // DP Rp 100.000
      cashAccountId: bankBca.id,
      userId: owner.id,
      items: [
        { productId: prodAyamBakar.id, quantity: 10 },
        { productId: prodKopiSusu.id, quantity: 6 },
      ],
    });

    await createSaleTransaction(tx, {
      saleDate: daysAgo(1),
      customerName: "Pesanan GrabFood #GRB-112",
      orderType: "DELIVERY",
      channel: "GRABFOOD",
      discountAmount: "10000",
      paymentMethod: "QRIS",
      cashAccountId: bankQris.id,
      userId: owner.id,
      items: [
        { productId: prodNasgor.id, quantity: 3 },
        { productId: prodTelurTambah.id, quantity: 3 },
        { productId: prodKopiSusu.id, quantity: 3 },
      ],
    });

    // Penjualan HARI INI agar kartu "Penjualan Hari Ini" langsung hidup!
    await createSaleTransaction(tx, {
      saleDate: now,
      customerName: "Pelanggan Meja 01",
      orderType: "DINE_IN",
      channel: "DINE_IN",
      paymentMethod: "QRIS",
      cashAccountId: bankQris.id,
      userId: owner.id,
      items: [
        { productId: prodNasgor.id, quantity: 2 },
        { productId: prodAyamBakar.id, quantity: 1 },
        { productId: prodKopiSusu.id, quantity: 3 },
      ],
    });

    // H. Pengeluaran Operasional (Listrik, Internet, Gaji Harian)
    await createExpenseTransaction(tx, {
      expenseDate: daysAgo(5),
      category: "ELECTRICITY",
      description: "Token Listrik PLN Kedai & Dapur",
      vendorName: "PLN Persero",
      amount: "650000",
      paymentMethod: "TRANSFER",
      cashAccountId: bankBca.id,
      receiptRef: "PLN-9928172",
      userId: owner.id,
    });

    await createExpenseTransaction(tx, {
      expenseDate: daysAgo(3),
      category: "INTERNET",
      description: "Tagihan WiFi Kasir & Pelanggan",
      vendorName: "IndiHome Bisnis",
      amount: "385000",
      paymentMethod: "TRANSFER",
      cashAccountId: bankBca.id,
      receiptRef: "INV-WIFI-12",
      userId: owner.id,
    });

    await createExpenseTransaction(tx, {
      expenseDate: daysAgo(1),
      category: "SALARY",
      description: "Upah Mingguan Asisten Dapur & Barista",
      vendorName: "Tim Operasional",
      amount: "1400000",
      paymentMethod: "CASH",
      cashAccountId: cashKasir.id,
      receiptRef: "SLIP-MG-01",
      userId: owner.id,
    });

    // I. Transfer Kas ke Bank (Setor uang kasir ke Bank BCA — tidak dihitung sebagai pendapatan/beban!)
    await createCashTransfer(tx, {
      transferDate: daysAgo(1),
      fromAccountId: cashKasir.id,
      toAccountId: bankBca.id,
      amount: "1500000",
      adminFee: "0",
      description: "Setor tunai omzet kasir ke rekening Bank BCA",
      userId: owner.id,
    });
  });

  // Pastikan kasKecil dipakai agar tidak unused lint warning
  console.log(`✅ Seed selesai! Akun login: pemilik@culinaledger.id / culina123 (Kas Kecil ID: ${kasKecil.code})`);
}

if (require.main === module || process.argv[1]?.endsWith("seed.ts")) {
  seedDatabase()
    .catch((err) => {
      console.error("❌ Gagal menjalankan seed:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
