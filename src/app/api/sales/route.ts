import { NextRequest, NextResponse } from "next/server";
import { SalesChannel } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import {
  cancelOrReturnSaleTransaction,
  collectSaleReceivable,
  createSaleTransaction,
} from "@/lib/services/pos-sales.service";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const channel = searchParams.get("channel") as SalesChannel | null;

    const [sales, products, categories, cashAccounts, business, taxSettings] = await Promise.all([
      prisma.sale.findMany({
        where: channel ? { channel } : undefined,
        include: {
          items: true,
          cashAccount: true,
          journal: { include: { entries: { include: { account: true } } } },
          cogsJournal: { include: { entries: { include: { account: true } } } },
        },
        orderBy: { saleDate: "desc" },
        take: 150,
      }),
      prisma.product.findMany({
        where: { status: "ACTIVE" },
        include: { category: true, unit: true, recipe: true },
        orderBy: [{ category: { sortOrder: "asc" } }, { name: "asc" }],
      }),
      prisma.productCategory.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
      prisma.cashAccount.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
      prisma.businessProfile.findFirst(),
      prisma.setting.findMany({
        where: { key: { in: ["tax_enabled", "tax_rate", "tax_name", "require_journal_preview"] } },
      }),
    ]);

    return NextResponse.json({
      sales,
      products,
      categories,
      cashAccounts,
      business,
      settings: Object.fromEntries(taxSettings.map((s) => [s.key, s.value])),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data penjualan." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "CREATE_SALE");

    if (action === "COLLECT_RECEIVABLE") {
      const res = await prisma.$transaction((tx) =>
        collectSaleReceivable(tx, {
          saleId: String(body.saleId),
          amount: String(body.amount),
          paymentMethod: body.paymentMethod || "CASH",
          cashAccountId: String(body.cashAccountId),
          paymentDate: body.paymentDate ? new Date(body.paymentDate) : new Date(),
          notes: body.notes,
          userId: session?.userId,
        })
      );
      return NextResponse.json(res);
    }

    if (action === "VOID_SALE" || action === "RETURN_SALE") {
      const res = await prisma.$transaction((tx) =>
        cancelOrReturnSaleTransaction(tx, {
          saleId: String(body.saleId),
          mode: action === "RETURN_SALE" ? "RETURN" : "VOID",
          reason: String(body.reason || "Pembatalan/retur transaksi penjualan"),
          restoreInventory: body.restoreInventory ?? true,
          userId: session?.userId,
        })
      );
      return NextResponse.json({ sale: res });
    }

    if (action === "IMPORT_SALES_CSV") {
      // Impor penjualan dari CSV platform (GoFood, GrabFood, ShopeeFood, dll.)
      const rows = Array.isArray(body.rows) ? body.rows : [];
      const createdSales = [];
      for (const r of rows) {
        if (!r.sku || !r.quantity) continue;
        const prod = await prisma.product.findUnique({ where: { sku: String(r.sku).trim() } });
        if (!prod) {
          throw new Error(`SKU produk "${r.sku}" tidak ditemukan pada katalog.`);
        }
        const sale = await prisma.$transaction((tx) =>
          createSaleTransaction(tx, {
            saleDate: r.saleDate ? new Date(String(r.saleDate)) : new Date(),
            customerName: r.customerName || `Impor ${r.channel || "Online"}`,
            orderType: "DELIVERY",
            channel: (r.channel as SalesChannel) || "OTHER",
            discountAmount: r.discountAmount || 0,
            applyTax: false,
            paymentMethod: r.paymentMethod || "TRANSFER",
            isPos: false,
            notes: r.notes || "Impor CSV Penjualan",
            userId: session?.userId,
            items: [
              {
                productId: prod.id,
                quantity: r.quantity,
                unitPrice: r.unitPrice || prod.sellingPrice.toString(),
              },
            ],
          })
        );
        createdSales.push(sale);
      }
      return NextResponse.json({ importedCount: createdSales.length });
    }

    const sale = await prisma.$transaction((tx) =>
      createSaleTransaction(tx, {
        saleDate: body.saleDate ? new Date(body.saleDate) : new Date(),
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        customerName: body.customerName,
        customerPhone: body.customerPhone,
        orderType: body.orderType || "DINE_IN",
        channel: body.channel || "DINE_IN",
        discountAmount: body.discountAmount || 0,
        applyTax: body.applyTax,
        taxRateOverride: body.taxRateOverride,
        paymentMethod: body.paymentMethod || "CASH",
        paidAmount: body.paidAmount,
        cashAccountId: body.cashAccountId || null,
        isPos: body.isPos ?? true,
        notes: body.notes,
        userId: session?.userId,
        items: body.items || [],
      })
    );

    return NextResponse.json({ sale });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses transaksi penjualan." },
      { status: 400 }
    );
  }
}
