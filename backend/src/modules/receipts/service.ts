import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { writeActivityNotification } from "../../core/audit/service.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  CreateReceiptInput,
  ReceiptLineInput,
  ReceiptListQuery,
  UpdateReceiptInput,
} from "./validation.js";

type TransactionClient = Prisma.TransactionClient;

function generateReceiptCode(): string {
  const date = new Date();
  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("");

  return `PN-${datePart}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

function generateAssetCode(): string {
  return `TS-${randomUUID().toUpperCase()}`;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

async function getDefaultWarehouseId(tx: TransactionClient): Promise<string> {
  const warehouses = await tx.warehouse.findMany({
    where: { isActive: true },
    select: { id: true, code: true, name: true },
    take: 2,
  });

  if (warehouses.length === 0) {
    throw new AppError(
      "No active warehouse is configured",
      409,
      "ACTIVE_WAREHOUSE_NOT_FOUND",
    );
  }

  if (warehouses.length > 1) {
    throw new AppError(
      "Multiple active warehouses found. The system is configured for a single warehouse",
      409,
      "MULTIPLE_ACTIVE_WAREHOUSES",
    );
  }

  return warehouses[0]!.id;
}

async function validateReceiptLines(
  tx: TransactionClient,
  lines: ReceiptLineInput[],
): Promise<void> {
  const itemIds = [...new Set(lines.map((line) => line.itemId))];

  if (itemIds.length !== lines.length) {
    throw new AppError(
      "An item can only appear once in a receipt",
      400,
      "DUPLICATE_RECEIPT_ITEM",
    );
  }

  const items = await tx.item.findMany({
    where: {
      id: { in: itemIds },
    },
    select: {
      id: true,
      code: true,
      name: true,
      trackingMode: true,
      isActive: true,
    },
  });

  const itemMap = new Map(items.map((item) => [item.id, item]));

  for (const line of lines) {
    const item = itemMap.get(line.itemId);

    if (!item) {
      throw new AppError(
        `Item not found: ${line.itemId}`,
        404,
        "ITEM_NOT_FOUND",
      );
    }

    if (!item.isActive) {
      throw new AppError(
        `Item "${item.code}" is inactive`,
        400,
        "ITEM_INACTIVE",
      );
    }

    const serialAssets = line.serialAssets ?? [];

    if (item.trackingMode === "BULK" && serialAssets.length > 0) {
      throw new AppError(
        `Bulk item "${item.code}" cannot have serial assets`,
        400,
        "BULK_ITEM_HAS_SERIAL_ASSETS",
      );
    }

    if (item.trackingMode === "SERIALIZED") {
      const expectedQty = Number(line.expectedQty);
      const receivedQty = Number(line.receivedQty);

      if (!Number.isInteger(expectedQty) || !Number.isInteger(receivedQty)) {
        throw new AppError(
          `Serialized item "${item.code}" must use integer quantities`,
          400,
          "SERIALIZED_QUANTITY_MUST_BE_INTEGER",
        );
      }

      if (serialAssets.length !== receivedQty) {
        throw new AppError(
          `Serialized item "${item.code}" requires exactly ${receivedQty} serial assets`,
          400,
          "SERIAL_ASSET_QUANTITY_MISMATCH",
        );
      }

      const serialNumbers = serialAssets.map((asset) =>
        asset.serialNumber.trim().toLowerCase(),
      );

      if (new Set(serialNumbers).size !== serialNumbers.length) {
        throw new AppError(
          `Duplicate serial number found in item "${item.code}"`,
          400,
          "DUPLICATE_SERIAL_NUMBER",
        );
      }

      for (const asset of serialAssets) {
        const existingAsset = await tx.serialAsset.findFirst({
          where: {
            itemId: item.id,
            serialNumber: asset.serialNumber,
          },
          select: { id: true },
        });

        if (existingAsset) {
          throw new AppError(
            `Serial number "${asset.serialNumber}" already exists for item "${item.code}"`,
            409,
            "SERIAL_NUMBER_EXISTS",
          );
        }
      }
    }
  }
}

async function createReceiptLines(
  tx: TransactionClient,
  receiptId: string,
  lines: ReceiptLineInput[],
): Promise<void> {
  for (const lineInput of lines) {
    const line = await tx.receiptLine.create({
      data: {
        receiptId,
        itemId: lineInput.itemId,
        expectedQty: lineInput.expectedQty,
        receivedQty: lineInput.receivedQty,
        ...(lineInput.unitPrice !== undefined
          ? { unitPrice: lineInput.unitPrice }
          : {}),
        note: lineInput.note ?? null,
      },
    });

    for (const asset of lineInput.serialAssets ?? []) {
      await tx.serialAsset.create({
        data: {
          code: generateAssetCode(),
          itemId: lineInput.itemId,
          receiptLineId: line.id,
          status: "PENDING_INSPECTION",
          serialNumber: asset.serialNumber,
          ...(asset.specifications != null
            ? {
                specifications: asset.specifications as Prisma.InputJsonValue,
              }
            : {}),
          note: asset.note ?? null,
        },
      });
    }
  }
}

const receiptInclude = {
  warehouse: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
  createdBy: {
    select: {
      id: true,
      username: true,
      fullName: true,
    },
  },
  lines: {
    include: {
      item: {
        select: {
          id: true,
          code: true,
          name: true,
          unit: true,
          trackingMode: true,
        },
      },
      serialAssets: true,
    },
  },
  approval: true,
} satisfies Prisma.ReceiptInclude;

/**
 * Danh sách phiếu nhập.
 */
export async function getReceipts(query: ReceiptListQuery) {
  const { page, limit, search, status, sortBy, sortOrder } = query;

  const where: Prisma.ReceiptWhereInput = {
    ...(status !== "all" ? { status } : {}),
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
              supplierName: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              referenceNo: {
                contains: search,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [receipts, total] = await prisma.$transaction([
    prisma.receipt.findMany({
      where,
      include: {
        warehouse: {
          select: {
            id: true,
            code: true,
            name: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            username: true,
            fullName: true,
          },
        },
        _count: {
          select: {
            lines: true,
          },
        },
      },
      orderBy: {
        [sortBy]: sortOrder,
      },
      skip,
      take: limit,
    }),

    prisma.receipt.count({ where }),
  ]);

  return {
    items: receipts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

/**
 * Chi tiết phiếu nhập.
 */
export async function getReceiptById(id: string) {
  const receipt = await prisma.receipt.findUnique({
    where: { id },
    include: receiptInclude,
  });

  if (!receipt) {
    throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
  }

  return receipt;
}

/**
 * Tạo phiếu nhập.
 */
export async function createReceipt(
  input: CreateReceiptInput,
  createdById: string,
) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await validateReceiptLines(tx, input.lines);

        const warehouseId = await getDefaultWarehouseId(tx);

        const receipt = await tx.receipt.create({
          data: {
            code: generateReceiptCode(),
            warehouseId,
            createdById,
            supplierName: input.supplierName ?? null,
            referenceNo: input.referenceNo ?? null,
            note: input.note ?? null,
            status: "DRAFT",
          },
        });

        await createReceiptLines(tx, receipt.id, input.lines);
        await writeActivityNotification(tx, {
          userId: createdById,
          event: "receipt.created",
          entityType: "receipt",
          entityId: receipt.id,
          reference: receipt.code,
          status: receipt.status,
        });

        return tx.receipt.findUniqueOrThrow({
          where: { id: receipt.id },
          include: receiptInclude,
        });
      },
      {
        maxWait: 10000,
        timeout: 30000,
      },
    );
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        "A generated receipt or asset code already exists. Please retry",
        409,
        "GENERATED_CODE_CONFLICT",
      );
    }

    throw error;
  }
}

/**
 * Cập nhật phiếu nhập ở trạng thái DRAFT.
 */
export async function updateReceipt(
  id: string,
  input: UpdateReceiptInput,
  userId: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.receipt.findUnique({
        where: { id },
        include: {
          lines: {
            select: { id: true },
          },
        },
      });

      if (!existing) {
        throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
      }

      if (existing.status !== "DRAFT") {
        throw new AppError(
          "Only draft receipts can be updated",
          409,
          "RECEIPT_NOT_EDITABLE",
        );
      }

      if (input.lines) {
        await validateReceiptLines(tx, input.lines);

        const lineIds = existing.lines.map((line) => line.id);

        if (lineIds.length > 0) {
          // Draft chưa được kiểm tra hoặc phê duyệt.
          // Xóa serial assets trước khi xóa receipt lines.
          await tx.serialAsset.deleteMany({
            where: {
              receiptLineId: { in: lineIds },
            },
          });

          await tx.receiptLine.deleteMany({
            where: {
              receiptId: id,
            },
          });
        }

        await createReceiptLines(tx, id, input.lines);
      }

      await tx.receipt.update({
        where: { id },
        data: {
          ...(input.supplierName !== undefined
            ? { supplierName: input.supplierName }
            : {}),
          ...(input.referenceNo !== undefined
            ? { referenceNo: input.referenceNo }
            : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
        },
      });

      await writeActivityNotification(tx, {
        userId,
        event: "receipt.updated",
        entityType: "receipt",
        entityId: id,
        reference: existing.code,
        status: existing.status,
      });

      return tx.receipt.findUniqueOrThrow({
        where: { id },
        include: receiptInclude,
      });
    },
    {
      maxWait: 10000,
      timeout: 30000,
    },
  );
}

/**
 * Gửi phiếu nhập để chuyển sang quy trình kiểm tra.
 */
export async function submitReceipt(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const receipt = await tx.receipt.findUnique({
      where: { id },
      include: {
        lines: {
          select: { id: true },
        },
      },
    });

    if (!receipt) {
      throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
    }

    if (receipt.status !== "DRAFT") {
      throw new AppError(
        "Only draft receipts can be submitted",
        409,
        "RECEIPT_NOT_SUBMITTABLE",
      );
    }

    if (receipt.lines.length === 0) {
      throw new AppError(
        "Receipt must contain at least one item",
        400,
        "RECEIPT_EMPTY",
      );
    }

    await tx.receipt.update({
      where: { id },
      data: {
        status: "SUBMITTED",
        submittedAt: new Date(),
      },
    });

    await writeActivityNotification(tx, {
      userId,
      event: "receipt.submitted",
      entityType: "receipt",
      entityId: id,
      reference: receipt.code,
      status: "SUBMITTED",
    });

    return tx.receipt.findUniqueOrThrow({
      where: { id },
      include: receiptInclude,
    });
  });
}

/**
 * Hủy phiếu nhập khi chưa bắt đầu kiểm tra.
 */
export async function cancelReceipt(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const receipt = await tx.receipt.findUnique({
      where: { id },
      include: {
        lines: {
          include: {
            serialAssets: {
              select: { id: true },
            },
          },
        },
        approval: true,
      },
    });

    if (!receipt) {
      throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
    }

    if (!["DRAFT", "SUBMITTED"].includes(receipt.status)) {
      throw new AppError(
        "This receipt can no longer be cancelled",
        409,
        "RECEIPT_NOT_CANCELLABLE",
      );
    }

    if (receipt.approval) {
      throw new AppError(
        "Receipt already has an approval record",
        409,
        "RECEIPT_HAS_APPROVAL",
      );
    }

    const lineIds = receipt.lines.map((line) => line.id);

    const serialAssetIds = receipt.lines.flatMap((line) =>
      line.serialAssets.map((asset) => asset.id),
    );

    const inspectionCount = await tx.inspection.count({
      where: {
        OR: [
          ...(lineIds.length > 0 ? [{ receiptLineId: { in: lineIds } }] : []),
          ...(serialAssetIds.length > 0
            ? [{ serialAssetId: { in: serialAssetIds } }]
            : []),
        ],
      },
    });

    if (inspectionCount > 0) {
      throw new AppError(
        "Receipt cannot be cancelled because inspection has already started",
        409,
        "RECEIPT_INSPECTION_STARTED",
      );
    }

    await tx.receipt.update({
      where: { id },
      data: {
        status: "CANCELLED",
        completedAt: new Date(),
      },
    });
    await writeActivityNotification(tx, {
      userId,
      event: "receipt.cancelled",
      entityType: "receipt",
      entityId: id,
      reference: receipt.code,
      status: "CANCELLED",
    });
    return tx.receipt.findUniqueOrThrow({
      where: { id },
      include: receiptInclude,
    });
  });
}
