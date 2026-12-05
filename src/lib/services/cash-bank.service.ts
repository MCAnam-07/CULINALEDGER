import { PrismaTx } from "@/lib/db";
import { roundMoney } from "@/lib/decimal";
import { generateDocNumber } from "@/lib/format";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal } from "./accounting.service";
import { recordAuditLog } from "./audit.service";

/**
 * Transfer antar rekening Kas dan Bank.
 * Pokok transfer HANYA memindahkan saldo antar akun Aset (Kas/Bank),
 * sehingga TIDAK PERNAH dihitung sebagai Pendapatan maupun Beban!
 */
export async function createCashTransfer(
  tx: PrismaTx,
  params: {
    transferDate: Date;
    fromAccountId: string;
    toAccountId: string;
    amount: number | string;
    adminFee?: number | string;
    description?: string;
    userId?: string | null;
  }
) {
  if (params.fromAccountId === params.toAccountId) {
    throw new Error("Rekening asal dan rekening tujuan transfer tidak boleh sama.");
  }

  const amount = roundMoney(params.amount);
  const adminFee = roundMoney(params.adminFee || 0);

  if (amount.lte(0)) {
    throw new Error("Nominal transfer harus lebih besar dari 0.");
  }
  if (adminFee.lt(0)) {
    throw new Error("Biaya admin transfer tidak boleh negatif.");
  }

  const [fromAcc, toAcc] = await Promise.all([
    tx.cashAccount.findUnique({ where: { id: params.fromAccountId } }),
    tx.cashAccount.findUnique({ where: { id: params.toAccountId } }),
  ]);

  if (!fromAcc || !toAcc) {
    throw new Error("Rekening Kas/Bank asal atau tujuan tidak ditemukan.");
  }

  const transferNumber = generateDocNumber("TRF", params.transferDate);
  const desc =
    params.description || `Transfer dana dari ${fromAcc.name} ke ${toAcc.name}`;

  const totalOutFromSource = roundMoney(amount.plus(adminFee));
  const lines: Array<{
    accountId?: string;
    accountCode?: string;
    description: string;
    debit: string | number;
    credit: string | number;
  }> = [
    {
      accountId: toAcc.glAccountId,
      description: `Transfer masuk dari ${fromAcc.name} (${transferNumber})`,
      debit: amount.toFixed(2),
      credit: 0,
    },
  ];

  if (adminFee.gt(0)) {
    lines.push({
      accountCode: SYSTEM_ACCOUNTS.OTHER_EXPENSE_BANK,
      description: `Biaya admin bank atas transfer ${transferNumber}`,
      debit: adminFee.toFixed(2),
      credit: 0,
    });
  }

  lines.push({
    accountId: fromAcc.glAccountId,
    description: `Transfer keluar ke ${toAcc.name} (${transferNumber})`,
    debit: 0,
    credit: totalOutFromSource.toFixed(2),
  });

  const journal = await createPostedJournal(tx, {
    journalType: "GENERAL",
    transactionDate: params.transferDate,
    description: desc,
    referenceType: "CASH_TRANSFER",
    referenceCode: transferNumber,
    createdById: params.userId,
    lines,
  });

  const transfer = await tx.cashTransfer.create({
    data: {
      transferNumber,
      transferDate: params.transferDate,
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      amount: amount.toFixed(2),
      adminFee: adminFee.toFixed(2),
      description: desc,
      journalId: journal.id,
      status: "POSTED",
    },
    include: {
      fromAccount: true,
      toAccount: true,
      journal: { include: { entries: { include: { account: true } } } },
    },
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "CREATE",
    module: "CASH_BANK",
    entityType: "CashTransfer",
    entityId: transfer.id,
    description: `Transfer kas/bank ${transferNumber}: ${fromAcc.name} -> ${toAcc.name} sebesar Rp ${amount.toFixed(0)}.`,
    newValues: { transferNumber, amount: amount.toFixed(2), adminFee: adminFee.toFixed(2) },
  });

  return transfer;
}

/**
 * Mencatat Penerimaan Kas Manual (misal Tambahan Modal, Pendapatan Lainnya)
 * atau Pengeluaran Kas Manual (misal Prive Pemilik).
 */
