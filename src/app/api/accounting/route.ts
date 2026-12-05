import { NextRequest, NextResponse } from "next/server";
import { JournalType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import {
  createClosingJournal,
  createPostedJournal,
  reversePostedJournal,
} from "@/lib/services/accounting.service";
import { getGeneralLedgerReport, getTrialBalanceReport } from "@/lib/services/report.service";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view") || "overview";
    const journalType = searchParams.get("journalType") as JournalType | null;
    const accountId = searchParams.get("accountId") || undefined;

    const now = new Date();
    const startDate = searchParams.get("startDate")
      ? new Date(`${searchParams.get("startDate")}T00:00:00`)
      : new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    const endDate = searchParams.get("endDate")
      ? new Date(`${searchParams.get("endDate")}T23:59:59.999`)
      : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    if (view === "ledger") {
      const [ledgers, accounts] = await Promise.all([
        getGeneralLedgerReport({ startDate, endDate, accountId }),
        prisma.account.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
      ]);
      return NextResponse.json({ ledgers, accounts });
    }

    if (view === "trial-balance") {
      const tb = await getTrialBalanceReport({ startDate, endDate });
      return NextResponse.json(tb);
    }

    const [accounts, journals, trialBalance] = await Promise.all([
      prisma.account.findMany({
        orderBy: { code: "asc" },
      }),
      prisma.journal.findMany({
        where: {
          transactionDate: { gte: startDate, lte: endDate },
          ...(journalType ? { journalType } : {}),
        },
        include: {
          entries: {
            include: { account: true },
            orderBy: { lineOrder: "asc" },
          },
          reversalOf: { select: { journalNumber: true } },
          reversedBy: { select: { journalNumber: true } },
        },
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        take: 200,
      }),
      getTrialBalanceReport({ startDate, endDate }),
    ]);

    return NextResponse.json({ accounts, journals, trialBalance });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data akuntansi." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "CREATE_ACCOUNT") {
      const acc = await prisma.account.create({
        data: {
          code: String(body.code).trim(),
          name: String(body.name).trim(),
          type: body.type,
          normalBalance: body.normalBalance,
          isContra: Boolean(body.isContra),
          description: body.description || null,
        },
      });
      return NextResponse.json({ account: acc });
    }

    if (action === "CREATE_JOURNAL") {
      const journal = await prisma.$transaction((tx) =>
        createPostedJournal(tx, {
          journalType: body.journalType || "GENERAL",
          transactionDate: body.transactionDate ? new Date(body.transactionDate) : new Date(),
          description: String(body.description),
          referenceCode: body.referenceCode || undefined,
          notes: body.notes,
          createdById: session?.userId,
          lines: body.lines || [],
        })
      );
      return NextResponse.json({ journal });
    }

    if (action === "REVERSE_JOURNAL") {
      const reversal = await prisma.$transaction((tx) =>
        reversePostedJournal(tx, {
          journalId: String(body.journalId),
          reason: String(body.reason || "Koreksi jurnal akuntansi"),
          userId: session?.userId,
        })
      );
      return NextResponse.json({ journal: reversal });
    }

    if (action === "CLOSE_PERIOD") {
      const closing = await prisma.$transaction((tx) =>
        createClosingJournal(tx, {
          startDate: new Date(`${body.startDate}T00:00:00`),
          endDate: new Date(`${body.endDate}T23:59:59.999`),
          notes: body.notes,
          userId: session?.userId,
        })
      );
      return NextResponse.json({ journal: closing });
    }

    return NextResponse.json({ error: "Aksi akuntansi tidak valid." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses jurnal akuntansi." },
      { status: 400 }
    );
  }
}
