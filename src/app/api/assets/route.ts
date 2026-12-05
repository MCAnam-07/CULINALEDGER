import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import { createFixedAsset, runMonthlyDepreciation } from "@/lib/services/asset.service";

export async function GET() {
  try {
    const [assets, cashAccounts] = await Promise.all([
      prisma.fixedAsset.findMany({
        include: {
          depreciationRecords: { orderBy: { periodMonth: "desc" } },
          assetAccount: true,
        },
        orderBy: { purchaseDate: "desc" },
      }),
      prisma.cashAccount.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    ]);

    return NextResponse.json({ assets, cashAccounts });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat aset tetap." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "CREATE_ASSET");

    if (action === "RUN_DEPRECIATION") {
      const res = await prisma.$transaction((tx) =>
        runMonthlyDepreciation(tx, {
          periodMonth: String(body.periodMonth),
          fixedAssetId: body.fixedAssetId ? String(body.fixedAssetId) : undefined,
          userId: session?.userId,
        })
      );
      return NextResponse.json({ depreciated: res });
    }

    const asset = await prisma.$transaction((tx) =>
      createFixedAsset(tx, {
        assetCode: body.assetCode || undefined,
        name: String(body.name).trim(),
        category: body.category || "Peralatan Dapur",
        purchaseDate: body.purchaseDate ? new Date(body.purchaseDate) : new Date(),
        acquisitionCost: String(body.acquisitionCost),
        usefulLifeMonths: Number(body.usefulLifeMonths || 36),
        salvageValue: body.salvageValue || 0,
        assetAccountCode: body.assetAccountCode,
        cashAccountId: body.cashAccountId || null,
        isOpeningAsset: Boolean(body.isOpeningAsset),
        initialAccumulatedDep: body.initialAccumulatedDep || 0,
        notes: body.notes,
        userId: session?.userId,
      })
    );

    return NextResponse.json({ asset });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses aset tetap." },
      { status: 400 }
    );
  }
}