export async function recordManualCashTransaction(
  tx: PrismaTx,
  params: {
    transactionDate: Date;
    direction: "IN" | "OUT";
    cashAccountId: string;
    counterAccountId: string;
    amount: number | string;
    description: string;
    referenceNumber?: string;
    userId?: string | null;
  }
) {
  const amount = roundMoney(params.amount);
  if (amount.lte(0)) throw new Error("Nominal mutasi kas harus lebih dari 0.");

  const [cashAcc, counterAcc] = await Promise.all([
    tx.cashAccount.findUnique({ where: { id: params.cashAccountId } }),
    tx.account.findUnique({ where: { id: params.counterAccountId } }),
  ]);

  if (!cashAcc) throw new Error("Rekening Kas/Bank tidak ditemukan.");
  if (!counterAcc) throw new Error("Akun lawan tidak ditemukan.");

  const docNum = generateDocNumber(params.direction === "IN" ? "KM" : "KK", params.transactionDate);

  const journal = await createPostedJournal(tx, {
    journalType: params.direction === "IN" ? "CASH_RECEIPT" : "CASH_DISBURSEMENT",
    transactionDate: params.transactionDate,
    description: params.description,
    referenceType: params.direction === "IN" ? "MANUAL_CASH_IN" : "MANUAL_CASH_OUT",
    referenceCode: docNum,
    createdById: params.userId,
    lines:
      params.direction === "IN"
        ? [
            {
              accountId: cashAcc.glAccountId,
              description: params.description,
              debit: amount.toFixed(2),
              credit: 0,
            },
            {
              accountId: counterAcc.id,
              description: params.description,
              debit: 0,
              credit: amount.toFixed(2),
            },
          ]
        : [
            {
              accountId: counterAcc.id,
              description: params.description,
              debit: amount.toFixed(2),
              credit: 0,
            },
            {
              accountId: cashAcc.glAccountId,
              description: params.description,
              debit: 0,
              credit: amount.toFixed(2),
            },
          ],
  });

  const payment = await tx.payment.create({
    data: {
      paymentNumber: docNum,
      paymentDate: params.transactionDate,
      paymentType: params.direction === "IN" ? "MANUAL_IN" : "MANUAL_OUT",
      method: cashAcc.accountType === "CASH" ? "CASH" : "TRANSFER",
      amount: amount.toFixed(2),
      cashAccountId: cashAcc.id,
      referenceNumber: params.referenceNumber || null,
      journalId: journal.id,
      notes: params.description,
      createdById: params.userId ?? null,
    },
  });

  return { payment, journal };
}

/**
 * Rekonsiliasi Kas/Bank: Mencocokkan saldo sistem terhadap saldo mutasi rekening koran.
 * Jika autoAdjust = true dan terdapat selisih (misal jasa giro atau admin bank), otomatis memposting jurnal penyesuaian.
 */
export async function reconcileCashAccount(
  tx: PrismaTx,
  params: {
    cashAccountId: string;
    statementDate: Date;
    statementBalance: number | string;
    autoAdjust?: boolean;
    notes?: string;
    userId?: string | null;
  }
) {
  const cashAcc = await tx.cashAccount.findUnique({ where: { id: params.cashAccountId } });
  if (!cashAcc) throw new Error("Rekening Kas/Bank tidak ditemukan.");

  const systemBalance = roundMoney(cashAcc.currentBalance);
  const statementBalance = roundMoney(params.statementBalance);
  const difference = roundMoney(statementBalance.minus(systemBalance));

  let adjustmentJournal = null;

  if (params.autoAdjust && difference.abs().gt(0.001)) {
    adjustmentJournal = await createPostedJournal(tx, {
      journalType: "ADJUSTMENT",
      transactionDate: params.statementDate,
      description: `Penyesuaian Rekonsiliasi ${cashAcc.name}`,
      referenceType: "BANK_RECONCILIATION",
      notes: params.notes,
      createdById: params.userId,
      lines: difference.gt(0)
        ? [
            {
              accountId: cashAcc.glAccountId,
              description: `Koreksi tambah rekonsiliasi ${cashAcc.name} (Jasa Giro / Selisih)`,
              debit: difference.toFixed(2),
              credit: 0,
            },
            {
              accountCode: SYSTEM_ACCOUNTS.OTHER_INCOME,
              description: `Pendapatan bunga / selisih rekonsiliasi ${cashAcc.name}`,
              debit: 0,
              credit: difference.toFixed(2),
            },
          ]
        : [
            {
              accountCode: SYSTEM_ACCOUNTS.OTHER_EXPENSE_BANK,
              description: `Beban admin bank / selisih rekonsiliasi ${cashAcc.name}`,
              debit: difference.abs().toFixed(2),
              credit: 0,
            },
            {
              accountId: cashAcc.glAccountId,
              description: `Koreksi kurang rekonsiliasi ${cashAcc.name}`,
              debit: 0,
              credit: difference.abs().toFixed(2),
            },
          ],
    });
  }

  const reconciliation = await tx.bankReconciliation.create({
    data: {
      cashAccountId: cashAcc.id,
      statementDate: params.statementDate,
      systemBalance: systemBalance.toFixed(2),
      statementBalance: statementBalance.toFixed(2),
      difference: difference.toFixed(2),
      status:
        difference.abs().lte(0.001) || params.autoAdjust ? "RECONCILED" : "HAS_DIFFERENCE",
      notes: params.notes,
    },
    include: { cashAccount: true },
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "ADJUST",
    module: "CASH_BANK",
    entityType: "BankReconciliation",
    entityId: reconciliation.id,
    description: `Rekonsiliasi ${cashAcc.name}: Sistem Rp ${systemBalance.toFixed(
      0
    )}, Rekening Koran Rp ${statementBalance.toFixed(0)}.`,
    newValues: { difference: difference.toFixed(2), autoAdjusted: Boolean(params.autoAdjust) },
  });

  return { reconciliation, adjustmentJournal };
}
