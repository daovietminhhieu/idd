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

const shopeeVariantSchema = z
  .object({
    option: z.string().trim().max(300).optional(),
    disabled: z.boolean().optional(),
    price: z.string().trim().max(200).optional(),
    discount: z.string().trim().max(50).optional(),
    unitCostText: z.string().trim().max(200).optional(),
    stockText: z.string().trim().max(200).optional(),
    soldText: z.string().trim().max(200).optional(),
  })
  .passthrough();

const shopeeProductSchema = z
  .object({
    externalId: z.string().trim().max(100).optional(),
    shopId: z.string().trim().max(100).optional(),
    name: z.string().trim().min(1, "Product name is required").max(300),
    price: z.union([z.string(), z.number()]).optional(),
    priceText: z.string().trim().max(100).optional(),
    originalPriceText: z.string().trim().max(100).optional(),
    discount: z.string().trim().max(50).optional(),
    currency: z.string().trim().max(20).optional(),
    url: z.string().trim().max(2000).optional(),
    imageUrl: z.string().trim().max(2000).optional(),
    description: z.string().trim().max(5000).optional(),
    sku: z.string().trim().max(100).optional(),
    sold: z.union([z.string(), z.number()]).optional(),
    soldText: z.string().trim().max(200).optional(),
    unitCostText: z.string().trim().max(200).optional(),
    rating: z.union([z.string(), z.number()]).optional(),
    rankTop: z.string().trim().max(50).optional(),
    badges: z.array(z.string().trim().max(100)).optional(),
    labels: z.array(z.string().trim().max(100)).optional(),
    category: z.string().trim().max(150).optional(),
    shopLocation: z.string().trim().max(200).optional(),
    source: z.string().trim().max(50).optional(),
    isActive: z.boolean().optional(),
    optionCount: z.number().int().min(0).max(500).optional(),
    variants: z.array(shopeeVariantSchema).max(500).optional(),
    extractedAt: z.string().trim().max(50).optional(),
  })
  .passthrough();

export const importShopeeItemsSchema = z
  .object({
    source: z.literal("shopee").optional(),
    shop: z
      .object({
        username: z.string().trim().max(100).optional(),
        name: z.string().trim().max(200).optional(),
        url: z.string().trim().max(500).optional(),
      })
      .passthrough()
      .optional(),
    products: z
      .array(shopeeProductSchema)
      .min(1, "At least one product is required")
      .max(500, "Cannot import more than 500 products at once")
      .optional(),
    results: z
      .array(shopeeProductSchema)
      .min(1, "At least one product is required")
      .max(500, "Cannot import more than 500 products at once")
      .optional(),
    syncedAt: z.string().trim().max(50).optional(),
  })
  .passthrough()
  .superRefine((data, ctx) => {
    if ((!data.products || data.products.length === 0) && (!data.results || data.results.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one product is required (products or results)",
        path: ["products"],
      });
    }
  })
  .transform((data) => ({
    ...data,
    products: (data.products && data.products.length > 0 ? data.products : data.results) ?? [],
  }));

export const createItemSchema = z
  .object({
    code: itemCodeSchema.optional(),
    name: itemNameSchema,
    description: itemDescriptionSchema,
    categoryId: optionalRelationIdSchema,
    templateId: optionalRelationIdSchema,
    attributes: itemAttributesSchema,
    trackingMode: trackingModeSchema.default("BULK"),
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
export type ImportShopeeItemsInput = z.infer<typeof importShopeeItemsSchema>;
