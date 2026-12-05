process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres:culinaledger@localhost:5432/culinaledger_test?schema=public";

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { D } from "@/lib/decimal";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { hashPassword } from "@/lib/auth";
import { createPostedJournal } from "@/lib/services/accounting.service";
import { performStockOpnameAdjustment } from "@/lib/services/inventory.service";
import { recalculateRecipeHpp } from "@/lib/services/hpp.service";
import { createPurchaseTransaction } from "@/lib/services/purchase.service";
import {
  createSaleTransaction,
  cancelOrReturnSaleTransaction,
} from "@/lib/services/pos-sales.service";
import { createExpenseTransaction } from "@/lib/services/expense.service";
import { createCashTransfer } from "@/lib/services/cash-bank.service";
import {
  getTrialBalanceReport,
  getIncomeStatementReport,
  getBalanceSheetReport,
  getCashFlowReport,
} from "@/lib/services/report.service";
import {
  exportDatabaseBackup,
  restoreDatabaseBackup,
} from "@/lib/services/backup.service";

describe("Integration Tests: 16 Skenario Validasi Akuntansi, Persediaan, HPP, Laporan & Backup", () => {
  let userId: string;
  let cashKasirId: string;
  let bankBcaId: string;
  let supplierId: string;
  let unitKgId: string;
  let unitGramId: string;
  let unitBuahId: string;
  let unitPorsiId: string;
  let ingBerasId: string;
  let ingAyamId: string;
  let ingBoxId: string;
  let menuAId: string;
  let recipeAId: string;

  beforeAll(async () => {
    // Bersihkan database test
    await prisma.auditLog.deleteMany();
    await prisma.depreciationRecord.deleteMany();
    await prisma.fixedAsset.deleteMany();
    await prisma.bankReconciliation.deleteMany();
    await prisma.cashTransfer.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.expense.deleteMany();
    await prisma.saleItem.deleteMany();
    await prisma.sale.deleteMany();
    await prisma.inventoryMovement.deleteMany();
    await prisma.inventoryBatch.deleteMany();
    await prisma.purchaseItem.deleteMany();
    await prisma.purchase.deleteMany();
    await prisma.journalEntry.deleteMany();
    await prisma.journal.updateMany({ data: { reversalOfJournalId: null } });
    await prisma.journal.deleteMany();
    await prisma.recipeItem.deleteMany();
    await prisma.recipe.deleteMany();
    await prisma.unitConversion.deleteMany();
    await prisma.ingredient.deleteMany();
    await prisma.product.deleteMany();
    await prisma.productCategory.deleteMany();
    await prisma.supplier.deleteMany();
    await prisma.cashAccount.deleteMany();
    await prisma.account.updateMany({ data: { parentId: null } });
    await prisma.account.deleteMany();
    await prisma.unit.deleteMany();
    await prisma.setting.deleteMany();
    await prisma.businessProfile.deleteMany();
    await prisma.user.deleteMany();

    const user = await prisma.user.create({
      data: {
        email: "test@culinaledger.id",
        username: "tester",
        name: "Penguji Akuntansi",
        passwordHash: await hashPassword("secret123"),
        role: "OWNER",
      },
    });
    userId = user.id;

    await prisma.setting.createMany({
      data: [
        { key: "inventory_valuation_method", value: "WEIGHTED_AVERAGE", group: "INVENTORY" },
        { key: "allow_negative_stock", value: "false", group: "INVENTORY" },
        { key: "tax_enabled", value: "false", group: "TAX" },
        { key: "tax_rate", value: "0", group: "TAX" },
      ],
    });

    // Units & 1 kg = 1.000 gram conversion
    const uGram = await prisma.unit.create({ data: { code: "g", name: "Gram", category: "WEIGHT", isBase: true } });
    const uKg = await prisma.unit.create({ data: { code: "kg", name: "Kilogram", category: "WEIGHT" } });
    const uBuah = await prisma.unit.create({ data: { code: "buah", name: "Buah", category: "COUNT", isBase: true } });
    const uPorsi = await prisma.unit.create({ data: { code: "porsi", name: "Porsi", category: "COUNT", isBase: true } });
    unitGramId = uGram.id;
    unitKgId = uKg.id;
    unitBuahId = uBuah.id;
    unitPorsiId = uPorsi.id;

    await prisma.unitConversion.create({
      data: { fromUnitId: unitKgId, toUnitId: unitGramId, factor: "1000" },
    });

    // Core Chart of Accounts
    await prisma.account.createMany({
      data: [
        { code: SYSTEM_ACCOUNTS.CASH_MAIN, name: "Kas Tunai", type: "ASSET", normalBalance: "DEBIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.BANK_MAIN, name: "Bank BCA", type: "ASSET", normalBalance: "DEBIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.ACCOUNTS_RECEIVABLE, name: "Piutang Usaha", type: "ASSET", normalBalance: "DEBIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.INVENTORY_RAW, name: "Persediaan Bahan Baku", type: "ASSET", normalBalance: "DEBIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.ACCOUNTS_PAYABLE, name: "Utang Usaha", type: "LIABILITY", normalBalance: "CREDIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.TAX_PAYABLE, name: "Utang Pajak", type: "LIABILITY", normalBalance: "CREDIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.ACCRUED_EXPENSE, name: "Beban Masih Harus Dibayar", type: "LIABILITY", normalBalance: "CREDIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.OWNER_CAPITAL, name: "Modal Pemilik", type: "EQUITY", normalBalance: "CREDIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.OWNER_DRAWING, name: "Prive", type: "EQUITY", normalBalance: "DEBIT", isContra: true, isSystem: true },
        { code: SYSTEM_ACCOUNTS.RETAINED_EARNINGS, name: "Saldo Laba Ditahan", type: "EQUITY", normalBalance: "CREDIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.SALES_REVENUE, name: "Pendapatan Penjualan", type: "REVENUE", normalBalance: "CREDIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.SALES_DISCOUNT, name: "Potongan Penjualan", type: "REVENUE", normalBalance: "DEBIT", isContra: true, isSystem: true },
        { code: SYSTEM_ACCOUNTS.SALES_RETURN, name: "Retur Penjualan", type: "REVENUE", normalBalance: "DEBIT", isContra: true, isSystem: true },
        { code: SYSTEM_ACCOUNTS.COGS_MAIN, name: "Harga Pokok Penjualan", type: "COGS", normalBalance: "DEBIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.INVENTORY_SHRINKAGE, name: "Beban Selisih Persediaan", type: "COGS", normalBalance: "DEBIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.ALLOCATED_DIRECT_COST_RECOVERY, name: "Alokasi Biaya Produksi ke HPP", type: "EXPENSE", normalBalance: "CREDIT", isContra: true, isSystem: true },
        { code: SYSTEM_ACCOUNTS.EXPENSE_ELECTRICITY, name: "Beban Listrik", type: "EXPENSE", normalBalance: "DEBIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.OTHER_INCOME, name: "Pendapatan Lainnya", type: "OTHER_INCOME", normalBalance: "CREDIT", isSystem: true },
        { code: SYSTEM_ACCOUNTS.OTHER_EXPENSE_BANK, name: "Beban Admin Bank", type: "OTHER_EXPENSE", normalBalance: "DEBIT", isSystem: true },
      ],
    });

    const accKas = await prisma.account.findUniqueOrThrow({ where: { code: SYSTEM_ACCOUNTS.CASH_MAIN } });
    const accBank = await prisma.account.findUniqueOrThrow({ where: { code: SYSTEM_ACCOUNTS.BANK_MAIN } });

    const caKas = await prisma.cashAccount.create({
      data: { code: "KAS-T1", name: "Kasir", accountType: "CASH", glAccountId: accKas.id, isDefault: true },
    });
    const caBank = await prisma.cashAccount.create({
      data: { code: "BNK-T1", name: "BCA", accountType: "BANK", glAccountId: accBank.id, isDefault: true },
    });
    cashKasirId = caKas.id;
    bankBcaId = caBank.id;

    // Setoran Modal Awal Rp 20.000.000 (Rp 10jt Kas, Rp 10jt Bank)
    await prisma.$transaction(async (tx) => {
      await createPostedJournal(tx, {
        journalType: "CASH_RECEIPT",
        transactionDate: new Date("2026-12-01T08:00:00Z"),
        description: "Setoran Modal Awal",
        createdById: userId,
        lines: [
          { accountCode: SYSTEM_ACCOUNTS.CASH_MAIN, debit: 10000000, credit: 0 },
          { accountCode: SYSTEM_ACCOUNTS.BANK_MAIN, debit: 10000000, credit: 0 },
          { accountCode: SYSTEM_ACCOUNTS.OWNER_CAPITAL, debit: 0, credit: 20000000 },
        ],
      });
    });

    const sup = await prisma.supplier.create({
      data: { code: "SUP-T1", name: "Pemasok Utama", paymentTermDays: 7 },
    });
    supplierId = sup.id;

    const beras = await prisma.ingredient.create({
      data: { code: "ING-BERAS", name: "Beras", baseUnitId: unitGramId, minimumStock: "1000" },
    });
    const ayam = await prisma.ingredient.create({
      data: { code: "ING-AYAM", name: "Ayam", baseUnitId: unitGramId, minimumStock: "1000" },
    });
    const box = await prisma.ingredient.create({
      data: { code: "ING-BOX", name: "Box Kemasan", baseUnitId: unitBuahId, minimumStock: "10" },
    });
    ingBerasId = beras.id;
    ingAyamId = ayam.id;
    ingBoxId = box.id;

    const cat = await prisma.productCategory.create({
      data: { code: "CAT-MKN", name: "Makanan", type: "FOOD" },
    });

    const menuA = await prisma.product.create({
      data: {
        sku: "MENU-A",
        name: "Menu A - Nasi Ayam Spesial",
        categoryId: cat.id,
        unitId: unitPorsiId,
        sellingPrice: "30000",
      },
    });
    menuAId = menuA.id;

    const recipe = await prisma.recipe.create({
      data: {
        productId: menuAId,
        name: "Resep Menu A",
        portionYield: "1",
        packagingCost: "0",
        overheadCost: "1000", // Biaya produksi langsung dialokasikan Rp 1.000/porsi
        items: {
          create: [
            { ingredientId: ingBerasId, quantity: "200", unitId: unitGramId },
            { ingredientId: ingAyamId, quantity: "100", unitId: unitGramId },
            { ingredientId: ingBoxId, quantity: "1", unitId: unitBuahId },
          ],
        },
      },
    });
    recipeAId = recipe.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("3 & 4. Pembelian Tunai & Pembelian Kredit memperbarui Persediaan, Kas/Utang, dan Konversi Satuan (kg -> g)", async () => {
    // Pembelian Tunai: 10 kg Beras @ Rp 15.000/kg (= 10.000g @ Rp 15/g = Rp 150.000) + 100 Box @ Rp 1.000 (= Rp 100.000) -> Total Rp 250.000 Tunai
    await prisma.$transaction(async (tx) => {
      await createPurchaseTransaction(tx, {
        supplierId,
        purchaseDate: new Date("2026-12-02T09:00:00Z"),
        paymentMethod: "CASH",
        cashAccountId: cashKasirId,
        userId,
        items: [
          { ingredientId: ingBerasId, quantity: 10, unitId: unitKgId, unitPrice: 15000 },
          { ingredientId: ingBoxId, quantity: 100, unitId: unitBuahId, unitPrice: 1000 },
        ],
      });
    });

    const berasAfter = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingBerasId } });
    expect(D(berasAfter.currentStock).toNumber()).toBe(10000); // 10 kg = 10.000 gram!
    expect(D(berasAfter.averageCost).toNumber()).toBe(15); // Rp 15 / gram

    // Pembelian Kredit: 5 kg Ayam @ Rp 40.000/kg (= 5.000g @ Rp 40/g = Rp 200.000) secara Kredit!
    const creditPurchase = await prisma.$transaction(async (tx) =>
      createPurchaseTransaction(tx, {
        supplierId,
        purchaseDate: new Date("2026-12-02T10:00:00Z"),
        paymentMethod: "CREDIT",
        paidAmount: 0,
        userId,
        items: [{ ingredientId: ingAyamId, quantity: 5, unitId: unitKgId, unitPrice: 40000 }],
      })
    );

    expect(creditPurchase?.paymentStatus).toBe("UNPAID");
    expect(D(creditPurchase?.balanceDue).toNumber()).toBe(200000);

    // Validasi: Persediaan bertambah (150.000 + 100.000 + 200.000 = 450.000) dan Utang bertambah (200.000)
    const bs = await getBalanceSheetReport(new Date("2026-12-02T23:59:59Z"));
    const invRow = bs.assets.find((a) => a.code === SYSTEM_ACCOUNTS.INVENTORY_RAW);
    const apRow = bs.liabilities.find((l) => l.code === SYSTEM_ACCOUNTS.ACCOUNTS_PAYABLE);
    expect(invRow?.amount).toBe(450000);
    expect(apRow?.amount).toBe(200000);
    expect(bs.summary.isBalanced).toBe(true);
  });

  it("7. Perhitungan HPP Resep otomatis akurat", async () => {
    // Menu A = 200g Beras (@15 = 3.000) + 100g Ayam (@40 = 4.000) + 1 Box (@1.000 = 1.000) + Overhead (1.000) = Rp 9.000/porsi!
    const hppRes = await prisma.$transaction((tx) => recalculateRecipeHpp(tx, recipeAId));
    expect(hppRes.materialCost).toBe(8000);
    expect(hppRes.overheadCost).toBe(1000);
    expect(hppRes.hppPerPortion).toBe(9000);
    // Harga jual 30.000, HPP 9.000 -> Margin = (21.000 / 30.000) * 100% = 70%
    expect(hppRes.profitMargin).toBe(70);
  });

  it("1, 5 & 10. Penjualan Tunai 2 porsi mengalikan konsumsi bahan x2 dan memposting Jurnal Penjualan & HPP terpisah", async () => {
    const sale = await prisma.$transaction((tx) =>
      createSaleTransaction(tx, {
        saleDate: new Date("2026-12-03T12:00:00Z"),
        paymentMethod: "CASH",
        cashAccountId: cashKasirId,
        userId,
        items: [{ productId: menuAId, quantity: 2 }], // 2 porsi @ 30.000 = 60.000
      })
    );

    expect(sale).toBeTruthy();
    expect(D(sale!.totalAmount).toNumber()).toBe(60000);
    expect(D(sale!.totalCogs).toNumber()).toBe(18000); // 2 x 9.000 = 18.000
    expect(D(sale!.grossProfit).toNumber()).toBe(42000); // 60.000 - 18.000 = 42.000

    // Jurnal Penjualan & Jurnal HPP tercatat secara TERPISAH!
    expect(sale!.journalId).toBeTruthy();
    expect(sale!.cogsJournalId).toBeTruthy();
    expect(sale!.journalId).not.toBe(sale!.cogsJournalId);

    // Konsumsi setiap bahan dikalikan 2:
    // Beras: 10.000 - (200 x 2) = 9.600g
    // Ayam: 5.000 - (100 x 2) = 4.800g
    // Box: 100 - (1 x 2) = 98 buah
    const [beras, ayam, box] = await Promise.all([
      prisma.ingredient.findUniqueOrThrow({ where: { id: ingBerasId } }),
      prisma.ingredient.findUniqueOrThrow({ where: { id: ingAyamId } }),
      prisma.ingredient.findUniqueOrThrow({ where: { id: ingBoxId } }),
    ]);
    expect(D(beras.currentStock).toNumber()).toBe(9600);
    expect(D(ayam.currentStock).toNumber()).toBe(4800);
    expect(D(box.currentStock).toNumber()).toBe(98);
  });

  it("2. Penjualan Kredit mencatat Piutang Usaha dan tetap mengakui HPP secara akrual", async () => {
    const creditSale = await prisma.$transaction((tx) =>
      createSaleTransaction(tx, {
        saleDate: new Date("2026-12-03T15:00:00Z"),
        customerName: "Pelanggan Katering",
        paymentMethod: "CREDIT",
        paidAmount: 0,
        userId,
        items: [{ productId: menuAId, quantity: 3 }], // 3 porsi @ 30.000 = 90.000, HPP = 27.000
      })
    );

    expect(creditSale?.paymentStatus).toBe("UNPAID");
    expect(D(creditSale?.balanceDue).toNumber()).toBe(90000);
    expect(D(creditSale?.totalCogs).toNumber()).toBe(27000);
  });

  it("6. Penyesuaian Stok (Stok Opname) mengoreksi stok dan membuat Jurnal Penyesuaian", async () => {
    // Beras saat ini: 9.600 - (3 x 200 = 600) = 9.000g. Misal stok fisik ditemukan 8.900g (selisih kurang 100g @ Rp 15 = Rp 1.500)
    const opnameRes = await prisma.$transaction((tx) =>
      performStockOpnameAdjustment(tx, {
        adjustmentDate: new Date("2026-12-04T09:00:00Z"),
        userId,
        items: [{ ingredientId: ingBerasId, physicalStockBase: 8900, reason: "Susut penyimpanan" }],
      })
    );

    expect(opnameRes.journal).toBeTruthy();
    expect(D(opnameRes.journal!.totalDebit).toNumber()).toBe(1500);
    const beras = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingBerasId } });
    expect(D(beras.currentStock).toNumber()).toBe(8900);
  });

  it("8, 9, 11 & 12. Laba Kotor, Laba Bersih, Transfer Kas, Neraca Saldo & Persamaan Neraca (Aset = Liabilitas + Ekuitas)", async () => {
    // Catat Beban Listrik Rp 20.000 & Transfer Kas ke Bank Rp 500.000 (transfer tidak boleh memengaruhi Laba!)
    await prisma.$transaction(async (tx) => {
      await createExpenseTransaction(tx, {
        expenseDate: new Date("2026-12-04T12:00:00Z"),
        category: "ELECTRICITY",
        description: "Bayar Listrik",
        amount: 20000,
        paymentMethod: "CASH",
        cashAccountId: cashKasirId,
        userId,
      });

      await createCashTransfer(tx, {
        transferDate: new Date("2026-12-04T14:00:00Z"),
        fromAccountId: cashKasirId,
        toAccountId: bankBcaId,
        amount: 500000,
        userId,
      });
    });

    const range = {
      startDate: new Date("2026-12-01T00:00:00Z"),
      endDate: new Date("2026-12-31T23:59:59Z"),
    };

    const [tb, isReport, bsReport, cfReport] = await Promise.all([
      getTrialBalanceReport(range),
      getIncomeStatementReport(range),
      getBalanceSheetReport(range.endDate),
      getCashFlowReport(range),
    ]);

    // Total Penjualan = 60.000 + 90.000 = 150.000
    // Total HPP = 45.000 (5 porsi x 9.000) + 1.500 (Selisih Opname) = 46.500 -> Laba Kotor = 103.500
    // Beban Operasional = 20.000 (Listrik) - 5.000 (Alokasi Produksi ke HPP) = 15.000 -> Laba Bersih = 88.500
    expect(tb.totals.isBalanced).toBe(true);
    expect(tb.totals.endingDebit).toBe(tb.totals.endingCredit);

    expect(isReport.summary.netSales).toBe(150000);
    expect(isReport.summary.totalCogs).toBe(46500);
    expect(isReport.summary.grossProfit).toBe(103500);
    expect(isReport.summary.totalOperationalExpense).toBe(15000);
    expect(isReport.summary.netProfit).toBe(88500);

    // Persamaan Dasar Akuntansi WAJIB SEIMBANG: Total Aset === Total Liabilitas + Ekuitas!
    expect(bsReport.summary.isBalanced).toBe(true);
    expect(bsReport.summary.totalAssets).toBe(bsReport.summary.totalLiabilitiesAndEquity);

    // Saldo Kas Akhir di Laporan Arus Kas cocok dengan jumlah Kas + Bank
    const cashAccounts = await prisma.cashAccount.findMany();
    const totalCashSubledger = cashAccounts.reduce((s, c) => s + D(c.currentBalance).toNumber(), 0);
    expect(cfReport.summary.endingCash).toBe(totalCashSubledger);
    // Pastikan Laba Kotor TIDAK SAMA dengan Saldo Kas!
    expect(isReport.summary.grossProfit).not.toBe(totalCashSubledger);
  });

  it("13 & 14. Pembatalan Penjualan & Retur Barang mengembalikan stok bahan baku dan mengoreksi jurnal secara seimbang", async () => {
    const berasBefore = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingBerasId } });
    const stockBefore = D(berasBefore.currentStock).toNumber();

    // Buat penjualan 1 porsi lalu batalkan (VOID)
    const saleToVoid = await prisma.$transaction((tx) =>
      createSaleTransaction(tx, {
        saleDate: new Date("2026-12-05T10:00:00Z"),
        paymentMethod: "CASH",
        cashAccountId: cashKasirId,
        userId,
        items: [{ productId: menuAId, quantity: 1 }],
      })
    );

    const berasMid = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingBerasId } });
    expect(D(berasMid.currentStock).toNumber()).toBe(stockBefore - 200);

    await prisma.$transaction((tx) =>
      cancelOrReturnSaleTransaction(tx, {
        saleId: saleToVoid!.id,
        mode: "VOID",
        reason: "Salah input pesanan",
        userId,
      })
    );

    const berasAfterVoid = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingBerasId } });
    expect(D(berasAfterVoid.currentStock).toNumber()).toBe(stockBefore);

    // Buat penjualan 1 porsi lalu lakukan Retur Barang (RETURN)
    const saleToReturn = await prisma.$transaction((tx) =>
      createSaleTransaction(tx, {
        saleDate: new Date("2026-12-05T11:00:00Z"),
        paymentMethod: "CASH",
        cashAccountId: cashKasirId,
        userId,
        items: [{ productId: menuAId, quantity: 1 }],
      })
    );

    await prisma.$transaction((tx) =>
      cancelOrReturnSaleTransaction(tx, {
        saleId: saleToReturn!.id,
        mode: "RETURN",
        reason: "Kemasan penyok, dikembalikan pelanggan",
        userId,
      })
    );

    const berasAfterReturn = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingBerasId } });
    expect(D(berasAfterReturn.currentStock).toNumber()).toBe(stockBefore);

    const bsAfter = await getBalanceSheetReport(new Date("2026-12-31T23:59:59Z"));
    expect(bsAfter.summary.isBalanced).toBe(true);
  });

  it("16. Backup dan Restore database memulihkan seluruh 28 tabel tanpa kehilangan integritas", async () => {
    const backup = await exportDatabaseBackup(userId);
    expect(backup.meta.app).toBe("CulinaLedger");
    expect(backup.data.accounts.length).toBeGreaterThan(10);

    const bsBefore = await getBalanceSheetReport(new Date("2026-12-31T23:59:59Z"));

    const restoreRes = await restoreDatabaseBackup(backup, userId);
    expect(restoreRes.restoredAt).toBeTruthy();

    const bsAfterRestore = await getBalanceSheetReport(new Date("2026-12-31T23:59:59Z"));
    expect(bsAfterRestore.summary.totalAssets).toBe(bsBefore.summary.totalAssets);
    expect(bsAfterRestore.summary.isBalanced).toBe(true);
  });
});
