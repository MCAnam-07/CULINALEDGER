import { Prisma } from "@prisma/client";
import { PrismaTx } from "@/lib/db";

export interface AuditLogInput {
  userId?: string | null;
  action: string;
  module: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
}

export async function recordAuditLog(tx: PrismaTx, input: AuditLogInput) {
  return tx.auditLog.create({
    data: {
      userId: input.userId ?? null,
      action: input.action,
      module: input.module,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      description: input.description,
      oldValues:
        input.oldValues !== undefined
          ? (JSON.parse(JSON.stringify(input.oldValues)) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      newValues:
        input.newValues !== undefined
          ? (JSON.parse(JSON.stringify(input.newValues)) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
