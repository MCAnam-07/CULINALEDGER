import { PaymentMethod, PaymentStatus } from "@prisma/client";
import { PrismaTx } from "@/lib/db";
import { D, roundMoney, roundQty } from "@/lib/decimal";
import { generateDocNumber } from "@/lib/format";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal, reversePostedJournal } from "./accounting.service";
import { receiveInventoryStock, consumeInventoryStock } from "./inventory.service";
import { recalculateRecipesByIngredient } from "./hpp.service";
import { recordAuditLog } from "./audit.service";

export interface PurchaseItemInput {
  ingredientId: string;
  quantity: number | string;
  unitId: string;
  unitPrice: number | string;
  discountAmount?: number | string;
  batchNumber?: string;
  expiryDate?: Date | string | null;
}

export interface CreatePurchaseInput {
  supplierId: string;
  supplierInvoiceRef?: string;
  purchaseDate: Date;
  dueDate?: Date | null;
  discountAmount?: number | string;
  additionalCost?: number | string;
  taxAmount?: number | string;
  paymentMethod: PaymentMethod;
  paidAmount?: number | string;
  cashAccountId?: string | null;
  notes?: string;
  userId?: string | null;
  items: PurchaseItemInput[];
}

/**
 * Mencatat transaksi Pembelian Bahan Baku (Tunai maupun Kredit/Utang).
 * Memperbarui stok bahan baku, harga rata-rata tertimbang, HPP resep, dan memposting Jurnal Pembelian.
 */
