import { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { writeActivityNotification } from "../../core/audit/service.js";
import { AppError } from "../../core/errors/app-error.js";

import type { ApproveReceiptInput, RejectReceiptInput } from "./validation.js";

type TransactionClient = Prisma.TransactionClient;

const receiptApprovalInclude = {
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
          trackingMode: true,
          unit: true,
        },
      },
      serialAssets: {
        include: {
          inspections: {
            select: {
              id: true,
              status: true,
            },
          },
        },
      },
      inspections: {
        select: {
          id: true,
          status: true,
        },
      },
    },
  },
  approval: {
    include: {
      approvedBy: {
        select: {
          id: true,
          username: true,
          fullName: true,
        },
      },
    },
  },
} satisfies Prisma.ReceiptInclude;

type ReceiptForApproval = Prisma.ReceiptGetPayload<{
  include: typeof receiptApprovalInclude;
}>;

/**
 * Khóa receipt trong transaction.
 *
 * PostgreSQL sẽ buộc request khác phải chờ cho đến khi
 * transaction hiện tại commit hoặc rollback.
 */
async function lockReceipt(tx: TransactionClient, receiptId: string) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      receiptId,
    )
  ) {
    throw new AppError("Invalid receipt ID", 400, "INVALID_RECEIPT_ID");
  }

  await tx.$queryRaw`
    SELECT "id"
    FROM "receipts"
    WHERE "id" = ${receiptId}::uuid
    FOR UPDATE
  `;
}

async function getReceiptForDecision(
  tx: TransactionClient,
  receiptId: string,
): Promise<ReceiptForApproval> {
  const receipt = await tx.receipt.findUnique({
    where: { id: receiptId },
    include: receiptApprovalInclude,
  });

  if (!receipt) {
    throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
  }

  if (receipt.status !== "PENDING_APPROVAL") {
    throw new AppError(
      "Receipt is not waiting for approval",
      409,
      "RECEIPT_NOT_PENDING_APPROVAL",
    );
  }

  if (receipt.approval) {
    throw new AppError(
      "Receipt has already been decided",
      409,
      "RECEIPT_ALREADY_DECIDED",
    );
  }

  if (receipt.lines.length === 0) {
    throw new AppError("Receipt has no lines", 409, "RECEIPT_HAS_NO_LINES");
  }

  return receipt;
}

function isPassedSerialAsset(asset: {
  inspections: Array<{ status: string }>;
}): boolean {
  return asset.inspections.some((inspection) => inspection.status === "PASSED");
}

function isBulkInspectionPassed(line: {
  inspections: Array<{ status: string }>;
}): boolean {
  return (
    line.inspections.length > 0 &&
    line.inspections.every(
      (inspection) =>
        inspection.status === "PASSED" || inspection.status === "FAILED",
    )
  );
}

/**
 * Kiểm tra trạng thái inspection và số lượng trước khi quyết định.
 */
function assertReceiptInspectionCompleted(receipt: ReceiptForApproval) {
  for (const line of receipt.lines) {
    if (line.item.trackingMode === "BULK") {
      if (!isBulkInspectionPassed(line)) {
        throw new AppError(
          `Item "${line.item.code}" has not completed inspection`,
          409,
          "BULK_INSPECTION_NOT_COMPLETED",
        );
      }

      const inspectedQty = line.passedQty.plus(line.failedQty);

      if (!inspectedQty.eq(line.receivedQty)) {
        throw new AppError(
          `Inspection quantity does not match received quantity for "${line.item.code}"`,
          409,
          "BULK_INSPECTION_QUANTITY_MISMATCH",
        );
      }

      continue;
    }

    if (!new Prisma.Decimal(line.serialAssets.length).eq(line.receivedQty)) {
      throw new AppError(
        `Serial asset count does not match received quantity for "${line.item.code}"`,
        409,
        "SERIAL_ASSET_COUNT_MISMATCH",
      );
    }

    for (const asset of line.serialAssets) {
      if (
        asset.inspections.length !== 1 ||
        !["PASSED", "FAILED"].includes(asset.inspections[0]?.status ?? "")
      ) {
        throw new AppError(
          `Asset "${asset.code}" has not completed inspection`,
          409,
          "SERIAL_INSPECTION_NOT_COMPLETED",
        );
      }

      const inspectionStatus = asset.inspections[0].status;

      if (
        inspectionStatus === "PASSED" &&
        asset.status !== "PENDING_INSPECTION"
      ) {
        throw new AppError(
          `Passed asset "${asset.code}" has an invalid status`,
          409,
          "SERIAL_ASSET_INVALID_STATUS",
        );
      }

      if (inspectionStatus === "FAILED" && asset.status !== "QUARANTINED") {
        throw new AppError(
          `Failed asset "${asset.code}" must be quarantined`,
          409,
          "SERIAL_ASSET_INVALID_STATUS",
        );
      }
    }
  }
}

