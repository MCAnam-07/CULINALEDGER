import React from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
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

  const business = await prisma.businessProfile.findFirst();

  return (
    <AppShell
      userName={session.name}
      businessName={business?.name || "CulinaLedger UMKM"}
      timezone={business?.timezone || "Asia/Makassar"}
    >
      {children}
    </AppShell>
  );
}
