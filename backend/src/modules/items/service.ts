import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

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

function serializeItem<T extends { attributes?: unknown }>(item: T) {
  const attrs =
    item.attributes && typeof item.attributes === "object" && !Array.isArray(item.attributes)
      ? (item.attributes as Record<string, unknown>)
      : null;

  const pickText = (key: string): string | null => {
    if (!attrs) return null;
    const value = attrs[key];
    if (value === undefined || value === null) return null;
    const text = String(value).trim();
    return text ? text : null;
  };

  const source = pickText("source");
  const sourcePrice = pickText("sourcePrice") ?? pickText("priceText");
  const sourceSold = pickText("sourceSold") ?? pickText("soldText") ?? pickText("sold");
  const sourceRating = pickText("sourceRating") ?? pickText("rating");
  const shopId = pickText("shopId");
  const sourceDiscount = pickText("sourceDiscount") ?? pickText("discount");
  const sourceOriginalPrice = pickText("sourceOriginalPrice") ?? pickText("originalPriceText");
  const sourceRankTop = pickText("sourceRankTop") ?? pickText("rankTop");
  const sourceBadges = pickText("sourceBadges") ?? pickText("badges") ?? pickText("labels");
  const sourceUrl = pickText("sourceUrl") ?? pickText("url");
  const sourceProductId = pickText("sourceProductId") ?? pickText("externalId");
  const optionCountRaw = attrs?.optionCount;
  const optionCount =
    typeof optionCountRaw === "number" && Number.isFinite(optionCountRaw)
      ? optionCountRaw
      : typeof optionCountRaw === "string" && optionCountRaw.trim()
        ? Number(optionCountRaw)
        : undefined;
  let variants: unknown[] | undefined;
  if (Array.isArray(attrs?.variants)) {
    variants = attrs.variants as unknown[];
  } else if (typeof attrs?.variants === "string" && attrs.variants.trim()) {
    try {
      const parsed = JSON.parse(attrs.variants);
      if (Array.isArray(parsed)) variants = parsed;
    } catch {
      // ignore malformed variants JSON
    }
  }
  const parseCount = (value: unknown): number | undefined => {
    if (typeof value !== "string" && typeof value !== "number") return undefined;
    const text = String(value).trim();
    const match = text.match(/(\d[\d.,]*)(\s*k)?/i);
    if (!match) return undefined;
    const digits = match[1].replace(/[,.]/g, "");
    const count = Number(digits) * (match[2] ? 1000 : 1);
    return Number.isFinite(count) ? count : undefined;
  };
  const sumVariantValue = (key: "stockText" | "soldText"): number | undefined => {
    if (!variants?.length) return undefined;
    const counts = variants.map((variant) =>
      variant && typeof variant === "object"
        ? parseCount((variant as Record<string, unknown>)[key])
        : undefined,
    );
    return counts.some((count) => count !== undefined)
      ? counts.reduce<number>((total, count) => total + (count ?? 0), 0)
      : undefined;
  };
  const totalQuantity = sumVariantValue("stockText");
  const explicitSold = parseCount(pickText("soldText"));
  const totalSold = explicitSold ?? sumVariantValue("soldText");

  return {
    ...item,
    ...(source ? { source } : {}),
    ...(sourcePrice ? { sourcePrice } : {}),
    ...(totalSold !== undefined ? { sourceSold: String(totalSold) } : sourceSold ? { sourceSold } : {}),
    ...(totalQuantity !== undefined ? { totalQuantity } : {}),
    ...(totalSold !== undefined ? { totalSold } : {}),
    ...(sourceRating ? { sourceRating } : {}),
    ...(shopId ? { shopId } : {}),
    ...(sourceDiscount ? { sourceDiscount } : {}),
    ...(sourceOriginalPrice ? { sourceOriginalPrice } : {}),
    ...(sourceRankTop ? { sourceRankTop } : {}),
    ...(sourceBadges ? { sourceBadges } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(sourceProductId ? { sourceProductId } : {}),
    ...(optionCount !== undefined && Number.isFinite(optionCount) ? { optionCount } : {}),
    ...(variants ? { variants } : {}),
  };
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
  };

  const orderBy: Prisma.ItemOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  const skip = (page - 1) * limit;

  if (search) {
    const pattern = `%${search}%`;
    const numericSearch = /^[\d.,\sđ₫]+$/i.test(search) && /\d/.test(search);
    const numericValue = search.replace(/\D/g, "");
    const searchConditions: Prisma.Sql[] = [];

    if (status === "active") searchConditions.push(Prisma.sql`"isActive" = true`);
    if (status === "inactive") searchConditions.push(Prisma.sql`"isActive" = false`);
    if (trackingMode) {
      searchConditions.push(Prisma.sql`"trackingMode"::text = ${trackingMode}`);
    }
    if (categoryId) {
      searchConditions.push(Prisma.sql`"categoryId"::text = ${categoryId}`);
    }
    searchConditions.push(
      Prisma.sql`(
        "id"::text ILIKE ${pattern}
        OR "code" ILIKE ${pattern}
        OR "name" ILIKE ${pattern}
        OR COALESCE("attributes"::text, '') ILIKE ${pattern}
        ${numericSearch
          ? Prisma.sql`OR regexp_replace(COALESCE("attributes"::text, ''), '[^0-9]', '', 'g') LIKE ${`%${numericValue}%`}`
          : Prisma.empty}
      )`,
    );
    const searchWhere = Prisma.join(searchConditions, " AND ");
    const priority = numericSearch
      ? Prisma.sql`CASE
          WHEN ("attributes"->>'externalId' = ${numericValue} OR "attributes"->>'sourceProductId' = ${numericValue}) THEN 0
          WHEN "attributes"->>'shopId' = ${numericValue} THEN 1
          WHEN "id"::text = ${search} THEN 2
          WHEN "code" ILIKE ${pattern} THEN 3
          WHEN "name" ILIKE ${pattern} THEN 4
          ELSE 5
        END`
      : Prisma.sql`CASE
          WHEN "name" ILIKE ${pattern} THEN 0
          WHEN "code" ILIKE ${pattern} THEN 1
          WHEN "id"::text ILIKE ${pattern} THEN 2
          ELSE 3
        END`;
    const sortColumns: Record<ItemListQuery["sortBy"], Prisma.Sql> = {
      name: Prisma.sql`"name"`,
      code: Prisma.sql`"code"`,
      createdAt: Prisma.sql`"createdAt"`,
      updatedAt: Prisma.sql`"updatedAt"`,
    };
    const sortDirection = sortOrder === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const countResult = await prisma.$queryRaw<Array<{ total: bigint }>>(
      Prisma.sql`SELECT COUNT(*) AS total FROM "items" WHERE ${searchWhere}`,
    );
    const matchingItems = await prisma.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`
        SELECT "id"::text AS "id"
        FROM "items"
        WHERE ${searchWhere}
        ORDER BY ${priority}, ${sortColumns[sortBy]} ${sortDirection}
        LIMIT ${limit} OFFSET ${skip}
      `,
    );
    const matchingIds = matchingItems.map((item) => item.id);
    const fetchedItems =
      matchingIds.length > 0
        ? await prisma.item.findMany({
            where: { ...where, id: { in: matchingIds } },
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
          })
        : [];
    const itemsById = new Map(fetchedItems.map((item) => [item.id, item]));
    const total = Number(countResult[0]?.total ?? 0n);

    return {
      items: matchingIds
        .map((id) => itemsById.get(id))
        .filter((item): item is NonNullable<typeof item> => item !== undefined)
        .map(serializeItem),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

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
    items: items.map(serializeItem),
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

  return serializeItem(item);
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
    const attributesRecord =
      input.attributes && typeof input.attributes === "object" && !Array.isArray(input.attributes)
        ? input.attributes
        : null;
    const externalId = attributesRecord?.externalId;
    const generatedCode =
      typeof externalId === "string" && /^\d{3,}$/.test(externalId)
        ? buildItemCode(externalId, 0)
        : `SP_${randomUUID().replaceAll("-", "").toUpperCase()}`;
    const created = await prisma.item.create({
      data: {
        code: input.code ?? generatedCode,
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
    return serializeItem(created);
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

  let nextTemplateId =
    input.templateId !== undefined ? input.templateId : existingItem.templateId;

  await validateCategory(nextCategoryId);

  if (nextTemplateId) {
    const assignedTemplate = await prisma.itemTemplate.findUnique({
      where: { id: nextTemplateId },
      select: { id: true, code: true },
    });
    if (assignedTemplate?.code === SHOPEE_TEMPLATE_CODE) {
      const shopeeTemplate = await ensureShopeeImportTemplate();
      nextTemplateId = shopeeTemplate.id;
    }
  }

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
    const updated = await prisma.item.update({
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
    return serializeItem(updated);
  } catch (error) {
    handleDatabaseError(error);
  }
}

/**
 * Bật hoặc tắt trạng thái vật phẩm.
 */
export async function updateItemStatus(id: string, isActive: boolean) {
  await getItemById(id);

  const updated = await prisma.item.update({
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

  return serializeItem(updated);
}

export async function deleteItem(id: string) {
  await getItemById(id);

  if (await hasInventoryHistory(id)) {
    throw new AppError(
      "Cannot delete this item because it has inventory or document history",
      409,
      "ITEM_HAS_HISTORY",
    );
  }

  try {
    return await prisma.item.delete({
      where: { id },
      select: { id: true, code: true, name: true },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2003"
    ) {
      throw new AppError(
        "Cannot delete this item because it is referenced by other records",
        409,
        "ITEM_DELETE_RESTRICTED",
      );
    }
    throw error;
  }
}

const SHOPEE_TEMPLATE_CODE = "IMPORT_SHOPEE";
const SHOPEE_TEMPLATE_NAME = "Vật phẩm nhập từ Shopee";

type ShopeeImportVariant = {
  option?: string;
  disabled?: boolean;
  price?: string;
  discount?: string;
  stockText?: string;
  soldText?: string;
  [key: string]: unknown;
};

type ShopeeImportProduct = {
  externalId?: string;
  shopId?: string;
  name: string;
  price?: string | number;
  priceText?: string;
  originalPriceText?: string;
  discount?: string;
  currency?: string;
  url?: string;
  imageUrl?: string;
  description?: string;
  sku?: string;
  sold?: string | number;
  soldText?: string;
  rating?: string | number;
  rankTop?: string;
  badges?: string[];
  labels?: string[];
  category?: string;
  shopLocation?: string;
  source?: string;
  isActive?: boolean;
  optionCount?: number;
  variants?: ShopeeImportVariant[];
  extractedAt?: string;
  [key: string]: unknown;
};

type ImportShopeeItemsInput = {
  source?: "shopee";
  shop?: {
    username?: string;
    name?: string;
    url?: string;
    [key: string]: unknown;
  };
  products: ShopeeImportProduct[];
  syncedAt?: string;
};

function normalizeText(value: unknown, maxLength: number): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = String(value).trim();
  if (!text) return undefined;
  return text.slice(0, maxLength);
}

function getShopeeVariantRecords(value: unknown): Record<string, unknown>[] {
  let variants = value;
  if (typeof variants === "string") {
    try {
      variants = JSON.parse(variants);
    } catch {
      return [];
    }
  }
  return Array.isArray(variants)
    ? variants.filter(
        (variant): variant is Record<string, unknown> =>
          typeof variant === "object" && variant !== null && !Array.isArray(variant),
      )
    : [];
}

function preserveShopeeUnitCosts(
  attributes: Record<string, unknown>,
  existingAttributes: unknown,
): void {
  if (
    typeof existingAttributes !== "object" ||
    existingAttributes === null ||
    Array.isArray(existingAttributes)
  ) {
    return;
  }

  const existing = existingAttributes as Record<string, unknown>;
  if (
    typeof existing.unitCostText === "string" &&
    existing.unitCostText.trim() &&
    (typeof attributes.unitCostText !== "string" || !attributes.unitCostText.trim())
  ) {
    attributes.unitCostText = existing.unitCostText;
  }

  const existingVariants = getShopeeVariantRecords(existing.variants);
  const costByOption = new Map<string, string[]>();
  for (const variant of existingVariants) {
    if (typeof variant.unitCostText !== "string" || !variant.unitCostText.trim()) continue;
    const option = typeof variant.option === "string" ? variant.option.trim().toLocaleLowerCase() : "";
    if (!option) continue;
    const costs = costByOption.get(option) ?? [];
    costs.push(variant.unitCostText);
    costByOption.set(option, costs);
  }

  const incomingVariants = getShopeeVariantRecords(attributes.variants);
  if (incomingVariants.length === 0) return;

  const mergedVariants = incomingVariants.map((variant) => {
    if (typeof variant.unitCostText === "string" && variant.unitCostText.trim()) return variant;
    const option = typeof variant.option === "string" ? variant.option.trim().toLocaleLowerCase() : "";
    const costs = costByOption.get(option);
    if (!option || !costs?.length) return variant;
    return { ...variant, unitCostText: costs.shift() };
  });
  attributes.variants = JSON.stringify(mergedVariants);
}

function preserveShopeeStatQuantities(
  attributes: Record<string, unknown>,
  existingAttributes: unknown,
): void {
  if (
    typeof existingAttributes !== "object" ||
    existingAttributes === null ||
    Array.isArray(existingAttributes)
  ) {
    return;
  }

  const existing = existingAttributes as Record<string, unknown>;
  for (const key of ["statTotalQuantity", "statSoldQuantity", "statRemainingQuantity"]) {
    const value = existing[key];
    if (typeof value === "string" && value.trim()) {
      attributes[key] = value;
    }
  }
}

function extractShopeeProductId(product: ShopeeImportProduct): string | undefined {
  const explicit = normalizeText(product.externalId ?? product.sku, 100);
  if (explicit && /^\d{3,}$/.test(explicit)) {
    return explicit;
  }

  const url = normalizeText(product.url, 2000);
  if (!url) {
    return explicit;
  }

  const patterns = [
    /-i\.(\d+)\.(\d+)/i,
    /[?&]itemid=(\d+)/i,
    /\/product\/\d+\/(\d+)/i,
    /\/(\d+)(?:[/?#]|$)/,
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (!match) continue;
    const id = match[2] ?? match[1];
    if (id) return id;
  }

  return explicit;
}

function buildItemCode(externalId: string | undefined, index: number): string {
  let base = externalId ? externalId.replace(/[^A-Za-z0-9_-]/g, "").toUpperCase() : "";
  if (!base) {
    base = String(index + 1);
  }

  let code = `SP_${base}`;
  if (!/^[A-Z0-9]/.test(code)) {
    code = `SP_${code}`;
  }

  code = code.replace(/[^A-Z0-9_-]/g, "_");
  if (code.length > 50) {
    code = `SP_${base.slice(-47)}`;
    code = code.replace(/[^A-Z0-9_-]/g, "_");
  }

  return code.slice(0, 50);
}

function formatPriceText(product: ShopeeImportProduct): string | undefined {
  const priceText = normalizeText(product.priceText, 100);
  if (priceText) return priceText;

  if (product.price === undefined || product.price === null || product.price === "") {
    return undefined;
  }

  const currency = normalizeText(product.currency, 20) ?? "VND";
  return `${String(product.price)} ${currency}`.trim().slice(0, 100);
}

async function ensureShopeeImportTemplate() {
  // Giữ đúng thứ tự thuộc tính gốc của mỗi item trong products (externalId..imageUrl),
  // sau đó bổ sung các trường nguồn/thời gian đồng bộ.
  const attributes = {
    fields: [
      { key: "externalId", label: "Mã sản phẩm (Shopee)", type: "TEXT", required: false },
      { key: "shopId", label: "Mã shop (Shopee)", type: "TEXT", required: false },
      { key: "name", label: "Tên sản phẩm", type: "TEXT", required: false },
      { key: "priceText", label: "Giá", type: "TEXT", required: false },
      { key: "originalPriceText", label: "Giá gốc", type: "TEXT", required: false },
      { key: "discount", label: "Giảm giá", type: "TEXT", required: false },
      { key: "soldText", label: "Đã bán", type: "TEXT", required: false },
      { key: "rating", label: "Đánh giá", type: "TEXT", required: false },
      { key: "unitCostText", label: "Giá vốn mặc định", type: "TEXT", required: false },
      { key: "statTotalQuantity", label: "Đối soát: tổng số lượng", type: "TEXT", required: false },
      { key: "statSoldQuantity", label: "Đối soát: đã bán", type: "TEXT", required: false },
      { key: "statRemainingQuantity", label: "Đối soát: còn trong kho", type: "TEXT", required: false },
      { key: "badges", label: "Nhãn", type: "TEXT", required: false },
      { key: "labels", label: "Nhãn gốc", type: "TEXT", required: false },
      { key: "rankTop", label: "TOP", type: "TEXT", required: false },
      { key: "url", label: "Link sản phẩm", type: "TEXT", required: false },
      { key: "imageUrl", label: "Ảnh sản phẩm", type: "TEXT", required: false },
      { key: "source", label: "Nguồn dữ liệu", type: "TEXT", required: true },
      { key: "isActive", label: "Đang hoạt động (nguồn)", type: "BOOLEAN", required: false },
      { key: "optionCount", label: "Số biến thể", type: "NUMBER", required: false },
      { key: "variants", label: "Biến thể (JSON)", type: "TEXT", required: false },
      { key: "extractedAt", label: "Thời điểm trích xuất", type: "TEXT", required: false },
      { key: "sourceShop", label: "Shop nguồn", type: "TEXT", required: false },
      { key: "shopUrl", label: "Link shop", type: "TEXT", required: false },
      { key: "syncedAt", label: "Thời điểm đồng bộ", type: "TEXT", required: false },
    ],
  };

  const description =
    "Mẫu dùng cho vật phẩm được đồng bộ/tải từ Shopee. Thuộc tính lưu thông tin nguồn (giá, đã bán, đánh giá, TOP, nhãn...) để phân biệt với dữ liệu từ nguồn khác.";

  const existing = await prisma.itemTemplate.findUnique({
    where: { code: SHOPEE_TEMPLATE_CODE },
  });

  if (existing) {
    return prisma.itemTemplate.update({
      where: { id: existing.id },
      data: {
        name: SHOPEE_TEMPLATE_NAME,
        description,
        trackingMode: "BULK",
        attributes: attributes as Prisma.InputJsonValue,
        isActive: true,
      },
    });
  }

  try {
    return await prisma.itemTemplate.create({
      data: {
        code: SHOPEE_TEMPLATE_CODE,
        name: SHOPEE_TEMPLATE_NAME,
        description,
        trackingMode: "BULK",
        attributes: attributes as Prisma.InputJsonValue,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const createdByOther = await prisma.itemTemplate.findUnique({
        where: { code: SHOPEE_TEMPLATE_CODE },
      });
      if (createdByOther) {
        return prisma.itemTemplate.update({
          where: { id: createdByOther.id },
          data: {
            name: SHOPEE_TEMPLATE_NAME,
            description,
            trackingMode: "BULK",
            attributes: attributes as Prisma.InputJsonValue,
            isActive: true,
          },
        });
      }
    }
    throw error;
  }
}

function buildShopeeDescription(
  product: ShopeeImportProduct,
  shopName: string | undefined,
  priceText: string | undefined,
  extra?: {
    soldText?: string;
    rating?: string;
    discount?: string;
    originalPriceText?: string;
    rankTop?: string;
    badges?: string;
  },
): string | null {
  const parts: string[] = [];
  const sourceDesc = normalizeText(product.description, 3000);
  if (sourceDesc) parts.push(sourceDesc);

  const meta: string[] = [];
  meta.push(`Nguồn: Shopee${shopName ? ` (${shopName})` : ""}`);
  if (priceText) meta.push(`Giá: ${priceText}`);
  if (extra?.originalPriceText) meta.push(`Giá gốc: ${extra.originalPriceText}`);
  if (extra?.discount) meta.push(`Giảm: ${extra.discount}`);
  if (extra?.soldText) meta.push(`Đã bán: ${extra.soldText}`);
  if (extra?.rating) meta.push(`Đánh giá: ${extra.rating}`);
  if (extra?.rankTop) meta.push(`Xếp hạng: ${extra.rankTop}`);
  if (extra?.badges) meta.push(`Nhãn: ${extra.badges}`);
  if (product.url) meta.push(`Link: ${String(product.url).trim()}`);

  const metaText = meta.join(" | ");
  const combined = parts.length > 0 ? `${parts.join("\n\n")}\n\n[${metaText}]` : `[${metaText}]`;
  return combined.slice(0, 5000);
}

export async function importItemsFromShopee(input: ImportShopeeItemsInput) {
  const template = await ensureShopeeImportTemplate();
  const shopName =
    normalizeText(input.shop?.name, 150) ??
    normalizeText(input.shop?.username, 150);
  const shopUrl = normalizeText(input.shop?.url, 500);
  const syncedAt =
    normalizeText(input.syncedAt, 50) ?? new Date().toISOString().slice(0, 19);

  const results: Array<{
    index: number;
    status: "created" | "updated" | "error";
    code?: string;
    itemId?: string;
    name: string;
    message?: string;
  }> = [];

  const total = input.products.length;
  // Gán createdAt giảm dần theo index để khi danh sách sắp xếp createdAt desc,
  // thứ tự hiển thị khớp đúng thứ tự products trong file nguồn.
  const baseCreatedAtMs = Date.now() + total * 1000;

  for (const [index, product] of input.products.entries()) {
    const name = normalizeText(product.name, 200);
    if (!name) {
      results.push({
        index,
        status: "error",
        name: String(product.name ?? ""),
        message: "Thiếu tên sản phẩm",
      });
      continue;
    }

    const externalId = extractShopeeProductId(product);
    const code = buildItemCode(externalId, index);
    const priceText = formatPriceText(product);
    const originalPriceText = normalizeText(product.originalPriceText, 100);
    const discount = normalizeText(product.discount, 50);
    const soldText =
      normalizeText(product.soldText, 100) ?? normalizeText(product.sold, 100);
    const rating = normalizeText(product.rating, 20);
    const rankTop = normalizeText(product.rankTop, 50);
    const labelsList = Array.isArray(product.labels)
      ? product.labels.map((l) => String(l ?? "").trim()).filter(Boolean)
      : [];
    const badgesList = Array.isArray(product.badges)
      ? product.badges.map((b) => String(b ?? "").trim()).filter(Boolean)
      : [];
    const badgesText = normalizeText(
      (badgesList.length > 0 ? badgesList : labelsList).join(", "),
      200,
    );

    const variants = Array.isArray(product.variants)
      ? product.variants
          .filter((v) => v && typeof v === "object")
          .map((v) => {
            const variant = v as Record<string, unknown>;
            return {
              option: normalizeText(variant.option, 300) ?? "",
              disabled: variant.disabled === true,
              price: normalizeText(variant.price, 200) ?? "",
              discount: normalizeText(variant.discount, 50) ?? "",
              stockText: normalizeText(variant.stockText, 200) ?? "",
              soldText: normalizeText(variant.soldText, 200) ?? "",
            };
          })
      : [];
    const optionCount =
      typeof product.optionCount === "number" && Number.isFinite(product.optionCount)
        ? Math.max(0, Math.trunc(product.optionCount))
        : variants.length;

    const description = buildShopeeDescription(product, shopName, priceText, {
      soldText,
      rating,
      discount,
      originalPriceText,
      rankTop,
      badges: badgesText,
    });

    // Giữ nguyên thứ tự attribute của từng item trong products (theo key gốc),
    // sau đó bổ sung trường nguồn/thời gian đồng bộ.
    const attributes: Record<string, unknown> = {};
    const productRecord = product as Record<string, unknown>;
    for (const key of Object.keys(productRecord)) {
      const value = productRecord[key];
      if (key === "variants") {
        attributes[key] = JSON.stringify(variants);
        continue;
      }
      if (key === "labels" || key === "badges") {
        const list = Array.isArray(value)
          ? value.map((entry) => String(entry ?? "").trim()).filter(Boolean)
          : [];
        attributes[key] = list.length > 0 ? list.join(", ") : normalizeText(value, 500) ?? "";
        continue;
      }
      if (typeof value === "boolean") {
        attributes[key] = value;
        continue;
      }
      if (typeof value === "number") {
        attributes[key] = Number.isFinite(value) ? value : String(value);
        continue;
      }
      if (Array.isArray(value)) {
        attributes[key] = normalizeText(
          value.map((entry) => String(entry ?? "").trim()).filter(Boolean).join(", "),
          500,
        ) ?? "";
      } else if (typeof value === "object" && value !== null) {
        try {
          attributes[key] = JSON.parse(JSON.stringify(value));
        } catch {
          attributes[key] = normalizeText(String(value), 2000) ?? "";
        }
      } else {
        attributes[key] = normalizeText(value, 2000) ?? "";
      }
    }
    attributes.source = "shopee";
    if (shopName) attributes.sourceShop = shopName.slice(0, 500);
    if (shopUrl) attributes.shopUrl = shopUrl.slice(0, 500);
    attributes.syncedAt = syncedAt;
    if (badgesText) attributes.badges = badgesText;
    if (optionCount > 0) attributes.optionCount = optionCount;
    if (variants.length > 0) attributes.variants = JSON.stringify(variants);
    if (product.isActive !== undefined) attributes.isActive = product.isActive;

    const createdAt = new Date(baseCreatedAtMs - index * 1000);

    try {
      const existing = await prisma.item.findUnique({
        where: { code },
        select: { id: true, attributes: true },
      });

      if (existing) {
        preserveShopeeUnitCosts(attributes, existing.attributes);
        preserveShopeeStatQuantities(attributes, existing.attributes);
        const updated = await updateItem(existing.id, {
          name,
          description,
          templateId: template.id,
          trackingMode: "BULK",
          attributes,
          unit: "PCS",
        });
        await prisma.item.update({
          where: { id: updated.id },
          data: {
            createdAt,
            ...(product.isActive !== undefined ? { isActive: product.isActive } : {}),
          },
        });
        results.push({
          index,
          status: "updated",
          code,
          itemId: updated.id,
          name,
        });
      } else {
        const created = await createItem({
          code,
          name,
          description,
          categoryId: null,
          templateId: template.id,
          trackingMode: "BULK",
          attributes,
          unit: "PCS",
          minStock: "0",
        });
        await prisma.item.update({
          where: { id: created.id },
          data: {
            createdAt,
            ...(product.isActive !== undefined ? { isActive: product.isActive } : {}),
          },
        });
        results.push({
          index,
          status: "created",
          code,
          itemId: created.id,
          name,
        });
      }
    } catch (error) {
      const message =
        error instanceof AppError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Không thể nhập vật phẩm";
      results.push({
        index,
        status: "error",
        code,
        name,
        message,
      });
    }
  }

  const summary = {
    total: input.products.length,
    created: results.filter((result) => result.status === "created").length,
    updated: results.filter((result) => result.status === "updated").length,
    failed: results.filter((result) => result.status === "error").length,
  };

  return {
    source: "shopee",
    template: {
      id: template.id,
      code: template.code,
      name: template.name,
    },
    shop: {
      name: shopName ?? null,
      url: shopUrl ?? null,
    },
    syncedAt,
    summary,
    results,
  };
}
