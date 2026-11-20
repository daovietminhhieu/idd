import { z } from "zod";

const categoryCodeSchema = z
  .string()
  .trim()
  .min(2, "Category code must contain at least 2 characters")
  .max(50, "Category code must not exceed 50 characters")
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9][A-Z0-9_-]*$/.test(value),
    "Category code may only contain letters, numbers, hyphens and underscores",
  );

const categoryNameSchema = z
  .string()
  .trim()
  .min(2, "Category name must contain at least 2 characters")
  .max(150, "Category name must not exceed 150 characters");

const categoryDescriptionSchema = z
  .string()
  .trim()
  .max(5000, "Description must not exceed 5000 characters")
  .nullable()
  .optional();

export const createCategorySchema = z
  .object({
    code: categoryCodeSchema,
    name: categoryNameSchema,
    description: categoryDescriptionSchema,
  })
  .strict();

export const updateCategorySchema = z
  .object({
    code: categoryCodeSchema.optional(),
    name: categoryNameSchema.optional(),
    description: categoryDescriptionSchema,
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const updateCategoryStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const categoryIdParamsSchema = z.object({
  id: z.string().uuid("Invalid category ID"),
});

export const categoryListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),

    search: z.string().trim().max(150).optional(),

    status: z.enum(["active", "inactive", "all"]).default("active"),

    sortBy: z.enum(["name", "code", "createdAt"]).default("createdAt"),

    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export type CategoryListQuery = z.infer<typeof categoryListQuerySchema>;
