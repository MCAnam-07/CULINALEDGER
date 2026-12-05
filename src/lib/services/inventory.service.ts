import { MovementType } from "@prisma/client";
import { PrismaTx } from "@/lib/db";
import { D, roundMoney, roundQty } from "@/lib/decimal";
import { generateDocNumber } from "@/lib/format";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal } from "./accounting.service";
import { recordAuditLog } from "./audit.service";

export async function getInventorySettings(tx: PrismaTx) {
  const settings = await tx.setting.findMany({
    where: {
      key: { in: ["inventory_valuation_method", "allow_negative_stock"] },
    },
  });
  const map = new Map(settings.map((s) => [s.key, s.value]));
  return {
    valuationMethod: (map.get("inventory_valuation_method") || "WEIGHTED_AVERAGE") as
      | "WEIGHTED_AVERAGE"
      | "FIFO",
    allowNegativeStock: map.get("allow_negative_stock") === "true",
  };
}

/**
 * Konversi kuantitas dari satuan input ke satuan dasar (baseUnit) bahan baku.
 * Contoh: 1 kg -> 1.000 gram, 500 mL -> 0,5 Liter, 2 dus -> 48 buah.
 */
export async function convertToBaseUnit(
  tx: PrismaTx,
  params: {
    quantity: number | string;
    fromUnitId: string;
    baseUnitId: string;
    ingredientId?: string;
  }
) {
  const qty = D(params.quantity);
  if (params.fromUnitId === params.baseUnitId) {
    return roundQty(qty);
  }

  // 1. Cek konversi spesifik bahan baku (from -> base)
  if (params.ingredientId) {
    const specificDirect = await tx.unitConversion.findFirst({
      where: {
        fromUnitId: params.fromUnitId,
        toUnitId: params.baseUnitId,
        ingredientId: params.ingredientId,
      },
    });
    if (specificDirect) {
      return roundQty(qty.mul(D(specificDirect.factor)));
    }
    const specificInverse = await tx.unitConversion.findFirst({
      where: {
        fromUnitId: params.baseUnitId,
        toUnitId: params.fromUnitId,
        ingredientId: params.ingredientId,
      },
    });
    if (specificInverse && D(specificInverse.factor).gt(0)) {
      return roundQty(qty.div(D(specificInverse.factor)));
    }
  }

  // 2. Cek konversi global (from -> base)
  const direct = await tx.unitConversion.findFirst({
    where: {
      fromUnitId: params.fromUnitId,
      toUnitId: params.baseUnitId,
      ingredientId: null,
    },
  });
  if (direct) {
    return roundQty(qty.mul(D(direct.factor)));
  }

  // 3. Cek konversi kebalikan global (base -> from)
  const inverse = await tx.unitConversion.findFirst({
    where: {
      fromUnitId: params.baseUnitId,
      toUnitId: params.fromUnitId,
      ingredientId: null,
    },
  });
  if (inverse && D(inverse.factor).gt(0)) {
    return roundQty(qty.div(D(inverse.factor)));
  }

  const [fromUnit, toUnit] = await Promise.all([
    tx.unit.findUnique({ where: { id: params.fromUnitId } }),
    tx.unit.findUnique({ where: { id: params.baseUnitId } }),
  ]);

  throw new Error(
    `Konversi satuan dari "${fromUnit?.name || params.fromUnitId}" ke "${
      toUnit?.name || params.baseUnitId
    }" belum diatur. Silakan tambahkan rasio konversi pada modul Persediaan.`
  );
}

/**
 * Menambahkan stok masuk (dari Pembelian atau Stok Awal) dengan perhitungan
 * Rata-rata Tertimbang Bergerak (Moving Weighted Average) serta pencatatan Batch & Kedaluwarsa.
 */
