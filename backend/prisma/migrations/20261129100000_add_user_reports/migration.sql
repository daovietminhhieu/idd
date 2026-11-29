CREATE TABLE "user_reports" (
    "id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "description" TEXT NOT NULL,
    "page" VARCHAR(120),
    "authorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_reports_authorId_createdAt_idx" ON "user_reports"("authorId", "createdAt");
CREATE INDEX "user_reports_createdAt_idx" ON "user_reports"("createdAt");

ALTER TABLE "user_reports"
ADD CONSTRAINT "user_reports_authorId_fkey"
FOREIGN KEY ("authorId") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