export async function createPurchaseTransaction(tx: PrismaTx, input: CreatePurchaseInput) {
  if (!input.items || input.items.length === 0) {
    throw new Error("Daftar bahan baku pada pembelian tidak boleh kosong.");
  }

  const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
  if (!supplier) {
    throw new Error("Data pemasok tidak ditemukan.");
  }

  let rawSubtotal = D(0);
  const computedItems = input.items.map((item) => {
    const qty = roundQty(item.quantity);
    const price = D(item.unitPrice);
    const itemDisc = roundMoney(item.discountAmount || 0);
    if (qty.lte(0)) throw new Error("Kuantitas pembelian harus lebih besar dari 0.");
    if (price.lt(0)) throw new Error("Harga satuan pembelian tidak boleh negatif.");

    const lineNet = roundMoney(qty.mul(price).minus(itemDisc));
    if (lineNet.lt(0)) throw new Error("Diskon item melebihi subtotal item.");
    rawSubtotal = rawSubtotal.plus(lineNet);
    return {
      ...item,
      qty,
      price,
      itemDisc,
      lineNet,
    };
  });

  const headerDiscount = roundMoney(input.discountAmount || 0);
  const additionalCost = roundMoney(input.additionalCost || 0);
  const taxAmount = roundMoney(input.taxAmount || 0);
  const totalAmount = roundMoney(
    rawSubtotal.minus(headerDiscount).plus(additionalCost).plus(taxAmount)
  );

  if (totalAmount.lt(0)) {
    throw new Error("Total tagihan pembelian tidak boleh negatif.");
  }

  let paidAmount = D(0);
  if (input.paymentMethod === "CREDIT") {
    paidAmount = roundMoney(input.paidAmount || 0);
  } else {
    paidAmount =
      input.paidAmount !== undefined && input.paidAmount !== ""
        ? roundMoney(input.paidAmount)
        : totalAmount;
  }

  if (paidAmount.gt(totalAmount)) {
    paidAmount = totalAmount;
  }

  const balanceDue = roundMoney(totalAmount.minus(paidAmount));
  let paymentStatus: PaymentStatus = "PAID";
  if (balanceDue.gt(0) && paidAmount.gt(0)) {
    paymentStatus = "PARTIAL";
  } else if (balanceDue.gt(0) && paidAmount.lte(0)) {
    paymentStatus = "UNPAID";
  }

  let cashAccount = null;
  if (paidAmount.gt(0)) {
    cashAccount = input.cashAccountId
      ? await tx.cashAccount.findUnique({ where: { id: input.cashAccountId } })
      : await tx.cashAccount.findFirst({
          where: {
            isActive: true,
            accountType: input.paymentMethod === "CASH" ? "CASH" : { in: ["BANK", "EWALLET"] },
          },
          orderBy: { isDefault: "desc" },
        });

    if (!cashAccount) {
      cashAccount = await tx.cashAccount.findFirst({ where: { isActive: true } });
    }
    if (!cashAccount) {
      throw new Error("Akun Kas/Bank pembayaran belum tersedia.");
    }
  }

  const invoiceNumber = generateDocNumber("PB", input.purchaseDate);
  const dueDate =
    input.dueDate ||
    (balanceDue.gt(0)
      ? new Date(
          input.purchaseDate.getTime() + (supplier.paymentTermDays || 14) * 24 * 60 * 60 * 1000
        )
      : null);

  // Buat header Purchase terlebih dahulu
  const purchase = await tx.purchase.create({
    data: {
      invoiceNumber,
      supplierInvoiceRef: input.supplierInvoiceRef || null,
      supplierId: supplier.id,
      purchaseDate: input.purchaseDate,
      dueDate,
      subtotal: rawSubtotal.toFixed(2),
      discountAmount: headerDiscount.toFixed(2),
      additionalCost: additionalCost.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      paidAmount: paidAmount.toFixed(2),
      balanceDue: balanceDue.toFixed(2),
      paymentMethod: input.paymentMethod,
      paymentStatus,
      cashAccountId: cashAccount?.id ?? null,
      status: "POSTED",
      notes: input.notes,
      createdById: input.userId ?? null,
    },
  });

  // Alokasikan diskon faktur, biaya angkut, dan pajak secara proporsional ke nilai perolehan persediaan (Landed Cost)
  let allocatedRunning = D(0);
  for (let i = 0; i < computedItems.length; i++) {
    const item = computedItems[i];
    const isLast = i === computedItems.length - 1;
    let itemLandedTotal = D(0);

    if (isLast) {
      itemLandedTotal = roundMoney(totalAmount.minus(allocatedRunning));
    } else if (rawSubtotal.gt(0)) {
      const share = item.lineNet.div(rawSubtotal);
      itemLandedTotal = roundMoney(totalAmount.mul(share));
      allocatedRunning = allocatedRunning.plus(itemLandedTotal);
    }

    const ingredient = await tx.ingredient.findUnique({ where: { id: item.ingredientId } });
    if (!ingredient) throw new Error("Bahan baku pada item pembelian tidak ditemukan.");

    const expiry = item.expiryDate
      ? typeof item.expiryDate === "string"
        ? new Date(item.expiryDate)
        : item.expiryDate
      : ingredient.defaultShelfLifeDays
      ? new Date(
          input.purchaseDate.getTime() + ingredient.defaultShelfLifeDays * 24 * 60 * 60 * 1000
        )
      : null;

    const purchaseItem = await tx.purchaseItem.create({
      data: {
        purchaseId: purchase.id,
        ingredientId: ingredient.id,
        quantity: item.qty.toFixed(4),
        unitId: item.unitId,
        baseQuantity: "0",
        unitPrice: item.price.toFixed(4),
        discountAmount: item.itemDisc.toFixed(2),
        landedUnitCost: "0",
        subtotal: item.lineNet.toFixed(2),
        batchNumber: item.batchNumber || `${invoiceNumber}-${i + 1}`,
        expiryDate: expiry,
      },
    });

    const stockRes = await receiveInventoryStock(tx, {
      ingredientId: ingredient.id,
      quantity: item.qty.toString(),
      unitId: item.unitId,
      totalLandedCost: itemLandedTotal.toString(),
      movementType: "PURCHASE_IN",
      batchNumber: purchaseItem.batchNumber,
      expiryDate: expiry,
      purchaseItemId: purchaseItem.id,
      referenceType: "PURCHASE",
      referenceId: purchase.id,
      referenceCode: invoiceNumber,
      reason: `Pembelian dari ${supplier.name} (${invoiceNumber})`,
      movementDate: input.purchaseDate,
      userId: input.userId,
    });

    await tx.purchaseItem.update({
      where: { id: purchaseItem.id },
      data: {
        baseQuantity: stockRes.baseQty.toFixed(4),
        landedUnitCost: stockRes.unitCost.toFixed(4),
      },
    });

    await recalculateRecipesByIngredient(tx, ingredient.id);
  }

  // Susun Jurnal Pembelian (Double-Entry)
  const journalLines: Array<{
    accountCode?: string;
    accountId?: string;
    description: string;
    debit: string | number;
    credit: string | number;
  }> = [
    {
      accountCode: SYSTEM_ACCOUNTS.INVENTORY_RAW,
      description: `Pembelian bahan baku ${invoiceNumber} - ${supplier.name}`,
      debit: totalAmount.toFixed(2),
      credit: 0,
    },
  ];

  if (paidAmount.gt(0) && cashAccount) {
    journalLines.push({
      accountId: cashAccount.glAccountId,
      description: `Pembayaran pembelian ${invoiceNumber}`,
      debit: 0,
      credit: paidAmount.toFixed(2),
    });
  }

  if (balanceDue.gt(0)) {
    journalLines.push({
      accountCode: SYSTEM_ACCOUNTS.ACCOUNTS_PAYABLE,
      description: `Utang usaha pembelian ${invoiceNumber} - ${supplier.name}`,
      debit: 0,
      credit: balanceDue.toFixed(2),
    });
  }

  const journal = await createPostedJournal(tx, {
    journalType: balanceDue.gt(0) && paidAmount.eq(0) ? "PURCHASE" : "CASH_DISBURSEMENT",
    transactionDate: input.purchaseDate,
    description: `Pembelian Bahan Baku ${invoiceNumber} (${supplier.name})`,
    referenceType: "PURCHASE",
    referenceId: purchase.id,
    referenceCode: invoiceNumber,
    notes: input.notes,
    createdById: input.userId,
    lines: journalLines,
  });

  await tx.purchase.update({
    where: { id: purchase.id },
    data: { journalId: journal.id },
  });

  if (paidAmount.gt(0) && cashAccount) {
    await tx.payment.create({
      data: {
        paymentNumber: generateDocNumber("PAY", input.purchaseDate),
        paymentDate: input.purchaseDate,
        paymentType: "PURCHASE_PAYMENT",
        method: input.paymentMethod === "CREDIT" ? "CASH" : input.paymentMethod,
        amount: paidAmount.toFixed(2),
        cashAccountId: cashAccount.id,
        purchaseId: purchase.id,
        journalId: journal.id,
        notes: `Pembayaran awal pembelian ${invoiceNumber}`,
        createdById: input.userId ?? null,
      },
    });
  }

  await recordAuditLog(tx, {
    userId: input.userId,
    action: "CREATE",
    module: "PURCHASING",
    entityType: "Purchase",
    entityId: purchase.id,
    description: `Pembelian ${invoiceNumber} dari ${supplier.name} sebesar Rp ${totalAmount.toFixed(
      0
    )} (${paymentStatus}).`,
    newValues: { invoiceNumber, totalAmount: totalAmount.toFixed(2), paymentStatus },
  });

  return tx.purchase.findUnique({
    where: { id: purchase.id },
    include: {
      supplier: true,
      items: { include: { ingredient: true, unit: true } },
      journal: { include: { entries: { include: { account: true } } } },
    },
  });
}

