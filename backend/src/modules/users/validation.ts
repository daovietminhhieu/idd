import { z } from "zod";

const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must contain at least 3 characters")
  .max(50, "Username must not exceed 50 characters")
  .transform((value) => value.toLowerCase())
  .refine(
    (value) => /^[a-z0-9][a-z0-9._-]*$/.test(value),
    "Username may only contain lowercase letters, numbers, dots, hyphens and underscores",
  );

const emailSchema = z
  .string()
  .trim()
  .email("Invalid email address")
  .max(150, "Email must not exceed 150 characters")
  .transform((value) => value.toLowerCase())
  .nullable()
  .optional();

const fullNameSchema = z
  .string()
  .trim()
  .min(2, "Full name must contain at least 2 characters")
  .max(150, "Full name must not exceed 150 characters");

const phoneSchema = z
  .string()
  .trim()
  .min(7, "Phone number must contain at least 7 characters")
  .max(30, "Phone number must not exceed 30 characters")
  .nullable()
  .optional();

const passwordSchema = z
  .string()
  .min(12, "Password must contain at least 12 characters")
  .max(128, "Password must not exceed 128 characters");

const userStatusSchema = z.enum(["ACTIVE", "INACTIVE", "LOCKED"]);

const roleIdsSchema = z
  .array(z.string().uuid("Invalid role ID"))
  .max(20, "A user cannot have more than 20 roles")
  .refine((ids) => new Set(ids).size === ids.length, {
    message: "Role IDs must not contain duplicates",
  });

export const createUserSchema = z
  .object({
    username: usernameSchema,
    email: emailSchema,
    password: passwordSchema,
    fullName: fullNameSchema,
    phone: phoneSchema,
    status: userStatusSchema.default("ACTIVE"),
    roleIds: roleIdsSchema.default([]),
  })
  .strict();

export const updateUserSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema.optional(),
    fullName: fullNameSchema.optional(),
    phone: phoneSchema,
    status: userStatusSchema.optional(),
    roleIds: roleIdsSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const userIdParamsSchema = z.object({
  id: z.string().uuid("Invalid user ID"),
});

export const userListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),

    search: z.string().trim().max(150).optional(),

    status: z.enum(["ACTIVE", "INACTIVE", "LOCKED", "all"]).default("all"),

    roleId: z.string().uuid().optional(),

    sortBy: z
      .enum(["username", "fullName", "createdAt", "updatedAt"])
      .default("createdAt"),

    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export type UserListQuery = z.infer<typeof userListQuerySchema>;
