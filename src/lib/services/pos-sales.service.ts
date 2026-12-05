import { OrderType, PaymentMethod, PaymentStatus, SalesChannel } from "@prisma/client";
import { PrismaTx } from "@/lib/db";
import { D, roundMoney, roundQty } from "@/lib/decimal";
import { generateDocNumber } from "@/lib/format";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal, reversePostedJournal } from "./accounting.service";
import { consumeInventoryStock, receiveInventoryStock } from "./inventory.service";
import { recordAuditLog } from "./audit.service";

export interface SaleItemInput {
  productId: string;
  quantity: number | string;
  unitPrice?: number | string;
  discountAmount?: number | string;
  notes?: string;
}

export interface CreateSaleInput {
  saleDate?: Date;
  dueDate?: Date | null;
  customerName?: string;
  customerPhone?: string;
  orderType?: OrderType;
  channel?: SalesChannel;
  discountAmount?: number | string;
  applyTax?: boolean;
  taxRateOverride?: number | string;
  paymentMethod: PaymentMethod;
  paidAmount?: number | string;
  cashAccountId?: string | null;
  isPos?: boolean;
  notes?: string;
  userId?: string | null;
  items: SaleItemInput[];
}

export async function getTaxSettings(tx: PrismaTx) {
  const settings = await tx.setting.findMany({
    where: { key: { in: ["tax_enabled", "tax_rate", "tax_name"] } },
  });
  const map = new Map(settings.map((s) => [s.key, s.value]));
  return {
    taxEnabled: map.get("tax_enabled") === "true",
    taxRate: D(map.get("tax_rate") ?? "0"),
    taxName: map.get("tax_name") || "PB1 / Pajak Restoran",
  };
}

/**
 * Mencatat Penjualan (POS maupun Manual Multi-Saluran).
 * 1. Mengurangi stok bahan baku secara proporsional terhadap resep x kuantitas pesanan.
 * 2. Menghitung HPP aktual transaksi (Bahan Baku + Kemasan + Alokasi Biaya Produksi).
 * 3. Memposting Jurnal Penjualan DAN Jurnal Pengakuan HPP secara TERPISAH dalam satu transaksi DB atomik.
 */
