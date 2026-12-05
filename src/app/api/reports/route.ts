import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { D, roundMoney } from "@/lib/decimal";
import {
  getBalanceSheetReport,
  getCashFlowReport,
  getCogsBreakdownReport,
  getEquityChangesReport,
  getGeneralLedgerReport,
  getIncomeStatementReport,
  getTrialBalanceReport,
} from "@/lib/services/report.service";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "income-statement";
    const category = searchParams.get("category") || "ALL";

    const now = new Date();
    const startDate = searchParams.get("startDate")
      ? new Date(`${searchParams.get("startDate")}T00:00:00`)
      : new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    const endDate = searchParams.get("endDate")
      ? new Date(`${searchParams.get("endDate")}T23:59:59.999`)
      : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const business = await prisma.businessProfile.findFirst();

    switch (type) {
      case "income-statement": {
        const data = await getIncomeStatementReport({ startDate, endDate });
        return NextResponse.json({ business, type, startDate, endDate, data });
      }
      case "balance-sheet": {
        const data = await getBalanceSheetReport(endDate);
        return NextResponse.json({ business, type, startDate, endDate, data });
      }
      case "cash-flow": {
        const data = await getCashFlowReport({ startDate, endDate });
        return NextResponse.json({ business, type, startDate, endDate, data });
      }
      case "trial-balance": {
        const data = await getTrialBalanceReport({ startDate, endDate });
        return NextResponse.json({ business, type, startDate, endDate, data });
      }
      case "general-ledger": {
        const accountId = searchParams.get("accountId") || undefined;
        const data = await getGeneralLedgerReport({ startDate, endDate, accountId });
        return NextResponse.json({ business, type, startDate, endDate, data });
      }
      case "journals": {
        const journals = await prisma.journal.findMany({
          where: {
            transactionDate: { gte: startDate, lte: endDate },
            ...(category !== "ALL" ? { journalType: category as never } : {}),
          },
          include: { entries: { include: { account: true }, orderBy: { lineOrder: "asc" } } },
          orderBy: { transactionDate: "asc" },
        });
        return NextResponse.json({ business, type, startDate, endDate, data: journals });
      }
      case "equity-changes": {
        const data = await getEquityChangesReport({ startDate, endDate });
        return NextResponse.json({ business, type, startDate, endDate, data });
      }
      case "hpp": {
        const data = await getCogsBreakdownReport({ startDate, endDate });
        return NextResponse.json({ business, type, startDate, endDate, data });
      }
      case "inventory": {
        const ingredients = await prisma.ingredient.findMany({
          where: category !== "ALL" ? { category } : undefined,
          include: { baseUnit: true, batches: { where: { status: "AVAILABLE" } } },
          orderBy: { name: "asc" },
        });
        const items = ingredients.map((i) => ({
          code: i.code,
          name: i.name,
          category: i.category,
          unit: i.baseUnit.code,
          currentStock: D(i.currentStock).toNumber(),
          minimumStock: D(i.minimumStock).toNumber(),
          averageCost: D(i.averageCost).toNumber(),
          totalValue: roundMoney(D(i.currentStock).mul(D(i.averageCost))).toNumber(),
          batchCount: i.batches.length,
        }));
        const totalValuation = items.reduce((s, x) => s + x.totalValue, 0);
        return NextResponse.json({
          business,
          type,
          startDate,
          endDate,
          data: { items, totalValuation },
        });
      }
      case "sales": {
        const sales = await prisma.sale.findMany({
          where: {
            saleDate: { gte: startDate, lte: endDate },
            ...(category !== "ALL" ? { channel: category as never } : {}),
          },
          include: { items: true },
          orderBy: { saleDate: "desc" },
        });
        const activeSales = sales.filter((s) => s.status === "COMPLETED");
        const summary = {
          transactionCount: activeSales.length,
          grossSubtotal: activeSales.reduce((s, x) => s + D(x.subtotal).toNumber(), 0),
          totalDiscount: activeSales.reduce((s, x) => s + D(x.discountAmount).toNumber(), 0),
          netSales: activeSales.reduce((s, x) => s + D(x.netSales).toNumber(), 0),
          totalTax: activeSales.reduce((s, x) => s + D(x.taxAmount).toNumber(), 0),
          totalAmount: activeSales.reduce((s, x) => s + D(x.totalAmount).toNumber(), 0),
          totalCogs: activeSales.reduce((s, x) => s + D(x.totalCogs).toNumber(), 0),
          grossProfit: activeSales.reduce((s, x) => s + D(x.grossProfit).toNumber(), 0),
          totalReceivable: activeSales.reduce((s, x) => s + D(x.balanceDue).toNumber(), 0),
        };
        return NextResponse.json({ business, type, startDate, endDate, data: { sales, summary } });
      }
      case "purchases": {
        const purchases = await prisma.purchase.findMany({
          where: {
            purchaseDate: { gte: startDate, lte: endDate },
            ...(category !== "ALL" ? { paymentStatus: category as never } : {}),
          },
          include: { supplier: true, items: { include: { ingredient: true, unit: true } } },
          orderBy: { purchaseDate: "desc" },
        });
        const active = purchases.filter((p) => p.status === "POSTED");
        const summary = {
          count: active.length,
          totalAmount: active.reduce((s, x) => s + D(x.totalAmount).toNumber(), 0),
          totalPaid: active.reduce((s, x) => s + D(x.paidAmount).toNumber(), 0),
          totalPayable: active.reduce((s, x) => s + D(x.balanceDue).toNumber(), 0),
        };
        return NextResponse.json({
          business,
          type,
          startDate,
          endDate,
          data: { purchases, summary },
        });
      }
      case "expenses": {
        const expenses = await prisma.expense.findMany({
          where: {
            expenseDate: { gte: startDate, lte: endDate },
            ...(category !== "ALL" ? { category: category as never } : {}),
          },
          include: { account: true, cashAccount: true },
          orderBy: { expenseDate: "desc" },
        });
        const active = expenses.filter((e) => e.status === "POSTED");
        const totalExpense = active.reduce((s, x) => s + D(x.amount).toNumber(), 0);
        return NextResponse.json({
          business,
          type,
          startDate,
          endDate,
          data: { expenses, totalExpense, count: active.length },
        });
      }
      default:
        return NextResponse.json({ error: "Jenis laporan tidak ditemukan." }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menghasilkan laporan keuangan." },
      { status: 500 }
    );
  }
}
