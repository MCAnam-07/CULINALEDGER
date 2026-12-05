import { NextRequest, NextResponse } from "next/server";
import { getRequestSession } from "@/lib/auth";
import {
  CulinaLedgerBackupPayload,
  exportDatabaseBackup,
  importIngredientsRows,
  importOpeningBalancesRows,
  importProductsRows,
  restoreDatabaseBackup,
} from "@/lib/services/backup.service";

const CSV_TEMPLATES: Record<string, { filename: string; content: string }> = {
  ingredients: {
    filename: "template_impor_bahan_baku.csv",
    content:
      "code,name,category,unitCode,minimumStock,openingStock,unitCost\nING-101,Tepung Terigu Protein Sedang,Bahan Pokok,g,2000,5000,14\nING-102,Gula Pasir Putih,Bahan Pokok,g,1000,3000,17\n",
  },
  products: {
    filename: "template_impor_produk_menu.csv",
    content:
      "sku,name,categoryCode,unitCode,sellingPrice,productType\nMNU-101,Pisang Goreng Keju Cokelat,CAT-ADDON,porsi,15000,ADDON\nMNU-102,Kopi Hitam Tubruk Toraja,CAT-DRINK,gelas,12000,BEVERAGE\n",
  },
  "opening-balances": {
    filename: "template_impor_saldo_awal_akun.csv",
    content:
      "accountCode,debit,credit\n1-1101,5000000,0\n1-1201,15000000,0\n3-1101,0,20000000\n",
  },
  sales: {
    filename: "template_impor_penjualan_online.csv",
    content:
      "saleDate,channel,customerName,sku,quantity,unitPrice,discountAmount,paymentMethod\n2026-12-05,GOFOOD,Order GoFood #881,MNU-001,2,28000,0,TRANSFER\n2026-12-05,SHOPEEFOOD,Order ShopeeFood #192,MNU-003,3,20000,5000,TRANSFER\n",
  },
};

export async function GET(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const { searchParams } = new URL(req.url);
    const template = searchParams.get("template");

    if (template && CSV_TEMPLATES[template]) {
      const tpl = CSV_TEMPLATES[template];
      return new NextResponse(tpl.content, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${tpl.filename}"`,
        },
      });
    }

    const backup = await exportDatabaseBackup(session?.userId);
    const filename = `culinaledger-backup-${new Date().toISOString().slice(0, 10)}.json`;

    return new NextResponse(JSON.stringify(backup, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal mengekspor backup." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "RESTORE_BACKUP") {
      const res = await restoreDatabaseBackup(
        body.backup as CulinaLedgerBackupPayload,
        session?.userId
      );
      return NextResponse.json({
        success: true,
        message: "Database berhasil dipulihkan sepenuhnya.",
        ...res,
      });
    }

    if (action === "IMPORT_INGREDIENTS") {
      const res = await importIngredientsRows(body.rows || [], session?.userId);
      return NextResponse.json({
        success: true,
        message: `${res.importedCount} bahan baku berhasil diimpor.`,
        ...res,
      });
    }

    if (action === "IMPORT_PRODUCTS") {
      const res = await importProductsRows(body.rows || [], session?.userId);
      return NextResponse.json({
        success: true,
        message: `${res.importedCount} produk/menu berhasil diimpor.`,
        ...res,
      });
    }

    if (action === "IMPORT_OPENING_BALANCES") {
      const journal = await importOpeningBalancesRows(
        body.rows || [],
        body.openingDate ? new Date(body.openingDate) : new Date(),
        session?.userId
      );
      return NextResponse.json({
        success: true,
        message: `Saldo awal berhasil diposting (${journal.journalNumber}).`,
        journal,
      });
    }

    return NextResponse.json({ error: "Aksi backup/impor tidak dikenali." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memproses pemulihan atau impor data." },
      { status: 400 }
    );
  }
}
