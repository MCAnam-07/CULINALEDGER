import { NextRequest, NextResponse } from "next/server";
import { getSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(req, 0));
  return res;
}

export async function GET(req: NextRequest) {
  const rawRedirect = req.nextUrl.searchParams.get("redirect") || "/login";
  // Pastikan redirect hanya menuju path internal yang aman (mencegah open redirect)
  const safePath =
    rawRedirect.startsWith("/") && !rawRedirect.startsWith("//") ? rawRedirect : "/login";

  const res = NextResponse.redirect(new URL(safePath, req.url));
  res.cookies.set(SESSION_COOKIE_NAME, "", getSessionCookieOptions(req, 0));
  return res;
}