export async function receiveInventoryStock(
  tx: PrismaTx,
  params: {
    ingredientId: string;
    quantity: number | string;
    unitId: string;
    totalLandedCost: number | string;
    movementType: MovementType;
    batchNumber?: string | null;
    expiryDate?: Date | null;
    purchaseItemId?: string | null;
    referenceType?: string;
    referenceId?: string;
    referenceCode?: string;
    reason?: string;
    movementDate?: Date;
    userId?: string | null;
  }
) {
  const ingredient = await tx.ingredient.findUnique({
    where: { id: params.ingredientId },
    include: { baseUnit: true },
  });
  if (!ingredient) {
    throw new Error("Bahan baku tidak ditemukan.");
  }

  const baseQty = await convertToBaseUnit(tx, {
    quantity: params.quantity,
    fromUnitId: params.unitId,
    baseUnitId: ingredient.baseUnitId,
    ingredientId: ingredient.id,
  });

  if (baseQty.lte(0)) {
    throw new Error(`Kuantitas stok masuk untuk ${ingredient.name} harus lebih dari 0.`);
  }

  const totalCost = roundMoney(params.totalLandedCost);
  const incomingUnitCost = totalCost.div(baseQty).toDecimalPlaces(4);

  const prevStock = D(ingredient.currentStock);
  const prevAvgCost = D(ingredient.averageCost);
  const effectivePrevStock = prevStock.gt(0) ? prevStock : D(0);
  const prevTotalValue = effectivePrevStock.mul(prevAvgCost);

  const newStock = roundQty(prevStock.plus(baseQty));
  const newAvgCost =
    effectivePrevStock.plus(baseQty).gt(0)
      ? prevTotalValue
          .plus(totalCost)
          .div(effectivePrevStock.plus(baseQty))
          .toDecimalPlaces(4)
      : incomingUnitCost;

  const moveDate = params.movementDate || new Date();
  const batchCode = params.batchNumber || generateDocNumber("BCH", moveDate);

  const batch = await tx.inventoryBatch.create({
    data: {
      ingredientId: ingredient.id,
      batchNumber: batchCode,
      purchaseItemId: params.purchaseItemId ?? null,
      receivedDate: moveDate,
      expiryDate: params.expiryDate ?? null,
      initialQty: baseQty.toFixed(4),
      remainingQty: baseQty.toFixed(4),
      unitCost: incomingUnitCost.toFixed(4),
      status: "AVAILABLE",
      notes: params.reason,
    },
  });

  await tx.ingredient.update({
    where: { id: ingredient.id },
    data: {
      currentStock: newStock.toFixed(4),
      averageCost: newAvgCost.toFixed(4),
      lastPurchaseCost: incomingUnitCost.toFixed(4),
    },
  });

  const movement = await tx.inventoryMovement.create({
    data: {
      movementNumber: generateDocNumber("MOV", moveDate),
      ingredientId: ingredient.id,
      batchId: batch.id,
      movementType: params.movementType,
      movementDate: moveDate,
      quantity: roundQty(params.quantity).toFixed(4),
      unitId: params.unitId,
      baseQuantity: baseQty.toFixed(4),
      unitCost: incomingUnitCost.toFixed(4),
      totalCost: totalCost.toFixed(2),
      balanceAfter: newStock.toFixed(4),
      avgCostAfter: newAvgCost.toFixed(4),
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      referenceCode: params.referenceCode,
      reason: params.reason,
      createdById: params.userId ?? null,
    },
  });

  return { batch, movement, baseQty, unitCost: incomingUnitCost, totalCost, newStock, newAvgCost };
}

/**
 * Mengurangi stok bahan baku (untuk konsumsi Resep saat Penjualan, Kerusakan, Kedaluwarsa, dsb.)
 * Mendukung metode penilaian Rata-rata Tertimbang Bergerak (default) dan FIFO.
 */
