import { z } from "zod";

const uuidSchema = z.string().uuid();

const issueLineSchema = z
  .object({
    itemId: uuidSchema,
    requestedQty: z
      .number()
      .positive("Số lượng xuất phải lớn hơn 0")
      .max(999999999999999),
    serialAssetIds: z.array(uuidSchema).optional().default([]),
    note: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

export const createIssueSchema = z
  .object({
    recipientType: z.enum(["EMPLOYEE", "EXTERNAL"]),
    recipientName: z.string().trim().min(1).max(200),
    recipientCode: z.string().trim().max(100).nullable().optional(),
    recipientPhone: z.string().trim().max(30).nullable().optional(),
    recipientAddress: z.string().trim().max(5000).nullable().optional(),
    purpose: z.string().trim().max(5000).nullable().optional(),
    note: z.string().trim().max(5000).nullable().optional(),
    lines: z
      .array(issueLineSchema)
      .min(1, "Phiếu xuất phải có ít nhất một dòng"),
  })
  .strict();

export const updateIssueSchema = createIssueSchema;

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
      .min(1),
    comment: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

export const rejectIssueSchema = z
  .object({
    comment: z.string().trim().min(1).max(5000),
  })
  .strict();

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
export type ApproveIssueInput = z.infer<typeof approveIssueSchema>;
export type RejectIssueInput = z.infer<typeof rejectIssueSchema>;
