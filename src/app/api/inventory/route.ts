import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import { D, roundMoney, roundQty } from "@/lib/decimal";
import { SYSTEM_ACCOUNTS } from "@/lib/constants";
import { createPostedJournal } from "@/lib/services/accounting.service";
import {
  consumeInventoryStock,
  performStockOpnameAdjustment,
  receiveInventoryStock,
} from "@/lib/services/inventory.service";
import { recalculateRecipesByIngredient } from "@/lib/services/hpp.service";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const ingredientId = searchParams.get("ingredientId");

    const [ingredients, units, conversions, batches, movements, settings] = await Promise.all([
      prisma.ingredient.findMany({
        include: { baseUnit: true },
        orderBy: { name: "asc" },
      }),
      prisma.unit.findMany({ orderBy: { name: "asc" } }),
      prisma.unitConversion.findMany({
        include: { fromUnit: true, toUnit: true, ingredient: true },
      }),
      prisma.inventoryBatch.findMany({
        where: ingredientId ? { ingredientId } : { remainingQty: { gt: 0 } },
        include: { ingredient: { include: { baseUnit: true } } },
        orderBy: [{ expiryDate: "asc" }, { receivedDate: "desc" }],
        take: 100,
      }),
      prisma.inventoryMovement.findMany({
        where: ingredientId ? { ingredientId } : undefined,
        include: {
          ingredient: { include: { baseUnit: true } },
          unit: true,
          batch: true,
        },
        orderBy: { movementDate: "desc" },
        take: 150,
      }),
      prisma.setting.findMany({
        where: { key: { in: ["inventory_valuation_method", "allow_negative_stock"] } },
      }),
    ]);

    return NextResponse.json({
      ingredients,
      units,
      conversions,
      batches,
      movements,
      settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data persediaan." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "CREATE_INGREDIENT") {
      const result = await prisma.$transaction(async (tx) => {
        const ing = await tx.ingredient.create({
          data: {
            code: String(body.code).trim().toUpperCase(),
            name: String(body.name).trim(),
            category: body.category || "Bahan Utama",
            baseUnitId: String(body.baseUnitId),
            minimumStock: roundQty(body.minimumStock || 0).toFixed(4),
            isPerishable: body.isPerishable ?? true,
            defaultShelfLifeDays: body.defaultShelfLifeDays ? Number(body.defaultShelfLifeDays) : null,
            notes: body.notes || null,
          },
          include: { baseUnit: true },
        });

        const openQty = D(body.openingStock || 0);
        const openUnitCost = D(body.openingUnitCost || 0);
        if (openQty.gt(0) && openUnitCost.gte(0)) {
          const totalVal = roundMoney(openQty.mul(openUnitCost));
          await receiveInventoryStock(tx, {
            ingredientId: ing.id,
            quantity: openQty.toString(),
            unitId: ing.baseUnitId,
            totalLandedCost: totalVal.toString(),
            movementType: "OPENING",
            batchNumber: `OPEN-${ing.code}`,
            expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
            referenceType: "OPENING_STOCK",
            reason: "Stok awal pendaftaran bahan baku",
            userId: session?.userId,
          });

          if (totalVal.gt(0)) {
            await createPostedJournal(tx, {
              journalType: "ADJUSTMENT",
              transactionDate: new Date(),
              description: `Saldo Awal Persediaan: ${ing.name}`,
              referenceType: "OPENING_STOCK",
              referenceId: ing.id,
              createdById: session?.userId,
              lines: [
                {
                  accountCode: SYSTEM_ACCOUNTS.INVENTORY_RAW,
                  debit: totalVal.toFixed(2),
                  credit: 0,
                  description: `Stok awal ${ing.name}`,
                },
                {
                  accountCode: SYSTEM_ACCOUNTS.OWNER_CAPITAL,
                  debit: 0,
                  credit: totalVal.toFixed(2),
                  description: `Modal persediaan awal ${ing.name}`,
                },
              ],
            });
          }
        }
        return tx.ingredient.findUnique({ where: { id: ing.id }, include: { baseUnit: true } });
      });
      return NextResponse.json({ ingredient: result });
    }

    if (action === "CREATE_UNIT") {
      const unit = await prisma.unit.create({
        data: {
          code: String(body.code).trim(),
          name: String(body.name).trim(),
          category: body.category || "WEIGHT",
          isBase: Boolean(body.isBase),
        },
      });
      return NextResponse.json({ unit });
    }

    if (action === "CREATE_CONVERSION") {
      const conv = await prisma.unitConversion.create({
        data: {
          fromUnitId: String(body.fromUnitId),
          toUnitId: String(body.toUnitId),
          factor: D(body.factor).toFixed(6),
          ingredientId: body.ingredientId ? String(body.ingredientId) : null,
        },
        include: { fromUnit: true, toUnit: true },
      });
      return NextResponse.json({ conversion: conv });
    }

    if (action === "STOCK_OPNAME") {
      const res = await prisma.$transaction((tx) =>
        performStockOpnameAdjustment(tx, {
          adjustmentDate: body.adjustmentDate ? new Date(body.adjustmentDate) : new Date(),
          items: body.items || [],
          notes: body.notes,
          userId: session?.userId,
        })
      );
      return NextResponse.json(res);
    }

    if (action === "WASTE_OUT") {
      const res = await prisma.$transaction(async (tx) => {
        const consumed = await consumeInventoryStock(tx, {
          ingredientId: String(body.ingredientId),
          quantity: String(body.quantity),
          unitId: String(body.unitId),
          movementType: "WASTE_EXPIRED",
          referenceType: "WASTE_WRITE_OFF",
          reason: body.reason || "Bahan rusak / kedaluwarsa",
          userId: session?.userId,
        });

        let journal = null;
        if (consumed.totalCost.gt(0)) {
          journal = await createPostedJournal(tx, {
            journalType: "ADJUSTMENT",
            transactionDate: new Date(),
            description: `Penghapusan Bahan Rusak/Kedaluwarsa: ${body.reason || ""}`,
            referenceType: "WASTE_WRITE_OFF",
            createdById: session?.userId,
            lines: [
              {
                accountCode: SYSTEM_ACCOUNTS.INVENTORY_SHRINKAGE,
                debit: consumed.totalCost.toFixed(2),
                credit: 0,
              },
              {
                accountCode: SYSTEM_ACCOUNTS.INVENTORY_RAW,
                debit: 0,
                credit: consumed.totalCost.toFixed(2),
              },
            ],
          });
        }
        await recalculateRecipesByIngredient(tx, String(body.ingredientId));
        return { consumed, journal };
      });
      return NextResponse.json(res);
    }

    return NextResponse.json({ error: "Aksi persediaan tidak dikenali." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses transaksi persediaan." },
      { status: 400 }
    );
  }
}
