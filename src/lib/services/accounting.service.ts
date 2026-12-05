import { JournalType } from "@prisma/client";
import { PrismaTx } from "@/lib/db";
import { D, roundMoney } from "@/lib/decimal";
import { generateDocNumber } from "@/lib/format";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { recordAuditLog } from "./audit.service";

export interface JournalLineInput {
  accountCode?: string;
  accountId?: string;
  description?: string;
  debit: number | string;
  credit: number | string;
}

export interface CreateJournalInput {
  journalNumber?: string;
  journalType: JournalType;
  transactionDate: Date;
  description: string;
  referenceType?: string;
  referenceId?: string;
  referenceCode?: string;
  notes?: string;
  createdById?: string | null;
  lines: JournalLineInput[];
}

export async function getAccountByCodeOrThrow(tx: PrismaTx, code: string) {
  const account = await tx.account.findUnique({ where: { code } });
  if (!account) {
    throw new Error(`Akun akuntansi dengan kode ${code} tidak ditemukan.`);
  }
  return account;
}

/**
 * Validasi keseimbangan Debit = Kredit dan memposting jurnal double-entry secara atomik.
 * Juga menyinkronkan saldo kas/bank (cash_accounts) jika akun GL terhubung ke rekening kas/bank.
 */
export async function createPostedJournal(tx: PrismaTx, input: CreateJournalInput) {
  const activeLines = input.lines.filter(
    (l) => roundMoney(l.debit).gt(0) || roundMoney(l.credit).gt(0)
  );

  if (activeLines.length < 2) {
    throw new Error("Jurnal harus memiliki minimal 2 baris transaksi (Debit dan Kredit).");
  }

  let totalDebit = D(0);
  let totalCredit = D(0);

  const resolvedLines: Array<{
    accountId: string;
    accountCode: string;
    accountName: string;
    description: string;
    debit: string;
    credit: string;
    lineOrder: number;
  }> = [];

  for (let i = 0; i < activeLines.length; i++) {
    const line = activeLines[i];
    const debit = roundMoney(line.debit);
    const credit = roundMoney(line.credit);

    if (debit.lt(0) || credit.lt(0)) {
      throw new Error("Nilai Debit atau Kredit pada jurnal tidak boleh negatif.");
    }
    if (debit.gt(0) && credit.gt(0)) {
      throw new Error("Satu baris jurnal tidak boleh memiliki nilai Debit dan Kredit sekaligus.");
    }

    const account = line.accountId
      ? await tx.account.findUnique({ where: { id: line.accountId } })
      : line.accountCode
      ? await tx.account.findUnique({ where: { code: line.accountCode } })
      : null;

    if (!account) {
      throw new Error(
        `Akun jurnal tidak ditemukan (${line.accountCode || line.accountId || "kosong"}).`
      );
    }

    if (!account.isActive) {
      throw new Error(`Akun ${account.code} - ${account.name} berstatus tidak aktif.`);
    }

    totalDebit = totalDebit.plus(debit);
    totalCredit = totalCredit.plus(credit);

    resolvedLines.push({
      accountId: account.id,
      accountCode: account.code,
      accountName: account.name,
      description: line.description || input.description,
      debit: debit.toFixed(2),
      credit: credit.toFixed(2),
      lineOrder: i + 1,
    });
  }

  const diff = totalDebit.minus(totalCredit).abs();
  if (diff.gt(0.001)) {
    throw new Error(
      `Jurnal tidak seimbang! Total Debit (${totalDebit.toFixed(
        2
      )}) tidak sama dengan Total Kredit (${totalCredit.toFixed(2)}).`
    );
  }

  const prefixMap: Record<JournalType, string> = {
    GENERAL: "JU",
    SALES: "JPJ",
    PURCHASE: "JPB",
    CASH_RECEIPT: "JKM",
    CASH_DISBURSEMENT: "JKK",
    ADJUSTMENT: "JPY",
    CLOSING: "JPT",
    REVERSAL: "JPK",
  };

  const journalNumber =
    input.journalNumber || generateDocNumber(prefixMap[input.journalType] || "JU", input.transactionDate);

  const journal = await tx.journal.create({
    data: {
      journalNumber,
      journalType: input.journalType,
      transactionDate: input.transactionDate,
      description: input.description,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      referenceCode: input.referenceCode,
      status: "POSTED",
      totalDebit: totalDebit.toFixed(2),
      totalCredit: totalCredit.toFixed(2),
      notes: input.notes,
      createdById: input.createdById ?? null,
      postedAt: new Date(),
      entries: {
        create: resolvedLines.map((l) => ({
          accountId: l.accountId,
          description: l.description,
          debit: l.debit,
          credit: l.credit,
          lineOrder: l.lineOrder,
        })),
      },
    },
    include: {
      entries: {
        include: { account: true },
        orderBy: { lineOrder: "asc" },
      },
    },
  });

  // Sinkronisasi otomatis ke sub-ledger Kas & Bank (cash_accounts)
  for (const line of resolvedLines) {
    const cashAcc = await tx.cashAccount.findUnique({
      where: { glAccountId: line.accountId },
    });
    if (cashAcc) {
      const delta = D(line.debit).minus(D(line.credit));
      const newBalance = roundMoney(D(cashAcc.currentBalance).plus(delta));
      await tx.cashAccount.update({
        where: { id: cashAcc.id },
        data: { currentBalance: newBalance.toFixed(2) },
      });
    }
  }

  return journal;
}

