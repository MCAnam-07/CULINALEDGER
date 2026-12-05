import { PrismaTx } from "@/lib/db";
import { D, roundMoney } from "@/lib/decimal";
import { generateDocNumber } from "@/lib/format";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal, getAccountByCodeOrThrow } from "./accounting.service";
import { recordAuditLog } from "./audit.service";

export interface CreateFixedAssetInput {
  assetCode?: string;
  name: string;
  category: string;
  purchaseDate: Date;
  acquisitionCost: number | string;
  usefulLifeMonths: number;
  salvageValue?: number | string;
  assetAccountCode?: string;
  cashAccountId?: string | null;
  isOpeningAsset?: boolean;
  initialAccumulatedDep?: number | string;
  notes?: string;
  userId?: string | null;
}

export async function createFixedAsset(tx: PrismaTx, input: CreateFixedAssetInput) {
  const cost = roundMoney(input.acquisitionCost);
  const salvage = roundMoney(input.salvageValue || 0);
  const initialAccum = roundMoney(input.initialAccumulatedDep || 0);

  if (cost.lte(0)) throw new Error("Harga perolehan aset harus lebih dari 0.");
  if (input.usefulLifeMonths <= 0) throw new Error("Umur ekonomis (bulan) harus lebih dari 0.");
  if (salvage.gte(cost)) {
    throw new Error("Nilai residu harus lebih kecil daripada harga perolehan.");
  }

  const assetAccount = await getAccountByCodeOrThrow(
    tx,
    input.assetAccountCode || SYSTEM_ACCOUNTS.FIXED_ASSET_KITCHEN
  );
  const accumAccount = await getAccountByCodeOrThrow(tx, SYSTEM_ACCOUNTS.ACCUM_DEPRECIATION);
  const depExpAccount = await getAccountByCodeOrThrow(tx, SYSTEM_ACCOUNTS.EXPENSE_DEPRECIATION);

  const assetCode = input.assetCode || generateDocNumber("AST", input.purchaseDate);
  const bookValue = roundMoney(cost.minus(initialAccum));

  let acquisitionJournal = null;

  if (!input.isOpeningAsset) {
    let cashAccount = input.cashAccountId
      ? await tx.cashAccount.findUnique({ where: { id: input.cashAccountId } })
      : await tx.cashAccount.findFirst({ where: { isActive: true }, orderBy: { isDefault: "desc" } });

    if (!cashAccount) {
      cashAccount = await tx.cashAccount.findFirst({ where: { isActive: true } });
    }

    acquisitionJournal = await createPostedJournal(tx, {
      journalType: cashAccount ? "CASH_DISBURSEMENT" : "GENERAL",
      transactionDate: input.purchaseDate,
      description: `Perolehan Aset Tetap: ${input.name} (${assetCode})`,
      referenceType: "FIXED_ASSET",
      referenceCode: assetCode,
      notes: input.notes,
      createdById: input.userId,
      lines: [
        {
          accountId: assetAccount.id,
          description: `Pembelian aset tetap ${input.name}`,
          debit: cost.toFixed(2),
          credit: 0,
        },
        cashAccount
          ? {
              accountId: cashAccount.glAccountId,
              description: `Pembayaran perolehan aset ${input.name}`,
              debit: 0,
              credit: cost.toFixed(2),
            }
          : {
              accountCode: SYSTEM_ACCOUNTS.ACCOUNTS_PAYABLE,
              description: `Utang pembelian aset ${input.name}`,
              debit: 0,
              credit: cost.toFixed(2),
            },
      ],
    });
  }

  const asset = await tx.fixedAsset.create({
    data: {
      assetCode,
      name: input.name,
      category: input.category,
      purchaseDate: input.purchaseDate,
      acquisitionCost: cost.toFixed(2),
      usefulLifeMonths: input.usefulLifeMonths,
      salvageValue: salvage.toFixed(2),
      depreciationMethod: "STRAIGHT_LINE",
      accumulatedDepreciation: initialAccum.toFixed(2),
      bookValue: bookValue.toFixed(2),
      assetAccountId: assetAccount.id,
      accumDepAccountId: accumAccount.id,
      depExpenseAccountId: depExpAccount.id,
      cashAccountId: input.cashAccountId ?? null,
      acquisitionJournalId: acquisitionJournal?.id ?? null,
      status: bookValue.lte(salvage) ? "FULLY_DEPRECIATED" : "ACTIVE",
      notes: input.notes,
    },
  });

  await recordAuditLog(tx, {
    userId: input.userId,
    action: "CREATE",
    module: "ASSETS",
    entityType: "FixedAsset",
    entityId: asset.id,
    description: `Aset tetap ${asset.name} (${asset.assetCode}) didaftarkan senilai Rp ${cost.toFixed(0)}.`,
  });

  return asset;
}

