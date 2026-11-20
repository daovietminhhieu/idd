import { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";
import { writeActivityNotification } from "../../core/audit/service.js";
import { lockIssue } from "../../core/database/lock-issue.js";
import type { CreateHandoverInput } from "./validation.js";
import { lockInventoryBalances } from "../../core/database/lock-inventory-balances.js";
type TransactionClient = Prisma.TransactionClient;

const handoverInclude = {
  issue: {
    include: {
      warehouse: {
        select: { id: true, code: true, name: true },
      },
      createdBy: {
        select: { id: true, username: true, fullName: true },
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
              serialAsset: {
                select: {
                  id: true,
                  code: true,
                  serialNumber: true,
                  status: true,
                },
              },
            },
          },
        },
      },
    },
  },
  operator: {
    select: {
      id: true,
      username: true,
      fullName: true,
    },
  },
} satisfies Prisma.HandoverInclude;

export async function getHandovers() {
  return prisma.handover.findMany({
    include: handoverInclude,
    orderBy: { handedOverAt: "desc" },
  });
}

export async function getHandoverById(handoverId: string) {
  const handover = await prisma.handover.findUnique({
    where: { id: handoverId },
    include: handoverInclude,
  });

  if (!handover) {
    throw new AppError("Không tìm thấy biên bản bàn giao.", 404);
  }

  return handover;
}

export async function getHandoverByIssueId(issueId: string) {
  const handover = await prisma.handover.findUnique({
    where: { issueId },
    include: handoverInclude,
  });

  if (!handover) {
    throw new AppError("Phiếu xuất chưa có biên bản bàn giao.", 404);
  }

  return handover;
}

async function issueBulkStock(
  tx: TransactionClient,
  params: {
    warehouseId: string;
    itemId: string;
    issueLineId: string;
    issueCode: string;
    quantity: Prisma.Decimal;
  },
) {
  if (params.quantity.lte(0)) return;

  const balance = await tx.inventoryBalance.findUnique({
    where: {
      warehouseId_itemId: {
        warehouseId: params.warehouseId,
        itemId: params.itemId,
      },
    },
  });

  if (!balance) {
    throw new AppError("Không tìm thấy số dư tồn kho.", 409);
  }

  if (
    balance.onHandQty.lt(params.quantity) ||
    balance.reservedQty.lt(params.quantity)
  ) {
    throw new AppError(
      "Số tồn thực tế hoặc số lượng đang giữ không đủ để bàn giao.",
      409,
      "INSUFFICIENT_RESERVED_STOCK",
    );
  }

  await tx.inventoryBalance.update({
    where: { id: balance.id },
    data: {
      onHandQty: { decrement: params.quantity },
      reservedQty: { decrement: params.quantity },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      type: "ISSUE",
      quantity: params.quantity.negated(),
      issueLineId: params.issueLineId,
      referenceCode: params.issueCode,
      note: "Xuất kho khi bàn giao vật phẩm.",
    },
  });
}

async function issueSerialAsset(
  tx: TransactionClient,
  params: {
    warehouseId: string;
    itemId: string;
    issueLineId: string;
    issueCode: string;
    serialAssetId: string;
  },
) {
  const balance = await tx.inventoryBalance.findUnique({
    where: {
      warehouseId_itemId: {
        warehouseId: params.warehouseId,
        itemId: params.itemId,
      },
    },
  });

  if (!balance || balance.onHandQty.lt(1) || balance.reservedQty.lt(1)) {
    throw new AppError(
      "Tồn kho không đủ để bàn giao serial.",
      409,
      "INSUFFICIENT_RESERVED_STOCK",
    );
  }

  const assetUpdate = await tx.serialAsset.updateMany({
    where: {
      id: params.serialAssetId,
      itemId: params.itemId,
      status: "RESERVED",
    },
    data: {
      status: "ISSUED",
    },
  });

  if (assetUpdate.count !== 1) {
    throw new AppError(
      "Serial không còn ở trạng thái RESERVED.",
      409,
      "SERIAL_ASSET_NOT_RESERVED",
    );
  }

  await tx.inventoryBalance.update({
    where: { id: balance.id },
    data: {
      onHandQty: { decrement: 1 },
      reservedQty: { decrement: 1 },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      type: "ISSUE",
      quantity: new Prisma.Decimal(-1),
      issueLineId: params.issueLineId,
      serialAssetId: params.serialAssetId,
      referenceCode: params.issueCode,
      note: "Xuất serial khi bàn giao vật phẩm.",
    },
  });
}