/**
 * Membatalkan jurnal yang sudah diposting dengan membuat Jurnal Pembalik (Reversal) baru.
 * Jurnal asli TIDAK dihapus demi integritas audit akuntansi.
 */
export async function reversePostedJournal(
  tx: PrismaTx,
  params: {
    journalId: string;
    reversalDate?: Date;
    reason: string;
    userId?: string | null;
  }
) {
  const original = await tx.journal.findUnique({
    where: { id: params.journalId },
    include: { entries: { orderBy: { lineOrder: "asc" } } },
  });

  if (!original) {
    throw new Error("Jurnal yang akan dibatalkan tidak ditemukan.");
  }

  if (original.status === "REVERSED") {
    throw new Error(`Jurnal ${original.journalNumber} sudah pernah dibatalkan sebelumnya.`);
  }

  const reversalDate = params.reversalDate || new Date();
  const reversalLines: JournalLineInput[] = original.entries.map((entry) => ({
    accountId: entry.accountId,
    description: `[Koreksi/Batal ${original.journalNumber}] ${entry.description || ""}`.trim(),
    debit: entry.credit.toString(),
    credit: entry.debit.toString(),
  }));

  await tx.journal.update({
    where: { id: original.id },
    data: { status: "REVERSED" },
  });

  const reversalJournal = await tx.journal.create({
    data: {
      journalNumber: generateDocNumber("JPK", reversalDate),
      journalType: "REVERSAL",
      transactionDate: reversalDate,
      description: `Jurnal Pembalik atas ${original.journalNumber}: ${params.reason}`,
      referenceType: original.referenceType,
      referenceId: original.referenceId,
      referenceCode: original.referenceCode,
      reversalOfJournalId: original.id,
      status: "POSTED",
      totalDebit: original.totalCredit.toFixed(2),
      totalCredit: original.totalDebit.toFixed(2),
      notes: params.reason,
      createdById: params.userId ?? null,
      postedAt: new Date(),
      entries: {
        create: reversalLines.map((l, idx) => ({
          accountId: l.accountId!,
          description: l.description,
          debit: roundMoney(l.debit).toFixed(2),
          credit: roundMoney(l.credit).toFixed(2),
          lineOrder: idx + 1,
        })),
      },
    },
    include: { entries: true },
  });

  // Sinkronisasi pembalik ke Kas & Bank
  for (const line of reversalLines) {
    const cashAcc = await tx.cashAccount.findUnique({
      where: { glAccountId: line.accountId! },
    });
    if (cashAcc) {
      const delta = D(line.debit).minus(D(line.credit));
      const newBalance = roundMoney(D(cashAcc.currentBalance).plus(delta));
      await tx.cashAccount.update({
        where: { id: cashAcc.id },
        data: { currentBalance: newBalance.toFixed(2) },
      });
    }
  }

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "REVERSE",
    module: "ACCOUNTING",
    entityType: "Journal",
    entityId: original.id,
    description: `Jurnal ${original.journalNumber} dibalik dengan ${reversalJournal.journalNumber}. Alasan: ${params.reason}`,
    oldValues: { status: "POSTED" },
    newValues: { status: "REVERSED", reversalJournalId: reversalJournal.id },
  });

  return reversalJournal;
}

