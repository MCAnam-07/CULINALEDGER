import { prisma } from "@/lib/db";
import { D, roundMoney, roundQty } from "@/lib/decimal";
import { createPostedJournal } from "./accounting.service";
import { receiveInventoryStock } from "./inventory.service";
import { recordAuditLog } from "./audit.service";

export interface CulinaLedgerBackupPayload {
  meta: {
    app: "CulinaLedger";
    version: string;
    exportedAt: string;
  };
  data: {
    users: unknown[];
    businessProfiles: unknown[];
    settings: unknown[];
    units: unknown[];
    accounts: unknown[];
    cashAccounts: unknown[];
    productCategories: unknown[];
    products: unknown[];
    ingredients: unknown[];
    unitConversions: unknown[];
    recipes: unknown[];
    recipeItems: unknown[];
    suppliers: unknown[];
    journals: unknown[];
    journalEntries: unknown[];
    purchases: unknown[];
    purchaseItems: unknown[];
    inventoryBatches: unknown[];
    inventoryMovements: unknown[];
    sales: unknown[];
    saleItems: unknown[];
    payments: unknown[];
    expenses: unknown[];
    cashTransfers: unknown[];
    bankReconciliations: unknown[];
    fixedAssets: unknown[];
    depreciationRecords: unknown[];
    auditLogs: unknown[];
  };
}

/**
 * Ekspor seluruh isi database CulinaLedger (28 tabel) menjadi snapshot JSON utuh.
 */
export async function exportDatabaseBackup(userId?: string | null): Promise<CulinaLedgerBackupPayload> {
  const [
    users,
    businessProfiles,
    settings,
    units,
    accounts,
    cashAccounts,
    productCategories,
    products,
    ingredients,
    unitConversions,
    recipes,
    recipeItems,
    suppliers,
    journals,
    journalEntries,
    purchases,
    purchaseItems,
    inventoryBatches,
    inventoryMovements,
    sales,
    saleItems,
    payments,
    expenses,
    cashTransfers,
    bankReconciliations,
    fixedAssets,
    depreciationRecords,
    auditLogs,
  ] = await Promise.all([
    prisma.user.findMany(),
    prisma.businessProfile.findMany(),
    prisma.setting.findMany(),
    prisma.unit.findMany(),
    prisma.account.findMany(),
    prisma.cashAccount.findMany(),
    prisma.productCategory.findMany(),
    prisma.product.findMany(),
    prisma.ingredient.findMany(),
    prisma.unitConversion.findMany(),
    prisma.recipe.findMany(),
    prisma.recipeItem.findMany(),
    prisma.supplier.findMany(),
    prisma.journal.findMany(),
    prisma.journalEntry.findMany(),
    prisma.purchase.findMany(),
    prisma.purchaseItem.findMany(),
    prisma.inventoryBatch.findMany(),
    prisma.inventoryMovement.findMany(),
    prisma.sale.findMany(),
    prisma.saleItem.findMany(),
    prisma.payment.findMany(),
    prisma.expense.findMany(),
    prisma.cashTransfer.findMany(),
    prisma.bankReconciliation.findMany(),
    prisma.fixedAsset.findMany(),
    prisma.depreciationRecord.findMany(),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 1000 }),
  ]);

  await prisma.auditLog.create({
    data: {
      userId: userId ?? null,
      action: "BACKUP",
      module: "SETTINGS",
      entityType: "Database",
      description: "Backup penuh database CulinaLedger berhasil diunduh.",
    },
  });

  return {
    meta: {
      app: "CulinaLedger",
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
    },
    data: {
      users,
      businessProfiles,
      settings,
      units,
      accounts,
      cashAccounts,
      productCategories,
      products,
      ingredients,
      unitConversions,
      recipes,
      recipeItems,
      suppliers,
      journals,
      journalEntries,
      purchases,
      purchaseItems,
      inventoryBatches,
      inventoryMovements,
      sales,
      saleItems,
      payments,
      expenses,
      cashTransfers,
      bankReconciliations,
      fixedAssets,
      depreciationRecords,
      auditLogs,
    },
  };
}

/**
 * Restore penuh database CulinaLedger secara atomik dalam satu transaksi database.
 * Jika terjadi kegagalan validasi di tengah jalan, data lama tidak akan rusak (rollback otomatis).
 */
