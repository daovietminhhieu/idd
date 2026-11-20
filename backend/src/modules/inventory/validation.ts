import { z } from "zod";

const uuidSchema = z.string().uuid("Invalid UUID");

const trackingModeSchema = z.enum(["BULK", "SERIALIZED"]);

const transactionTypeSchema = z.enum([
  "RECEIPT",
  "ISSUE",
  "RESERVATION",
  "RELEASE_RESERVATION",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "QUARANTINE",
  "RELEASE_QUARANTINE",
]);

const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const inventoryBalanceListQuerySchema = z
  .object({
    ...paginationSchema,
    search: z.string().trim().max(200).optional(),
    warehouseId: uuidSchema.optional(),
    trackingMode: trackingModeSchema.optional(),
    categoryId: uuidSchema.optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const inventoryItemParamsSchema = z
  .object({
    itemId: uuidSchema,
  })
  .strict();

export const inventoryTransactionListQuerySchema = z
  .object({
    ...paginationSchema,
    itemId: uuidSchema.optional(),
    warehouseId: uuidSchema.optional(),
    type: transactionTypeSchema.optional(),
    referenceCode: z.string().trim().max(100).optional(),
    dateFrom: z.coerce.date().optional(),
    dateTo: z.coerce.date().optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict()
  .refine(
    (value) =>
      !value.dateFrom || !value.dateTo || value.dateFrom <= value.dateTo,
    {
      message: "dateFrom must be earlier than or equal to dateTo",
      path: ["dateFrom"],
    },
  );

export const inventoryTransactionParamsSchema = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const serialAssetListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(200).optional(),
    itemId: uuidSchema.optional(),
    status: z
      .enum([
        "PENDING_INSPECTION",
        "AVAILABLE",
        "RESERVED",
        "ISSUED",
        "QUARANTINED",
        "DISPOSED",
      ])
      .optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const serialAssetParamsSchema = z
  .object({
    id: uuidSchema,
  })
  .strict();

export type SerialAssetListQuery = z.infer<typeof serialAssetListQuerySchema>;

export type InventoryBalanceListQuery = z.infer<
  typeof inventoryBalanceListQuerySchema
>;

export type InventoryTransactionListQuery = z.infer<
  typeof inventoryTransactionListQuerySchema
>;

/**
 * Bộ lọc báo cáo nhập - xuất - tồn.
 */
export const stockMovementReportQuerySchema = z
  .object({
    dateFrom: z.coerce.date(),
    dateTo: z.coerce.date(),
    warehouseId: uuidSchema.optional(),
    itemId: uuidSchema.optional(),
    trackingMode: trackingModeSchema.optional(),
    categoryId: uuidSchema.optional(),
  })
  .strict()
  .refine((value) => value.dateFrom <= value.dateTo, {
    message: "dateFrom must be earlier than or equal to dateTo",
    path: ["dateFrom"],
  });

/**
 * Bộ lọc báo cáo tồn kho dưới định mức.
 */
export const lowStockReportQuerySchema = z
  .object({
    ...paginationSchema,
    search: z.string().trim().max(200).optional(),
    warehouseId: uuidSchema.optional(),
    trackingMode: trackingModeSchema.optional(),
    categoryId: uuidSchema.optional(),
  })
  .strict();

export const serialStatusReportQuerySchema = z
  .object({
    itemId: uuidSchema.optional(),
    categoryId: uuidSchema.optional(),
    trackingMode: trackingModeSchema.optional(),
  })
  .strict();

export type StockMovementReportQuery = z.infer<
  typeof stockMovementReportQuerySchema
>;

export type LowStockReportQuery = z.infer<typeof lowStockReportQuerySchema>;

export type SerialStatusReportQuery = z.infer<
  typeof serialStatusReportQuerySchema
>;
export const dashboardActivityQuerySchema = z
  .object({
    days: z.coerce.number().int().min(7).max(90).default(30),
  })
  .strict();

export type DashboardActivityQuery = z.infer<
  typeof dashboardActivityQuerySchema
>;
