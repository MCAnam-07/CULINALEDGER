import { prisma } from "@/lib/db";
import { D, roundMoney } from "@/lib/decimal";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";

export interface ReportDateRange {
  startDate: Date;
  endDate: Date;
}

/**
 * Menghitung Neraca Saldo (Trial Balance) untuk rentang tanggal tertentu.
 * Memperhitungkan openingBalance akun + mutasi sebelum startDate sebagai Saldo Awal,
 * serta mutasi pada rentang startDate..endDate.
 */
export async function getTrialBalanceReport(range: ReportDateRange) {
  const accounts = await prisma.account.findMany({
    where: { isActive: true },
    orderBy: { code: "asc" },
  });

  const [beforeEntries, periodEntries] = await Promise.all([
    prisma.journalEntry.groupBy({
      by: ["accountId"],
      where: {
        journal: {
          transactionDate: { lt: range.startDate },
          status: { in: ["POSTED", "REVERSED"] },
        },
      },
      _sum: { debit: true, credit: true },
    }),
    prisma.journalEntry.groupBy({
      by: ["accountId"],
      where: {
        journal: {
          transactionDate: { gte: range.startDate, lte: range.endDate },
          status: { in: ["POSTED", "REVERSED"] },
        },
      },
      _sum: { debit: true, credit: true },
    }),
  ]);

  const beforeMap = new Map(beforeEntries.map((b) => [b.accountId, b._sum]));
  const periodMap = new Map(periodEntries.map((p) => [p.accountId, p._sum]));

  let totalOpeningDebit = D(0);
  let totalOpeningCredit = D(0);
  let totalMutationDebit = D(0);
  let totalMutationCredit = D(0);
  let totalEndingDebit = D(0);
  let totalEndingCredit = D(0);

  const rows = accounts.map((acc) => {
    const initBal = D(acc.openingBalance);
    const initNetDebit = acc.normalBalance === "DEBIT" ? initBal : initBal.negated();

    const bef = beforeMap.get(acc.id);
    const befNetDebit = D(bef?.debit).minus(D(bef?.credit));
    const openingNetDebit = roundMoney(initNetDebit.plus(befNetDebit));

    const openingDebit = openingNetDebit.gt(0) ? openingNetDebit : D(0);
    const openingCredit = openingNetDebit.lt(0) ? openingNetDebit.abs() : D(0);

    const per = periodMap.get(acc.id);
    const mutationDebit = roundMoney(D(per?.debit));
    const mutationCredit = roundMoney(D(per?.credit));

    const endingNetDebit = roundMoney(openingNetDebit.plus(mutationDebit).minus(mutationCredit));
    const endingDebit = endingNetDebit.gt(0) ? endingNetDebit : D(0);
    const endingCredit = endingNetDebit.lt(0) ? endingNetDebit.abs() : D(0);

    // Nilai bertanda sesuai sifat normal akun (positif bila sesuai normalBalance)
    const naturalBalance =
      acc.normalBalance === "DEBIT" ? endingNetDebit : endingNetDebit.negated();

    totalOpeningDebit = totalOpeningDebit.plus(openingDebit);
    totalOpeningCredit = totalOpeningCredit.plus(openingCredit);
    totalMutationDebit = totalMutationDebit.plus(mutationDebit);
    totalMutationCredit = totalMutationCredit.plus(mutationCredit);
    totalEndingDebit = totalEndingDebit.plus(endingDebit);
    totalEndingCredit = totalEndingCredit.plus(endingCredit);

    return {
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      type: acc.type,
      normalBalance: acc.normalBalance,
      isContra: acc.isContra,
      openingDebit: openingDebit.toNumber(),
      openingCredit: openingCredit.toNumber(),
      mutationDebit: mutationDebit.toNumber(),
      mutationCredit: mutationCredit.toNumber(),
      endingDebit: endingDebit.toNumber(),
      endingCredit: endingCredit.toNumber(),
      endingNetDebit: endingNetDebit.toNumber(),
      naturalBalance: naturalBalance.toNumber(),
    };
  });

  const isBalanced = totalEndingDebit.minus(totalEndingCredit).abs().lte(0.01);

  return {
    rows,
    totals: {
      openingDebit: roundMoney(totalOpeningDebit).toNumber(),
      openingCredit: roundMoney(totalOpeningCredit).toNumber(),
      mutationDebit: roundMoney(totalMutationDebit).toNumber(),
      mutationCredit: roundMoney(totalMutationCredit).toNumber(),
      endingDebit: roundMoney(totalEndingDebit).toNumber(),
      endingCredit: roundMoney(totalEndingCredit).toNumber(),
      isBalanced,
    },
  };
}

/**
 * 1. Laporan Laba Rugi (Income Statement)
 * Mengabaikan jurnal bertipe CLOSING agar angka pendapatan/beban periode tetap tampil utuh meskipun periode sudah ditutup.
 */
