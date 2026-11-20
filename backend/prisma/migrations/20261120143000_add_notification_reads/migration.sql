CREATE TABLE "notification_reads" (
    "userId" UUID NOT NULL,
    "auditLogId" UUID NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_reads_pkey" PRIMARY KEY ("userId", "auditLogId")
);

CREATE INDEX "notification_reads_auditLogId_idx" ON "notification_reads"("auditLogId");

ALTER TABLE "notification_reads"
ADD CONSTRAINT "notification_reads_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "notification_reads"
ADD CONSTRAINT "notification_reads_auditLogId_fkey"
FOREIGN KEY ("auditLogId") REFERENCES "audit_logs"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
