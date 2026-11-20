import type { Prisma } from "@prisma/client";

import { AppError } from "../errors/app-error.js";

type TransactionClient = Prisma.TransactionClient;

export async function lockIssue(
  tx: TransactionClient,
  issueId: string,
): Promise<void> {
  const isValidUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      issueId,
    );

  if (!isValidUuid) {
    throw new AppError("ID phiếu xuất không hợp lệ.", 400, "INVALID_ISSUE_ID");
  }

  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "issues"
    WHERE "id" = ${issueId}::uuid
    FOR UPDATE
  `;

  if (rows.length === 0) {
    throw new AppError("Không tìm thấy phiếu xuất.", 404, "ISSUE_NOT_FOUND");
  }
}
