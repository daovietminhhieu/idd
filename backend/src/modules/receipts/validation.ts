import { z } from "zod";

const decimalSchema = z
  .union([
    z.string().trim(),
    z
      .number()
      .finite()
      .transform((value) => String(value)),
  ])
  .refine(
    (value) => /^(0|[1-9]\d{0,14})(\.\d{1,3})?$/.test(value),
    "Value must be non-negative and have at most 3 decimal places",
  );

const positiveDecimalSchema = decimalSchema.refine(
  (value) => Number(value) > 0,
  "Value must be greater than 0",
);

const optionalPriceSchema = z
  .union([
    z.string().trim(),
    z
      .number()
      .finite()
      .transform((value) => String(value)),
  ])
  .refine(
    (value) => /^(0|[1-9]\d{0,14})(\.\d{1,2})?$/.test(value),
    "Unit price must be non-negative and have at most 2 decimal places",
  )
  .nullable()
  .optional();

const serialAssetSchema = z
  .object({
    serialNumber: z
      .string()
      .trim()
      .min(1, "Serial number is required")
      .max(150, "Serial number must not exceed 150 characters"),

    specifications: z.record(z.string(), z.unknown()).nullable().optional(),

    note: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

const receiptLineSchema = z
  .object({
    itemId: z.string().uuid("Invalid item ID"),

    expectedQty: positiveDecimalSchema,
    receivedQty: positiveDecimalSchema,

    unitPrice: optionalPriceSchema,

    note: z.string().trim().max(5000).nullable().optional(),

    serialAssets: z.array(serialAssetSchema).optional(),
  })
  .strict();

const receiptCodeSchema = z.string().trim().max(50).optional();

const supplierNameSchema = z
  .string()
  .trim()
  .max(200, "Supplier name must not exceed 200 characters")
  .nullable()
  .optional();

const referenceNoSchema = z
  .string()
  .trim()
  .max(100, "Reference number must not exceed 100 characters")
  .nullable()
  .optional();

const noteSchema = z
  .string()
  .trim()
  .max(10000, "Note must not exceed 10000 characters")
  .nullable()
  .optional();

export const createReceiptSchema = z
  .object({
    supplierName: supplierNameSchema,
    referenceNo: referenceNoSchema,
    note: noteSchema,

    lines: z
      .array(receiptLineSchema)
      .min(1, "Receipt must contain at least one item"),
  })
  .strict();

export const updateReceiptSchema = z
  .object({
    supplierName: supplierNameSchema,
    referenceNo: referenceNoSchema,
    note: noteSchema,

    // Nếu truyền lines, toàn bộ dòng hiện tại sẽ được thay thế.
    lines: z.array(receiptLineSchema).min(1).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const receiptIdParamsSchema = z.object({
  id: z.string().uuid("Invalid receipt ID"),
});

export const receiptListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),

    search: z.string().trim().max(200).optional(),

    status: z
      .enum([
        "DRAFT",
        "SUBMITTED",
        "INSPECTING",
        "PENDING_APPROVAL",
        "APPROVED",
        "PARTIALLY_APPROVED",
        "REJECTED",
        "COMPLETED",
        "CANCELLED",
        "all",
      ])
      .default("all"),

    sortBy: z
      .enum(["code", "status", "createdAt", "updatedAt"])
      .default("createdAt"),

    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type CreateReceiptInput = z.infer<typeof createReceiptSchema>;
export type UpdateReceiptInput = z.infer<typeof updateReceiptSchema>;
export type ReceiptListQuery = z.infer<typeof receiptListQuerySchema>;
export type ReceiptLineInput = z.infer<typeof receiptLineSchema>;
