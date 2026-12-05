import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRequestSession } from "@/lib/auth";
import { recordAuditLog } from "@/lib/services/audit.service";

export async function GET() {
  try {
    const [business, settings, auditLogs] = await Promise.all([
      prisma.businessProfile.findFirst(),
      prisma.setting.findMany({ orderBy: { key: "asc" } }),
      prisma.auditLog.findMany({
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: "desc" },
        take: 80,
      }),
    ]);

    return NextResponse.json({
      business,
      settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
      auditLogs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal memuat pengaturan." },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getRequestSession(req);
    const body = await req.json();

    await prisma.$transaction(async (tx) => {
      if (body.business) {
        const existing = await tx.businessProfile.findFirst();
        if (existing) {
          await tx.businessProfile.update({
            where: { id: existing.id },
            data: {
              name: body.business.name ?? existing.name,
              tagline: body.business.tagline ?? existing.tagline,
              businessType: body.business.businessType ?? existing.businessType,
              ownerName: body.business.ownerName ?? existing.ownerName,
              logoUrl: body.business.logoUrl ?? existing.logoUrl,
              address: body.business.address ?? existing.address,
              city: body.business.city ?? existing.city,
              province: body.business.province ?? existing.province,
              phone: body.business.phone ?? existing.phone,
              email: body.business.email ?? existing.email,
              npwp: body.business.npwp ?? existing.npwp,
              currency: body.business.currency ?? existing.currency,
              timezone: body.business.timezone ?? existing.timezone,
              receiptHeader: body.business.receiptHeader ?? existing.receiptHeader,
              receiptFooter: body.business.receiptFooter ?? existing.receiptFooter,
            },
          });
        } else {
          await tx.businessProfile.create({
            data: {
              name: body.business.name || "Usaha Kuliner",
              ownerName: body.business.ownerName || "Pemilik",
            },
          });
        }
      }

      if (body.settings && typeof body.settings === "object") {
        for (const [key, value] of Object.entries(body.settings)) {
          await tx.setting.upsert({
            where: { key },
            update: { value: String(value) },
            create: { key, value: String(value), group: "GENERAL" },
          });
        }
      }

      await recordAuditLog(tx, {
        userId: session?.userId,
        action: "UPDATE",
        module: "SETTINGS",
        entityType: "Settings",
        description: "Pengaturan usaha, pajak, dan sistem berhasil diperbarui.",
      });
    });

    return NextResponse.json({ success: true, message: "Pengaturan berhasil disimpan." });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Gagal menyimpan pengaturan." },
      { status: 400 }
    );
  }
}