/**
 * Ghi tăng tồn kho.
 *
 * Kiểm tra giao dịch đã tồn tại để tránh ghi nhận trùng.
 */
async function increaseInventory(
  tx: TransactionClient,
  params: {
    warehouseId: string;
    itemId: string;
    quantity: Prisma.Decimal;
    receiptLineId: string;
    referenceCode: string;
    serialAssetId?: string;
    note?: string | null;
  },
) {
  if (params.quantity.lte(0)) {
    return;
  }

  const existingTransaction = await tx.inventoryTransaction.findFirst({
    where: {
      receiptLineId: params.receiptLineId,
      serialAssetId: params.serialAssetId ?? null,
      type: "RECEIPT",
    },
    select: {
      id: true,
    },
  });

  if (existingTransaction) {
    throw new AppError(
      "Inventory transaction already exists for this receipt line",
      409,
      "RECEIPT_INVENTORY_ALREADY_POSTED",
    );
  }

  await tx.inventoryBalance.upsert({
    where: {
      warehouseId_itemId: {
        warehouseId: params.warehouseId,
        itemId: params.itemId,
      },
    },
    create: {
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      onHandQty: params.quantity,
      reservedQty: new Prisma.Decimal(0),
    },
    update: {
      onHandQty: {
        increment: params.quantity,
      },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      type: "RECEIPT",
      quantity: params.quantity,
      receiptLineId: params.receiptLineId,
      ...(params.serialAssetId ? { serialAssetId: params.serialAssetId } : {}),
      referenceCode: params.referenceCode,
      note: params.note ?? null,
    },
  });
}

export async function getPendingReceiptApprovals() {
  return prisma.receipt.findMany({
    where: {
      status: "PENDING_APPROVAL",
      approval: null,
    },
    include: receiptApprovalInclude,
    orderBy: {
      submittedAt: "asc",
    },
  });
}

export async function getReceiptApprovalDetail(receiptId: string) {
  const receipt = await prisma.receipt.findUnique({
    where: { id: receiptId },
    include: receiptApprovalInclude,
  });

  if (!receipt) {
    throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
  }

  return receipt;
}

/**
 * Duyệt toàn bộ hoặc duyệt một phần phiếu nhập.
 */