export async function restoreDatabaseBackup(
  backup: CulinaLedgerBackupPayload,
  userId?: string | null
) {
  if (!backup?.meta || backup.meta.app !== "CulinaLedger" || !backup.data) {
    throw new Error("Format berkas backup tidak valid atau bukan berasal dari CulinaLedger.");
  }

  const d = backup.data;

  await prisma.$transaction(
    async (tx) => {
      // 1. Bersihkan tabel dari child ke parent sesuai urutan foreign-key
      await tx.auditLog.deleteMany();
      await tx.depreciationRecord.deleteMany();
      await tx.fixedAsset.deleteMany();
      await tx.bankReconciliation.deleteMany();
      await tx.cashTransfer.deleteMany();
      await tx.payment.deleteMany();
      await tx.expense.deleteMany();
      await tx.saleItem.deleteMany();
      await tx.sale.deleteMany();
      await tx.inventoryMovement.deleteMany();
      await tx.inventoryBatch.deleteMany();
      await tx.purchaseItem.deleteMany();
      await tx.purchase.deleteMany();
      await tx.journalEntry.deleteMany();
      // Putuskan self-relation reversalOfJournalId terlebih dahulu sebelum hapus journals
      await tx.journal.updateMany({ data: { reversalOfJournalId: null } });
      await tx.journal.deleteMany();
      await tx.recipeItem.deleteMany();
      await tx.recipe.deleteMany();
      await tx.unitConversion.deleteMany();
      await tx.ingredient.deleteMany();
      await tx.product.deleteMany();
      await tx.productCategory.deleteMany();
      await tx.supplier.deleteMany();
      await tx.cashAccount.deleteMany();
      await tx.account.updateMany({ data: { parentId: null } });
      await tx.account.deleteMany();
      await tx.unit.deleteMany();
      await tx.setting.deleteMany();
      await tx.businessProfile.deleteMany();
      if (Array.isArray(d.users) && d.users.length > 0) {
        await tx.user.deleteMany();
      }

      // 2. Pulihkan dari parent ke child
      if (d.users?.length) await tx.user.createMany({ data: d.users as never[] });
      if (d.businessProfiles?.length)
        await tx.businessProfile.createMany({ data: d.businessProfiles as never[] });
      if (d.settings?.length) await tx.setting.createMany({ data: d.settings as never[] });
      if (d.units?.length) await tx.unit.createMany({ data: d.units as never[] });

      if (d.accounts?.length) {
        const accWithoutParent = (d.accounts as Array<Record<string, unknown>>).map((a) => ({
          ...a,
          parentId: null,
        }));
        await tx.account.createMany({ data: accWithoutParent as never[] });
        for (const a of d.accounts as Array<Record<string, unknown>>) {
          if (a.parentId) {
            await tx.account.update({
              where: { id: String(a.id) },
              data: { parentId: String(a.parentId) },
            });
          }
        }
      }

      if (d.cashAccounts?.length)
        await tx.cashAccount.createMany({ data: d.cashAccounts as never[] });
      if (d.productCategories?.length)
        await tx.productCategory.createMany({ data: d.productCategories as never[] });
      if (d.products?.length) await tx.product.createMany({ data: d.products as never[] });
      if (d.ingredients?.length) await tx.ingredient.createMany({ data: d.ingredients as never[] });
      if (d.unitConversions?.length)
        await tx.unitConversion.createMany({ data: d.unitConversions as never[] });
      if (d.recipes?.length) await tx.recipe.createMany({ data: d.recipes as never[] });
      if (d.recipeItems?.length) await tx.recipeItem.createMany({ data: d.recipeItems as never[] });
      if (d.suppliers?.length) await tx.supplier.createMany({ data: d.suppliers as never[] });

      if (d.journals?.length) {
        const journalsNoRev = (d.journals as Array<Record<string, unknown>>).map((j) => ({
          ...j,
          reversalOfJournalId: null,
        }));
        await tx.journal.createMany({ data: journalsNoRev as never[] });
        for (const j of d.journals as Array<Record<string, unknown>>) {
          if (j.reversalOfJournalId) {
            await tx.journal.update({
              where: { id: String(j.id) },
              data: { reversalOfJournalId: String(j.reversalOfJournalId) },
            });
          }
        }
      }

      if (d.journalEntries?.length)
        await tx.journalEntry.createMany({ data: d.journalEntries as never[] });
      if (d.purchases?.length) await tx.purchase.createMany({ data: d.purchases as never[] });
      if (d.purchaseItems?.length)
        await tx.purchaseItem.createMany({ data: d.purchaseItems as never[] });
      if (d.inventoryBatches?.length)
        await tx.inventoryBatch.createMany({ data: d.inventoryBatches as never[] });
      if (d.inventoryMovements?.length)
        await tx.inventoryMovement.createMany({ data: d.inventoryMovements as never[] });
      if (d.sales?.length) await tx.sale.createMany({ data: d.sales as never[] });
      if (d.saleItems?.length) await tx.saleItem.createMany({ data: d.saleItems as never[] });
      if (d.payments?.length) await tx.payment.createMany({ data: d.payments as never[] });
      if (d.expenses?.length) await tx.expense.createMany({ data: d.expenses as never[] });
      if (d.cashTransfers?.length)
        await tx.cashTransfer.createMany({ data: d.cashTransfers as never[] });
      if (d.bankReconciliations?.length)
        await tx.bankReconciliation.createMany({ data: d.bankReconciliations as never[] });
      if (d.fixedAssets?.length) await tx.fixedAsset.createMany({ data: d.fixedAssets as never[] });
      if (d.depreciationRecords?.length)
        await tx.depreciationRecord.createMany({ data: d.depreciationRecords as never[] });

      const validUser = userId
        ? await tx.user.findUnique({ where: { id: userId } })
        : null;

      await recordAuditLog(tx, {
        userId: validUser?.id ?? null,
        action: "RESTORE",
        module: "SETTINGS",
        entityType: "Database",
        description: `Database berhasil dipulihkan dari berkas backup tanggal ${backup.meta.exportedAt}.`,
      });
    },
    { timeout: 60000 }
  );

  return { restoredAt: new Date().toISOString() };
}

