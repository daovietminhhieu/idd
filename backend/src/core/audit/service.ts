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

export type NotificationEvent =
  | "receipt.created"
  | "receipt.updated"
  | "receipt.submitted"
  | "receipt.cancelled"
  | "receipt.approved"
  | "receipt.rejected"
  | "issue.created"
  | "issue.updated"
  | "issue.submitted"
  | "issue.cancelled"
  | "issue.approved"
  | "issue.rejected"
  | "inspection.started"
  | "inspection.results_saved"
  | "inspection.completed"
  | "handover.created";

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

export async function writeActivityNotification(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    event: NotificationEvent;
    entityType: "receipt" | "issue";
    entityId: string;
    reference: string;
    status?: string;
  },
): Promise<void> {
  await writeAuditLog(tx, { userId: input.userId }, {
    action: `notification.${input.event}`,
    entityType: input.entityType,
    entityId: input.entityId,
    newData: {
      reference: input.reference,
      ...(input.status ? { status: input.status } : {}),
    },
  });
}