/**
 * Pelunasan Utang Usaha atas Pembelian Kredit.
 */
export async function settlePurchasePayable(
  tx: PrismaTx,
  params: {
    purchaseId: string;
    amount: number | string;
    paymentMethod: "CASH" | "TRANSFER" | "QRIS";
    cashAccountId: string;
    paymentDate?: Date;
    notes?: string;
    userId?: string | null;
  }
) {
  const purchase = await tx.purchase.findUnique({
    where: { id: params.purchaseId },
    include: { supplier: true },
  });
  if (!purchase) throw new Error("Data pembelian tidak ditemukan.");
  if (purchase.status === "VOID") throw new Error("Faktur pembelian sudah dibatalkan.");

  const currentDue = roundMoney(purchase.balanceDue);
  const payAmt = roundMoney(params.amount);
  if (payAmt.lte(0)) throw new Error("Nominal pembayaran utang harus lebih dari 0.");
  if (payAmt.gt(currentDue)) {
    throw new Error(`Nominal pembayaran melebihi sisa utang (Rp ${currentDue.toFixed(0)}).`);
  }

  const cashAccount = await tx.cashAccount.findUnique({ where: { id: params.cashAccountId } });
  if (!cashAccount) throw new Error("Rekening Kas/Bank tidak ditemukan.");

  const payDate = params.paymentDate || new Date();
  const journal = await createPostedJournal(tx, {
    journalType: "CASH_DISBURSEMENT",
    transactionDate: payDate,
    description: `Pelunasan Utang Pembelian ${purchase.invoiceNumber} - ${purchase.supplier.name}`,
    referenceType: "PURCHASE_PAYMENT",
    referenceId: purchase.id,
    referenceCode: purchase.invoiceNumber,
    notes: params.notes,
    createdById: params.userId,
    lines: [
      {
        accountCode: SYSTEM_ACCOUNTS.ACCOUNTS_PAYABLE,
        description: `Pelunasan utang ${purchase.invoiceNumber}`,
        debit: payAmt.toFixed(2),
        credit: 0,
      },
      {
        accountId: cashAccount.glAccountId,
        description: `Pengeluaran kas/bank pelunasan ${purchase.invoiceNumber}`,
        debit: 0,
        credit: payAmt.toFixed(2),
      },
    ],
  });

  const newPaid = roundMoney(D(purchase.paidAmount).plus(payAmt));
  const newDue = roundMoney(currentDue.minus(payAmt));
  const newStatus: PaymentStatus = newDue.lte(0) ? "PAID" : "PARTIAL";

  await tx.purchase.update({
    where: { id: purchase.id },
    data: {
      paidAmount: newPaid.toFixed(2),
      balanceDue: newDue.toFixed(2),
      paymentStatus: newStatus,
    },
  });

  const payment = await tx.payment.create({
    data: {
      paymentNumber: generateDocNumber("PAY", payDate),
      paymentDate: payDate,
      paymentType: "PAYABLE_SETTLEMENT",
      method: params.paymentMethod,
      amount: payAmt.toFixed(2),
      cashAccountId: cashAccount.id,
      purchaseId: purchase.id,
      journalId: journal.id,
      notes: params.notes || `Pelunasan utang ${purchase.invoiceNumber}`,
      createdById: params.userId ?? null,
    },
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "UPDATE",
    module: "PURCHASING",
    entityType: "Purchase",
    entityId: purchase.id,
    description: `Pembayaran utang ${purchase.invoiceNumber} sebesar Rp ${payAmt.toFixed(0)}.`,
    newValues: { paidAmount: newPaid.toFixed(2), balanceDue: newDue.toFixed(2), status: newStatus },
  });

  return { payment, journal, balanceDue: newDue.toNumber(), paymentStatus: newStatus };
}