/**
 * Impor CSV Daftar Bahan Baku (beserta opsional Stok Awal)
 */
export async function importIngredientsRows(
  rows: Array<{
    code: string;
    name: string;
    category?: string;
    unitCode: string;
    minimumStock?: string | number;
    openingStock?: string | number;
    unitCost?: string | number;
  }>,
  userId?: string | null
) {
  return prisma.$transaction(async (tx) => {
    let importedCount = 0;
    let openingStockValue = D(0);

    for (const r of rows) {
      if (!r.code || !r.name || !r.unitCode) continue;
      const unit = await tx.unit.findUnique({ where: { code: r.unitCode.trim() } });
      if (!unit) {
        throw new Error(
          `Satuan "${r.unitCode}" pada bahan "${r.name}" tidak ditemukan. Gunakan kode satuan valid (misal: kg, g, L, mL, buah).`
        );
      }

      const minStock = roundQty(r.minimumStock || 0);
      const openStock = roundQty(r.openingStock || 0);
      const unitCost = D(r.unitCost || 0);

      const ingredient = await tx.ingredient.upsert({
        where: { code: r.code.trim() },
        update: {
          name: r.name.trim(),
          category: r.category?.trim() || "Bahan Utama",
          minimumStock: minStock.toFixed(4),
        },
        create: {
          code: r.code.trim(),
          name: r.name.trim(),
          category: r.category?.trim() || "Bahan Utama",
          baseUnitId: unit.id,
          currentStock: "0.0000",
          minimumStock: minStock.toFixed(4),
          averageCost: unitCost.toFixed(4),
          lastPurchaseCost: unitCost.toFixed(4),
        },
      });

      if (openStock.gt(0) && unitCost.gt(0) && D(ingredient.currentStock).eq(0)) {
        const totalCost = roundMoney(openStock.mul(unitCost));
        await receiveInventoryStock(tx, {
          ingredientId: ingredient.id,
          quantity: openStock.toString(),
          unitId: unit.id,
          totalLandedCost: totalCost.toString(),
          movementType: "OPENING",
          referenceType: "CSV_IMPORT",
          reason: "Impor stok awal bahan baku CSV",
          userId,
        });
        openingStockValue = openingStockValue.plus(totalCost);
      }

      importedCount++;
    }

    if (openingStockValue.gt(0)) {
      await createPostedJournal(tx, {
        journalType: "ADJUSTMENT",
        transactionDate: new Date(),
        description: "Jurnal Saldo Awal Persediaan Bahan Baku (Impor CSV)",
        referenceType: "OPENING_INVENTORY_IMPORT",
        createdById: userId,
        lines: [
          {
            accountCode: "1-1401",
            description: "Saldo awal persediaan bahan baku impor CSV",
            debit: openingStockValue.toFixed(2),
            credit: 0,
          },
          {
            accountCode: "3-1101",
            description: "Penyesuaian modal awal atas impor persediaan",
            debit: 0,
            credit: openingStockValue.toFixed(2),
          },
        ],
      });
    }

    await recordAuditLog(tx, {
      userId,
      action: "IMPORT",
      module: "INVENTORY",
      entityType: "Ingredient",
      description: `Impor CSV ${importedCount} bahan baku berhasil diproses.`,
    });

    return { importedCount, openingStockValue: openingStockValue.toNumber() };
  });
}

