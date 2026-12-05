import { ExpenseCategory, PaymentMethod, PaymentStatus } from "@prisma/client";
import { PrismaTx } from "@/lib/db";
import { D, roundMoney } from "@/lib/decimal";
import { generateDocNumber } from "@/lib/format";
import { EXPENSE_CATEGORY_TO_ACCOUNT, SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal, reversePostedJournal } from "./accounting.service";
import { recordAuditLog } from "./audit.service";

export interface CreateExpenseInput {
  expenseDate: Date;
  dueDate?: Date | null;
  category: ExpenseCategory;
  accountId?: string;
  description: string;
  vendorName?: string;
  amount: number | string;
  paymentMethod: PaymentMethod;
  cashAccountId?: string | null;
  receiptRef?: string;
  attachmentUrl?: string;
  notes?: string;
  userId?: string | null;
}

export async function createExpenseTransaction(tx: PrismaTx, input: CreateExpenseInput) {
  const amount = roundMoney(input.amount);
  if (amount.lte(0)) {
    throw new Error("Nominal pengeluaran biaya harus lebih besar dari 0.");
  }

  // Tentukan akun beban pada Chart of Accounts
  const expenseAccount = input.accountId
    ? await tx.account.findUnique({ where: { id: input.accountId } })
    : await tx.account.findUnique({
        where: { code: EXPENSE_CATEGORY_TO_ACCOUNT[input.category] || SYSTEM_ACCOUNTS.EXPENSE_OTHER },
      });

  if (!expenseAccount) {
    throw new Error("Akun beban akuntansi tidak ditemukan.");
  }

  const isCredit = input.paymentMethod === "CREDIT";
  const paymentStatus: PaymentStatus = isCredit ? "UNPAID" : "PAID";

  let cashAccount = null;
  if (!isCredit) {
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
      throw new Error("Rekening Kas/Bank untuk pengeluaran tidak ditemukan.");
    }
  }

  const expenseNumber = generateDocNumber("EXP", input.expenseDate);

  const journal = await createPostedJournal(tx, {
    journalType: isCredit ? "GENERAL" : "CASH_DISBURSEMENT",
    transactionDate: input.expenseDate,
    description: `Biaya Operasional: ${input.description}`,
    referenceType: "EXPENSE",
    referenceCode: expenseNumber,
    notes: input.notes,
    createdById: input.userId,
    lines: [
      {
        accountId: expenseAccount.id,
        description: input.description,
        debit: amount.toFixed(2),
        credit: 0,
      },
      isCredit
        ? {
            accountCode: SYSTEM_ACCOUNTS.ACCRUED_EXPENSE,
            description: `Utang beban: ${input.description}`,
            debit: 0,
            credit: amount.toFixed(2),
          }
        : {
            accountId: cashAccount!.glAccountId,
            description: `Pembayaran biaya: ${input.description}`,
            debit: 0,
            credit: amount.toFixed(2),
          },
    ],
  });

  const expense = await tx.expense.create({
    data: {
      expenseNumber,
      expenseDate: input.expenseDate,
      dueDate:
        input.dueDate ||
        (isCredit ? new Date(input.expenseDate.getTime() + 7 * 24 * 60 * 60 * 1000) : null),
      category: input.category,
      accountId: expenseAccount.id,
      description: input.description,
      vendorName: input.vendorName || null,
      amount: amount.toFixed(2),
      paymentMethod: input.paymentMethod,
      paymentStatus,
      cashAccountId: cashAccount?.id ?? null,
      receiptRef: input.receiptRef || null,
      attachmentUrl: input.attachmentUrl || null,
      status: "POSTED",
      journalId: journal.id,
      notes: input.notes,
      createdById: input.userId ?? null,
    },
    include: {
      account: true,
      cashAccount: true,
      journal: { include: { entries: { include: { account: true } } } },
    },
  });

  await tx.journal.update({
    where: { id: journal.id },
    data: { referenceId: expense.id },
  });

  await recordAuditLog(tx, {
    userId: input.userId,
    action: "CREATE",
    module: "EXPENSE",
    entityType: "Expense",
    entityId: expense.id,
    description: `Pengeluaran ${expenseNumber} (${input.description}) sebesar Rp ${amount.toFixed(0)}.`,
    newValues: { expenseNumber, amount: amount.toFixed(2), category: input.category },
  });

  return expense;
}

export async function voidExpenseTransaction(
  tx: PrismaTx,
  params: { expenseId: string; reason: string; userId?: string | null }
) {
  const expense = await tx.expense.findUnique({ where: { id: params.expenseId } });
  if (!expense) throw new Error("Data pengeluaran tidak ditemukan.");
  if (expense.status === "VOID") throw new Error("Pengeluaran sudah pernah dibatalkan.");

  if (expense.journalId) {
    await reversePostedJournal(tx, {
      journalId: expense.journalId,
      reason: `Pembatalan biaya ${expense.expenseNumber}: ${params.reason}`,
      userId: params.userId,
    });
  }

  const updated = await tx.expense.update({
    where: { id: expense.id },
    data: {
      status: "VOID",
      paymentStatus: "VOID",
      voidReason: params.reason,
      voidedAt: new Date(),
    },
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "VOID",
    module: "EXPENSE",
    entityType: "Expense",
    entityId: expense.id,
    description: `Pengeluaran ${expense.expenseNumber} dibatalkan. Alasan: ${params.reason}`,
  });

  return updated;
}

export async function payUnpaidExpense(
  tx: PrismaTx,
  params: {
    expenseId: string;
    cashAccountId: string;
    paymentDate?: Date;
    userId?: string | null;
  }
) {
  const expense = await tx.expense.findUnique({ where: { id: params.expenseId } });
  if (!expense) throw new Error("Data pengeluaran tidak ditemukan.");
  if (expense.paymentStatus === "PAID") throw new Error("Pengeluaran ini sudah lunas.");
  if (expense.status === "VOID") throw new Error("Pengeluaran ini sudah dibatalkan.");

  const cashAccount = await tx.cashAccount.findUnique({ where: { id: params.cashAccountId } });
  if (!cashAccount) throw new Error("Rekening Kas/Bank tidak ditemukan.");

  const amt = D(expense.amount);
  const payDate = params.paymentDate || new Date();

  const journal = await createPostedJournal(tx, {
    journalType: "CASH_DISBURSEMENT",
    transactionDate: payDate,
    description: `Pelunasan Utang Biaya ${expense.expenseNumber}: ${expense.description}`,
    referenceType: "EXPENSE_PAYMENT",
    referenceId: expense.id,
    referenceCode: expense.expenseNumber,
    createdById: params.userId,
    lines: [
      {
        accountCode: SYSTEM_ACCOUNTS.ACCRUED_EXPENSE,
        description: `Pelunasan utang beban ${expense.expenseNumber}`,
        debit: amt.toFixed(2),
        credit: 0,
      },
      {
        accountId: cashAccount.glAccountId,
        description: `Pembayaran biaya ${expense.expenseNumber}`,
        debit: 0,
        credit: amt.toFixed(2),
      },
    ],
  });

  await tx.expense.update({
    where: { id: expense.id },
    data: {
      paymentStatus: "PAID",
      cashAccountId: cashAccount.id,
    },
  });

  return journal;
}
