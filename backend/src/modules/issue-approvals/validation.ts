import { z } from "zod";

const uuidSchema = z.string().uuid();

export const approveIssueSchema = z
  .object({
    lines: z
      .array(
        z
          .object({
            issueLineId: uuidSchema,
            approvedQty: z.number().min(0).optional(),
            serialAssetIds: z.array(uuidSchema).optional(),
          })
          .strict(),
      )
      .min(1, "Phải cung cấp ít nhất một dòng phiếu xuất"),
    comment: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

export const rejectIssueSchema = z
  .object({
    comment: z.string().trim().min(1).max(5000),
  })
  .strict();

export type ApproveIssueInput = z.infer<typeof approveIssueSchema>;
export type RejectIssueInput = z.infer<typeof rejectIssueSchema>;