export async function consumeInventoryStock(
  tx: PrismaTx,
  params: {
    ingredientId: string;
    quantity: number | string;
    unitId: string;
    movementType: MovementType;
    referenceType?: string;
    referenceId?: string;
    referenceCode?: string;
    reason?: string;
    movementDate?: Date;
    userId?: string | null;
  }
) {
  const ingredient = await tx.ingredient.findUnique({
    where: { id: params.ingredientId },
    include: { baseUnit: true },
  });
  if (!ingredient) {
    throw new Error("Bahan baku tidak ditemukan.");
  }

  const { valuationMethod, allowNegativeStock } = await getInventorySettings(tx);

  const baseQtyNeeded = await convertToBaseUnit(tx, {
    quantity: params.quantity,
    fromUnitId: params.unitId,
    baseUnitId: ingredient.baseUnitId,
    ingredientId: ingredient.id,
  });

  if (baseQtyNeeded.lte(0)) {
    return {
      baseQtyConsumed: D(0),
      totalCost: D(0),
      unitCost: D(ingredient.averageCost),
    };
  }

  const currentStock = D(ingredient.currentStock);
  if (currentStock.lt(baseQtyNeeded) && !allowNegativeStock) {
    throw new Error(
      `Stok bahan baku "${ingredient.name}" tidak mencukupi. Tersedia: ${currentStock.toFixed(
        2
      )} ${ingredient.baseUnit.code}, dibutuhkan: ${baseQtyNeeded.toFixed(2)} ${
        ingredient.baseUnit.code
      }.`
    );
  }

  // Ambil batch tersedia urut FIFO / FEFO (receivedDate paling awal)
  const availableBatches = await tx.inventoryBatch.findMany({
    where: {
      ingredientId: ingredient.id,
      status: "AVAILABLE",
      remainingQty: { gt: 0 },
    },
    orderBy: [{ receivedDate: "asc" }, { createdAt: "asc" }],
  });

  let remainingToDeplete = baseQtyNeeded;
  let fifoAccumulatedCost = D(0);
  let primaryBatchId: string | null = null;

  for (const batch of availableBatches) {
    if (remainingToDeplete.lte(0)) break;
    const batchRem = D(batch.remainingQty);
    const take = batchRem.gte(remainingToDeplete) ? remainingToDeplete : batchRem;
    const newBatchRem = roundQty(batchRem.minus(take));

    fifoAccumulatedCost = fifoAccumulatedCost.plus(take.mul(D(batch.unitCost)));
    remainingToDeplete = roundQty(remainingToDeplete.minus(take));
    if (!primaryBatchId) primaryBatchId = batch.id;

    await tx.inventoryBatch.update({
      where: { id: batch.id },
      data: {
        remainingQty: newBatchRem.toFixed(4),
        status: newBatchRem.lte(0) ? "DEPLETED" : "AVAILABLE",
      },
    });
  }

  // Jika stok negatif diizinkan dan melebihi batch tersedia, sisa memakai averageCost
  if (remainingToDeplete.gt(0)) {
    fifoAccumulatedCost = fifoAccumulatedCost.plus(
      remainingToDeplete.mul(D(ingredient.averageCost))
    );
  }

  const avgCost = D(ingredient.averageCost);
  const totalCost =
    valuationMethod === "FIFO"
      ? roundMoney(fifoAccumulatedCost)
      : roundMoney(baseQtyNeeded.mul(avgCost));

  const effectiveUnitCost = baseQtyNeeded.gt(0)
    ? totalCost.div(baseQtyNeeded).toDecimalPlaces(4)
    : avgCost;

  const newStock = roundQty(currentStock.minus(baseQtyNeeded));

  // Jika metode FIFO digunakan, sinkronkan nilai rata-rata dari sisa batch agar laporan nilai stok konsisten
  let updatedAvgCost = avgCost;
  if (valuationMethod === "FIFO" && newStock.gt(0)) {
    const remBatches = await tx.inventoryBatch.findMany({
      where: { ingredientId: ingredient.id, status: "AVAILABLE", remainingQty: { gt: 0 } },
    });
    let remVal = D(0);
    let remQty = D(0);
    for (const b of remBatches) {
      remVal = remVal.plus(D(b.remainingQty).mul(D(b.unitCost)));
      remQty = remQty.plus(D(b.remainingQty));
    }
    if (remQty.gt(0)) {
      updatedAvgCost = remVal.div(remQty).toDecimalPlaces(4);
    }
  }

  await tx.ingredient.update({
    where: { id: ingredient.id },
    data: {
      currentStock: newStock.toFixed(4),
      averageCost: updatedAvgCost.toFixed(4),
    },
  });

  const moveDate = params.movementDate || new Date();
  const movement = await tx.inventoryMovement.create({
    data: {
      movementNumber: generateDocNumber("MOV", moveDate),
      ingredientId: ingredient.id,
      batchId: primaryBatchId,
      movementType: params.movementType,
      movementDate: moveDate,
      quantity: roundQty(D(params.quantity).negated()).toFixed(4),
      unitId: params.unitId,
      baseQuantity: roundQty(baseQtyNeeded.negated()).toFixed(4),
      unitCost: effectiveUnitCost.toFixed(4),
      totalCost: totalCost.toFixed(2),
      balanceAfter: newStock.toFixed(4),
      avgCostAfter: updatedAvgCost.toFixed(4),
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      referenceCode: params.referenceCode,
      reason: params.reason,
      createdById: params.userId ?? null,
    },
  });

  return {
    movement,
    baseQtyConsumed: baseQtyNeeded,
    totalCost,
    unitCost: effectiveUnitCost,
    newStock,
  };
}

/**
 * Stok Opname & Penyesuaian Persediaan Fisik.
 * Menghitung selisih antara stok sistem dan stok fisik, memperbarui kartu persediaan,
 * dan otomatis memposting Jurnal Penyesuaian Persediaan.
 */