export async function createSaleTransaction(tx: PrismaTx, input: CreateSaleInput) {
  if (!input.items || input.items.length === 0) {
    throw new Error("Keranjang pesanan tidak boleh kosong.");
  }

  const saleDate = input.saleDate || new Date();
  const saleNumber = generateDocNumber("INV", saleDate);
  const taxCfg = await getTaxSettings(tx);

  let subtotal = D(0);
  let totalMaterialCogs = D(0);
  let totalAllocatedCogs = D(0);

  const preparedItems: Array<{
    productId: string;
    productName: string;
    quantity: ReturnType<typeof D>;
    unitPrice: ReturnType<typeof D>;
    itemDiscount: ReturnType<typeof D>;
    lineSubtotal: ReturnType<typeof D>;
    notes?: string;
    recipe: {
      id: string;
      portionYield: ReturnType<typeof D>;
      packagingCost: ReturnType<typeof D>;
      overheadCost: ReturnType<typeof D>;
      items: Array<{
        ingredientId: string;
        substituteIngredientId: string | null;
        useSubstitute: boolean;
        quantity: ReturnType<typeof D>;
        wastePercent: ReturnType<typeof D>;
        unitId: string;
      }>;
    } | null;
  }> = [];

  for (const item of input.items) {
    const product = await tx.product.findUnique({
      where: { id: item.productId },
      include: {
        recipe: {
          include: {
            items: true,
          },
        },
      },
    });

    if (!product) {
      throw new Error("Produk tidak ditemukan.");
    }
    if (product.status !== "ACTIVE") {
      throw new Error(`Produk "${product.name}" sedang tidak aktif.`);
    }

    const qty = roundQty(item.quantity);
    if (qty.lte(0)) {
      throw new Error(`Jumlah pesanan untuk "${product.name}" harus lebih dari 0.`);
    }

    const unitPrice =
      item.unitPrice !== undefined && item.unitPrice !== ""
        ? roundMoney(item.unitPrice)
        : roundMoney(product.sellingPrice);
    const itemDiscount = roundMoney(item.discountAmount || 0);
    const lineSubtotal = roundMoney(qty.mul(unitPrice).minus(itemDiscount));

    if (lineSubtotal.lt(0)) {
      throw new Error(`Diskon item "${product.name}" melebihi harga jual.`);
    }

    subtotal = subtotal.plus(lineSubtotal);

    preparedItems.push({
      productId: product.id,
      productName: product.name,
      quantity: qty,
      unitPrice,
      itemDiscount,
      lineSubtotal,
      notes: item.notes,
      recipe:
        product.recipe && product.recipe.isActive
          ? {
              id: product.recipe.id,
              portionYield: D(product.recipe.portionYield).gt(0)
                ? D(product.recipe.portionYield)
                : D(1),
              packagingCost: roundMoney(product.recipe.packagingCost),
              overheadCost: roundMoney(product.recipe.overheadCost),
              items: product.recipe.items.map((ri) => ({
                ingredientId: ri.ingredientId,
                substituteIngredientId: ri.substituteIngredientId,
                useSubstitute: ri.useSubstitute,
                quantity: D(ri.quantity),
                wastePercent: D(ri.wastePercent || 0),
                unitId: ri.unitId,
              })),
            }
          : null,
    });
  }

  const orderDiscount = roundMoney(input.discountAmount || 0);
  const netSales = roundMoney(subtotal.minus(orderDiscount));
  if (netSales.lt(0)) {
    throw new Error("Total diskon pesanan melebihi subtotal penjualan.");
  }

  const effectiveTaxRate =
    input.taxRateOverride !== undefined && input.taxRateOverride !== ""
      ? D(input.taxRateOverride)
      : input.applyTax === false
      ? D(0)
      : input.applyTax === true
      ? taxCfg.taxRate
      : taxCfg.taxEnabled
      ? taxCfg.taxRate
      : D(0);

  const taxAmount = roundMoney(netSales.mul(effectiveTaxRate).div(100));
  const totalAmount = roundMoney(netSales.plus(taxAmount));

  let paidAmount = D(0);
  if (input.paymentMethod === "CREDIT") {
    paidAmount = roundMoney(input.paidAmount || 0);
  } else {
    paidAmount =
      input.paidAmount !== undefined && input.paidAmount !== ""
        ? roundMoney(input.paidAmount)
        : totalAmount;
  }

  if (input.paymentMethod !== "CREDIT" && paidAmount.lt(totalAmount)) {
    throw new Error(
      `Nominal pembayaran (${paidAmount.toFixed(
        0
      )}) kurang dari total tagihan (${totalAmount.toFixed(
        0
      )}). Gunakan metode pembayaran "Belum Lunas (Kredit)" untuk mencatat piutang.`
    );
  }

  const changeAmount = paidAmount.gt(totalAmount)
    ? roundMoney(paidAmount.minus(totalAmount))
    : D(0);
  const effectiveCashReceived = paidAmount.gt(totalAmount) ? totalAmount : paidAmount;
  const balanceDue = totalAmount.gt(effectiveCashReceived)
    ? roundMoney(totalAmount.minus(effectiveCashReceived))
    : D(0);

  let paymentStatus: PaymentStatus = "PAID";
  if (balanceDue.gt(0) && effectiveCashReceived.gt(0)) {
    paymentStatus = "PARTIAL";
  } else if (balanceDue.gt(0) && effectiveCashReceived.lte(0)) {
    paymentStatus = "UNPAID";
  }

  let cashAccount = null;
  if (effectiveCashReceived.gt(0)) {
    cashAccount = input.cashAccountId
      ? await tx.cashAccount.findUnique({ where: { id: input.cashAccountId } })
      : await tx.cashAccount.findFirst({
          where: {
            isActive: true,
            accountType:
              input.paymentMethod === "CASH"
                ? "CASH"
                : input.paymentMethod === "QRIS"
                ? { in: ["EWALLET", "BANK"] }
                : { in: ["BANK", "EWALLET"] },
          },
          orderBy: { isDefault: "desc" },
        });
    if (!cashAccount) {
      cashAccount = await tx.cashAccount.findFirst({ where: { isActive: true } });
    }
    if (!cashAccount) {
      throw new Error("Rekening Kas/Bank penerimaan belum tersedia.");
    }
  }

  const orderType = input.orderType || "DINE_IN";
  const channel =
    input.channel || (orderType === "TAKE_AWAY" ? "TAKE_AWAY" : "DINE_IN");

  // Buat header Sale
  const sale = await tx.sale.create({
    data: {
      saleNumber,
      saleDate,
      dueDate:
        input.dueDate ||
        (balanceDue.gt(0)
          ? new Date(saleDate.getTime() + 7 * 24 * 60 * 60 * 1000)
          : null),
      customerName: input.customerName || "Pelanggan Umum",
      customerPhone: input.customerPhone || null,
      orderType,
      channel,
      subtotal: subtotal.toFixed(2),
      discountAmount: orderDiscount.toFixed(2),
      netSales: netSales.toFixed(2),
      taxRate: effectiveTaxRate.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      totalCogs: "0.00",
      grossProfit: "0.00",
      paidAmount: paidAmount.toFixed(2),
      changeAmount: changeAmount.toFixed(2),
      balanceDue: balanceDue.toFixed(2),
      paymentMethod: input.paymentMethod,
      paymentStatus,
      cashAccountId: cashAccount?.id ?? null,
      status: "COMPLETED",
      isPos: input.isPos ?? true,
      notes: input.notes,
      createdById: input.userId ?? null,
    },
  });

  // Proses konsumsi bahan baku per item sesuai resep x kuantitas pesanan
  for (const pItem of preparedItems) {
    let itemMaterialCogs = D(0);
    let itemAllocatedCogs = D(0);

    if (pItem.recipe) {
      const portionMultiplier = pItem.quantity.div(pItem.recipe.portionYield);

      for (const rItem of pItem.recipe.items) {
        const targetIngredientId =
          rItem.useSubstitute && rItem.substituteIngredientId
            ? rItem.substituteIngredientId
            : rItem.ingredientId;

        const wasteFactor = D(1).plus(rItem.wastePercent.div(100));
        const totalIngredientQty = roundQty(
          rItem.quantity.mul(wasteFactor).mul(portionMultiplier)
        );

        if (totalIngredientQty.gt(0)) {
          const consumed = await consumeInventoryStock(tx, {
            ingredientId: targetIngredientId,
            quantity: totalIngredientQty.toString(),
            unitId: rItem.unitId,
            movementType: "SALE_OUT",
            referenceType: "SALE",
            referenceId: sale.id,
            referenceCode: saleNumber,
            reason: `Penjualan ${saleNumber}: ${pItem.productName} (${pItem.quantity.toFixed(
              0
            )} porsi)`,
            movementDate: saleDate,
            userId: input.userId,
          });
          itemMaterialCogs = itemMaterialCogs.plus(consumed.totalCost);
        }
      }

      const directPerBatch = pItem.recipe.packagingCost.plus(pItem.recipe.overheadCost);
      itemAllocatedCogs = roundMoney(directPerBatch.mul(portionMultiplier));
    }

    itemMaterialCogs = roundMoney(itemMaterialCogs);
    const itemTotalCogs = roundMoney(itemMaterialCogs.plus(itemAllocatedCogs));
    const unitCogs = pItem.quantity.gt(0)
      ? roundMoney(itemTotalCogs.div(pItem.quantity))
      : D(0);

    totalMaterialCogs = totalMaterialCogs.plus(itemMaterialCogs);
    totalAllocatedCogs = totalAllocatedCogs.plus(itemAllocatedCogs);

    await tx.saleItem.create({
      data: {
        saleId: sale.id,
        productId: pItem.productId,
        productName: pItem.productName,
        quantity: pItem.quantity.toFixed(4),
        unitPrice: pItem.unitPrice.toFixed(2),
        discountAmount: pItem.itemDiscount.toFixed(2),
        subtotal: pItem.lineSubtotal.toFixed(2),
        unitCogs: unitCogs.toFixed(2),
        materialCogs: itemMaterialCogs.toFixed(2),
        allocatedCogs: itemAllocatedCogs.toFixed(2),
        totalCogs: itemTotalCogs.toFixed(2),
        notes: pItem.notes,
      },
    });
  }

  const totalCogs = roundMoney(totalMaterialCogs.plus(totalAllocatedCogs));
  const grossProfit = roundMoney(netSales.minus(totalCogs));

  // 1. JURNAL PENJUALAN (Pendapatan, Diskon, Pajak, Kas/Piutang)
  const revenueJournalLines: Array<{
    accountCode?: string;
    accountId?: string;
    description: string;
    debit: string | number;
    credit: string | number;
  }> = [];

  if (effectiveCashReceived.gt(0) && cashAccount) {
    revenueJournalLines.push({
      accountId: cashAccount.glAccountId,
      description: `Penerimaan penjualan ${saleNumber}`,
      debit: effectiveCashReceived.toFixed(2),
      credit: 0,
    });
  }

  if (balanceDue.gt(0)) {
    revenueJournalLines.push({
      accountCode: SYSTEM_ACCOUNTS.ACCOUNTS_RECEIVABLE,
      description: `Piutang penjualan ${saleNumber} (${input.customerName || "Pelanggan"})`,
      debit: balanceDue.toFixed(2),
      credit: 0,
    });
  }

  if (orderDiscount.gt(0)) {
    revenueJournalLines.push({
      accountCode: SYSTEM_ACCOUNTS.SALES_DISCOUNT,
      description: `Potongan harga penjualan ${saleNumber}`,
      debit: orderDiscount.toFixed(2),
      credit: 0,
    });
  }

  revenueJournalLines.push({
    accountCode: SYSTEM_ACCOUNTS.SALES_REVENUE,
    description: `Pendapatan penjualan ${saleNumber}`,
    debit: 0,
    credit: subtotal.toFixed(2),
  });

  if (taxAmount.gt(0)) {
    revenueJournalLines.push({
      accountCode: SYSTEM_ACCOUNTS.TAX_PAYABLE,
      description: `Utang pajak keluaran ${saleNumber}`,
      debit: 0,
      credit: taxAmount.toFixed(2),
    });
  }

  const revenueJournal = await createPostedJournal(tx, {
    journalType: balanceDue.gt(0) && effectiveCashReceived.eq(0) ? "SALES" : "CASH_RECEIPT",
    transactionDate: saleDate,
    description: `Penjualan ${saleNumber} (${channel})`,
    referenceType: "SALE",
    referenceId: sale.id,
    referenceCode: saleNumber,
    notes: input.notes,
    createdById: input.userId,
    lines: revenueJournalLines,
  });

  // 2. JURNAL PENGAKUAN HPP (TERPISAH DARI JURNAL PENJUALAN)
  let cogsJournal = null;
  if (totalCogs.gt(0)) {
    const cogsLines: Array<{
      accountCode: string;
      description: string;
      debit: string | number;
      credit: string | number;
    }> = [
      {
        accountCode: SYSTEM_ACCOUNTS.COGS_MAIN,
        description: `Pengakuan HPP atas penjualan ${saleNumber}`,
        debit: totalCogs.toFixed(2),
        credit: 0,
      },
    ];

    if (totalMaterialCogs.gt(0)) {
      cogsLines.push({
        accountCode: SYSTEM_ACCOUNTS.INVENTORY_RAW,
        description: `Pemakaian bahan baku resep ${saleNumber}`,
        debit: 0,
        credit: totalMaterialCogs.toFixed(2),
      });
    }

    if (totalAllocatedCogs.gt(0)) {
      cogsLines.push({
        accountCode: SYSTEM_ACCOUNTS.ALLOCATED_DIRECT_COST_RECOVERY,
        description: `Alokasi biaya kemasan & produksi langsung ${saleNumber}`,
        debit: 0,
        credit: totalAllocatedCogs.toFixed(2),
      });
    }

    cogsJournal = await createPostedJournal(tx, {
      journalNumber: generateDocNumber("JHPP", saleDate),
      journalType: "SALES",
      transactionDate: saleDate,
      description: `Pengakuan HPP Penjualan ${saleNumber}`,
      referenceType: "SALE_COGS",
      referenceId: sale.id,
      referenceCode: saleNumber,
      createdById: input.userId,
      lines: cogsLines,
    });
  }

  await tx.sale.update({
    where: { id: sale.id },
    data: {
      totalCogs: totalCogs.toFixed(2),
      grossProfit: grossProfit.toFixed(2),
      journalId: revenueJournal.id,
      cogsJournalId: cogsJournal?.id ?? null,
    },
  });

  if (effectiveCashReceived.gt(0) && cashAccount) {
    await tx.payment.create({
      data: {
        paymentNumber: generateDocNumber("RCV", saleDate),
        paymentDate: saleDate,
        paymentType: "SALE_RECEIPT",
        method: input.paymentMethod === "CREDIT" ? "CASH" : input.paymentMethod,
        amount: effectiveCashReceived.toFixed(2),
        cashAccountId: cashAccount.id,
        saleId: sale.id,
        journalId: revenueJournal.id,
        notes: `Penerimaan pembayaran ${saleNumber}`,
        createdById: input.userId ?? null,
      },
    });
  }

  await recordAuditLog(tx, {
    userId: input.userId,
    action: "CREATE",
    module: "SALES",
    entityType: "Sale",
    entityId: sale.id,
    description: `Penjualan ${saleNumber} berhasil dicatat sebesar Rp ${totalAmount.toFixed(
      0
    )} (HPP: Rp ${totalCogs.toFixed(0)}).`,
    newValues: {
      saleNumber,
      totalAmount: totalAmount.toFixed(2),
      totalCogs: totalCogs.toFixed(2),
      grossProfit: grossProfit.toFixed(2),
      paymentStatus,
    },
  });

  return tx.sale.findUnique({
    where: { id: sale.id },
    include: {
      items: true,
      cashAccount: true,
      journal: { include: { entries: { include: { account: true } } } },
      cogsJournal: { include: { entries: { include: { account: true } } } },
    },
  });
}

