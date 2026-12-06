import React from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isDatabaseMissingOrUnreachable } from "@/lib/db-errors";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function DashboardGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  let activeUser: { id: string; name: string; isActive: boolean } | null = null;
  let business: { name: string; timezone: string } | null = null;

  try {
    [activeUser, business] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, name: true, isActive: true },
      }),
      prisma.businessProfile.findFirst({
        select: { name: true, timezone: true },
      }),
    ]);
  } catch (err) {
    if (isDatabaseMissingOrUnreachable(err)) {
      redirect("/login?error=db_not_ready");
    }
    throw err;
  }

  // Jika cookie sesi berasal dari database lama (user sudah tidak ada / nonaktif),
  // bersihkan cookie melalui /api/auth/logout agar tidak terjadi redirect loop atau error foreign key.
  if (!activeUser || !activeUser.isActive) {
    redirect("/api/auth/logout?redirect=/login?reason=session_expired");
  }

  return (
    <AppShell
      userName={activeUser.name}
      businessName={business?.name || "CulinaLedger UMKM"}
      timezone={business?.timezone || "Asia/Makassar"}
    >
      {children}
    </AppShell>
  );
}
