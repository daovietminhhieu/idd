import { z } from "zod";

const uuidSchema = z.string().uuid();

export const roleIdParamsSchema = z.object({
  id: uuidSchema,
});

export const roleListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  sortBy: z.enum(["code", "name", "createdAt", "updatedAt"]).default("name"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

export const permissionListQuerySchema = z.object({
  module: z.string().trim().min(1).max(80).optional(),
});

export const createRoleSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(3)
      .max(50)
      .regex(
        /^[A-Z][A-Z0-9_]*$/,
        "Role code must contain uppercase letters, numbers and underscores",
      ),
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(2000).nullable().optional(),
    permissionIds: z.array(uuidSchema).max(200).default([]),
  })
  .strict()
  .refine(
    (data) => new Set(data.permissionIds).size === data.permissionIds.length,
    {
      message: "Permission IDs must be unique",
      path: ["permissionIds"],
    },
  );

export const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const replaceRolePermissionsSchema = z
  .object({
    permissionIds: z.array(uuidSchema).max(200),
  })
  .strict()
  .refine(
    (data) => new Set(data.permissionIds).size === data.permissionIds.length,
    {
      message: "Permission IDs must be unique",
      path: ["permissionIds"],
    },
  );

export type RoleListQuery = z.infer<typeof roleListQuerySchema>;
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type ReplaceRolePermissionsInput = z.infer<
  typeof replaceRolePermissionsSchema
>;
