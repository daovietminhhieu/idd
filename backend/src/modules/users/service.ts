import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  CreateUserInput,
  UpdateUserInput,
  UserListQuery,
} from "./validation.js";

const userSelect = {
  id: true,
  username: true,
  email: true,
  fullName: true,
  phone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  roles: {
    select: {
      assignedAt: true,
      role: {
        select: {
          id: true,
          code: true,
          name: true,
          isSystem: true,
          isActive: true,
        },
      },
    },
    orderBy: {
      role: {
        code: "asc",
      },
    },
  },
} satisfies PrismaTypes.UserSelect;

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
      throw new AppError(
        "Username or email already exists",
        409,
        "USER_ALREADY_EXISTS",
      );
    }

    if (error.code === "P2034") {
      throw new AppError(
        "Concurrent user update detected. Please retry the request.",
        409,
        "USER_UPDATE_CONFLICT",
      );
    }
  }

  throw error;
}
async function validateActiveRoles(
  roleIds: string[],
  tx: PrismaTypes.TransactionClient = prisma,
): Promise<void> {
  if (roleIds.length === 0) {
    return;
  }

  const roles = await tx.role.findMany({
    where: {
      id: {
        in: roleIds,
      },
      isActive: true,
    },
    select: {
      id: true,
    },
  });

  if (roles.length !== roleIds.length) {
    throw new AppError(
      "One or more roles do not exist or are inactive",
      400,
      "INVALID_ROLE_ASSIGNMENT",
    );
  }
}

async function ensureActiveAdminExists(
  tx: PrismaTypes.TransactionClient,
): Promise<void> {
  const adminCount = await tx.user.count({
    where: {
      status: "ACTIVE",
      roles: {
        some: {
          role: {
            code: "ADMIN",
            isActive: true,
          },
        },
      },
    },
  });

  if (adminCount === 0) {
    throw new AppError(
      "The operation would leave the system without an active administrator",
      409,
      "LAST_ADMIN_PROTECTION",
    );
  }
}

export async function getUsers(query: UserListQuery) {
  const { page, limit, search, status, roleId, sortBy, sortOrder } = query;

  const where: PrismaTypes.UserWhereInput = {
    ...(status !== "all" ? { status } : {}),
    ...(roleId
      ? {
          roles: {
            some: {
              roleId,
            },
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            {
              username: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              fullName: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              email: {
                contains: search,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  };

  const orderBy: PrismaTypes.UserOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  const skip = (page - 1) * limit;

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: userSelect,
      orderBy,
      skip,
      take: limit,
    }),

    prisma.user.count({ where }),
  ]);

  return {
    items: users,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getUserById(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: userSelect,
  });

  if (!user) {
    throw new AppError("User not found", 404, "USER_NOT_FOUND");
  }

  return user;
}

export async function createUser(input: CreateUserInput) {
  try {
    const passwordHash = await bcrypt.hash(input.password, 12);

    return await prisma.$transaction(
      async (tx) => {
        await validateActiveRoles(input.roleIds, tx);

        return tx.user.create({
          data: {
            username: input.username,
            email: input.email ?? null,
            passwordHash,
            fullName: input.fullName,
            phone: input.phone ?? null,
            status: input.status,
            ...(input.roleIds.length > 0
              ? {
                  roles: {
                    create: input.roleIds.map((roleId) => ({
                      role: {
                        connect: { id: roleId },
                      },
                    })),
                  },
                }
              : {}),
          },
          select: userSelect,
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateUser(id: string, input: UpdateUserInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { id },
        select: {
          id: true,
        },
      });

      if (!existingUser) {
        throw new AppError("User not found", 404, "USER_NOT_FOUND");
      }

      if (input.roleIds !== undefined) {
        await validateActiveRoles(input.roleIds, tx);
      }

      const data: PrismaTypes.UserUpdateInput = {
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.password !== undefined
          ? {
              passwordHash: await bcrypt.hash(input.password, 12),
            }
          : {}),
      };

      await tx.user.update({
        where: { id },
        data,
      });

      if (input.roleIds !== undefined) {
        await tx.userRole.deleteMany({
          where: { userId: id },
        });

        if (input.roleIds.length > 0) {
          await tx.userRole.createMany({
            data: input.roleIds.map((roleId) => ({
              userId: id,
              roleId,
            })),
          });
        }
      }

      await ensureActiveAdminExists(tx);

      return tx.user.findUniqueOrThrow({
        where: { id },
        select: userSelect,
      });
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}