/**
 * Menghitung dan memposting penyusutan bulanan metode Garis Lurus (Straight-Line)
 * untuk seluruh aset aktif atau aset tertentu pada periode YYYY-MM.
 */
export async function runMonthlyDepreciation(
  tx: PrismaTx,
  params: {
    periodMonth: string; // format YYYY-MM
    fixedAssetId?: string;
    userId?: string | null;
  }
) {
  if (!/^\d{4}-\d{2}$/.test(params.periodMonth)) {
    throw new Error("Format periode penyusutan harus YYYY-MM (contoh: 2026-12).");
  }

  const [yearStr, monthStr] = params.periodMonth.split("-");
  const depDate = new Date(Number(yearStr), Number(monthStr), 0, 23, 59, 59);

  const assets = await tx.fixedAsset.findMany({
    where: {
      status: "ACTIVE",
      ...(params.fixedAssetId ? { id: params.fixedAssetId } : {}),
    },
  });

  const results = [];

  for (const asset of assets) {
    const existing = await tx.depreciationRecord.findUnique({
      where: {
        fixedAssetId_periodMonth: {
          fixedAssetId: asset.id,
          periodMonth: params.periodMonth,
        },
      },
    });
    if (existing) continue;

    const cost = D(asset.acquisitionCost);
    const salvage = D(asset.salvageValue);
    const depreciableBase = roundMoney(cost.minus(salvage));
    const currentAccum = D(asset.accumulatedDepreciation);
    const remainingDepreciable = roundMoney(depreciableBase.minus(currentAccum));

    if (remainingDepreciable.lte(0)) {
      await tx.fixedAsset.update({
        where: { id: asset.id },
        data: { status: "FULLY_DEPRECIATED" },
      });
      continue;
    }

    const monthlyRaw = roundMoney(depreciableBase.div(asset.usefulLifeMonths));
    const depAmount = monthlyRaw.gt(remainingDepreciable) ? remainingDepreciable : monthlyRaw;

    if (depAmount.lte(0)) continue;

    const newAccum = roundMoney(currentAccum.plus(depAmount));
    const newBookValue = roundMoney(cost.minus(newAccum));

    const journal = await createPostedJournal(tx, {
      journalType: "ADJUSTMENT",
      transactionDate: depDate,
      description: `Penyusutan Aset Tetap ${asset.name} (${params.periodMonth})`,
      referenceType: "DEPRECIATION",
      referenceId: asset.id,
      referenceCode: `${asset.assetCode}-${params.periodMonth}`,
      createdById: params.userId,
      lines: [
        {
          accountId: asset.depExpenseAccountId,
          description: `Beban penyusutan ${asset.name} periode ${params.periodMonth}`,
          debit: depAmount.toFixed(2),
          credit: 0,
        },
        {
          accountId: asset.accumDepAccountId,
          description: `Akumulasi penyusutan ${asset.name} periode ${params.periodMonth}`,
          debit: 0,
          credit: depAmount.toFixed(2),
        },
      ],
    });

    const record = await tx.depreciationRecord.create({
      data: {
        fixedAssetId: asset.id,
        periodMonth: params.periodMonth,
        depreciationDate: depDate,
        amount: depAmount.toFixed(2),
        accumulatedAfter: newAccum.toFixed(2),
        bookValueAfter: newBookValue.toFixed(2),
        journalId: journal.id,
        notes: `Penyusutan garis lurus periode ${params.periodMonth}`,
      },
    });

    await tx.fixedAsset.update({
      where: { id: asset.id },
      data: {
        accumulatedDepreciation: newAccum.toFixed(2),
        bookValue: newBookValue.toFixed(2),
        status: newBookValue.lte(salvage) ? "FULLY_DEPRECIATED" : "ACTIVE",
      },
    });

    results.push({ assetName: asset.name, record, journal });
  }

  return results;
}
