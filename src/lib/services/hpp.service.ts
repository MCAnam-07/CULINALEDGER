import { PrismaTx } from "@/lib/db";
import { D, roundMoney, roundQty } from "@/lib/decimal";
import { convertToBaseUnit } from "./inventory.service";

export interface PricingSimulationInput {
  hpp: number | string;
  targetMarginPercent?: number | string;
  sellingPrice?: number | string;
}

export interface PricingSimulationResult {
  hpp: number;
  sellingPrice: number;
  profitPerPortion: number;
  marginPercent: number;
  markupPercent: number;
  recommendedPriceForTargetMargin: number;
  isBelowHpp: boolean;
  warningMessage: string | null;
}

/**
 * Simulator harga jual, keuntungan per porsi, dan margin kotor (Bagian 6).
 * Menampilkan peringatan tegas apabila Harga Jual < HPP.
 */
export function simulateProductPricing(input: PricingSimulationInput): PricingSimulationResult {
  const hpp = roundMoney(input.hpp);
  const targetMargin = D(input.targetMarginPercent ?? 40);

  let recommendedPrice = hpp;
  if (targetMargin.gt(0) && targetMargin.lt(99)) {
    recommendedPrice = roundMoney(hpp.div(D(1).minus(targetMargin.div(100))));
  }

  const sellingPrice =
    input.sellingPrice !== undefined && input.sellingPrice !== ""
      ? roundMoney(input.sellingPrice)
      : recommendedPrice;

  const profitPerPortion = roundMoney(sellingPrice.minus(hpp));
  const marginPercent = sellingPrice.gt(0)
    ? profitPerPortion.div(sellingPrice).mul(100).toDecimalPlaces(2)
    : D(0);
  const markupPercent = hpp.gt(0)
    ? profitPerPortion.div(hpp).mul(100).toDecimalPlaces(2)
    : D(0);

  const isBelowHpp = sellingPrice.lt(hpp);
  const warningMessage = isBelowHpp
    ? `PERINGATAN RUGI: Harga jual (Rp ${sellingPrice.toFixed(
        0
      )}) lebih rendah daripada HPP per porsi (Rp ${hpp.toFixed(
        0
      )}). Anda merugi Rp ${hpp.minus(sellingPrice).toFixed(0)} setiap porsi terjual!`
    : sellingPrice.eq(hpp) && hpp.gt(0)
    ? "PERHATIAN: Harga jual sama persis dengan HPP (Margin 0%, belum menutup biaya operasional)."
    : null;

  return {
    hpp: hpp.toNumber(),
    sellingPrice: sellingPrice.toNumber(),
    profitPerPortion: profitPerPortion.toNumber(),
    marginPercent: marginPercent.toNumber(),
    markupPercent: markupPercent.toNumber(),
    recommendedPriceForTargetMargin: recommendedPrice.toNumber(),
    isBelowHpp,
    warningMessage,
  };
}

/**
 * Menghitung ulang HPP suatu Resep dan memperbarui estimasi HPP + Margin pada Produk terkait.
 * Rumus: HPP per Porsi = (Total Biaya Bahan Baku + Biaya Kemasan + Biaya Produksi Langsung) / Hasil Porsi
 */
export async function recalculateRecipeHpp(tx: PrismaTx, recipeId: string) {
  const recipe = await tx.recipe.findUnique({
    where: { id: recipeId },
    include: {
      product: true,
      items: {
        include: {
          ingredient: true,
          substituteIngredient: true,
          unit: true,
        },
      },
    },
  });

  if (!recipe) {
    throw new Error("Resep tidak ditemukan.");
  }

  let materialCost = D(0);
  const itemBreakdowns: Array<{
    recipeItemId: string;
    ingredientId: string;
    ingredientName: string;
    isSubstitute: boolean;
    quantity: number;
    unitCode: string;
    baseQty: number;
    unitCostBase: number;
    itemCost: number;
  }> = [];

  for (const item of recipe.items) {
    const activeIngredient =
      item.useSubstitute && item.substituteIngredient
        ? item.substituteIngredient
        : item.ingredient;

    const wasteFactor = D(1).plus(D(item.wastePercent || 0).div(100));
    const effectiveQty = roundQty(D(item.quantity).mul(wasteFactor));

    const baseQty = await convertToBaseUnit(tx, {
      quantity: effectiveQty.toString(),
      fromUnitId: item.unitId,
      baseUnitId: activeIngredient.baseUnitId,
      ingredientId: activeIngredient.id,
    });

    const unitCostBase = D(activeIngredient.averageCost);
    const itemCost = roundMoney(baseQty.mul(unitCostBase));
    materialCost = materialCost.plus(itemCost);

    itemBreakdowns.push({
      recipeItemId: item.id,
      ingredientId: activeIngredient.id,
      ingredientName: activeIngredient.name,
      isSubstitute: Boolean(item.useSubstitute && item.substituteIngredient),
      quantity: D(item.quantity).toNumber(),
      unitCode: item.unit.code,
      baseQty: baseQty.toNumber(),
      unitCostBase: unitCostBase.toNumber(),
      itemCost: itemCost.toNumber(),
    });
  }

  materialCost = roundMoney(materialCost);
  const packagingCost = roundMoney(recipe.packagingCost);
  const overheadCost = roundMoney(recipe.overheadCost);
  const totalCost = roundMoney(materialCost.plus(packagingCost).plus(overheadCost));
  const yieldPortions = D(recipe.portionYield).gt(0) ? D(recipe.portionYield) : D(1);
  const hppPerPortion = roundMoney(totalCost.div(yieldPortions));

  const updatedRecipe = await tx.recipe.update({
    where: { id: recipe.id },
    data: {
      materialCost: materialCost.toFixed(2),
      totalCost: totalCost.toFixed(2),
      hppPerPortion: hppPerPortion.toFixed(2),
    },
  });

  const sellingPrice = D(recipe.product.sellingPrice);
  const profitMargin = sellingPrice.gt(0)
    ? sellingPrice.minus(hppPerPortion).div(sellingPrice).mul(100).toDecimalPlaces(2)
    : D(0);

  await tx.product.update({
    where: { id: recipe.productId },
    data: {
      estimatedHpp: hppPerPortion.toFixed(2),
      profitMargin: profitMargin.toFixed(2),
    },
  });

  return {
    recipe: updatedRecipe,
    materialCost: materialCost.toNumber(),
    packagingCost: packagingCost.toNumber(),
    overheadCost: overheadCost.toNumber(),
    totalCost: totalCost.toNumber(),
    hppPerPortion: hppPerPortion.toNumber(),
    profitMargin: profitMargin.toNumber(),
    itemBreakdowns,
  };
}

/**
 * Memperbarui seluruh resep yang menggunakan suatu bahan baku ketika harga beli rata-rata berubah.
 */
export async function recalculateRecipesByIngredient(tx: PrismaTx, ingredientId: string) {
  const affectedRecipes = await tx.recipe.findMany({
    where: {
      items: {
        some: {
          OR: [{ ingredientId }, { substituteIngredientId: ingredientId }],
        },
      },
    },
    select: { id: true },
  });

  for (const r of affectedRecipes) {
    await recalculateRecipeHpp(tx, r.id);
  }
}