export async function getIncomeStatementReport(range: ReportDateRange) {
  const accounts = await prisma.account.findMany({
    where: {
      type: { in: ["REVENUE", "COGS", "EXPENSE", "OTHER_INCOME", "OTHER_EXPENSE"] },
      isActive: true,
    },
    orderBy: { code: "asc" },
  });

  const entries = await prisma.journalEntry.groupBy({
    by: ["accountId"],
    where: {
      accountId: { in: accounts.map((a) => a.id) },
      journal: {
        transactionDate: { gte: range.startDate, lte: range.endDate },
        status: { in: ["POSTED", "REVERSED"] },
        journalType: { not: "CLOSING" },
      },
    },
    _sum: { debit: true, credit: true },
  });

  const sumMap = new Map(entries.map((e) => [e.accountId, e._sum]));

  const revenues: Array<{ code: string; name: string; isContra: boolean; amount: number }> = [];
  const cogsItems: Array<{ code: string; name: string; isContra: boolean; amount: number }> = [];
  const operationalExpenses: Array<{ code: string; name: string; amount: number }> = [];
  const otherIncomes: Array<{ code: string; name: string; amount: number }> = [];
  const otherExpenses: Array<{ code: string; name: string; amount: number }> = [];

  let grossSales = D(0);
  let salesDiscountsAndReturns = D(0);
  let totalCogs = D(0);
  let totalOperationalExpense = D(0);
  let totalOtherIncome = D(0);
  let totalOtherExpense = D(0);

  for (const acc of accounts) {
    const s = sumMap.get(acc.id);
    const debit = D(s?.debit);
    const credit = D(s?.credit);

    if (acc.type === "REVENUE") {
      // Credit-normal revenue minus contra-revenue (Diskon & Retur)
      const netCredit = roundMoney(credit.minus(debit));
      if (netCredit.abs().gt(0.001)) {
        if (netCredit.gt(0)) {
          grossSales = grossSales.plus(netCredit);
          revenues.push({ code: acc.code, name: acc.name, isContra: false, amount: netCredit.toNumber() });
        } else {
          salesDiscountsAndReturns = salesDiscountsAndReturns.plus(netCredit.abs());
          revenues.push({
            code: acc.code,
            name: acc.name,
            isContra: true,
            amount: netCredit.toNumber(),
          });
        }
      }
    } else if (acc.type === "COGS") {
      // Debit-normal COGS (akun recovery 5-1901 bersaldo kredit sehingga mengurangi COGS secara tepat)
      const netDebit = roundMoney(debit.minus(credit));
      if (netDebit.abs().gt(0.001)) {
        totalCogs = totalCogs.plus(netDebit);
        cogsItems.push({
          code: acc.code,
          name: acc.name,
          isContra: netDebit.lt(0),
          amount: netDebit.toNumber(),
        });
      }
    } else if (acc.type === "EXPENSE") {
      const netDebit = roundMoney(debit.minus(credit));
      if (netDebit.abs().gt(0.001)) {
        totalOperationalExpense = totalOperationalExpense.plus(netDebit);
        operationalExpenses.push({ code: acc.code, name: acc.name, amount: netDebit.toNumber() });
      }
    } else if (acc.type === "OTHER_INCOME") {
      const netCredit = roundMoney(credit.minus(debit));
      if (netCredit.abs().gt(0.001)) {
        totalOtherIncome = totalOtherIncome.plus(netCredit);
        otherIncomes.push({ code: acc.code, name: acc.name, amount: netCredit.toNumber() });
      }
    } else if (acc.type === "OTHER_EXPENSE") {
      const netDebit = roundMoney(debit.minus(credit));
      if (netDebit.abs().gt(0.001)) {
        totalOtherExpense = totalOtherExpense.plus(netDebit);
        otherExpenses.push({ code: acc.code, name: acc.name, amount: netDebit.toNumber() });
      }
    }
  }

  const netSales = roundMoney(grossSales.minus(salesDiscountsAndReturns));
  totalCogs = roundMoney(totalCogs);
  const grossProfit = roundMoney(netSales.minus(totalCogs));
  const grossMarginPercent = netSales.gt(0)
    ? grossProfit.div(netSales).mul(100).toDecimalPlaces(2).toNumber()
    : 0;

  totalOperationalExpense = roundMoney(totalOperationalExpense);
  totalOtherIncome = roundMoney(totalOtherIncome);
  totalOtherExpense = roundMoney(totalOtherExpense);

  const operatingProfit = roundMoney(grossProfit.minus(totalOperationalExpense));
  const netProfit = roundMoney(
    grossProfit.minus(totalOperationalExpense).plus(totalOtherIncome).minus(totalOtherExpense)
  );
  const netMarginPercent = netSales.gt(0)
    ? netProfit.div(netSales).mul(100).toDecimalPlaces(2).toNumber()
    : 0;

  return {
    revenues,
    cogsItems,
    operationalExpenses,
    otherIncomes,
    otherExpenses,
    summary: {
      grossSales: grossSales.toNumber(),
      salesDiscountsAndReturns: salesDiscountsAndReturns.toNumber(),
      netSales: netSales.toNumber(),
      totalCogs: totalCogs.toNumber(),
      grossProfit: grossProfit.toNumber(),
      grossMarginPercent,
      totalOperationalExpense: totalOperationalExpense.toNumber(),
      operatingProfit: operatingProfit.toNumber(),
      totalOtherIncome: totalOtherIncome.toNumber(),
      totalOtherExpense: totalOtherExpense.toNumber(),
      netProfit: netProfit.toNumber(),
      netMarginPercent,
    },
  };
}

