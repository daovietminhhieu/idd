import { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  InventoryBalanceListQuery,
  InventoryTransactionListQuery,
  SerialAssetListQuery,
  StockMovementReportQuery,
  LowStockReportQuery,
  SerialStatusReportQuery,
} from "./validation.js";

const balanceInclude = {
  item: {
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      trackingMode: true,
      minStock: true,
      isActive: true,
      category: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  },
  warehouse: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
} satisfies Prisma.InventoryBalanceInclude;

const transactionInclude = {
  item: {
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      trackingMode: true,
    },
  },
  warehouse: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
  receiptLine: {
    select: {
      id: true,
    },
  },
  issueLine: {
    select: {
      id: true,
    },
  },
  serialAsset: {
    select: {
      id: true,
    },
  },
} satisfies Prisma.InventoryTransactionInclude;

function getPagination(page: number, limit: number, total: number) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

function serializeBalance<
  T extends {
    onHandQty: Prisma.Decimal;
    reservedQty: Prisma.Decimal;
    item: { minStock: Prisma.Decimal };
  },
>(balance: T) {
  const availableQty = balance.onHandQty.sub(balance.reservedQty);

  return {
    ...balance,
    onHandQty: balance.onHandQty.toString(),
    reservedQty: balance.reservedQty.toString(),
    availableQty: availableQty.toString(),
    item: {
      ...balance.item,
      minStock: balance.item.minStock.toString(),
    },
    isBelowMinStock: availableQty.lt(balance.item.minStock),
  };
}

/**
 * Danh sách số dư tồn kho.
 * GET /api/v1/inventory/balances
 */
export async function getInventoryBalances(query: InventoryBalanceListQuery) {
  const {
    page,
    limit,
    search,
    warehouseId,
    trackingMode,
    categoryId,
    sortOrder,
  } = query;

  const itemWhere: Prisma.ItemWhereInput = {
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

  const hasItemFilter =
    Boolean(trackingMode) || Boolean(categoryId) || Boolean(search);

  const where: Prisma.InventoryBalanceWhereInput = {
    ...(warehouseId ? { warehouseId } : {}),
    ...(hasItemFilter ? { item: { is: itemWhere } } : {}),
  };

  const skip = (page - 1) * limit;

  const [balances, total] = await prisma.$transaction([
    prisma.inventoryBalance.findMany({
      where,
      include: balanceInclude,
      orderBy: {
        updatedAt: sortOrder,
      },
      skip,
      take: limit,
    }),
    prisma.inventoryBalance.count({ where }),
  ]);

  return {
    items: balances.map(serializeBalance),
    pagination: getPagination(page, limit, total),
  };
}

/**
 * Chi tiết tồn kho của một vật phẩm.
 * GET /api/v1/inventory/balances/:itemId
 *
 * Một vật phẩm có thể có nhiều số dư theo kho.
 */
export async function getInventoryBalanceByItem(itemId: string) {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      trackingMode: true,
      minStock: true,
      isActive: true,
      category: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  });

  if (!item) {
    throw new AppError("Không tìm thấy vật phẩm.", 404, "ITEM_NOT_FOUND");
  }

  const balances = await prisma.inventoryBalance.findMany({
    where: { itemId },
    include: {
      warehouse: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
    orderBy: {
      updatedAt: "desc",
    },
  });

  const totalOnHand = balances.reduce(
    (sum, balance) => sum.add(balance.onHandQty),
    new Prisma.Decimal(0),
  );

  const totalReserved = balances.reduce(
    (sum, balance) => sum.add(balance.reservedQty),
    new Prisma.Decimal(0),
  );

  const totalAvailable = totalOnHand.sub(totalReserved);

  return {
    item: {
      ...item,
      minStock: item.minStock.toString(),
    },
    balances: balances.map((balance) => {
      const availableQty = balance.onHandQty.sub(balance.reservedQty);

      return {
        ...balance,
        onHandQty: balance.onHandQty.toString(),
        reservedQty: balance.reservedQty.toString(),
        availableQty: availableQty.toString(),
        isBelowMinStock: availableQty.lt(item.minStock),
      };
    }),
    summary: {
      onHandQty: totalOnHand.toString(),
      reservedQty: totalReserved.toString(),
      availableQty: totalAvailable.toString(),
      isBelowMinStock: totalAvailable.lt(item.minStock),
    },
  };
}

/**
 * Danh sách lịch sử giao dịch tồn kho.
 * GET /api/v1/inventory/transactions
 */