export async function createHandover(
  issueId: string,
  operatorId: string,
  input: CreateHandoverInput,
) {
  return prisma.$transaction(
    async (tx) => {
      await lockIssue(tx, issueId);
      const issue = await tx.issue.findUnique({
        where: { id: issueId },
        include: {
          lines: {
            include: {
              item: true,
              serialAssets: {
                include: {
                  serialAsset: true,
                },
              },
            },
          },
          approval: true,
          handover: true,
        },
      });

      if (!issue) {
        throw new AppError("Không tìm thấy phiếu xuất.", 404);
      }

      if (
        issue.status !== "RESERVED" &&
        issue.status !== "PARTIALLY_APPROVED"
      ) {
        throw new AppError(
          "Phiếu xuất chưa được duyệt hoặc không ở trạng thái có thể bàn giao.",
          409,
        );
      }

      if (
        !issue.approval ||
        !["APPROVED", "PARTIALLY_APPROVED"].includes(issue.approval.status)
      ) {
        throw new AppError("Phiếu xuất chưa có quyết định duyệt hợp lệ.", 409);
      }

      if (issue.handover) {
        throw new AppError(
          "Phiếu xuất đã có biên bản bàn giao.",
          409,
          "HANDOVER_ALREADY_EXISTS",
        );
      }

      if (issue.lines.length === 0) {
        throw new AppError("Phiếu xuất không có vật phẩm.", 409);
      }
      await lockInventoryBalances(
        tx,
        issue.warehouseId,
        issue.lines.map((line) => line.itemId),
      );
      let totalIssued = new Prisma.Decimal(0);

      for (const line of issue.lines) {
        if (line.item.trackingMode === "BULK") {
          const quantity = line.approvedQty;

          if (quantity.lte(0)) {
            await tx.issueLine.update({
              where: { id: line.id },
              data: { issuedQty: new Prisma.Decimal(0) },
            });
            continue;
          }

          await issueBulkStock(tx, {
            warehouseId: issue.warehouseId,
            itemId: line.itemId,
            issueLineId: line.id,
            issueCode: issue.code,
            quantity,
          });

          await tx.issueLine.update({
            where: { id: line.id },
            data: { issuedQty: quantity },
          });

          totalIssued = totalIssued.add(quantity);
          continue;
        }

        const reservedAssets = line.serialAssets.filter(
          (entry) => entry.serialAsset.status === "RESERVED",
        );

        if (reservedAssets.length !== Number(line.approvedQty.toString())) {
          throw new AppError(
            `Số serial đang giữ của ${line.item.name} không khớp số lượng được duyệt.`,
            409,
          );
        }

        for (const entry of reservedAssets) {
          await issueSerialAsset(tx, {
            warehouseId: issue.warehouseId,
            itemId: line.itemId,
            issueLineId: line.id,
            issueCode: issue.code,
            serialAssetId: entry.serialAssetId,
          });
        }

        const issuedQty = new Prisma.Decimal(reservedAssets.length);

        await tx.issueLine.update({
          where: { id: line.id },
          data: { issuedQty },
        });

        totalIssued = totalIssued.add(issuedQty);
      }

      if (totalIssued.isZero()) {
        throw new AppError(
          "Phiếu xuất không có số lượng nào được duyệt để bàn giao.",
          409,
        );
      }

      const handover = await tx.handover.create({
        data: {
          issueId: issue.id,
          operatorId,
          recipientName: issue.recipientName,
          recipientCode: issue.recipientCode,
          handoverNote: input.handoverNote ?? null,
        },
      });

      await tx.issue.update({
        where: { id: issue.id },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
        },
      });

      await writeActivityNotification(tx, {
        userId: operatorId,
        event: "handover.created",
        entityType: "issue",
        entityId: issue.id,
        reference: issue.code,
        status: "COMPLETED",
      });

      return tx.handover.findUniqueOrThrow({
        where: { id: handover.id },
        include: handoverInclude,
      });
    },
    {
      maxWait: 10000,
      timeout: 30000,
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}