/**
 * 2. Laporan Neraca / Posisi Keuangan (Balance Sheet) per tanggal asOfDate.
 * Menjamin Persamaan Dasar Akuntansi: Total Aset = Total Liabilitas + Total Ekuitas.
 */
export async function getBalanceSheetReport(asOfDate: Date) {
  const tb = await getTrialBalanceReport({
    startDate: new Date("2000-01-01T00:00:00Z"),
    endDate: asOfDate,
  });

  const assets: Array<{ code: string; name: string; amount: number; isContra: boolean }> = [];
  const liabilities: Array<{ code: string; name: string; amount: number }> = [];
  const equities: Array<{ code: string; name: string; amount: number; isContra: boolean }> = [];

  let totalAssets = D(0);
  let totalLiabilities = D(0);
  let totalPostedEquity = D(0);
  let unclosedCurrentEarnings = D(0); // Saldo akun nominal yang belum ditutup s/d asOfDate

  for (const r of tb.rows) {
    const netDebit = D(r.endingNetDebit);

    if (r.type === "ASSET") {
      // Untuk Aset: Debit positif, Kredit negatif (misal Akumulasi Penyusutan 1-2199 otomatis mengurangi nilai buku Aset!)
      if (netDebit.abs().gt(0.001)) {
        totalAssets = totalAssets.plus(netDebit);
        assets.push({
          code: r.code,
          name: r.name,
          amount: netDebit.toNumber(),
          isContra: netDebit.lt(0) || r.isContra,
        });
      }
    } else if (r.type === "LIABILITY") {
      const netCredit = netDebit.negated();
      if (netCredit.abs().gt(0.001)) {
        totalLiabilities = totalLiabilities.plus(netCredit);
        liabilities.push({
          code: r.code,
          name: r.name,
          amount: netCredit.toNumber(),
        });
      }
    } else if (r.type === "EQUITY") {
      const netCredit = netDebit.negated(); // Prive (Debit) otomatis bernilai negatif mengurangi Ekuitas!
      if (netCredit.abs().gt(0.001)) {
        totalPostedEquity = totalPostedEquity.plus(netCredit);
        equities.push({
          code: r.code,
          name: r.name,
          amount: netCredit.toNumber(),
          isContra: netCredit.lt(0) || r.isContra,
        });
      }
    } else {
      // Akun Nominal (REVENUE, COGS, EXPENSE, OTHER_INCOME, OTHER_EXPENSE) yang belum ditutup
      const netCreditEffect = netDebit.negated();
      unclosedCurrentEarnings = unclosedCurrentEarnings.plus(netCreditEffect);
    }
  }

  unclosedCurrentEarnings = roundMoney(unclosedCurrentEarnings);
  if (unclosedCurrentEarnings.abs().gt(0.001)) {
    equities.push({
      code: "3-9999",
      name: "Laba (Rugi) Periode Berjalan",
      amount: unclosedCurrentEarnings.toNumber(),
      isContra: unclosedCurrentEarnings.lt(0),
    });
  }

  totalAssets = roundMoney(totalAssets);
  totalLiabilities = roundMoney(totalLiabilities);
  const totalEquity = roundMoney(totalPostedEquity.plus(unclosedCurrentEarnings));
  const totalLiabilitiesAndEquity = roundMoney(totalLiabilities.plus(totalEquity));
  const difference = roundMoney(totalAssets.minus(totalLiabilitiesAndEquity));

  return {
    asOfDate,
    assets,
    liabilities,
    equities,
    summary: {
      totalAssets: totalAssets.toNumber(),
      totalLiabilities: totalLiabilities.toNumber(),
      totalEquity: totalEquity.toNumber(),
      unclosedCurrentEarnings: unclosedCurrentEarnings.toNumber(),
      totalLiabilitiesAndEquity: totalLiabilitiesAndEquity.toNumber(),
      difference: difference.toNumber(),
      isBalanced: difference.abs().lte(0.01),
    },
  };
}

/**
 * 3. Laporan Arus Kas (Cash Flow Statement - Metode Langsung UMKM)
 * Menganalisis seluruh jurnal yang menyentuh akun Kas & Bank (1-11xx, 1-12xx),
 * serta mengeliminasi transfer antar kas/bank agar arus kas murni dan akurat.
 */