/**
 * Pembatalan / Retur Pembelian dengan koreksi stok dan pembalikan jurnal.
 */
export async function voidPurchaseTransaction(
  tx: PrismaTx,
  params: { purchaseId: string; reason: string; userId?: string | null }
) {
  const purchase = await tx.purchase.findUnique({
    where: { id: params.purchaseId },
    include: { items: true },
  });
  if (!purchase) throw new Error("Data pembelian tidak ditemukan.");
  if (purchase.status === "VOID" || purchase.status === "RETURNED") {
    throw new Error("Transaksi pembelian ini sudah dibatalkan/diretur.");
  }

  // Kurangi kembali stok bahan baku yang berasal dari pembelian ini
  for (const item of purchase.items) {
    await consumeInventoryStock(tx, {
      ingredientId: item.ingredientId,
      quantity: item.quantity.toString(),
      unitId: item.unitId,
      movementType: "PURCHASE_RETURN_OUT",
      referenceType: "PURCHASE_VOID",
      referenceId: purchase.id,
      referenceCode: purchase.invoiceNumber,
      reason: `Pembatalan/Retur pembelian ${purchase.invoiceNumber}: ${params.reason}`,
      userId: params.userId,
    });
    await recalculateRecipesByIngredient(tx, item.ingredientId);
  }

  if (purchase.journalId) {
    await reversePostedJournal(tx, {
      journalId: purchase.journalId,
      reason: `Pembatalan pembelian ${purchase.invoiceNumber}: ${params.reason}`,
      userId: params.userId,
    });
  }

  const updated = await tx.purchase.update({
    where: { id: purchase.id },
    data: {
      status: "VOID",
      paymentStatus: "VOID",
      balanceDue: "0.00",
      voidReason: params.reason,
      voidedAt: new Date(),
    },
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "VOID",
    module: "PURCHASING",
    entityType: "Purchase",
    entityId: purchase.id,
    description: `Pembelian ${purchase.invoiceNumber} dibatalkan. Alasan: ${params.reason}`,
  });

  return updated;
}
