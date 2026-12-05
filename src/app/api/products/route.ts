import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import { D, roundMoney } from "@/lib/decimal";
import { simulateProductPricing } from "@/lib/services/hpp.service";
import { recordAuditLog } from "@/lib/services/audit.service";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    if (searchParams.get("simulate") === "1") {
      const sim = simulateProductPricing({
        hpp: searchParams.get("hpp") || 0,
        targetMarginPercent: searchParams.get("targetMargin") || 40,
        sellingPrice: searchParams.get("sellingPrice") || undefined,
      });
      return NextResponse.json(sim);
    }

    const [products, categories, units] = await Promise.all([
      prisma.product.findMany({
        include: {
          category: true,
          unit: true,
          recipe: {
            include: {
              items: {
                include: { ingredient: true, unit: true },
              },
            },
          },
        },
        orderBy: [{ category: { sortOrder: "asc" } }, { name: "asc" }],
      }),
      prisma.productCategory.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.unit.findMany({ orderBy: { name: "asc" } }),
    ]);

    return NextResponse.json({ products, categories, units });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat produk." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();

    if (body.action === "CREATE_CATEGORY") {
      const cat = await prisma.productCategory.create({
        data: {
          code: String(body.code).trim().toUpperCase(),
          name: String(body.name).trim(),
          type: body.type || "FOOD",
          description: body.description || null,
        },
      });
      return NextResponse.json({ category: cat });
    }

    const sellingPrice = roundMoney(body.sellingPrice || 0);
    const estHpp = roundMoney(body.estimatedHpp || 0);
    const margin = sellingPrice.gt(0)
      ? sellingPrice.minus(estHpp).div(sellingPrice).mul(100).toDecimalPlaces(2)
      : D(0);

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          sku: String(body.sku).trim().toUpperCase(),
          name: String(body.name).trim(),
          categoryId: String(body.categoryId),
          unitId: String(body.unitId),
          productType: body.productType || "FOOD",
          sellingPrice: sellingPrice.toFixed(2),
          estimatedHpp: estHpp.toFixed(2),
          profitMargin: margin.toFixed(2),
          imageUrl: body.imageUrl || null,
          description: body.description || null,
          status: body.status || "ACTIVE",
        },
        include: { category: true, unit: true },
      });

      await recordAuditLog(tx, {
        userId: session?.userId,
        action: "CREATE",
        module: "PRODUCTS",
        entityType: "Product",
        entityId: created.id,
        description: `Menu baru "${created.name}" (${created.sku}) ditambahkan dengan harga jual Rp ${sellingPrice.toFixed(0)}.`,
      });

      return created;
    });

    return NextResponse.json({ product });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan produk." },
      { status: 400 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: "ID produk diperlukan." }, { status: 400 });
    }

    const existing = await prisma.product.findUnique({ where: { id: String(body.id) } });
    if (!existing) {
      return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
    }

    const sellingPrice =
      body.sellingPrice !== undefined ? roundMoney(body.sellingPrice) : D(existing.sellingPrice);
    const estHpp = D(existing.estimatedHpp);
    const margin = sellingPrice.gt(0)
      ? sellingPrice.minus(estHpp).div(sellingPrice).mul(100).toDecimalPlaces(2)
      : D(0);

    const updated = await prisma.$transaction(async (tx) => {
      const prod = await tx.product.update({
        where: { id: existing.id },
        data: {
          name: body.name ? String(body.name).trim() : existing.name,
          categoryId: body.categoryId || existing.categoryId,
          unitId: body.unitId || existing.unitId,
          productType: body.productType || existing.productType,
          sellingPrice: sellingPrice.toFixed(2),
          profitMargin: margin.toFixed(2),
          imageUrl: body.imageUrl !== undefined ? body.imageUrl : existing.imageUrl,
          description: body.description !== undefined ? body.description : existing.description,
          status: body.status || existing.status,
        },
        include: { category: true, unit: true },
      });

      await recordAuditLog(tx, {
        userId: session?.userId,
        action: "UPDATE",
        module: "PRODUCTS",
        entityType: "Product",
        entityId: prod.id,
        description: `Produk "${prod.name}" diperbarui.`,
      });

      return prod;
    });

    return NextResponse.json({ product: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memperbarui produk." },
      { status: 400 }
    );
  }
}
