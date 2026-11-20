import type { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  CategoryListQuery,
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./validation.js";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

function handleDatabaseError(error: unknown): never {
  if (isUniqueConstraintError(error)) {
    throw new AppError(
      "Category code already exists",
      409,
      "CATEGORY_CODE_EXISTS",
    );
  }

  throw error;
}

export async function getCategories(query: CategoryListQuery) {
  const { page, limit, search, status, sortBy, sortOrder } = query;

  const where: Prisma.ItemCategoryWhereInput = {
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
          ],
        }
      : {}),
  };

  const orderBy: Prisma.ItemCategoryOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  const skip = (page - 1) * limit;

  const [categories, total] = await prisma.$transaction([
    prisma.itemCategory.findMany({
      where,
      orderBy,
      skip,
      take: limit,
    }),
    prisma.itemCategory.count({ where }),
  ]);

  return {
    items: categories,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getCategoryById(id: string) {
  const category = await prisma.itemCategory.findUnique({
    where: { id },
  });

  if (!category) {
    throw new AppError("Category not found", 404, "CATEGORY_NOT_FOUND");
  }

  return category;
}

export async function createCategory(input: CreateCategoryInput) {
  try {
    return await prisma.itemCategory.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
      },
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateCategory(id: string, input: UpdateCategoryInput) {
  await getCategoryById(id);

  try {
    return await prisma.itemCategory.update({
      where: { id },
      data: input,
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateCategoryStatus(id: string, isActive: boolean) {
  await getCategoryById(id);

  return prisma.itemCategory.update({
    where: { id },
    data: { isActive },
  });
}
