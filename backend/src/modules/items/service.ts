import { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

import {
  templateAttributesSchema,
  validateAttributeValues,
} from "../item-templates/validation.js";

import type { TemplateAttributes } from "../item-templates/validation.js";

import type {
  CreateItemInput,
  ItemListQuery,
  UpdateItemInput,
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
    throw new AppError("Item code already exists", 409, "ITEM_CODE_EXISTS");
  }

  throw error;
}

/**
 * Kiểm tra danh mục có tồn tại và đang hoạt động.
 */
async function validateCategory(
  categoryId: string | null | undefined,
): Promise<void> {
  if (!categoryId) return;

  const category = await prisma.itemCategory.findUnique({
    where: { id: categoryId },
    select: {
      id: true,
      isActive: true,
    },
  });

  if (!category) {
    throw new AppError("Category not found", 404, "CATEGORY_NOT_FOUND");
  }

  if (!category.isActive) {
    throw new AppError(
      "Cannot assign an inactive category",
      400,
      "CATEGORY_INACTIVE",
    );
  }
}

/**
 * Kiểm tra Template và lấy định nghĩa các thuộc tính.
 */
async function validateTemplate(
  templateId: string | null | undefined,
  trackingMode: "BULK" | "SERIALIZED",
): Promise<TemplateAttributes | null> {
  if (!templateId) return null;

  const template = await prisma.itemTemplate.findUnique({
    where: { id: templateId },
    select: {
      id: true,
      isActive: true,
      trackingMode: true,
      attributes: true,
    },
  });

  if (!template) {
    throw new AppError("Item template not found", 404, "TEMPLATE_NOT_FOUND");
  }

  if (!template.isActive) {
    throw new AppError(
      "Cannot assign an inactive template",
      400,
      "TEMPLATE_INACTIVE",
    );
  }

  if (template.trackingMode !== trackingMode) {
    throw new AppError(
      "Item tracking mode must match template tracking mode",
      400,
      "TRACKING_MODE_MISMATCH",
    );
  }

  if (template.attributes === null) {
    return null;
  }

  const parsed = templateAttributesSchema.safeParse(template.attributes);

  if (!parsed.success) {
    throw new AppError(
      "Item template contains an invalid attribute definition",
      500,
      "TEMPLATE_SCHEMA_INVALID",
    );
  }

  return parsed.data;
}

/**
 * Kiểm tra và chuẩn hóa giá trị attributes trước khi lưu.
 *
 * Không có Template:
 * - Chỉ chấp nhận null hoặc undefined.
 *
 * Có Template:
 * - Kiểm tra trường bắt buộc.
 * - Kiểm tra kiểu dữ liệu.
 * - Kiểm tra min/max.
 * - Kiểm tra SELECT options.
 * - Không chấp nhận thuộc tính không được định nghĩa.
 */
async function validateItemAttributes(
  templateId: string | null | undefined,
  trackingMode: "BULK" | "SERIALIZED",
  values: unknown,
): Promise<Prisma.InputJsonValue | typeof Prisma.DbNull> {
  if (!templateId) {
    if (values !== null && values !== undefined) {
      throw new AppError(
        "Cannot set attributes without an item template",
        400,
        "ITEM_ATTRIBUTES_WITHOUT_TEMPLATE",
      );
    }

    return Prisma.DbNull;
  }

  const definitions = await validateTemplate(templateId, trackingMode);

  const errors = validateAttributeValues(values, definitions);

  if (errors.length > 0) {
    throw new AppError(errors.join("; "), 400, "ITEM_ATTRIBUTES_INVALID");
  }

  if (values === null || values === undefined) {
    return Prisma.DbNull;
  }

  return values as Prisma.InputJsonValue;
}

/**
 * Kiểm tra vật phẩm đã phát sinh dữ liệu nghiệp vụ chưa.
 *
 * Không cho phép đổi BULK <-> SERIALIZED khi đã có
 * dữ liệu nhập kho, xuất kho, serial hoặc tồn kho.
 */
async function hasInventoryHistory(itemId: string): Promise<boolean> {
  const [
    receiptLineCount,
    issueLineCount,
    serialAssetCount,
    inventoryBalanceCount,
    inventoryTransactionCount,
  ] = await Promise.all([
    prisma.receiptLine.count({
      where: { itemId },
    }),
    prisma.issueLine.count({
      where: { itemId },
    }),
    prisma.serialAsset.count({
      where: { itemId },
    }),
    prisma.inventoryBalance.count({
      where: { itemId },
    }),
    prisma.inventoryTransaction.count({
      where: { itemId },
    }),
  ]);

  return (
    receiptLineCount > 0 ||
    issueLineCount > 0 ||
    serialAssetCount > 0 ||
    inventoryBalanceCount > 0 ||
    inventoryTransactionCount > 0
  );
}

/**
 * Lấy danh sách vật phẩm.
 */
