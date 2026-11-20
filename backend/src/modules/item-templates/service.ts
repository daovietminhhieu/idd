import { Prisma } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

import { validateAttributeValues } from "./validation.js";

import type {
  CreateItemTemplateInput,
  ItemTemplateListQuery,
  TemplateAttributes,
  UpdateItemTemplateInput,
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
      "Item template code already exists",
      409,
      "TEMPLATE_CODE_EXISTS",
    );
  }

  throw error;
}

function parseTemplateAttributes(
  attributes: PrismaTypes.JsonValue | null,
): TemplateAttributes | null {
  if (attributes === null) {
    return null;
  }

  // Dữ liệu được ghi thông qua Zod validation trước khi lưu.
  return attributes as unknown as TemplateAttributes;
}

async function validateExistingItems(
  templateId: string,
  attributes: TemplateAttributes | null,
): Promise<void> {
  const items = await prisma.item.findMany({
    where: { templateId },
    select: {
      id: true,
      code: true,
      attributes: true,
    },
  });

  for (const item of items) {
    const errors = validateAttributeValues(item.attributes, attributes);

    if (errors.length > 0) {
      throw new AppError(
        `Cannot update template because item "${item.code}" would become invalid: ${errors.join("; ")}`,
        409,
        "TEMPLATE_ATTRIBUTES_INCOMPATIBLE",
      );
    }
  }
}

export async function getItemTemplates(query: ItemTemplateListQuery) {
  const { page, limit, search, status, trackingMode, sortBy, sortOrder } =
    query;

  const where: PrismaTypes.ItemTemplateWhereInput = {
    ...(status === "active" ? { isActive: true } : {}),
    ...(status === "inactive" ? { isActive: false } : {}),
    ...(trackingMode ? { trackingMode } : {}),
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

  const orderBy: PrismaTypes.ItemTemplateOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  const skip = (page - 1) * limit;

  const [templates, total] = await prisma.$transaction([
    prisma.itemTemplate.findMany({
      where,
      include: {
        _count: {
          select: {
            items: true,
          },
        },
      },
      orderBy,
      skip,
      take: limit,
    }),

    prisma.itemTemplate.count({ where }),
  ]);

  return {
    items: templates,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getItemTemplateById(id: string) {
  const template = await prisma.itemTemplate.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          items: true,
        },
      },
    },
  });

  if (!template) {
    throw new AppError("Item template not found", 404, "TEMPLATE_NOT_FOUND");
  }

  return template;
}

export async function createItemTemplate(input: CreateItemTemplateInput) {
  try {
    return await prisma.itemTemplate.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        trackingMode: input.trackingMode,
        ...(input.attributes !== undefined
          ? {
              attributes:
                input.attributes === null
                  ? Prisma.DbNull
                  : (input.attributes as PrismaTypes.InputJsonValue),
            }
          : {}),
      },
      include: {
        _count: {
          select: {
            items: true,
          },
        },
      },
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateItemTemplate(
  id: string,
  input: UpdateItemTemplateInput,
) {
  const existingTemplate = await getItemTemplateById(id);

  const nextTrackingMode = input.trackingMode ?? existingTemplate.trackingMode;

  const nextAttributes =
    input.attributes !== undefined
      ? input.attributes
      : parseTemplateAttributes(existingTemplate.attributes);

  if (
    nextTrackingMode !== existingTemplate.trackingMode &&
    existingTemplate._count.items > 0
  ) {
    throw new AppError(
      "Cannot change tracking mode because this template is already assigned to items",
      409,
      "TEMPLATE_TRACKING_MODE_LOCKED",
    );
  }

  if (input.attributes !== undefined) {
    await validateExistingItems(id, nextAttributes ?? null);
  }

  const data: PrismaTypes.ItemTemplateUpdateInput = {
    ...(input.code !== undefined ? { code: input.code } : {}),
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.description !== undefined
      ? { description: input.description }
      : {}),
    ...(input.trackingMode !== undefined
      ? { trackingMode: input.trackingMode }
      : {}),
    ...(input.attributes !== undefined
      ? {
          attributes:
            input.attributes === null
              ? Prisma.DbNull
              : (input.attributes as PrismaTypes.InputJsonValue),
        }
      : {}),
  };

  try {
    return await prisma.itemTemplate.update({
      where: { id },
      data,
      include: {
        _count: {
          select: {
            items: true,
          },
        },
      },
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateItemTemplateStatus(id: string, isActive: boolean) {
  await getItemTemplateById(id);

  return prisma.itemTemplate.update({
    where: { id },
    data: { isActive },
    include: {
      _count: {
        select: {
          items: true,
        },
      },
    },
  });
}