/**
 * Impor CSV Daftar Produk / Menu
 */
export async function importProductsRows(
  rows: Array<{
    sku: string;
    name: string;
    categoryCode: string;
    unitCode: string;
    sellingPrice: string | number;
    productType?: "FOOD" | "BEVERAGE" | "ADDON";
  }>,
  userId?: string | null
) {
  return prisma.$transaction(async (tx) => {
    let importedCount = 0;

    for (const r of rows) {
      if (!r.sku || !r.name || !r.categoryCode || !r.unitCode) continue;
      const [cat, unit] = await Promise.all([
        tx.productCategory.findUnique({ where: { code: r.categoryCode.trim() } }),
        tx.unit.findUnique({ where: { code: r.unitCode.trim() } }),
      ]);

      if (!cat) throw new Error(`Kode kategori "${r.categoryCode}" tidak ditemukan.`);
      if (!unit) throw new Error(`Kode satuan "${r.unitCode}" tidak ditemukan.`);

      const price = roundMoney(r.sellingPrice || 0);

      await tx.product.upsert({
        where: { sku: r.sku.trim() },
        update: {
          name: r.name.trim(),
          categoryId: cat.id,
          unitId: unit.id,
          sellingPrice: price.toFixed(2),
        },
        create: {
          sku: r.sku.trim(),
          name: r.name.trim(),
          categoryId: cat.id,
          unitId: unit.id,
          productType: r.productType || cat.type,
          sellingPrice: price.toFixed(2),
          status: "ACTIVE",
        },
      });
      importedCount++;
    }

    await recordAuditLog(tx, {
      userId,
      action: "IMPORT",
      module: "PRODUCTS",
      entityType: "Product",
      description: `Impor CSV ${importedCount} produk/menu berhasil diproses.`,
    });

    return { importedCount };
  });
}

/**
 * Impor CSV Saldo Awal Akun (memastikan keseimbangan Debit = Kredit melalui Jurnal Saldo Awal)
 */
export async function importOpeningBalancesRows(
  rows: Array<{
    accountCode: string;
    debit: string | number;
    credit: string | number;
  }>,
  openingDate: Date,
  userId?: string | null
) {
  return prisma.$transaction(async (tx) => {
    const lines = rows
      .filter((r) => r.accountCode && (D(r.debit).gt(0) || D(r.credit).gt(0)))
      .map((r) => ({
        accountCode: r.accountCode.trim(),
        description: `Impor Saldo Awal Akun ${r.accountCode.trim()}`,
        debit: roundMoney(r.debit || 0).toFixed(2),
        credit: roundMoney(r.credit || 0).toFixed(2),
      }));

    if (lines.length < 2) {
      throw new Error("Impor saldo awal membutuhkan minimal 2 baris akun yang seimbang (Debit = Kredit).");
    }

    const journal = await createPostedJournal(tx, {
      journalType: "GENERAL",
      transactionDate: openingDate,
      description: "Jurnal Impor Saldo Awal Pembukuan",
      referenceType: "OPENING_BALANCE_IMPORT",
      createdById: userId,
      lines,
    });

    await recordAuditLog(tx, {
      userId,
      action: "IMPORT",
      module: "ACCOUNTING",
      entityType: "Journal",
      entityId: journal.id,
      description: `Impor CSV Saldo Awal berhasil (${lines.length} akun, Jurnal ${journal.journalNumber}).`,
    });

    return journal;
  });
}
