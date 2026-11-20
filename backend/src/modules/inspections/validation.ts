import { z } from "zod";

const uuidSchema = z.string().uuid();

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
    "Quantity must be non-negative and have at most 3 decimal places",
  );

export const receiptIdParamsSchema = z.object({
  receiptId: uuidSchema,
});

export const inspectionIdParamsSchema = z.object({
  id: uuidSchema,
});

export const startInspectionSchema = z
  .object({
    templates: z
      .array(
        z
          .object({
            itemId: uuidSchema,
            templateId: uuidSchema,
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .refine(
    (data) =>
      new Set(data.templates.map((item) => item.itemId)).size ===
      data.templates.length,
    {
      message: "Each item can only have one inspection template",
    },
  );

export const saveInspectionResultsSchema = z
  .object({
    results: z
      .array(
        z
          .object({
            criterionId: uuidSchema,
            result: z.enum(["PASS", "FAIL", "NOT_APPLICABLE"]),
            note: z.string().trim().max(5000).nullable().optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .refine(
    (data) =>
      new Set(data.results.map((item) => item.criterionId)).size ===
      data.results.length,
    {
      message: "Duplicate inspection criteria",
    },
  );

export const completeInspectionSchema = z
  .object({
    passedQty: decimalSchema.optional(),
    failedQty: decimalSchema.optional(),
    generalNote: z.string().trim().max(10000).nullable().optional(),
  })
  .strict();

export type StartInspectionInput = z.infer<typeof startInspectionSchema>;

export type SaveInspectionResultsInput = z.infer<
  typeof saveInspectionResultsSchema
>;

export type CompleteInspectionInput = z.infer<typeof completeInspectionSchema>;
