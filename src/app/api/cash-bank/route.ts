import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import { D, roundMoney } from "@/lib/decimal";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal } from "@/lib/services/accounting.service";
import {
  createCashTransfer,
  reconcileCashAccount,
  recordManualCashTransaction,
} from "@/lib/services/cash-bank.service";

export async function GET() {
  try {
    const [cashAccounts, transfers, reconciliations, counterAccounts] = await Promise.all([
      prisma.cashAccount.findMany({
        include: { glAccount: true },
        orderBy: { code: "asc" },
      }),
      prisma.cashTransfer.findMany({
        include: { fromAccount: true, toAccount: true },
        orderBy: { transferDate: "desc" },
        take: 60,
      }),
      prisma.bankReconciliation.findMany({
        include: { cashAccount: true },
        orderBy: { statementDate: "desc" },
        take: 40,
      }),
      prisma.account.findMany({
        where: { isActive: true },
        orderBy: { code: "asc" },
      }),
    ]);

    const cashGlIds = cashAccounts.map((c) => c.glAccountId);
    const mutations = await prisma.journalEntry.findMany({
      where: {
        accountId: { in: cashGlIds },
        journal: { status: { in: ["POSTED", "REVERSED"] } },
      },
      include: {
        account: true,
        journal: true,
      },
      orderBy: [{ journal: { transactionDate: "desc" } }, { createdAt: "desc" }],
      take: 100,
    });

    return NextResponse.json({
      cashAccounts,
      transfers,
      reconciliations,
      mutations,
      counterAccounts,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data kas & bank." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "TRANSFER") {
      const transfer = await prisma.$transaction((tx) =>
        createCashTransfer(tx, {
          transferDate: body.transferDate ? new Date(body.transferDate) : new Date(),
          fromAccountId: String(body.fromAccountId),
          toAccountId: String(body.toAccountId),
          amount: String(body.amount),
          adminFee: body.adminFee || 0,
          description: body.description,
          userId: session?.userId,
        })
      );
      return NextResponse.json({ transfer });
    }

    if (action === "MANUAL_MUTATION") {
      const res = await prisma.$transaction((tx) =>
        recordManualCashTransaction(tx, {
          transactionDate: body.transactionDate ? new Date(body.transactionDate) : new Date(),
          direction: body.direction === "OUT" ? "OUT" : "IN",
          cashAccountId: String(body.cashAccountId),
          counterAccountId: String(body.counterAccountId),
          amount: String(body.amount),
          description: String(body.description),
          referenceNumber: body.referenceNumber,
          userId: session?.userId,
        })
      );
      return NextResponse.json(res);
    }

    if (action === "RECONCILE") {
      const res = await prisma.$transaction((tx) =>
        reconcileCashAccount(tx, {
          cashAccountId: String(body.cashAccountId),
          statementDate: body.statementDate ? new Date(body.statementDate) : new Date(),
          statementBalance: String(body.statementBalance),
          autoAdjust: Boolean(body.autoAdjust),
          notes: body.notes,
          userId: session?.userId,
        })
      );
      return NextResponse.json(res);
    }

    if (action === "CREATE_CASH_ACCOUNT") {
      const result = await prisma.$transaction(async (tx) => {
        const glCode = String(body.glCode || `1-12${Math.floor(10 + Math.random() * 89)}`).trim();
        const glAcc = await tx.account.create({
          data: {
            code: glCode,
            name: String(body.name).trim(),
            type: "ASSET",
            normalBalance: "DEBIT",
            isSystem: false,
          },
        });

        const ca = await tx.cashAccount.create({
          data: {
            code: String(body.code).trim().toUpperCase(),
            name: String(body.name).trim(),
            accountType: body.accountType || "BANK",
            bankName: body.bankName || null,
            accountNumber: body.accountNumber || null,
            accountHolder: body.accountHolder || null,
            glAccountId: glAcc.id,
          },
        });

        const opening = roundMoney(body.openingBalance || 0);
        if (D(opening).gt(0)) {
          await createPostedJournal(tx, {
            journalType: "CASH_RECEIPT",
            transactionDate: new Date(),
            description: `Saldo Awal Rekening ${ca.name}`,
            referenceType: "OPENING_CASH",
            referenceId: ca.id,
            createdById: session?.userId,
            lines: [
              { accountId: glAcc.id, debit: opening.toFixed(2), credit: 0 },
              { accountCode: SYSTEM_ACCOUNTS.OWNER_CAPITAL, debit: 0, credit: opening.toFixed(2) },
            ],
          });
        }
        return ca;
      });
      return NextResponse.json({ cashAccount: result });
    }

    return NextResponse.json({ error: "Aksi kas & bank tidak dikenali." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses transaksi kas & bank." },
      { status: 400 }
    );
  }
}