export async function getCashFlowReport(range: ReportDateRange) {
  const cashAccounts = await prisma.cashAccount.findMany({
    include: { glAccount: true },
  });
  const cashGlIds = new Set(cashAccounts.map((c) => c.glAccountId));

  // Hitung saldo kas awal sebelum startDate
  let openingCash = D(0);
  for (const c of cashAccounts) {
    openingCash = openingCash.plus(D(c.glAccount.openingBalance));
  }

  const beforeEntries = await prisma.journalEntry.aggregate({
    where: {
      accountId: { in: Array.from(cashGlIds) },
      journal: {
        transactionDate: { lt: range.startDate },
        status: { in: ["POSTED", "REVERSED"] },
      },
    },
    _sum: { debit: true, credit: true },
  });
  openingCash = roundMoney(
    openingCash.plus(D(beforeEntries._sum.debit)).minus(D(beforeEntries._sum.credit))
  );

  // Ambil semua jurnal dalam periode yang menyentuh akun Kas/Bank
  const journals = await prisma.journal.findMany({
    where: {
      transactionDate: { gte: range.startDate, lte: range.endDate },
      status: { in: ["POSTED", "REVERSED"] },
      entries: {
        some: { accountId: { in: Array.from(cashGlIds) } },
      },
    },
    include: {
      entries: { include: { account: true } },
    },
    orderBy: { transactionDate: "asc" },
  });

  let cashInFromSales = D(0);
  let cashInOtherOperating = D(0);
  let cashOutForSuppliers = D(0);
  let cashOutForExpenses = D(0);

  let cashInInvesting = D(0);
  let cashOutInvesting = D(0);

  let cashInFinancing = D(0);
  let cashOutFinancing = D(0);

  for (const j of journals) {
    // Hitung perubahan bersih kas pada jurnal ini (untuk transfer antar kas tanpa biaya admin, netCashDelta = 0!)
    let netCashDelta = D(0);
    const nonCashAccounts: Array<{ type: string; code: string; netCredit: ReturnType<typeof D> }> = [];

    for (const e of j.entries) {
      if (cashGlIds.has(e.accountId)) {
        netCashDelta = netCashDelta.plus(D(e.debit)).minus(D(e.credit));
      } else {
        nonCashAccounts.push({
          type: e.account.type,
          code: e.account.code,
          netCredit: D(e.credit).minus(D(e.debit)),
        });
      }
    }

    netCashDelta = roundMoney(netCashDelta);
    if (netCashDelta.abs().lte(0.001)) continue;

    // Klasifikasikan berdasarkan lawan akun atau referenceType
    const hasFixedAsset = nonCashAccounts.some(
      (a) => a.code.startsWith("1-21") && a.code !== SYSTEM_ACCOUNTS.ACCUM_DEPRECIATION
    );
    const hasFinancing = nonCashAccounts.some(
      (a) => a.type === "EQUITY" || a.code === SYSTEM_ACCOUNTS.BANK_LOAN
    );
    const isPurchaseRelated =
      j.referenceType?.startsWith("PURCHASE") ||
      nonCashAccounts.some(
        (a) => a.code === SYSTEM_ACCOUNTS.INVENTORY_RAW || a.code === SYSTEM_ACCOUNTS.ACCOUNTS_PAYABLE
      );
    const isSaleRelated =
      j.referenceType?.startsWith("SALE") ||
      nonCashAccounts.some(
        (a) =>
          a.type === "REVENUE" ||
          a.code === SYSTEM_ACCOUNTS.ACCOUNTS_RECEIVABLE ||
          a.code === SYSTEM_ACCOUNTS.TAX_PAYABLE
      );

    if (hasFixedAsset || j.referenceType === "FIXED_ASSET") {
      if (netCashDelta.gt(0)) cashInInvesting = cashInInvesting.plus(netCashDelta);
      else cashOutInvesting = cashOutInvesting.plus(netCashDelta.abs());
    } else if (hasFinancing) {
      if (netCashDelta.gt(0)) cashInFinancing = cashInFinancing.plus(netCashDelta);
      else cashOutFinancing = cashOutFinancing.plus(netCashDelta.abs());
    } else if (isSaleRelated) {
      if (netCashDelta.gt(0)) cashInFromSales = cashInFromSales.plus(netCashDelta);
      else cashInFromSales = cashInFromSales.minus(netCashDelta.abs()); // refund retur penjualan
    } else if (isPurchaseRelated) {
      if (netCashDelta.lt(0)) cashOutForSuppliers = cashOutForSuppliers.plus(netCashDelta.abs());
      else cashOutForSuppliers = cashOutForSuppliers.minus(netCashDelta);
    } else {
      if (netCashDelta.gt(0)) cashInOtherOperating = cashInOtherOperating.plus(netCashDelta);
      else cashOutForExpenses = cashOutForExpenses.plus(netCashDelta.abs());
    }
  }

  const netOperating = roundMoney(
    cashInFromSales.plus(cashInOtherOperating).minus(cashOutForSuppliers).minus(cashOutForExpenses)
  );
  const netInvesting = roundMoney(cashInInvesting.minus(cashOutInvesting));
  const netFinancing = roundMoney(cashInFinancing.minus(cashOutFinancing));
  const netCashChange = roundMoney(netOperating.plus(netInvesting).plus(netFinancing));
  const endingCash = roundMoney(openingCash.plus(netCashChange));

  return {
    operating: {
      cashInFromSales: roundMoney(cashInFromSales).toNumber(),
      cashInOtherOperating: roundMoney(cashInOtherOperating).toNumber(),
      cashOutForSuppliers: roundMoney(cashOutForSuppliers).toNumber(),
      cashOutForExpenses: roundMoney(cashOutForExpenses).toNumber(),
      netOperating: netOperating.toNumber(),
    },
    investing: {
      cashInInvesting: roundMoney(cashInInvesting).toNumber(),
      cashOutInvesting: roundMoney(cashOutInvesting).toNumber(),
      netInvesting: netInvesting.toNumber(),
    },
    financing: {
      cashInFinancing: roundMoney(cashInFinancing).toNumber(),
      cashOutFinancing: roundMoney(cashOutFinancing).toNumber(),
      netFinancing: netFinancing.toNumber(),
    },
    summary: {
      openingCash: openingCash.toNumber(),
      netCashChange: netCashChange.toNumber(),
      endingCash: endingCash.toNumber(),
    },
  };
}