export async function performStockOpnameAdjustment(
  tx: PrismaTx,
  params: {
    adjustmentDate: Date;
    items: Array<{
      ingredientId: string;
      physicalStockBase: number | string;
      unitCostOverride?: number | string;
      reason?: string;
    }>;
    notes?: string;
    userId?: string | null;
  }
) {
  let totalIncreaseValue = D(0);
  let totalDecreaseValue = D(0);
  const adjustedDetails: Array<{
    ingredientName: string;
    previousStock: string;
    physicalStock: string;
    diff: string;
    valueDiff: string;
  }> = [];

  for (const item of params.items) {
    const ingredient = await tx.ingredient.findUnique({
      where: { id: item.ingredientId },
      include: { baseUnit: true },
    });
    if (!ingredient) throw new Error("Bahan baku tidak ditemukan.");

    const prevStock = D(ingredient.currentStock);
    const physicalStock = roundQty(item.physicalStockBase);
    if (physicalStock.lt(0)) {
      throw new Error(`Stok fisik untuk ${ingredient.name} tidak boleh negatif.`);
    }

    const diff = roundQty(physicalStock.minus(prevStock));
    if (diff.abs().lte(0.0001)) continue;

    const costPerUnit = item.unitCostOverride
      ? D(item.unitCostOverride)
      : D(ingredient.averageCost).gt(0)
      ? D(ingredient.averageCost)
      : D(ingredient.lastPurchaseCost);

    if (diff.gt(0)) {
      const val = roundMoney(diff.mul(costPerUnit));
      await receiveInventoryStock(tx, {
        ingredientId: ingredient.id,
        quantity: diff.toString(),
        unitId: ingredient.baseUnitId,
        totalLandedCost: val.toString(),
        movementType: "OPNAME_ADJUSTMENT",
        referenceType: "STOCK_OPNAME",
        reason: item.reason || params.notes || "Penyesuaian tambah hasil stok opname",
        movementDate: params.adjustmentDate,
        userId: params.userId,
      });
      totalIncreaseValue = totalIncreaseValue.plus(val);
      adjustedDetails.push({
        ingredientName: ingredient.name,
        previousStock: prevStock.toFixed(2),
        physicalStock: physicalStock.toFixed(2),
        diff: `+${diff.toFixed(2)}`,
        valueDiff: val.toFixed(2),
      });
    } else {
      const qtyOut = diff.abs();
      const res = await consumeInventoryStock(tx, {
        ingredientId: ingredient.id,
        quantity: qtyOut.toString(),
        unitId: ingredient.baseUnitId,
        movementType: "OPNAME_ADJUSTMENT",
        referenceType: "STOCK_OPNAME",
        reason: item.reason || params.notes || "Penyesuaian kurang hasil stok opname",
        movementDate: params.adjustmentDate,
        userId: params.userId,
      });
      totalDecreaseValue = totalDecreaseValue.plus(res.totalCost);
      adjustedDetails.push({
        ingredientName: ingredient.name,
        previousStock: prevStock.toFixed(2),
        physicalStock: physicalStock.toFixed(2),
        diff: `-${qtyOut.toFixed(2)}`,
        valueDiff: `-${res.totalCost.toFixed(2)}`,
      });
    }
  }

  let journal = null;
  const netAdjustment = roundMoney(totalIncreaseValue.minus(totalDecreaseValue));

  if (netAdjustment.abs().gt(0.001)) {
    const lines =
      netAdjustment.gt(0)
        ? [
            {
              accountCode: SYSTEM_ACCOUNTS.INVENTORY_RAW,
              description: "Penyesuaian tambah persediaan bahan baku (Stok Opname)",
              debit: netAdjustment.toFixed(2),
              credit: 0,
            },
            {
              accountCode: SYSTEM_ACCOUNTS.INVENTORY_SHRINKAGE,
              description: "Koreksi beban selisih persediaan (Stok Opname)",
              debit: 0,
              credit: netAdjustment.toFixed(2),
            },
          ]
        : [
            {
              accountCode: SYSTEM_ACCOUNTS.INVENTORY_SHRINKAGE,
              description: "Beban selisih kurang / penyusutan bahan baku (Stok Opname)",
              debit: netAdjustment.abs().toFixed(2),
              credit: 0,
            },
            {
              accountCode: SYSTEM_ACCOUNTS.INVENTORY_RAW,
              description: "Pengurangan nilai persediaan bahan baku (Stok Opname)",
              debit: 0,
              credit: netAdjustment.abs().toFixed(2),
            },
          ];

    journal = await createPostedJournal(tx, {
      journalType: "ADJUSTMENT",
      transactionDate: params.adjustmentDate,
      description: `Jurnal Penyesuaian Stok Opname (${adjustedDetails.length} bahan)`,
      referenceType: "STOCK_OPNAME",
      notes: params.notes,
      createdById: params.userId,
      lines,
    });
  }

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "ADJUST",
    module: "INVENTORY",
    entityType: "StockOpname",
    entityId: journal?.id || null,
    description: `Stok opname dilakukan terhadap ${adjustedDetails.length} bahan baku.`,
    newValues: { adjustedDetails, journalNumber: journal?.journalNumber },
  });

  return { adjustedDetails, journal };
}
