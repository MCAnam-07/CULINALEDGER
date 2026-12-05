import { NextResponse } from "next/server";
import { getDashboardOverview } from "@/lib/services/report.service";

export async function GET() {
  try {
    const overview = await getDashboardOverview();
    return NextResponse.json(overview);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat data dashboard." },
      { status: 500 }
    );
  }
}
