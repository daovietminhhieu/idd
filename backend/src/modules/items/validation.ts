import { z } from "zod";

const itemCodeSchema = z
  .string()
  .trim()
  .min(2, "Item code must contain at least 2 characters")
  .max(50, "Item code must not exceed 50 characters")
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9][A-Z0-9_-]*$/.test(value),
    "Item code may only contain letters, numbers, hyphens and underscores",
  );
const itemAttributesSchema = z
  .record(z.string(), z.unknown())
  .nullable()
  .optional();
const itemNameSchema = z
  .string()
  .trim()
  .min(2, "Item name must contain at least 2 characters")
  .max(200, "Item name must not exceed 200 characters");

const itemDescriptionSchema = z
  .string()
  .trim()
  .max(5000, "Description must not exceed 5000 characters")
  .nullable()
  .optional();

const itemIdSchema = z.string().uuid("Invalid item ID");

const optionalRelationIdSchema = z
  .string()
  .uuid("Invalid relation ID")
  .nullable()
  .optional();

const trackingModeSchema = z.enum(["BULK", "SERIALIZED"]);

const unitSchema = z
  .string()
  .trim()
  .min(1, "Unit is required")
  .max(30, "Unit must not exceed 30 characters")
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9_-]+$/.test(value),
    "Unit may only contain letters, numbers, hyphens and underscores",
  );

// Decimal(18, 3): tối đa 15 chữ số phần nguyên và 3 chữ số thập phân.
const minStockSchema = z
  .union([
    z.string().trim(),
    z
      .number()
      .finite()
      .transform((value) => String(value)),
  ])
  .refine(
    (value) => /^(0|[1-9]\d{0,14})(\.\d{1,3})?$/.test(value),
    "Minimum stock must be non-negative and have at most 3 decimal places",
  );

export const createItemSchema = z
  .object({
    code: itemCodeSchema,
    name: itemNameSchema,
    description: itemDescriptionSchema,
    categoryId: optionalRelationIdSchema,
    templateId: optionalRelationIdSchema,
    attributes: itemAttributesSchema,
    trackingMode: trackingModeSchema,
    unit: unitSchema.optional(),
    minStock: minStockSchema.optional(),
  })
  .strict();

export const updateItemSchema = z
  .object({
    code: itemCodeSchema.optional(),
    name: itemNameSchema.optional(),
    description: itemDescriptionSchema,
    categoryId: optionalRelationIdSchema,
    templateId: optionalRelationIdSchema,
    attributes: itemAttributesSchema,
    trackingMode: trackingModeSchema.optional(),
    unit: unitSchema.optional(),
    minStock: minStockSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const updateItemStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const itemIdParamsSchema = z.object({
  id: itemIdSchema,
});

export const itemListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),

    search: z.string().trim().max(200).optional(),

    status: z.enum(["active", "inactive", "all"]).default("active"),

    trackingMode: trackingModeSchema.optional(),

    categoryId: z.string().uuid().optional(),

    sortBy: z
      .enum(["name", "code", "createdAt", "updatedAt"])
      .default("createdAt"),

    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type ItemListQuery = z.infer<typeof itemListQuerySchema>;
