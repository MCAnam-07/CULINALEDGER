import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import { roundMoney, roundQty } from "@/lib/decimal";
import { recalculateRecipeHpp } from "@/lib/services/hpp.service";
import { recordAuditLog } from "@/lib/services/audit.service";

export async function GET() {
  try {
    const [recipes, products, ingredients, units] = await Promise.all([
      prisma.recipe.findMany({
        include: {
          product: { include: { category: true, unit: true } },
          items: {
            include: {
              ingredient: { include: { baseUnit: true } },
              substituteIngredient: { include: { baseUnit: true } },
              unit: true,
            },
          },
        },
        orderBy: { product: { name: "asc" } },
      }),
      prisma.product.findMany({
        where: { status: "ACTIVE" },
        include: { category: true, unit: true, recipe: { select: { id: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.ingredient.findMany({
        where: { isActive: true },
        include: { baseUnit: true },
        orderBy: { name: "asc" },
      }),
      prisma.unit.findMany({ orderBy: { name: "asc" } }),
    ]);

    return NextResponse.json({ recipes, products, ingredients, units });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat resep." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();

    if (!body.productId || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Pilih menu dan tambahkan minimal 1 bahan baku pada resep." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.recipe.findUnique({
        where: { productId: String(body.productId) },
      });

      let recipeId: string;
      if (existing) {
        await tx.recipeItem.deleteMany({ where: { recipeId: existing.id } });
        const updated = await tx.recipe.update({
          where: { id: existing.id },
          data: {
            name: body.name || existing.name,
            portionYield: roundQty(body.portionYield || 1).toFixed(4),
            packagingCost: roundMoney(body.packagingCost || 0).toFixed(2),
            overheadCost: roundMoney(body.overheadCost || 0).toFixed(2),
            notes: body.notes || null,
            items: {
              create: body.items.map((item: Record<string, unknown>) => ({
                ingredientId: String(item.ingredientId),
                substituteIngredientId: item.substituteIngredientId
                  ? String(item.substituteIngredientId)
                  : null,
                useSubstitute: Boolean(item.useSubstitute),
                quantity: roundQty(String(item.quantity || 0)).toFixed(4),
                unitId: String(item.unitId),
                wastePercent: roundMoney(String(item.wastePercent || 0)).toFixed(2),
                notes: item.notes ? String(item.notes) : null,
              })),
            },
          },
        });
        recipeId = updated.id;
      } else {
        const product = await tx.product.findUniqueOrThrow({
          where: { id: String(body.productId) },
        });
        const created = await tx.recipe.create({
          data: {
            productId: product.id,
            name: body.name || `Resep ${product.name}`,
            portionYield: roundQty(body.portionYield || 1).toFixed(4),
            packagingCost: roundMoney(body.packagingCost || 0).toFixed(2),
            overheadCost: roundMoney(body.overheadCost || 0).toFixed(2),
            notes: body.notes || null,
            items: {
              create: body.items.map((item: Record<string, unknown>) => ({
                ingredientId: String(item.ingredientId),
                substituteIngredientId: item.substituteIngredientId
                  ? String(item.substituteIngredientId)
                  : null,
                useSubstitute: Boolean(item.useSubstitute),
                quantity: roundQty(String(item.quantity || 0)).toFixed(4),
                unitId: String(item.unitId),
                wastePercent: roundMoney(String(item.wastePercent || 0)).toFixed(2),
                notes: item.notes ? String(item.notes) : null,
              })),
            },
          },
        });
        recipeId = created.id;
      }

      const calc = await recalculateRecipeHpp(tx, recipeId);

      await recordAuditLog(tx, {
        userId: session?.userId,
        action: existing ? "UPDATE" : "CREATE",
        module: "RECIPES",
        entityType: "Recipe",
        entityId: recipeId,
        description: `Resep disimpan dengan HPP per porsi Rp ${calc.hppPerPortion.toFixed(0)}.`,
      });

      return calc;
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan resep." },
      { status: 400 }
    );
  }
}