/**
 * Pelunasan Piutang Penjualan Kredit.
 */
export async function collectSaleReceivable(
  tx: PrismaTx,
  params: {
    saleId: string;
    amount: number | string;
    paymentMethod: "CASH" | "TRANSFER" | "QRIS";
    cashAccountId: string;
    paymentDate?: Date;
    notes?: string;
    userId?: string | null;
  }
) {
  const sale = await tx.sale.findUnique({ where: { id: params.saleId } });
  if (!sale) throw new Error("Transaksi penjualan tidak ditemukan.");
  if (sale.status === "VOID" || sale.status === "RETURNED") {
    throw new Error("Transaksi penjualan sudah dibatalkan/diretur.");
  }

  const currentDue = roundMoney(sale.balanceDue);
  const payAmt = roundMoney(params.amount);
  if (payAmt.lte(0)) throw new Error("Nominal penerimaan piutang harus lebih dari 0.");
  if (payAmt.gt(currentDue)) {
    throw new Error(`Nominal penerimaan melebihi sisa piutang (Rp ${currentDue.toFixed(0)}).`);
  }

  const cashAccount = await tx.cashAccount.findUnique({ where: { id: params.cashAccountId } });
  if (!cashAccount) throw new Error("Rekening Kas/Bank tidak ditemukan.");

  const payDate = params.paymentDate || new Date();
  const journal = await createPostedJournal(tx, {
    journalType: "CASH_RECEIPT",
    transactionDate: payDate,
    description: `Pelunasan Piutang Penjualan ${sale.saleNumber} (${sale.customerName || "Pelanggan"})`,
    referenceType: "SALE_COLLECTION",
    referenceId: sale.id,
    referenceCode: sale.saleNumber,
    notes: params.notes,
    createdById: params.userId,
    lines: [
      {
        accountId: cashAccount.glAccountId,
        description: `Penerimaan kas/bank atas piutang ${sale.saleNumber}`,
        debit: payAmt.toFixed(2),
        credit: 0,
      },
      {
        accountCode: SYSTEM_ACCOUNTS.ACCOUNTS_RECEIVABLE,
        description: `Pelunasan piutang usaha ${sale.saleNumber}`,
        debit: 0,
        credit: payAmt.toFixed(2),
      },
    ],
  });

  const newPaid = roundMoney(D(sale.paidAmount).plus(payAmt));
  const newDue = roundMoney(currentDue.minus(payAmt));
  const newStatus: PaymentStatus = newDue.lte(0) ? "PAID" : "PARTIAL";

  await tx.sale.update({
    where: { id: sale.id },
    data: {
      paidAmount: newPaid.toFixed(2),
      balanceDue: newDue.toFixed(2),
      paymentStatus: newStatus,
    },
  });

  const payment = await tx.payment.create({
    data: {
      paymentNumber: generateDocNumber("RCV", payDate),
      paymentDate: payDate,
      paymentType: "RECEIVABLE_COLLECTION",
      method: params.paymentMethod,
      amount: payAmt.toFixed(2),
      cashAccountId: cashAccount.id,
      saleId: sale.id,
      journalId: journal.id,
      notes: params.notes || `Pelunasan piutang ${sale.saleNumber}`,
      createdById: params.userId ?? null,
    },
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "UPDATE",
    module: "SALES",
    entityType: "Sale",
    entityId: sale.id,
    description: `Pelunasan piutang ${sale.saleNumber} sebesar Rp ${payAmt.toFixed(0)}.`,
    newValues: { paidAmount: newPaid.toFixed(2), balanceDue: newDue.toFixed(2), status: newStatus },
  });

  return { payment, journal, balanceDue: newDue.toNumber(), paymentStatus: newStatus };
}