export async function approveReceipt(
  receiptId: string,
  userId: string,
  input: ApproveReceiptInput,
) {
  return prisma.$transaction(
    async (tx) => {
      // Bước 1: khóa receipt trước khi đọc trạng thái.
      await lockReceipt(tx, receiptId);

      const receipt = await getReceiptForDecision(tx, receiptId);

      // Bước 2: bảo đảm tất cả inspection đã hoàn thành.
      assertReceiptInspectionCompleted(receipt);

      // Đồng bộ lại dữ liệu SERIALIZED cho các phiếu
      // đã hoàn tất kiểm định trước khi có bản sửa này.
      for (const line of receipt.lines) {
        if (line.item.trackingMode !== "SERIALIZED") {
          continue;
        }

        const passedQty = line.serialAssets.filter((asset) =>
          asset.inspections.some(
            (inspection) => inspection.status === "PASSED",
          ),
        ).length;

        const failedQty = line.serialAssets.filter((asset) =>
          asset.inspections.some(
            (inspection) => inspection.status === "FAILED",
          ),
        ).length;

        await tx.receiptLine.update({
          where: {
            id: line.id,
          },
          data: {
            passedQty: new Prisma.Decimal(passedQty),
            failedQty: new Prisma.Decimal(failedQty),
          },
        });
      }

      const inputMap = new Map<string, (typeof input.lines)[number]>();

      for (const lineInput of input.lines) {
        if (inputMap.has(lineInput.receiptLineId)) {
          throw new AppError(
            "Duplicate receipt line in approval request",
            400,
            "DUPLICATE_APPROVAL_LINE",
          );
        }

        inputMap.set(lineInput.receiptLineId, lineInput);
      }

      if (inputMap.size !== receipt.lines.length) {
        throw new AppError(
          "Approval must include every receipt line",
          400,
          "INCOMPLETE_APPROVAL_LINES",
        );
      }

      let totalReceived = new Prisma.Decimal(0);
      let totalPassed = new Prisma.Decimal(0);
      let totalFailed = new Prisma.Decimal(0);
      let totalAccepted = new Prisma.Decimal(0);

      for (const line of receipt.lines) {
        const lineInput = inputMap.get(line.id);

        if (!lineInput) {
          throw new AppError(
            `Missing approval information for item ${line.item.code}`,
            400,
            "MISSING_APPROVAL_LINE",
          );
        }

        totalReceived = totalReceived.plus(line.receivedQty);

        // ==============================================
        // BULK
        // ==============================================
        if (line.item.trackingMode === "BULK") {
          if (
            lineInput.acceptedQty === undefined ||
            lineInput.serialAssetIds !== undefined
          ) {
            throw new AppError(
              `Bulk item "${line.item.code}" requires acceptedQty only`,
              400,
              "INVALID_BULK_APPROVAL_INPUT",
            );
          }

          const acceptedQty = new Prisma.Decimal(lineInput.acceptedQty);
          const passedQty = line.passedQty;

          if (acceptedQty.gt(passedQty)) {
            throw new AppError(
              `Accepted quantity cannot exceed passed quantity for item "${line.item.code}"`,
              400,
              "ACCEPTED_QTY_EXCEEDS_PASSED_QTY",
            );
          }

          if (acceptedQty.decimalPlaces() > 3) {
            throw new AppError(
              "Accepted quantity supports at most 3 decimal places",
              400,
              "INVALID_ACCEPTED_QTY_PRECISION",
            );
          }

          await tx.receiptLine.update({
            where: { id: line.id },
            data: { acceptedQty },
          });

          totalPassed = totalPassed.plus(line.passedQty);
          totalFailed = totalFailed.plus(line.failedQty);
          totalAccepted = totalAccepted.plus(acceptedQty);

          await increaseInventory(tx, {
            warehouseId: receipt.warehouseId,
            itemId: line.itemId,
            quantity: acceptedQty,
            receiptLineId: line.id,
            referenceCode: receipt.code,
            note: `Approved receipt ${receipt.code}`,
          });

          continue;
        }

        // ==============================================
        // SERIALIZED
        // ==============================================
        if (
          lineInput.acceptedQty !== undefined ||
          lineInput.serialAssetIds === undefined
        ) {
          throw new AppError(
            `Serialized item "${line.item.code}" requires serialAssetIds only`,
            400,
            "INVALID_SERIALIZED_APPROVAL_INPUT",
          );
        }

        const selectedIds = new Set(lineInput.serialAssetIds);

        if (selectedIds.size !== lineInput.serialAssetIds.length) {
          throw new AppError(
            `Duplicate serial asset selected for item "${line.item.code}"`,
            400,
            "DUPLICATE_SERIAL_ASSET",
          );
        }

        const passedAssets = line.serialAssets.filter(
          (asset) =>
            isPassedSerialAsset(asset) && asset.status === "PENDING_INSPECTION",
        );

        const passedAssetIds = new Set(passedAssets.map((asset) => asset.id));

        for (const assetId of selectedIds) {
          if (!passedAssetIds.has(assetId)) {
            throw new AppError(
              `Asset ${assetId} has not passed inspection or does not belong to this receipt line`,
              400,
              "SERIAL_ASSET_NOT_ELIGIBLE",
            );
          }
        }

        const acceptedAssets = line.serialAssets.filter((asset) =>
          selectedIds.has(asset.id),
        );

        const rejectedAssets = line.serialAssets.filter(
          (asset) => !selectedIds.has(asset.id),
        );

        await tx.receiptLine.update({
          where: { id: line.id },
          data: {
            acceptedQty: new Prisma.Decimal(acceptedAssets.length),
          },
        });

        // Chuyển asset được duyệt sang AVAILABLE.
        if (acceptedAssets.length > 0) {
          const updateResult = await tx.serialAsset.updateMany({
            where: {
              id: {
                in: acceptedAssets.map((asset) => asset.id),
              },
              status: "PENDING_INSPECTION",
            },
            data: {
              status: "AVAILABLE",
            },
          });

          if (updateResult.count !== acceptedAssets.length) {
            throw new AppError(
              "Some accepted serial assets could not be updated",
              409,
              "SERIAL_ASSET_UPDATE_CONFLICT",
            );
          }
        }

        // Các asset không được duyệt phải bị cách ly.
        const pendingRejectedAssets = rejectedAssets.filter(
          (asset) => asset.status === "PENDING_INSPECTION",
        );

        if (pendingRejectedAssets.length > 0) {
          const updateResult = await tx.serialAsset.updateMany({
            where: {
              id: {
                in: pendingRejectedAssets.map((asset) => asset.id),
              },
              status: "PENDING_INSPECTION",
            },
            data: {
              status: "QUARANTINED",
            },
          });

          if (updateResult.count !== pendingRejectedAssets.length) {
            throw new AppError(
              "Some rejected serial assets could not be quarantined",
              409,
              "SERIAL_ASSET_QUARANTINE_CONFLICT",
            );
          }
        }

        // Chỉ ghi tồn kho cho asset đã được duyệt.
        for (const asset of acceptedAssets) {
          await increaseInventory(tx, {
            warehouseId: receipt.warehouseId,
            itemId: line.itemId,
            quantity: new Prisma.Decimal(1),
            receiptLineId: line.id,
            serialAssetId: asset.id,
            referenceCode: receipt.code,
            note: `Approved serialized asset ${asset.code}`,
          });
        }

        const passedCount = passedAssets.length;
        const failedCount = line.serialAssets.filter((asset) =>
          asset.inspections.some(
            (inspection) => inspection.status === "FAILED",
          ),
        ).length;

        totalPassed = totalPassed.plus(passedCount);
        totalFailed = totalFailed.plus(failedCount);
        totalAccepted = totalAccepted.plus(acceptedAssets.length);
      }

      // ==============================================
      // APPROVAL STATUS
      // ==============================================
      const approvalStatus = totalAccepted.isZero()
        ? "REJECTED"
        : totalAccepted.eq(totalReceived)
          ? "APPROVED"
          : "PARTIALLY_APPROVED";

      const receiptStatus =
        approvalStatus === "APPROVED"
          ? "APPROVED"
          : approvalStatus === "PARTIALLY_APPROVED"
            ? "PARTIALLY_APPROVED"
            : "REJECTED";

      const decidedAt = new Date();

      const approval = await tx.approval.create({
        data: {
          targetType: "RECEIPT",
          receiptId,
          status: approvalStatus,
          approvedById: userId,
          comment: input.comment ?? null,
          decidedAt,
        },
      });

      await tx.receipt.update({
        where: { id: receiptId },
        data: {
          status: receiptStatus,
          completedAt: decidedAt,
        },
      });

      const updatedReceipt = await tx.receipt.findUniqueOrThrow({
        where: { id: receiptId },
        include: receiptApprovalInclude,
      });

      await writeActivityNotification(tx, {
        userId,
        event:
          approvalStatus === "REJECTED"
            ? "receipt.rejected"
            : "receipt.approved",
        entityType: "receipt",
        entityId: receiptId,
        reference: receipt.code,
        status: approvalStatus,
      });

      return {
        approval,
        receipt: updatedReceipt,
        summary: {
          totalReceived: totalReceived.toString(),
          totalPassed: totalPassed.toString(),
          totalFailed: totalFailed.toString(),
          totalAccepted: totalAccepted.toString(),
          // Tổng số lượng không được nhập kho.
          totalRejected: totalReceived.minus(totalAccepted).toString(),
        },
      };
    },
    {
      maxWait: 10000,
      timeout: 30000,
    },
  );
}

