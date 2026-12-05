import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import {
  createExpenseTransaction,
  payUnpaidExpense,
  voidExpenseTransaction,
} from "@/lib/services/expense.service";

export async function GET() {
  try {
    const [expenses, expenseAccounts, cashAccounts] = await Promise.all([
      prisma.expense.findMany({
        include: {
          account: true,
          cashAccount: true,
          journal: { include: { entries: { include: { account: true } } } },
        },
        orderBy: { expenseDate: "desc" },
        take: 150,
      }),
      prisma.account.findMany({
        where: { type: { in: ["EXPENSE", "OTHER_EXPENSE"] }, isActive: true, isContra: false },
        orderBy: { code: "asc" },
      }),
      prisma.cashAccount.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    ]);

    return NextResponse.json({ expenses, expenseAccounts, cashAccounts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat pengeluaran." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "CREATE_EXPENSE");

    if (action === "PAY_EXPENSE") {
      const res = await prisma.$transaction((tx) =>
        payUnpaidExpense(tx, {
          expenseId: String(body.expenseId),
          cashAccountId: String(body.cashAccountId),
          paymentDate: body.paymentDate ? new Date(body.paymentDate) : new Date(),
          userId: session?.userId,
        })
      );
      return NextResponse.json({ journal: res });
    }

    if (action === "VOID_EXPENSE") {
      const res = await prisma.$transaction((tx) =>
        voidExpenseTransaction(tx, {
          expenseId: String(body.expenseId),
          reason: String(body.reason || "Pembatalan pengeluaran"),
          userId: session?.userId,
        })
      );
      return NextResponse.json({ expense: res });
    }

    const expense = await prisma.$transaction((tx) =>
      createExpenseTransaction(tx, {
        expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        category: body.category || "OTHER",
        accountId: body.accountId || undefined,
        description: String(body.description || "").trim(),
        vendorName: body.vendorName,
        amount: String(body.amount || 0),
        paymentMethod: body.paymentMethod || "CASH",
        cashAccountId: body.cashAccountId || null,
        receiptRef: body.receiptRef,
        attachmentUrl: body.attachmentUrl,
        notes: body.notes,
        userId: session?.userId,
      })
    );

    return NextResponse.json({ expense });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan pengeluaran." },
      { status: 400 }
    );
  }
}