/**
 * Pembatalan (VOID) atau Pengembalian/Retur (RETURN) Penjualan.
 * Mengembalikan seluruh stok bahan baku secara seimbang, membalik jurnal penjualan & jurnal HPP,
 * dan mencatat riwayat audit lengkap tanpa menghapus data historis.
 */
export async function cancelOrReturnSaleTransaction(
  tx: PrismaTx,
  params: {
    saleId: string;
    mode: "VOID" | "RETURN";
    reason: string;
    restoreInventory?: boolean;
    userId?: string | null;
  }
) {
  const sale = await tx.sale.findUnique({
    where: { id: params.saleId },
    include: { items: true },
  });

  if (!sale) throw new Error("Transaksi penjualan tidak ditemukan.");
  if (sale.status === "VOID" || sale.status === "RETURNED") {
    throw new Error(`Transaksi ${sale.saleNumber} sudah pernah dibatalkan atau diretur.`);
  }

  const restoreStock = params.restoreInventory ?? true;

  // Kembalikan stok bahan baku berdasarkan mutasi keluar (SALE_OUT) transaksi ini
  if (restoreStock) {
    const outMovements = await tx.inventoryMovement.findMany({
      where: {
        referenceType: "SALE",
        referenceId: sale.id,
        movementType: "SALE_OUT",
      },
    });

    for (const mov of outMovements) {
      const qtyOut = D(mov.quantity).abs();
      await receiveInventoryStock(tx, {
        ingredientId: mov.ingredientId,
        quantity: qtyOut.toString(),
        unitId: mov.unitId,
        totalLandedCost: mov.totalCost.toString(),
        movementType: "RETURN_IN",
        batchNumber: `RET-${sale.saleNumber}`,
        referenceType: params.mode === "RETURN" ? "SALE_RETURN" : "SALE_VOID",
        referenceId: sale.id,
        referenceCode: sale.saleNumber,
        reason: `${
          params.mode === "RETURN" ? "Retur" : "Pembatalan"
        } penjualan ${sale.saleNumber}: ${params.reason}`,
        userId: params.userId,
      });
    }
  }

  if (params.mode === "VOID") {
    if (sale.journalId) {
      await reversePostedJournal(tx, {
        journalId: sale.journalId,
        reason: `Pembatalan penjualan ${sale.saleNumber}: ${params.reason}`,
        userId: params.userId,
      });
    }
    if (sale.cogsJournalId && restoreStock) {
      await reversePostedJournal(tx, {
        journalId: sale.cogsJournalId,
        reason: `Pembalikan HPP atas pembatalan ${sale.saleNumber}: ${params.reason}`,
        userId: params.userId,
      });
    }
  } else {
    // Mode RETURN: Mencatat pada akun Retur Penjualan (4-1202) agar tampil eksplisit pada Laporan Laba Rugi
    const netSales = roundMoney(sale.netSales);
    const taxAmount = roundMoney(sale.taxAmount);
    const totalAmount = roundMoney(sale.totalAmount);
    const balanceDue = roundMoney(sale.balanceDue);
    const cashRefund = roundMoney(totalAmount.minus(balanceDue));

    const returnLines: Array<{
      accountCode?: string;
      accountId?: string;
      description: string;
      debit: string | number;
      credit: string | number;
    }> = [
      {
        accountCode: SYSTEM_ACCOUNTS.SALES_RETURN,
        description: `Retur penjualan ${sale.saleNumber}: ${params.reason}`,
        debit: netSales.toFixed(2),
        credit: 0,
      },
    ];

    if (taxAmount.gt(0)) {
      returnLines.push({
        accountCode: SYSTEM_ACCOUNTS.TAX_PAYABLE,
        description: `Koreksi pajak atas retur ${sale.saleNumber}`,
        debit: taxAmount.toFixed(2),
        credit: 0,
      });
    }

    if (cashRefund.gt(0)) {
      const refundAcc = sale.cashAccountId
        ? await tx.cashAccount.findUnique({ where: { id: sale.cashAccountId } })
        : await tx.cashAccount.findFirst({ where: { isActive: true } });
      if (!refundAcc) throw new Error("Rekening kas pengembalian dana tidak ditemukan.");
      returnLines.push({
        accountId: refundAcc.glAccountId,
        description: `Pengembalian dana retur ${sale.saleNumber}`,
        debit: 0,
        credit: cashRefund.toFixed(2),
      });
    }

    if (balanceDue.gt(0)) {
      returnLines.push({
        accountCode: SYSTEM_ACCOUNTS.ACCOUNTS_RECEIVABLE,
        description: `Pengurangan piutang atas retur ${sale.saleNumber}`,
        debit: 0,
        credit: balanceDue.toFixed(2),
      });
    }

    await createPostedJournal(tx, {
      journalType: "REVERSAL",
      transactionDate: new Date(),
      description: `Retur Penjualan ${sale.saleNumber}: ${params.reason}`,
      referenceType: "SALE_RETURN",
      referenceId: sale.id,
      referenceCode: sale.saleNumber,
      notes: params.reason,
      createdById: params.userId,
      lines: returnLines,
    });

    if (sale.cogsJournalId && restoreStock) {
      await reversePostedJournal(tx, {
        journalId: sale.cogsJournalId,
        reason: `Pengembalian barang/stok atas retur ${sale.saleNumber}`,
        userId: params.userId,
      });
    }
  }

  const updatedSale = await tx.sale.update({
    where: { id: sale.id },
    data: {
      status: params.mode === "RETURN" ? "RETURNED" : "VOID",
      paymentStatus: params.mode === "RETURN" ? "REFUNDED" : "VOID",
      balanceDue: "0.00",
      voidReason: params.reason,
      voidedAt: new Date(),
    },
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: params.mode,
    module: "SALES",
    entityType: "Sale",
    entityId: sale.id,
    description: `Penjualan ${sale.saleNumber} ${
      params.mode === "RETURN" ? "diretur" : "dibatalkan"
    }. Alasan: ${params.reason}`,
  });

  return updatedSale;
}
