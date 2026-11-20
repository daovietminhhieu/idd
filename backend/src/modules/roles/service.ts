import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  CreateRoleInput,
  ReplaceRolePermissionsInput,
  RoleListQuery,
  UpdateRoleInput,
} from "./validation.js";

const permissionSelect = {
  id: true,
  code: true,
  name: true,
  module: true,
  description: true,
  createdAt: true,
} satisfies Prisma.PermissionSelect;

const roleDetailInclude = {
  permissions: {
    include: {
      permission: {
        select: permissionSelect,
      },
    },
  },
  _count: {
    select: {
      users: true,
      permissions: true,
    },
  },
} satisfies Prisma.RoleInclude;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

function handleDatabaseError(error: unknown): never {
  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === "P2002") {
      throw new AppError("Role code already exists", 409, "ROLE_CODE_EXISTS");
    }

    if (error.code === "P2034") {
      throw new AppError(
        "Concurrent role update detected. Please retry the request.",
        409,
        "ROLE_UPDATE_CONFLICT",
      );
    }
  }

  throw error;
}

async function getRoleOrThrow(
  id: string,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
) {
  const role = await tx.role.findUnique({
    where: { id },
    include: roleDetailInclude,
  });

  if (!role) {
    throw new AppError("Role not found", 404, "ROLE_NOT_FOUND");
  }

  return role;
}

async function validatePermissionIds(
  permissionIds: string[],
  tx: Prisma.TransactionClient,
) {
  if (permissionIds.length === 0) {
    return;
  }

  const count = await tx.permission.count({
    where: {
      id: {
        in: permissionIds,
      },
    },
  });

  if (count !== permissionIds.length) {
    throw new AppError(
      "One or more permission IDs are invalid",
      400,
      "INVALID_PERMISSION_ASSIGNMENT",
    );
  }
}

export async function getRoles(query: RoleListQuery) {
  const { page, limit, search, status, sortBy, sortOrder } = query;

  const where: Prisma.RoleWhereInput = {
    ...(status === "active" ? { isActive: true } : {}),
    ...(status === "inactive" ? { isActive: false } : {}),
    ...(search
      ? {
          OR: [
            {
              code: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              name: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              description: {
                contains: search,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.RoleOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  const skip = (page - 1) * limit;

  const [roles, total] = await prisma.$transaction([
    prisma.role.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      include: {
        _count: {
          select: {
            users: true,
            permissions: true,
          },
        },
      },
    }),
    prisma.role.count({ where }),
  ]);

  return {
    items: roles,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getRoleById(id: string) {
  return getRoleOrThrow(id);
}

export async function getPermissions(module?: string) {
  const permissions = await prisma.permission.findMany({
    where: module ? { module } : undefined,
    orderBy: [{ module: "asc" }, { code: "asc" }],
    select: permissionSelect,
  });

  const grouped = permissions.reduce<Record<string, typeof permissions>>(
    (result, permission) => {
      const key = permission.module;

      if (!result[key]) {
        result[key] = [];
      }

      result[key].push(permission);
      return result;
    },
    {},
  );

  return {
    total: permissions.length,
    modules: Object.entries(grouped).map(([key, items]) => ({
      module: key,
      count: items.length,
      permissions: items,
    })),
  };
}

export async function createRole(input: CreateRoleInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      await validatePermissionIds(input.permissionIds, tx);

      const role = await tx.role.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          isSystem: false,
          isActive: true,
        },
      });

      if (input.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: input.permissionIds.map((permissionId) => ({
            roleId: role.id,
            permissionId,
          })),
          skipDuplicates: true,
        });
      }

      return getRoleOrThrow(role.id, tx);
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateRole(id: string, input: UpdateRoleInput) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const existing = await tx.role.findUnique({
          where: { id },
        });

        if (!existing) {
          throw new AppError("Role not found", 404, "ROLE_NOT_FOUND");
        }

        if (input.isActive === false) {
          if (existing.code === "ADMIN") {
            throw new AppError(
              "The ADMIN role cannot be deactivated",
              409,
              "ADMIN_ROLE_PROTECTED",
            );
          }

          const activeUserCount = await tx.userRole.count({
            where: {
              roleId: id,
              user: {
                status: "ACTIVE",
              },
            },
          });

          if (activeUserCount > 0) {
            throw new AppError(
              "Cannot deactivate a role assigned to active users",
              409,
              "ROLE_HAS_ACTIVE_USERS",
            );
          }
        }

        await tx.role.update({
          where: { id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined
              ? { description: input.description }
              : {}),
            ...(input.isActive !== undefined
              ? { isActive: input.isActive }
              : {}),
          },
        });

        return getRoleOrThrow(id, tx);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function replaceRolePermissions(
  id: string,
  input: ReplaceRolePermissionsInput,
) {
  return prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({
      where: { id },
    });

    if (!role) {
      throw new AppError("Role not found", 404, "ROLE_NOT_FOUND");
    }

    if (role.code === "ADMIN") {
      throw new AppError(
        "ADMIN permissions cannot be modified",
        409,
        "ADMIN_PERMISSIONS_PROTECTED",
      );
    }

    await validatePermissionIds(input.permissionIds, tx);

    await tx.rolePermission.deleteMany({
      where: { roleId: id },
    });

    if (input.permissionIds.length > 0) {
      await tx.rolePermission.createMany({
        data: input.permissionIds.map((permissionId) => ({
          roleId: id,
          permissionId,
        })),
        skipDuplicates: true,
      });
    }

    return getRoleOrThrow(id, tx);
  });
}