/**
 * 5. Buku Besar (General Ledger) per akun dengan saldo berjalan (Running Balance).
 */
export async function getGeneralLedgerReport(params: {
  startDate: Date;
  endDate: Date;
  accountId?: string;
}) {
  const accounts = await prisma.account.findMany({
    where: {
      isActive: true,
      ...(params.accountId ? { id: params.accountId } : {}),
    },
    orderBy: { code: "asc" },
  });

  const ledgers = [];

  for (const acc of accounts) {
    const beforeAgg = await prisma.journalEntry.aggregate({
      where: {
        accountId: acc.id,
        journal: {
          transactionDate: { lt: params.startDate },
          status: { in: ["POSTED", "REVERSED"] },
        },
      },
      _sum: { debit: true, credit: true },
    });

    const initSign = acc.normalBalance === "DEBIT" ? D(acc.openingBalance) : D(acc.openingBalance).negated();
    const openingNetDebit = roundMoney(
      initSign.plus(D(beforeAgg._sum.debit)).minus(D(beforeAgg._sum.credit))
    );

    const entries = await prisma.journalEntry.findMany({
      where: {
        accountId: acc.id,
        journal: {
          transactionDate: { gte: params.startDate, lte: params.endDate },
          status: { in: ["POSTED", "REVERSED"] },
        },
      },
      include: {
        journal: true,
      },
      orderBy: [{ journal: { transactionDate: "asc" } }, { createdAt: "asc" }],
    });

    if (entries.length === 0 && openingNetDebit.abs().lte(0.001)) {
      if (!params.accountId) continue;
    }

    let runningNetDebit = openingNetDebit;
    const lines = entries.map((e) => {
      const deb = roundMoney(e.debit);
      const cred = roundMoney(e.credit);
      runningNetDebit = roundMoney(runningNetDebit.plus(deb).minus(cred));
      const displayBalance =
        acc.normalBalance === "DEBIT" ? runningNetDebit : runningNetDebit.negated();

      return {
        entryId: e.id,
        journalId: e.journal.id,
        journalNumber: e.journal.journalNumber,
        journalType: e.journal.journalType,
        transactionDate: e.journal.transactionDate,
        description: e.description || e.journal.description,
        referenceCode: e.journal.referenceCode,
        debit: deb.toNumber(),
        credit: cred.toNumber(),
        runningBalance: displayBalance.toNumber(),
      };
    });

    const openingDisplay =
      acc.normalBalance === "DEBIT" ? openingNetDebit.toNumber() : openingNetDebit.negated().toNumber();
    const endingDisplay =
      acc.normalBalance === "DEBIT" ? runningNetDebit.toNumber() : runningNetDebit.negated().toNumber();

    ledgers.push({
      account: {
        id: acc.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        normalBalance: acc.normalBalance,
      },
      openingBalance: openingDisplay,
      endingBalance: endingDisplay,
      lines,
    });
  }

  return ledgers;
}

/**
 * 7. Laporan Perubahan Modal (Statement of Changes in Equity)
 */
export async function getEquityChangesReport(range: ReportDateRange) {
  const [incomeBefore, incomePeriod, equityAccounts] = await Promise.all([
    getIncomeStatementReport({
      startDate: new Date("2000-01-01T00:00:00Z"),
      endDate: new Date(range.startDate.getTime() - 1),
    }),
    getIncomeStatementReport(range),
    prisma.account.findMany({
      where: { type: "EQUITY", isActive: true },
    }),
  ]);

  const equityIds = equityAccounts.map((a) => a.id);
  const [beforeEq, periodEntries] = await Promise.all([
    prisma.journalEntry.aggregate({
      where: {
        accountId: { in: equityIds },
        journal: {
          transactionDate: { lt: range.startDate },
          status: { in: ["POSTED", "REVERSED"] },
          journalType: { not: "CLOSING" },
        },
      },
      _sum: { debit: true, credit: true },
    }),
    prisma.journalEntry.findMany({
      where: {
        accountId: { in: equityIds },
        journal: {
          transactionDate: { gte: range.startDate, lte: range.endDate },
          status: { in: ["POSTED", "REVERSED"] },
          journalType: { not: "CLOSING" },
        },
      },
      include: { account: true, journal: true },
    }),
  ]);

  let initOpening = D(0);
  for (const acc of equityAccounts) {
    initOpening = initOpening.plus(
      acc.normalBalance === "CREDIT" ? D(acc.openingBalance) : D(acc.openingBalance).negated()
    );
  }

  const openingEquity = roundMoney(
    initOpening
      .plus(D(beforeEq._sum.credit))
      .minus(D(beforeEq._sum.debit))
      .plus(D(incomeBefore.summary.netProfit))
  );

  let capitalAdditions = D(0);
  let ownerDrawings = D(0);

  for (const e of periodEntries) {
    if (e.account.code === SYSTEM_ACCOUNTS.OWNER_DRAWING) {
      ownerDrawings = ownerDrawings.plus(D(e.debit).minus(D(e.credit)));
    } else {
      const netCred = D(e.credit).minus(D(e.debit));
      if (netCred.gt(0)) capitalAdditions = capitalAdditions.plus(netCred);
      else ownerDrawings = ownerDrawings.plus(netCred.abs());
    }
  }

  const netProfit = D(incomePeriod.summary.netProfit);
  const endingEquity = roundMoney(
    openingEquity.plus(capitalAdditions).plus(netProfit).minus(ownerDrawings)
  );

  return {
    openingEquity: openingEquity.toNumber(),
    capitalAdditions: roundMoney(capitalAdditions).toNumber(),
    netProfit: netProfit.toNumber(),
    ownerDrawings: roundMoney(ownerDrawings).toNumber(),
    endingEquity: endingEquity.toNumber(),
  };
}