export async function getInventoryTransactions(
  query: InventoryTransactionListQuery,
) {
  const {
    page,
    limit,
    itemId,
    warehouseId,
    type,
    referenceCode,
    dateFrom,
    dateTo,
    sortOrder,
  } = query;

  const where: Prisma.InventoryTransactionWhereInput = {
    ...(itemId ? { itemId } : {}),
    ...(warehouseId ? { warehouseId } : {}),
    ...(type ? { type } : {}),
    ...(referenceCode
      ? {
          referenceCode: {
            contains: referenceCode,
            mode: "insensitive",
          },
        }
      : {}),
    ...(dateFrom || dateTo
      ? {
          createdAt: {
            ...(dateFrom ? { gte: dateFrom } : {}),
            ...(dateTo ? { lte: dateTo } : {}),
          },
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [transactions, total] = await prisma.$transaction([
    prisma.inventoryTransaction.findMany({
      where,
      include: transactionInclude,
      orderBy: {
        createdAt: sortOrder,
      },
      skip,
      take: limit,
    }),
    prisma.inventoryTransaction.count({ where }),
  ]);

  return {
    items: transactions.map((transaction) => ({
      ...transaction,
      quantity: transaction.quantity.toString(),
    })),
    pagination: getPagination(page, limit, total),
  };
}

/**
 * Chi tiết một giao dịch tồn kho.
 * GET /api/v1/inventory/transactions/:id
 */
export async function getInventoryTransactionById(id: string) {
  const transaction = await prisma.inventoryTransaction.findUnique({
    where: { id },
    include: transactionInclude,
  });

  if (!transaction) {
    throw new AppError(
      "Không tìm thấy giao dịch tồn kho.",
      404,
      "INVENTORY_TRANSACTION_NOT_FOUND",
    );
  }

  return {
    ...transaction,
    quantity: transaction.quantity.toString(),
  };
}

const serialAssetInclude = {
  item: {
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      trackingMode: true,
      isActive: true,
      category: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  },
  receiptLine: {
    select: {
      id: true,
      receipt: {
        select: {
          id: true,
          code: true,
          status: true,
          createdAt: true,
          warehouse: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
        },
      },
    },
  },
  issueLinks: {
    include: {
      issueLine: {
        select: {
          id: true,
          issue: {
            select: {
              id: true,
              code: true,
              status: true,
              recipientType: true,
              recipientName: true,
              createdAt: true,
              completedAt: true,
            },
          },
        },
      },
    },
  },
  inspections: {
    select: {
      id: true,
      status: true,
      inspectedAt: true,
      generalNote: true,
      inspector: {
        select: {
          id: true,
          username: true,
          fullName: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc" as const,
    },
  },
} satisfies Prisma.SerialAssetInclude;

/**
 * Danh sách tài sản quản lý theo serial.
 * GET /api/v1/inventory/serial-assets
 */
export async function getSerialAssets(query: SerialAssetListQuery) {
  const { page, limit, search, itemId, status, sortOrder } = query;

  const where: Prisma.SerialAssetWhereInput = {
    ...(itemId ? { itemId } : {}),
    ...(status ? { status } : {}),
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
              serialNumber: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              item: {
                is: {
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
                },
              },
            },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [assets, total] = await prisma.$transaction([
    prisma.serialAsset.findMany({
      where,
      include: serialAssetInclude,
      orderBy: {
        createdAt: sortOrder,
      },
      skip,
      take: limit,
    }),
    prisma.serialAsset.count({ where }),
  ]);

  return {
    items: assets,
    pagination: getPagination(page, limit, total),
  };
}

/**
 * Chi tiết một tài sản serial.
 * GET /api/v1/inventory/serial-assets/:id
 */
export async function getSerialAssetById(id: string) {
  const asset = await prisma.serialAsset.findUnique({
    where: { id },
    include: {
      ...serialAssetInclude,
      transactions: {
        include: {
          warehouse: {
            select: {
              id: true,
              code: true,
              name: true,
            },
          },
          receiptLine: {
            select: {
              id: true,
              receipt: {
                select: {
                  id: true,
                  code: true,
                  status: true,
                },
              },
            },
          },
          issueLine: {
            select: {
              id: true,
              issue: {
                select: {
                  id: true,
                  code: true,
                  status: true,
                  recipientType: true,
                  recipientName: true,
                  completedAt: true,
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });

  if (!asset) {
    throw new AppError(
      "Không tìm thấy tài sản serial.",
      404,
      "SERIAL_ASSET_NOT_FOUND",
    );
  }

  return {
    ...asset,
    transactions: asset.transactions.map((transaction) => ({
      ...transaction,
      quantity: transaction.quantity.toString(),
    })),
  };
}

/**
 * Lịch sử giao dịch của một tài sản serial.
 * GET /api/v1/inventory/serial-assets/:id/transactions
 */
export async function getSerialAssetTransactions(id: string) {
  const asset = await prisma.serialAsset.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      serialNumber: true,
      item: {
        select: {
          id: true,
          code: true,
          name: true,
          unit: true,
        },
      },
    },
  });

  if (!asset) {
    throw new AppError(
      "Không tìm thấy tài sản serial.",
      404,
      "SERIAL_ASSET_NOT_FOUND",
    );
  }

  const transactions = await prisma.inventoryTransaction.findMany({
    where: {
      serialAssetId: id,
    },
    include: transactionInclude,
    orderBy: {
      createdAt: "desc",
    },
  });

  return {
    asset,
    items: transactions.map((transaction) => ({
      ...transaction,
      quantity: transaction.quantity.toString(),
    })),
    total: transactions.length,
  };
}

/**
 * Báo cáo nhập - xuất - tồn.
 *
 * Tồn đầu kỳ = tổng RECEIPT - ISSUE trước ngày bắt đầu.
 * Nhập trong kỳ = tổng RECEIPT trong kỳ.
 * Xuất trong kỳ = tổng ISSUE trong kỳ.
 * Tồn cuối kỳ = tồn đầu kỳ + nhập - xuất.
 *
 * RESERVATION và RELEASE_RESERVATION không làm thay đổi tồn vật lý.
 */
export async function getStockMovementReport(query: StockMovementReportQuery) {
  const { dateFrom, dateTo, warehouseId, itemId, trackingMode, categoryId } =
    query;

  const startDate = new Date(dateFrom);
  startDate.setUTCHours(0, 0, 0, 0);

  const endDate = new Date(dateTo);
  endDate.setUTCHours(23, 59, 59, 999);

  const itemFilter: Prisma.ItemWhereInput = {
    ...(itemId ? { id: itemId } : {}),
    ...(trackingMode ? { trackingMode } : {}),
    ...(categoryId ? { categoryId } : {}),
  };

  const transactionFilter: Prisma.InventoryTransactionWhereInput = {
    ...(warehouseId ? { warehouseId } : {}),
    item: {
      is: itemFilter,
    },
    type: {
      in: ["RECEIPT", "ISSUE"],
    },
  };

  const [openingGroups, periodGroups] = await prisma.$transaction([
    prisma.inventoryTransaction.groupBy({
      by: ["warehouseId", "itemId", "type"],
      where: {
        ...transactionFilter,
        createdAt: {
          lt: startDate,
        },
      },
      _sum: {
        quantity: true,
      },
    }),
    prisma.inventoryTransaction.groupBy({
      by: ["warehouseId", "itemId", "type"],
      where: {
        ...transactionFilter,
        createdAt: {
          gte: startDate,
          lte: endDate,
        },
      },
      _sum: {
        quantity: true,
      },
    }),
  ]);

  type MovementRow = {
    warehouseId: string;
    itemId: string;
    openingQty: Prisma.Decimal;
    receivedQty: Prisma.Decimal;
    issuedQty: Prisma.Decimal;
  };

  const rows = new Map<string, MovementRow>();
  const zero = () => new Prisma.Decimal(0);

  const getRow = (warehouseIdValue: string, itemIdValue: string) => {
    const key = `${warehouseIdValue}:${itemIdValue}`;

    let row = rows.get(key);

    if (!row) {
      row = {
        warehouseId: warehouseIdValue,
        itemId: itemIdValue,
        openingQty: zero(),
        receivedQty: zero(),
        issuedQty: zero(),
      };

      rows.set(key, row);
    }

    return row;
  };

  for (const group of openingGroups) {
    const row = getRow(group.warehouseId, group.itemId);
    const quantity = group._sum.quantity ?? zero();

    if (group.type === "RECEIPT") {
      row.issuedQty = row.issuedQty.add(quantity.abs());
    } else if (group.type === "ISSUE") {
      // Hỗ trợ cả dữ liệu ISSUE cũ (dương) và mới (âm).
      row.openingQty = row.openingQty.sub(quantity.abs());
    }
  }

  for (const group of periodGroups) {
    const row = getRow(group.warehouseId, group.itemId);
    const quantity = group._sum.quantity ?? zero();

    if (group.type === "RECEIPT") {
      row.receivedQty = row.receivedQty.add(quantity.abs());
    } else if (group.type === "ISSUE") {
      // Không phụ thuộc quantity dương hay âm.
      row.issuedQty = row.issuedQty.add(quantity.abs());
    }
  }

  const reportRows = Array.from(rows.values());

  if (reportRows.length === 0) {
    return {
      period: {
        dateFrom: startDate.toISOString(),
        dateTo: endDate.toISOString(),
      },
      summary: {
        openingQty: "0",
        receivedQty: "0",
        issuedQty: "0",
        closingQty: "0",
      },
      items: [],
    };
  }

  const itemIds = [...new Set(reportRows.map((row) => row.itemId))];
  const warehouseIds = [...new Set(reportRows.map((row) => row.warehouseId))];

  const [items, warehouses] = await prisma.$transaction([
    prisma.item.findMany({
      where: {
        id: {
          in: itemIds,
        },
      },
      select: {
        id: true,
        code: true,
        name: true,
        unit: true,
        trackingMode: true,
        minStock: true,
        category: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
      },
    }),
    prisma.warehouse.findMany({
      where: {
        id: {
          in: warehouseIds,
        },
      },
      select: {
        id: true,
        code: true,
        name: true,
      },
    }),
  ]);

  const itemMap = new Map(items.map((item) => [item.id, item]));
  const warehouseMap = new Map(
    warehouses.map((warehouse) => [warehouse.id, warehouse]),
  );

  const resultItems = reportRows
    .map((row) => {
      const closingQty = row.openingQty.add(row.receivedQty).sub(row.issuedQty);

      const item = itemMap.get(row.itemId);
      const warehouse = warehouseMap.get(row.warehouseId);

      return {
        item,
        warehouse,
        openingQty: row.openingQty.toString(),
        receivedQty: row.receivedQty.toString(),
        issuedQty: row.issuedQty.toString(),
        closingQty: closingQty.toString(),
        isBelowMinStock: item ? closingQty.lt(item.minStock) : false,
      };
    })
    .filter((row) => row.item && row.warehouse)
    .sort((a, b) => {
      const itemA = a.item?.code ?? "";
      const itemB = b.item?.code ?? "";
      return itemA.localeCompare(itemB);
    });

  const summary = resultItems.reduce(
    (acc, row) => ({
      openingQty: acc.openingQty.add(row.openingQty),
      receivedQty: acc.receivedQty.add(row.receivedQty),
      issuedQty: acc.issuedQty.add(row.issuedQty),
      closingQty: acc.closingQty.add(row.closingQty),
    }),
    {
      openingQty: zero(),
      receivedQty: zero(),
      issuedQty: zero(),
      closingQty: zero(),
    },
  );

  return {
    period: {
      dateFrom: startDate.toISOString(),
      dateTo: endDate.toISOString(),
    },
    summary: {
      openingQty: summary.openingQty.toString(),
      receivedQty: summary.receivedQty.toString(),
      issuedQty: summary.issuedQty.toString(),
      closingQty: summary.closingQty.toString(),
    },
    items: resultItems.map((row) => ({
      ...row,
      item: row.item
        ? {
            ...row.item,
            minStock: row.item.minStock.toString(),
          }
        : null,
    })),
  };
}

/**
 * Báo cáo vật phẩm có tồn khả dụng thấp hơn định mức tối thiểu.
 */
export async function getLowStockReport(query: LowStockReportQuery) {
  const { page, limit, search, warehouseId, trackingMode, categoryId } = query;

  const where: Prisma.InventoryBalanceWhereInput = {
    ...(warehouseId ? { warehouseId } : {}),
    item: {
      is: {
        isActive: true,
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
      },
    },
  };

  const balances = await prisma.inventoryBalance.findMany({
    where,
    include: balanceInclude,
    orderBy: [
      {
        updatedAt: "desc",
      },
    ],
  });

  const lowStockItems = balances
    .map((balance) => {
      const availableQty = balance.onHandQty.sub(balance.reservedQty);

      return {
        ...serializeBalance(balance),
        isBelowMinStock: availableQty.lt(balance.item.minStock),
      };
    })
    .filter((balance) => balance.isBelowMinStock)
    .sort((a, b) => {
      const aAvailable = new Prisma.Decimal(a.availableQty);
      const bAvailable = new Prisma.Decimal(b.availableQty);

      return aAvailable.comparedTo(bAvailable);
    });

  const total = lowStockItems.length;
  const skip = (page - 1) * limit;

  return {
    items: lowStockItems.slice(skip, skip + limit),
    pagination: getPagination(page, limit, total),
    summary: {
      totalLowStock: total,
    },
  };
}

/**
 * Báo cáo số lượng tài sản serial theo trạng thái.
 */
export async function getSerialStatusReport(query: SerialStatusReportQuery) {
  const { itemId, categoryId, trackingMode } = query;

  const where: Prisma.SerialAssetWhereInput = {
    ...(itemId ? { itemId } : {}),
    item: {
      is: {
        ...(categoryId ? { categoryId } : {}),
        ...(trackingMode ? { trackingMode } : {}),
      },
    },
  };

  const grouped = await prisma.serialAsset.groupBy({
    by: ["status"],
    where,
    _count: {
      _all: true,
    },
  });

  const statuses = [
    "PENDING_INSPECTION",
    "AVAILABLE",
    "RESERVED",
    "ISSUED",
    "QUARANTINED",
    "DISPOSED",
  ] as const;

  const countMap = new Map(
    grouped.map((group) => [group.status, group._count._all]),
  );

  const summary = statuses.map((status) => ({
    status,
    count: countMap.get(status) ?? 0,
  }));

  const total = summary.reduce((sum, row) => sum + row.count, 0);

  const byItem = await prisma.serialAsset.groupBy({
    by: ["itemId", "status"],
    where,
    _count: {
      _all: true,
    },
  });

  const itemIds = [...new Set(byItem.map((row) => row.itemId))];

  const items = await prisma.item.findMany({
    where: {
      id: {
        in: itemIds,
      },
    },
    select: {
      id: true,
      code: true,
      name: true,
      unit: true,
      trackingMode: true,
      category: {
        select: {
          id: true,
          code: true,
          name: true,
        },
      },
    },
  });

  const itemMap = new Map(items.map((item) => [item.id, item]));

  const itemSummary = new Map<
    string,
    {
      itemId: string;
      counts: Map<string, number>;
      total: number;
    }
  >();

  for (const group of byItem) {
    let row = itemSummary.get(group.itemId);

    if (!row) {
      row = {
        itemId: group.itemId,
        counts: new Map(),
        total: 0,
      };

      itemSummary.set(group.itemId, row);
    }

    row.counts.set(group.status, group._count._all);
    row.total += group._count._all;
  }

  return {
    summary,
    total,
    items: Array.from(itemSummary.values()).map((row) => ({
      item: itemMap.get(row.itemId) ?? null,
      total: row.total,
      statuses: statuses.map((status) => ({
        status,
        count: row.counts.get(status) ?? 0,
      })),
    })),
  };
}

export async function getDashboardActivity(query: { days: number }) {
  const endDate = new Date();
  endDate.setUTCHours(0, 0, 0, 0);
  endDate.setUTCDate(endDate.getUTCDate() + 1);

  const startDate = new Date(endDate);
  startDate.setUTCDate(startDate.getUTCDate() - query.days);

  const rows = await prisma.$queryRaw<
    Array<{
      date: string;
      type: "RECEIPT" | "ISSUE";
      count: number;
    }>
  >`
  SELECT
    TO_CHAR("createdAt"::date, 'YYYY-MM-DD') AS "date",
    "type"::text AS "type",
    COUNT(*)::int AS "count"
  FROM "inventory_transactions"
  WHERE "createdAt" >= ${startDate}
    AND "createdAt" < ${endDate}
    AND "type" IN ('RECEIPT', 'ISSUE')
  GROUP BY "createdAt"::date, "type"
  ORDER BY "createdAt"::date ASC
`;
  const result = new Map<
    string,
    { date: string; receipts: number; issues: number }
  >();

  for (let i = 0; i < query.days; i++) {
    const date = new Date(startDate);
    date.setUTCDate(date.getUTCDate() + i);

    const key = date.toISOString().slice(0, 10);

    result.set(key, {
      date: key,
      receipts: 0,
      issues: 0,
    });
  }

  for (const row of rows) {
    const item = result.get(row.date);
    if (!item) continue;

    if (row.type === "RECEIPT") {
      item.receipts = row.count;
    } else {
      item.issues = row.count;
    }
  }

  return Array.from(result.values());
}