export async function getItems(query: ItemListQuery) {
  const {
    page,
    limit,
    search,
    status,
    trackingMode,
    categoryId,
    sortBy,
    sortOrder,
  } = query;

  const where: Prisma.ItemWhereInput = {
    ...(status === "active" ? { isActive: true } : {}),
    ...(status === "inactive" ? { isActive: false } : {}),
    ...(trackingMode ? { trackingMode } : {}),
    ...(categoryId ? { categoryId } : {}),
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

  const orderBy: Prisma.ItemOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  const skip = (page - 1) * limit;

  const [items, total] = await prisma.$transaction([
    prisma.item.findMany({
      where,
      include: {
        category: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        template: {
          select: {
            id: true,
            code: true,
            name: true,
            trackingMode: true,
            attributes: true,
          },
        },
      },
      orderBy,
      skip,
      take: limit,
    }),

    prisma.item.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Lấy chi tiết vật phẩm.
 */
export async function getItemById(id: string) {
  const item = await prisma.item.findUnique({
    where: { id },
    include: {
      category: {
        select: {
          id: true,
          code: true,
          name: true,
          isActive: true,
        },
      },
      template: {
        select: {
          id: true,
          code: true,
          name: true,
          trackingMode: true,
          isActive: true,
          attributes: true,
        },
      },
    },
  });

  if (!item) {
    throw new AppError("Item not found", 404, "ITEM_NOT_FOUND");
  }

  return item;
}

/**
 * Tạo vật phẩm mới.
 */
export async function createItem(input: CreateItemInput) {
  await validateCategory(input.categoryId);

  const attributes = await validateItemAttributes(
    input.templateId,
    input.trackingMode,
    input.attributes,
  );

  try {
    return await prisma.item.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        categoryId: input.categoryId ?? null,
        templateId: input.templateId ?? null,
        trackingMode: input.trackingMode,
        attributes,
        unit: input.unit ?? "PCS",
        minStock: input.minStock ?? "0",
      },
      include: {
        category: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        template: {
          select: {
            id: true,
            code: true,
            name: true,
            trackingMode: true,
            attributes: true,
          },
        },
      },
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

/**
 * Cập nhật vật phẩm.
 */
export async function updateItem(id: string, input: UpdateItemInput) {
  const existingItem = await getItemById(id);

  const nextTrackingMode = input.trackingMode ?? existingItem.trackingMode;

  const nextCategoryId =
    input.categoryId !== undefined ? input.categoryId : existingItem.categoryId;

  const nextTemplateId =
    input.templateId !== undefined ? input.templateId : existingItem.templateId;

  await validateCategory(nextCategoryId);

  if (
    input.trackingMode !== undefined &&
    input.trackingMode !== existingItem.trackingMode
  ) {
    const hasHistory = await hasInventoryHistory(id);

    if (hasHistory) {
      throw new AppError(
        "Cannot change tracking mode because this item already has inventory history",
        409,
        "ITEM_TRACKING_MODE_LOCKED",
      );
    }
  }

  const templateChanged = nextTemplateId !== existingItem.templateId;

  /**
   * Nếu người dùng gửi attributes:
   *   Sử dụng giá trị mới.
   *
   * Nếu không gửi attributes nhưng đổi Template:
   *   Xóa attributes cũ.
   *
   * Nếu không đổi Template và không gửi attributes:
   *   Giữ nguyên giá trị hiện tại.
   */
  const nextAttributes =
    input.attributes !== undefined
      ? input.attributes
      : templateChanged
        ? null
        : existingItem.attributes;

  const attributes = await validateItemAttributes(
    nextTemplateId,
    nextTrackingMode,
    nextAttributes,
  );

  const data: Prisma.ItemUpdateInput = {
    ...(input.code !== undefined ? { code: input.code } : {}),

    ...(input.name !== undefined ? { name: input.name } : {}),

    ...(input.description !== undefined
      ? { description: input.description }
      : {}),

    ...(input.categoryId !== undefined
      ? {
          category:
            input.categoryId === null
              ? { disconnect: true }
              : { connect: { id: input.categoryId } },
        }
      : {}),

    ...(input.templateId !== undefined
      ? {
          template:
            input.templateId === null
              ? { disconnect: true }
              : { connect: { id: input.templateId } },
        }
      : {}),

    ...(input.trackingMode !== undefined
      ? { trackingMode: input.trackingMode }
      : {}),

    attributes,

    ...(input.unit !== undefined ? { unit: input.unit } : {}),

    ...(input.minStock !== undefined ? { minStock: input.minStock } : {}),
  };

  try {
    return await prisma.item.update({
      where: { id },
      data,
      include: {
        category: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        template: {
          select: {
            id: true,
            code: true,
            name: true,
            trackingMode: true,
            attributes: true,
          },
        },
      },
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

/**
 * Bật hoặc tắt trạng thái vật phẩm.
 */
export async function updateItemStatus(id: string, isActive: boolean) {
  await getItemById(id);

  return prisma.item.update({
    where: { id },
    data: { isActive },
    include: {
      category: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  });
}