/**
 * Từ chối toàn bộ phiếu nhập.
 * Không tăng tồn kho.
 */
export async function rejectReceipt(
  receiptId: string,
  userId: string,
  input: RejectReceiptInput,
) {
  return prisma.$transaction(
    async (tx) => {
      // Dùng cùng cơ chế khóa với approveReceipt.
      await lockReceipt(tx, receiptId);

      const receipt = await getReceiptForDecision(tx, receiptId);

      assertReceiptInspectionCompleted(receipt);

      let totalReceived = new Prisma.Decimal(0);
      let totalPassed = new Prisma.Decimal(0);
      let totalFailed = new Prisma.Decimal(0);

      for (const line of receipt.lines) {
        totalReceived = totalReceived.plus(line.receivedQty);

        if (line.item.trackingMode === "BULK") {
          totalPassed = totalPassed.plus(line.passedQty);
          totalFailed = totalFailed.plus(line.failedQty);
        } else {
          totalPassed = totalPassed.plus(
            line.serialAssets.filter(isPassedSerialAsset).length,
          );

          totalFailed = totalFailed.plus(
            line.serialAssets.filter((asset) =>
              asset.inspections.some(
                (inspection) => inspection.status === "FAILED",
              ),
            ).length,
          );
        }

        await tx.receiptLine.update({
          where: { id: line.id },
          data: {
            acceptedQty: new Prisma.Decimal(0),
          },
        });

        if (line.item.trackingMode === "SERIALIZED") {
          const pendingAssets = line.serialAssets.filter(
            (asset) => asset.status === "PENDING_INSPECTION",
          );

          if (pendingAssets.length > 0) {
            const updateResult = await tx.serialAsset.updateMany({
              where: {
                id: {
                  in: pendingAssets.map((asset) => asset.id),
                },
                status: "PENDING_INSPECTION",
              },
              data: {
                status: "QUARANTINED",
              },
            });

            if (updateResult.count !== pendingAssets.length) {
              throw new AppError(
                "Some serial assets could not be quarantined",
                409,
                "SERIAL_ASSET_QUARANTINE_CONFLICT",
              );
            }
          }
        }
      }

      const decidedAt = new Date();

      const approval = await tx.approval.create({
        data: {
          targetType: "RECEIPT",
          receiptId,
          status: "REJECTED",
          approvedById: userId,
          comment: input.comment,
          decidedAt,
        },
      });

      const updatedReceipt = await tx.receipt.update({
        where: { id: receiptId },
        data: {
          status: "REJECTED",
          completedAt: decidedAt,
        },
        include: receiptApprovalInclude,
      });

      await writeActivityNotification(tx, {
        userId,
        event: "receipt.rejected",
        entityType: "receipt",
        entityId: receiptId,
        reference: receipt.code,
        status: "REJECTED",
      });

      return {
        approval,
        receipt: updatedReceipt,
        summary: {
          totalReceived: totalReceived.toString(),
          totalPassed: totalPassed.toString(),
          totalFailed: totalFailed.toString(),
          totalAccepted: "0",
          totalRejected: totalReceived.toString(),
        },
      };
    },
    {
      maxWait: 10000,
      timeout: 30000,
    },
  );
}
