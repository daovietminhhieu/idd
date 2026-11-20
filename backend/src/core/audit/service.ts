import { Prisma } from "@prisma/client";

export type AuditContext = {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
};

type CreateAuditLogInput = {
  action: string;
  entityType: string;
  entityId: string;
  oldData?: Prisma.InputJsonValue;
  newData?: Prisma.InputJsonValue;
};

export async function writeAuditLog(
  tx: Prisma.TransactionClient,
  context: AuditContext,
  input: CreateAuditLogInput,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      userId: context.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ...(input.oldData !== undefined ? { oldData: input.oldData } : {}),
      ...(input.newData !== undefined ? { newData: input.newData } : {}),
      ipAddress: context.ipAddress ?? null,
      userAgent: context.userAgent ?? null,
    },
  });
}