/**
 * Membuat Jurnal Penutup (Closing Entries) akhir periode untuk memindahkan saldo akun nominal
 * (Pendapatan, HPP, Beban) ke Saldo Laba Ditahan melalui Ikhtisar Laba Rugi.
 */
export async function createClosingJournal(
  tx: PrismaTx,
  params: {
    startDate: Date;
    endDate: Date;
    notes?: string;
    userId?: string | null;
  }
) {
  const nominalAccounts = await tx.account.findMany({
    where: {
      type: {
        in: ["REVENUE", "COGS", "EXPENSE", "OTHER_INCOME", "OTHER_EXPENSE"],
      },
      isActive: true,
    },
  });

  const retainedEarningsAcc = await getAccountByCodeOrThrow(
    tx,
    SYSTEM_ACCOUNTS.RETAINED_EARNINGS
  );

  // Ambil seluruh entry jurnal dalam periode (termasuk yang tidak bertipe CLOSING pada tanggal yang sama)
  const entries = await tx.journalEntry.findMany({
    where: {
      accountId: { in: nominalAccounts.map((a) => a.id) },
      journal: {
        transactionDate: { gte: params.startDate, lte: params.endDate },
        status: { in: ["POSTED", "REVERSED"] },
      },
    },
  });

  const netByAccount = new Map<string, { debit: ReturnType<typeof D>; credit: ReturnType<typeof D> }>();
  for (const e of entries) {
    const cur = netByAccount.get(e.accountId) || { debit: D(0), credit: D(0) };
    cur.debit = cur.debit.plus(D(e.debit));
    cur.credit = cur.credit.plus(D(e.credit));
    netByAccount.set(e.accountId, cur);
  }

  const closingLines: JournalLineInput[] = [];
  let netCreditToRetained = D(0); // positif = laba bersih, negatif = rugi bersih

  for (const acc of nominalAccounts) {
    const totals = netByAccount.get(acc.id);
    if (!totals) continue;
    const netDebit = roundMoney(totals.debit.minus(totals.credit));
    if (netDebit.abs().lte(0.001)) continue;

    if (netDebit.gt(0)) {
      // Akun bersaldo akhir Debit (misal HPP, Beban, Diskon Penjualan) -> ditutup di Kredit
      closingLines.push({
        accountId: acc.id,
        description: `Penutupan akun ${acc.name}`,
        debit: 0,
        credit: netDebit.toFixed(2),
      });
      netCreditToRetained = netCreditToRetained.minus(netDebit);
    } else {
      // Akun bersaldo akhir Kredit (misal Pendapatan) -> ditutup di Debit
      const creditBal = netDebit.abs();
      closingLines.push({
        accountId: acc.id,
        description: `Penutupan akun ${acc.name}`,
        debit: creditBal.toFixed(2),
        credit: 0,
      });
      netCreditToRetained = netCreditToRetained.plus(creditBal);
    }
  }

  if (closingLines.length === 0) {
    throw new Error("Tidak ada saldo pendapatan atau beban yang perlu ditutup pada periode ini.");
  }

  netCreditToRetained = roundMoney(netCreditToRetained);
  if (netCreditToRetained.gt(0)) {
    closingLines.push({
      accountId: retainedEarningsAcc.id,
      description: "Pemindahan Laba Bersih periode ke Saldo Laba Ditahan",
      debit: 0,
      credit: netCreditToRetained.toFixed(2),
    });
  } else if (netCreditToRetained.lt(0)) {
    closingLines.push({
      accountId: retainedEarningsAcc.id,
      description: "Pemindahan Rugi Bersih periode ke Saldo Laba Ditahan",
      debit: netCreditToRetained.abs().toFixed(2),
      credit: 0,
    });
  }

  const journal = await createPostedJournal(tx, {
    journalType: "CLOSING",
    transactionDate: params.endDate,
    description: `Jurnal Penutup Periode s/d ${params.endDate.toISOString().slice(0, 10)}`,
    referenceType: "CLOSING",
    notes: params.notes || "Penutupan buku akhir periode",
    createdById: params.userId,
    lines: closingLines,
  });

  await recordAuditLog(tx, {
    userId: params.userId,
    action: "CLOSE_PERIOD",
    module: "ACCOUNTING",
    entityType: "Journal",
    entityId: journal.id,
    description: `Jurnal penutup ${journal.journalNumber} berhasil diposting.`,
    newValues: { netIncomeTransferred: netCreditToRetained.toFixed(2) },
  });

  return journal;
}
