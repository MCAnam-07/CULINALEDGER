import { NextResponse } from "next/server";
import { getDashboardOverview } from "@/lib/services/report.service";
import { formatApiError } from "@/lib/db-errors";

export async function GET() {
  try {
    const overview = await getDashboardOverview();
    return NextResponse.json(overview);
  } catch (err) {
    const formatted = formatApiError(err, "Gagal memuat data dashboard.");
    return NextResponse.json(
      { error: formatted.error, code: formatted.code, hint: formatted.hint },
      { status: formatted.status }
    );
  }
}
