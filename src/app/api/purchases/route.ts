import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import {
  createPurchaseTransaction,
  settlePurchasePayable,
  voidPurchaseTransaction,
} from "@/lib/services/purchase.service";

export async function GET() {
  try {
    const [purchases, suppliers, ingredients, units, cashAccounts] = await Promise.all([
      prisma.purchase.findMany({
        include: {
          supplier: true,
          cashAccount: true,
          items: { include: { ingredient: true, unit: true } },
          journal: { include: { entries: { include: { account: true } } } },
        },
        orderBy: { purchaseDate: "desc" },
        take: 100,
      }),
      prisma.supplier.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
      prisma.ingredient.findMany({
        where: { isActive: true },
        include: { baseUnit: true },
        orderBy: { name: "asc" },
      }),
      prisma.unit.findMany({ orderBy: { name: "asc" } }),
      prisma.cashAccount.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    ]);

    return NextResponse.json({ purchases, suppliers, ingredients, units, cashAccounts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data pembelian." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "CREATE_PURCHASE");

    if (action === "CREATE_SUPPLIER") {
      const supplier = await prisma.supplier.create({
        data: {
          code: String(body.code).trim().toUpperCase(),
          name: String(body.name).trim(),
          contactPerson: body.contactPerson || null,
          phone: body.phone || null,
          email: body.email || null,
          address: body.address || null,
          paymentTermDays: Number(body.paymentTermDays || 0),
          notes: body.notes || null,
        },
      });
      return NextResponse.json({ supplier });
    }

    if (action === "SETTLE_PAYABLE") {
      const res = await prisma.$transaction((tx) =>
        settlePurchasePayable(tx, {
          purchaseId: String(body.purchaseId),
          amount: String(body.amount),
          paymentMethod: body.paymentMethod || "TRANSFER",
          cashAccountId: String(body.cashAccountId),
          paymentDate: body.paymentDate ? new Date(body.paymentDate) : new Date(),
          notes: body.notes,
          userId: session?.userId,
        })
      );
      return NextResponse.json(res);
    }

    if (action === "VOID_PURCHASE") {
      const res = await prisma.$transaction((tx) =>
        voidPurchaseTransaction(tx, {
          purchaseId: String(body.purchaseId),
          reason: String(body.reason || "Pembatalan pembelian"),
          userId: session?.userId,
        })
      );
      return NextResponse.json({ purchase: res });
    }

    const created = await prisma.$transaction((tx) =>
      createPurchaseTransaction(tx, {
        supplierId: String(body.supplierId),
        supplierInvoiceRef: body.supplierInvoiceRef,
        purchaseDate: body.purchaseDate ? new Date(body.purchaseDate) : new Date(),
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        discountAmount: body.discountAmount || 0,
        additionalCost: body.additionalCost || 0,
        taxAmount: body.taxAmount || 0,
        paymentMethod: body.paymentMethod || "CASH",
        paidAmount: body.paidAmount,
        cashAccountId: body.cashAccountId || null,
        notes: body.notes,
        userId: session?.userId,
        items: body.items || [],
      })
    );

    return NextResponse.json({ purchase: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan pembelian." },
      { status: 400 }
    );
  }
}
