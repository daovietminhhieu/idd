import { z } from "zod";

const templateCodeSchema = z
  .string()
  .trim()
  .min(2, "Template code must contain at least 2 characters")
  .max(50, "Template code must not exceed 50 characters")
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9][A-Z0-9_-]*$/.test(value),
    "Template code may only contain letters, numbers, hyphens and underscores",
  );

const templateNameSchema = z
  .string()
  .trim()
  .min(2, "Template name must contain at least 2 characters")
  .max(150, "Template name must not exceed 150 characters");

const templateDescriptionSchema = z
  .string()
  .trim()
  .max(5000, "Description must not exceed 5000 characters")
  .nullable()
  .optional();

const trackingModeSchema = z.enum(["BULK", "SERIALIZED"]);

const attributeKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .regex(
    /^[a-z][a-zA-Z0-9_]*$/,
    "Attribute key must start with a lowercase letter and contain only letters, numbers or underscores",
  );

const attributeLabelSchema = z.string().trim().min(1).max(100);

const commonAttributeFields = {
  key: attributeKeySchema,
  label: attributeLabelSchema,
  required: z.boolean().default(false),
};

const textAttributeSchema = z
  .object({
    ...commonAttributeFields,
    type: z.literal("TEXT"),
    minLength: z.number().int().min(0).max(5000).optional(),
    maxLength: z.number().int().min(1).max(5000).optional(),
  })
  .strict()
  .refine(
    (field) =>
      field.minLength === undefined ||
      field.maxLength === undefined ||
      field.minLength <= field.maxLength,
    {
      message: "minLength must not exceed maxLength",
    },
  );

const numberAttributeSchema = z
  .object({
    ...commonAttributeFields,
    type: z.literal("NUMBER"),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
  })
  .strict()
  .refine(
    (field) =>
      field.min === undefined ||
      field.max === undefined ||
      field.min <= field.max,
    {
      message: "min must not exceed max",
    },
  );

const booleanAttributeSchema = z
  .object({
    ...commonAttributeFields,
    type: z.literal("BOOLEAN"),
  })
  .strict();

const dateAttributeSchema = z
  .object({
    ...commonAttributeFields,
    type: z.literal("DATE"),
  })
  .strict();

const selectAttributeSchema = z
  .object({
    ...commonAttributeFields,
    type: z.literal("SELECT"),
    options: z
      .array(z.string().trim().min(1).max(150))
      .min(1, "SELECT attribute must have at least one option")
      .max(100),
  })
  .strict()
  .refine((field) => new Set(field.options).size === field.options.length, {
    message: "SELECT options must not contain duplicates",
  });

export const attributeFieldSchema = z.discriminatedUnion("type", [
  textAttributeSchema,
  numberAttributeSchema,
  booleanAttributeSchema,
  dateAttributeSchema,
  selectAttributeSchema,
]);

export const templateAttributesSchema = z
  .object({
    fields: z.array(attributeFieldSchema).max(100),
  })
  .strict()
  .refine(
    (attributes) =>
      new Set(attributes.fields.map((field) => field.key)).size ===
      attributes.fields.length,
    {
      message: "Attribute keys must be unique",
    },
  );

const optionalAttributesSchema = templateAttributesSchema.nullable().optional();

export const createItemTemplateSchema = z
  .object({
    code: templateCodeSchema,
    name: templateNameSchema,
    description: templateDescriptionSchema,
    trackingMode: trackingModeSchema,
    attributes: optionalAttributesSchema,
  })
  .strict();

export const updateItemTemplateSchema = z
  .object({
    code: templateCodeSchema.optional(),
    name: templateNameSchema.optional(),
    description: templateDescriptionSchema,
    trackingMode: trackingModeSchema.optional(),
    attributes: optionalAttributesSchema,
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const updateItemTemplateStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const itemTemplateIdParamsSchema = z.object({
  id: z.string().uuid("Invalid item template ID"),
});

export const itemTemplateListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),

    search: z.string().trim().max(150).optional(),

    status: z.enum(["active", "inactive", "all"]).default("active"),

    trackingMode: trackingModeSchema.optional(),

    sortBy: z
      .enum(["name", "code", "createdAt", "updatedAt"])
      .default("createdAt"),

    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type AttributeField = z.infer<typeof attributeFieldSchema>;

export type TemplateAttributes = z.infer<typeof templateAttributesSchema>;

export type CreateItemTemplateInput = z.infer<typeof createItemTemplateSchema>;

export type UpdateItemTemplateInput = z.infer<typeof updateItemTemplateSchema>;

export type ItemTemplateListQuery = z.infer<typeof itemTemplateListQuerySchema>;

/**
 * Kiểm tra giá trị thuộc tính thực tế của Item
 * có phù hợp với định nghĩa trong ItemTemplate hay không.
 */
export function validateAttributeValues(
  values: unknown,
  definitions: TemplateAttributes | null,
): string[] {
  const errors: string[] = [];

  const fields = definitions?.fields ?? [];

  if (values === null || values === undefined) {
    for (const field of fields) {
      if (field.required) {
        errors.push(`Attribute "${field.key}" is required`);
      }
    }

    return errors;
  }

  if (typeof values !== "object" || Array.isArray(values)) {
    return ["Attributes must be a JSON object"];
  }

  const record = values as Record<string, unknown>;
  const allowedKeys = new Set(fields.map((field) => field.key));

  for (const key of Object.keys(record)) {
    if (!allowedKeys.has(key)) {
      errors.push(`Unknown attribute "${key}"`);
    }
  }

  for (const field of fields) {
    const value = record[field.key];

    if (value === undefined || value === null) {
      if (field.required) {
        errors.push(`Attribute "${field.key}" is required`);
      }
      continue;
    }

    switch (field.type) {
      case "TEXT": {
        if (typeof value !== "string") {
          errors.push(`Attribute "${field.key}" must be text`);
          break;
        }

        if (field.minLength !== undefined && value.length < field.minLength) {
          errors.push(
            `Attribute "${field.key}" must contain at least ${field.minLength} characters`,
          );
        }

        if (field.maxLength !== undefined && value.length > field.maxLength) {
          errors.push(
            `Attribute "${field.key}" must not exceed ${field.maxLength} characters`,
          );
        }

        break;
      }

      case "NUMBER": {
        if (typeof value !== "number" || !Number.isFinite(value)) {
          errors.push(`Attribute "${field.key}" must be a valid number`);
          break;
        }

        if (field.min !== undefined && value < field.min) {
          errors.push(`Attribute "${field.key}" must be at least ${field.min}`);
        }

        if (field.max !== undefined && value > field.max) {
          errors.push(`Attribute "${field.key}" must not exceed ${field.max}`);
        }

        break;
      }

      case "BOOLEAN": {
        if (typeof value !== "boolean") {
          errors.push(`Attribute "${field.key}" must be true or false`);
        }
        break;
      }

      case "DATE": {
        if (
          typeof value !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) ||
          new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !==
            value
        ) {
          errors.push(
            `Attribute "${field.key}" must be a valid date in YYYY-MM-DD format`,
          );
        }
        break;
      }

      case "SELECT": {
        if (typeof value !== "string" || !field.options.includes(value)) {
          errors.push(
            `Attribute "${field.key}" must be one of: ${field.options.join(", ")}`,
          );
        }
        break;
      }
    }
  }

  return errors;
}