/**
 * 8. Laporan Harga Pokok Penjualan (HPP / COGS Report) terperinci
 */
export async function getCogsBreakdownReport(range: ReportDateRange) {
  const [invGlLedger, saleItems, incomeStmt] = await Promise.all([
    prisma.account.findUnique({ where: { code: SYSTEM_ACCOUNTS.INVENTORY_RAW } }),
    prisma.saleItem.findMany({
      where: {
        sale: {
          saleDate: { gte: range.startDate, lte: range.endDate },
          status: "COMPLETED",
        },
      },
      include: { product: true },
    }),
    getIncomeStatementReport(range),
  ]);

  let beginningInventory = D(0);
  let purchasesInPeriod = D(0);
  let endingInventory = D(0);

  if (invGlLedger) {
    const [bef, dur] = await Promise.all([
      prisma.journalEntry.aggregate({
        where: {
          accountId: invGlLedger.id,
          journal: { transactionDate: { lt: range.startDate }, status: { in: ["POSTED", "REVERSED"] } },
        },
        _sum: { debit: true, credit: true },
      }),
      prisma.journalEntry.findMany({
        where: {
          accountId: invGlLedger.id,
          journal: {
            transactionDate: { gte: range.startDate, lte: range.endDate },
            status: { in: ["POSTED", "REVERSED"] },
          },
        },
        include: { journal: true },
      }),
    ]);

    beginningInventory = roundMoney(
      D(invGlLedger.openingBalance).plus(D(bef._sum.debit)).minus(D(bef._sum.credit))
    );

    let netDelta = D(0);
    for (const d of dur) {
      const deb = D(d.debit);
      const cred = D(d.credit);
      netDelta = netDelta.plus(deb).minus(cred);
      if (d.journal.referenceType === "PURCHASE") {
        purchasesInPeriod = purchasesInPeriod.plus(deb);
      } else if (d.journal.referenceType === "PURCHASE_VOID") {
        purchasesInPeriod = purchasesInPeriod.minus(cred);
      }
    }
    endingInventory = roundMoney(beginningInventory.plus(netDelta));
  }

  // Rekap HPP per produk terjual
  const byProductMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      qtySold: number;
      revenue: number;
      totalCogs: number;
      grossProfit: number;
    }
  >();

  for (const si of saleItems) {
    const cur = byProductMap.get(si.productId) || {
      productId: si.productId,
      productName: si.productName,
      qtySold: 0,
      revenue: 0,
      totalCogs: 0,
      grossProfit: 0,
    };
    const qty = D(si.quantity).toNumber();
    const rev = D(si.subtotal).toNumber();
    const cogs = D(si.totalCogs).toNumber();
    cur.qtySold += qty;
    cur.revenue += rev;
    cur.totalCogs += cogs;
    cur.grossProfit += rev - cogs;
    byProductMap.set(si.productId, cur);
  }

  const productCogsSummary = Array.from(byProductMap.values())
    .map((p) => ({
      ...p,
      marginPercent: p.revenue > 0 ? Number(((p.grossProfit / p.revenue) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.totalCogs - a.totalCogs);

  const goodsAvailableForUse = roundMoney(beginningInventory.plus(purchasesInPeriod));
  const rawMaterialUsed = roundMoney(goodsAvailableForUse.minus(endingInventory));

  return {
    beginningInventory: beginningInventory.toNumber(),
    netPurchases: roundMoney(purchasesInPeriod).toNumber(),
    goodsAvailableForUse: goodsAvailableForUse.toNumber(),
    endingInventory: endingInventory.toNumber(),
    rawMaterialUsed: rawMaterialUsed.toNumber(),
    totalRecognizedCogs: incomeStmt.summary.totalCogs,
    productCogsSummary,
  };
}

/**
 * Dashboard Real-Time Executive Summary, Grafik, dan Peringatan Dini (Notifications)
 */
export async function getDashboardOverview() {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  // Periode 14 hari terakhir untuk grafik harian
  const start14Days = new Date(startOfToday.getTime() - 13 * 24 * 60 * 60 * 1000);

  const [
    todaySalesAgg,
    monthIncomeStmt,
    balanceSheet,
    cashAccounts,
    ingredients,
    expiringBatches,
    unpaidPurchases,
    unpaidSales,
    recentSales14d,
    recentExpenses14d,
    topSoldItems,
    recentMovements,
    budgetSetting,
  ] = await Promise.all([
    prisma.sale.aggregate({
      where: { saleDate: { gte: startOfToday, lte: endOfToday }, status: "COMPLETED" },
      _sum: { totalAmount: true, netSales: true },
      _count: { id: true },
    }),
    getIncomeStatementReport({ startDate: startOfMonth, endDate: endOfMonth }),
    getBalanceSheetReport(now),
    prisma.cashAccount.findMany({ where: { isActive: true } }),
    prisma.ingredient.findMany({ where: { isActive: true }, include: { baseUnit: true } }),
    prisma.inventoryBatch.findMany({
      where: {
        status: "AVAILABLE",
        remainingQty: { gt: 0 },
        expiryDate: {
          not: null,
          lte: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        },
      },
      include: { ingredient: { include: { baseUnit: true } } },
      orderBy: { expiryDate: "asc" },
    }),
    prisma.purchase.findMany({
      where: { status: "POSTED", paymentStatus: { in: ["UNPAID", "PARTIAL"] }, balanceDue: { gt: 0 } },
      include: { supplier: true },
      orderBy: { dueDate: "asc" },
    }),
    prisma.sale.findMany({
      where: { status: "COMPLETED", paymentStatus: { in: ["UNPAID", "PARTIAL"] }, balanceDue: { gt: 0 } },
      orderBy: { dueDate: "asc" },
    }),
    prisma.sale.findMany({
      where: { saleDate: { gte: start14Days, lte: endOfToday }, status: "COMPLETED" },
      select: { saleDate: true, netSales: true, totalAmount: true, grossProfit: true },
    }),
    prisma.expense.findMany({
      where: { expenseDate: { gte: start14Days, lte: endOfToday }, status: "POSTED" },
      select: { expenseDate: true, amount: true },
    }),
    prisma.saleItem.groupBy({
      by: ["productId", "productName"],
      where: {
        sale: { saleDate: { gte: startOfMonth, lte: endOfMonth }, status: "COMPLETED" },
      },
      _sum: { quantity: true, subtotal: true, totalCogs: true },
      orderBy: { _sum: { subtotal: "desc" } },
      take: 6,
    }),
    prisma.inventoryMovement.findMany({
      take: 10,
      orderBy: { movementDate: "desc" },
      include: { ingredient: { include: { baseUnit: true } } },
    }),
    prisma.setting.findUnique({ where: { key: "monthly_expense_budget" } }),
  ]);

  let cashOnHand = D(0);
  let bankBalance = D(0);
  for (const ca of cashAccounts) {
    if (ca.accountType === "CASH") cashOnHand = cashOnHand.plus(D(ca.currentBalance));
    else bankBalance = bankBalance.plus(D(ca.currentBalance));
  }

  let totalInventoryValue = D(0);
  const lowStockItems = [];
  for (const ing of ingredients) {
    totalInventoryValue = totalInventoryValue.plus(D(ing.currentStock).mul(D(ing.averageCost)));
    if (D(ing.currentStock).lte(D(ing.minimumStock)) && D(ing.minimumStock).gt(0)) {
      lowStockItems.push({
        id: ing.id,
        name: ing.name,
        currentStock: D(ing.currentStock).toNumber(),
        minimumStock: D(ing.minimumStock).toNumber(),
        unit: ing.baseUnit.code,
      });
    }
  }

  const totalPayables = unpaidPurchases.reduce((acc, p) => acc.plus(D(p.balanceDue)), D(0));
  const totalReceivables = unpaidSales.reduce((acc, s) => acc.plus(D(s.balanceDue)), D(0));

  // Bangun seri grafik harian 14 hari
  const dailyMap = new Map<
    string,
    { date: string; sales: number; expense: number; profit: number }
  >();
  for (let i = 0; i < 14; i++) {
    const d = new Date(start14Days.getTime() + i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { date: key, sales: 0, expense: 0, profit: 0 });
  }

  for (const s of recentSales14d) {
    const key = s.saleDate.toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    if (row) {
      row.sales += D(s.netSales).toNumber();
      row.profit += D(s.grossProfit).toNumber();
    }
  }

  for (const e of recentExpenses14d) {
    const key = e.expenseDate.toISOString().slice(0, 10);
    const row = dailyMap.get(key);
    if (row) {
      row.expense += D(e.amount).toNumber();
      row.profit -= D(e.amount).toNumber();
    }
  }

  const dailySeries = Array.from(dailyMap.values());

  // Evaluasi 6 Notifikasi Cerdas (Bagian 5.B)
  const notifications: Array<{
    id: string;
    severity: "danger" | "warning" | "info";
    title: string;
    message: string;
    href: string;
  }> = [];

  if (lowStockItems.length > 0) {
    notifications.push({
      id: "low-stock",
      severity: "danger",
      title: `${lowStockItems.length} Bahan Baku Menipis`,
      message: `${lowStockItems
        .slice(0, 3)
        .map((i) => `${i.name} (${i.currentStock} ${i.unit})`)
        .join(", ")} berada di bawah batas stok minimum.`,
      href: "/inventory",
    });
  }

  if (expiringBatches.length > 0) {
    notifications.push({
      id: "expiring-batch",
      severity: "warning",
      title: `${expiringBatches.length} Batch Mendekati Kedaluwarsa`,
      message: `Batch ${expiringBatches[0].batchNumber} (${expiringBatches[0].ingredient.name}) perlu segera digunakan atau diperiksa.`,
      href: "/inventory",
    });
  }

  const dueSoonPayables = unpaidPurchases.filter(
    (p) => p.dueDate && p.dueDate.getTime() <= now.getTime() + 5 * 24 * 60 * 60 * 1000
  );
  if (dueSoonPayables.length > 0) {
    notifications.push({
      id: "payable-due",
      severity: "warning",
      title: `${dueSoonPayables.length} Utang Usaha Segera Jatuh Tempo`,
      message: `Total kewajiban segera jatuh tempo Rp ${roundMoney(
        dueSoonPayables.reduce((a, b) => a.plus(D(b.balanceDue)), D(0))
      ).toNumber().toLocaleString("id-ID")}.`,
      href: "/purchases",
    });
  }

  if (unpaidSales.length > 0) {
    notifications.push({
      id: "receivable-unpaid",
      severity: "info",
      title: `${unpaidSales.length} Piutang Pelanggan Belum Lunas`,
      message: `Total piutang usaha belum tertagih sebesar Rp ${roundMoney(totalReceivables)
        .toNumber()
        .toLocaleString("id-ID")}.`,
      href: "/sales",
    });
  }

  // Deteksi penurunan penjualan (7 hari terakhir vs 7 hari sebelumnya)
  const prev7Sales = dailySeries.slice(0, 7).reduce((a, b) => a + b.sales, 0);
  const curr7Sales = dailySeries.slice(7, 14).reduce((a, b) => a + b.sales, 0);
  if (prev7Sales > 0 && curr7Sales < prev7Sales * 0.85) {
    const dropPct = (((prev7Sales - curr7Sales) / prev7Sales) * 100).toFixed(1);
    notifications.push({
      id: "sales-drop",
      severity: "warning",
      title: "Penjualan Mengalami Penurunan",
      message: `Omzet 7 hari terakhir turun ${dropPct}% dibanding minggu sebelumnya.`,
      href: "/reports",
    });
  }

  const monthlyBudget = D(budgetSetting?.value || "15000000").toNumber();
  if (monthlyBudget > 0 && monthIncomeStmt.summary.totalOperationalExpense > monthlyBudget) {
    notifications.push({
      id: "budget-exceeded",
      severity: "danger",
      title: "Pengeluaran Melebihi Anggaran Bulanan",
      message: `Beban operasional bulan ini telah melampaui batas anggaran Rp ${monthlyBudget.toLocaleString(
        "id-ID"
      )}.`,
      href: "/expenses",
    });
  }

  return {
    kpis: {
      todaySales: roundMoney(todaySalesAgg._sum.totalAmount).toNumber(),
      todayOrderCount: todaySalesAgg._count.id,
      monthNetSales: monthIncomeStmt.summary.netSales,
      monthTotalExpenses: monthIncomeStmt.summary.totalOperationalExpense,
      monthCogs: monthIncomeStmt.summary.totalCogs,
      monthGrossProfit: monthIncomeStmt.summary.grossProfit,
      monthGrossMargin: monthIncomeStmt.summary.grossMarginPercent,
      monthNetProfit: monthIncomeStmt.summary.netProfit,
      cashBalance: roundMoney(cashOnHand).toNumber(),
      bankBalance: roundMoney(bankBalance).toNumber(),
      inventoryValue: roundMoney(totalInventoryValue).toNumber(),
      accountsPayable: roundMoney(totalPayables).toNumber(),
      accountsReceivable: roundMoney(totalReceivables).toNumber(),
      isBalanceSheetBalanced: balanceSheet.summary.isBalanced,
    },
    charts: {
      dailySeries,
      topProducts: topSoldItems.map((t) => ({
        productId: t.productId,
        name: t.productName,
        qty: D(t._sum.quantity).toNumber(),
        revenue: roundMoney(t._sum.subtotal).toNumber(),
        profit: roundMoney(D(t._sum.subtotal).minus(D(t._sum.totalCogs))).toNumber(),
      })),
      inventoryLevels: ingredients.slice(0, 8).map((ing) => ({
        name: ing.name,
        stock: D(ing.currentStock).toNumber(),
        minStock: D(ing.minimumStock).toNumber(),
        unit: ing.baseUnit.code,
      })),
    },
    recentMovements: recentMovements.map((m) => ({
      id: m.id,
      date: m.movementDate,
      ingredientName: m.ingredient.name,
      type: m.movementType,
      baseQuantity: D(m.baseQuantity).toNumber(),
      unit: m.ingredient.baseUnit.code,
      balanceAfter: D(m.balanceAfter).toNumber(),
    })),
    notifications,
    lowStockItems,
    expiringBatches: expiringBatches.map((b) => ({
      id: b.id,
      batchNumber: b.batchNumber,
      ingredientName: b.ingredient.name,
      remainingQty: D(b.remainingQty).toNumber(),
      unit: b.ingredient.baseUnit.code,
      expiryDate: b.expiryDate,
    })),
  };
}
