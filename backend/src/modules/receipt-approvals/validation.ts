import { z } from "zod";

const uuidSchema = z.string().uuid();

const acceptedQtySchema = z
  .number()
  .finite()
  .min(0)
  .refine(
    (value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-8,
    "Số lượng chỉ được có tối đa 3 chữ số thập phân",
  );

const approvalLineSchema = z
  .object({
    receiptLineId: uuidSchema,

    // Dùng cho BULK.
    acceptedQty: acceptedQtySchema.optional(),

    // Dùng cho SERIALIZED.
    serialAssetIds: z
      .array(uuidSchema)
      .optional()
      .refine(
        (ids) => !ids || new Set(ids).size === ids.length,
        "Không được chọn trùng SerialAsset",
      ),
  })
  .strict();

export const approveReceiptSchema = z
  .object({
    lines: z
      .array(approvalLineSchema)
      .min(1, "Phải cung cấp ít nhất một dòng phiếu nhập")
      .superRefine((lines, ctx) => {
        const ids = lines.map((line) => line.receiptLineId);

        if (new Set(ids).size !== ids.length) {
          ctx.addIssue({
            code: "custom",
            message: "Không được gửi trùng dòng phiếu nhập",
          });
        }
      }),

    comment: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

export const rejectReceiptSchema = z
  .object({
    comment: z.string().trim().min(1).max(5000),
  })
  .strict();

export type ApproveReceiptInput = z.infer<typeof approveReceiptSchema>;

export type RejectReceiptInput = z.infer<typeof rejectReceiptSchema>;
