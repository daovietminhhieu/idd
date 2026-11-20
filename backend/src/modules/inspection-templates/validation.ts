import { z } from "zod";

const codeSchema = z
  .string()
  .trim()
  .min(2, "Template code must contain at least 2 characters")
  .max(50, "Template code must not exceed 50 characters")
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9][A-Z0-9_-]*$/.test(value),
    "Template code may only contain letters, numbers, hyphens and underscores",
  );

const nameSchema = z
  .string()
  .trim()
  .min(2, "Template name must contain at least 2 characters")
  .max(150, "Template name must not exceed 150 characters");

const descriptionSchema = z
  .string()
  .trim()
  .max(5000, "Description must not exceed 5000 characters")
  .nullable()
  .optional();

const criterionSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1, "Criterion code is required")
      .max(50, "Criterion code must not exceed 50 characters")
      .transform((value) => value.toUpperCase())
      .refine(
        (value) => /^[A-Z0-9][A-Z0-9_-]*$/.test(value),
        "Criterion code may only contain letters, numbers, hyphens and underscores",
      ),
    name: z
      .string()
      .trim()
      .min(2, "Criterion name must contain at least 2 characters")
      .max(150, "Criterion name must not exceed 150 characters"),
    description: z
      .string()
      .trim()
      .max(5000)
      .nullable()
      .optional(),
    isRequired: z.boolean().default(true),
    sortOrder: z.number().int().min(0).default(0),
  })
  .strict();

const criteriaSchema = z
  .array(criterionSchema)
  .min(1, "Inspection template must have at least one criterion")
  .max(100, "Inspection template cannot have more than 100 criteria")
  .refine(
    (criteria) =>
      new Set(criteria.map((criterion) => criterion.code)).size ===
      criteria.length,
    "Criterion codes must be unique",
  );

export const createInspectionTemplateSchema = z
  .object({
    code: codeSchema,
    name: nameSchema,
    description: descriptionSchema,
    criteria: criteriaSchema,
  })
  .strict();

export const updateInspectionTemplateSchema = z
  .object({
    code: codeSchema.optional(),
    name: nameSchema.optional(),
    description: descriptionSchema,
    criteria: criteriaSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const updateInspectionTemplateStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const inspectionTemplateIdParamsSchema = z.object({
  id: z.string().uuid("Invalid inspection template ID"),
});

export const inspectionTemplateListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(150).optional(),
    status: z.enum(["active", "inactive", "all"]).default("active"),
    sortBy: z
      .enum(["name", "code", "createdAt", "updatedAt", "version"])
      .default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type CreateInspectionTemplateInput = z.infer<
  typeof createInspectionTemplateSchema
>;

export type UpdateInspectionTemplateInput = z.infer<
  typeof updateInspectionTemplateSchema
>;

export type InspectionTemplateListQuery = z.infer<
  typeof inspectionTemplateListQuerySchema
>;
