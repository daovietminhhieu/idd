import { Prisma } from "@prisma/client";
import { lockInventoryBalances } from "../../core/database/lock-inventory-balances.js";
import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";
import { lockIssue } from "../../core/database/lock-issue.js";
import { writeActivityNotification } from "../../core/audit/service.js";
import type { ApproveIssueInput, RejectIssueInput } from "./validation.js";

type TransactionClient = Prisma.TransactionClient;

const issueApprovalInclude = {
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
  handover: true,
} satisfies Prisma.IssueInclude;

async function getIssueForDecision(tx: TransactionClient, issueId: string) {
  await lockIssue(tx, issueId);

  const issue = await tx.issue.findUnique({
    where: { id: issueId },
    include: issueApprovalInclude,
  });

  if (!issue) {
    throw new AppError("Không tìm thấy phiếu xuất.", 404, "ISSUE_NOT_FOUND");
  }

  if (issue.status !== "PENDING_APPROVAL") {
    throw new AppError(
      "Phiếu xuất không ở trạng thái chờ duyệt.",
      409,
      "ISSUE_NOT_PENDING_APPROVAL",
    );
  }

  if (issue.approval) {
    throw new AppError("Phiếu xuất đã được xử lý.", 409);
  }

  if (issue.lines.length === 0) {
    throw new AppError("Phiếu xuất không có dòng vật phẩm.", 409);
  }

  return issue;
}

function validateQtyPrecision(value: number) {
  const decimalPart = String(value).split(".")[1] ?? "";

  if (decimalPart.length > 3) {
    throw new AppError(
      "Số lượng duyệt chỉ được có tối đa 3 chữ số thập phân.",
      400,
    );
  }
}

async function reserveBulkInventory(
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
    throw new AppError(
      "Vật phẩm chưa có số dư tồn kho.",
      409,
      "INVENTORY_BALANCE_NOT_FOUND",
    );
  }

  const availableQty = balance.onHandQty.sub(balance.reservedQty);

  if (availableQty.lt(params.quantity)) {
    throw new AppError(
      `Không đủ tồn khả dụng. Vật phẩm chỉ còn ${availableQty.toString()} có thể xuất.`,
      409,
      "INSUFFICIENT_STOCK",
    );
  }

  await tx.inventoryBalance.update({
    where: { id: balance.id },
    data: {
      reservedQty: { increment: params.quantity },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      type: "RESERVATION",
      quantity: params.quantity,
      issueLineId: params.issueLineId,
      referenceCode: params.issueCode,
      note: "Giữ tồn kho khi duyệt phiếu xuất.",
    },
  });
}

async function reserveSerialAsset(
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

  if (!balance) {
    throw new AppError(
      "Vật phẩm chưa có số dư tồn kho.",
      409,
      "INVENTORY_BALANCE_NOT_FOUND",
    );
  }

  const availableQty = balance.onHandQty.sub(balance.reservedQty);

  if (availableQty.lt(1)) {
    throw new AppError(
      "Không đủ tồn khả dụng cho serial được chọn.",
      409,
      "INSUFFICIENT_STOCK",
    );
  }

  const assetUpdate = await tx.serialAsset.updateMany({
    where: {
      id: params.serialAssetId,
      itemId: params.itemId,
      status: "AVAILABLE",
    },
    data: {
      status: "RESERVED",
    },
  });

  if (assetUpdate.count !== 1) {
    throw new AppError(
      "Serial không còn ở trạng thái AVAILABLE.",
      409,
      "SERIAL_ASSET_NOT_AVAILABLE",
    );
  }

  await tx.inventoryBalance.update({
    where: { id: balance.id },
    data: {
      reservedQty: { increment: 1 },
    },
  });

  await tx.inventoryTransaction.create({
    data: {
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      type: "RESERVATION",
      quantity: new Prisma.Decimal(1),
      issueLineId: params.issueLineId,
      serialAssetId: params.serialAssetId,
      referenceCode: params.issueCode,
      note: "Giữ serial khi duyệt phiếu xuất.",
    },
  });
}

export async function getPendingIssueApprovals() {
  return prisma.issue.findMany({
    where: {
      status: "PENDING_APPROVAL",
      approval: null,
    },
    include: issueApprovalInclude,
    orderBy: {
      submittedAt: "asc",
    },
  });
}

export async function getIssueApprovalDetail(issueId: string) {
  const issue = await prisma.issue.findUnique({
    where: { id: issueId },
    include: issueApprovalInclude,
  });

  if (!issue) {
    throw new AppError("Không tìm thấy phiếu xuất.", 404);
  }

  return issue;
}

export async function approveIssue(
  issueId: string,
  userId: string,
  input: ApproveIssueInput,
) {
  return prisma.$transaction(
    async (tx) => {
      const issue = await getIssueForDecision(tx, issueId);
      await lockInventoryBalances(
        tx,
        issue.warehouseId,
        issue.lines.map((line) => line.itemId),
      );
      const inputMap = new Map(
        input.lines.map((line) => [line.issueLineId, line]),
      );

      if (inputMap.size !== input.lines.length) {
        throw new AppError(
          "Dòng phiếu xuất bị trùng trong dữ liệu duyệt.",
          400,
        );
      }

      if (inputMap.size !== issue.lines.length) {
        throw new AppError(
          "Phải cung cấp quyết định cho tất cả dòng vật phẩm trong phiếu.",
          400,
        );
      }

      let totalRequested = new Prisma.Decimal(0);
      let totalApproved = new Prisma.Decimal(0);

      for (const line of issue.lines) {
        const decision = inputMap.get(line.id);

        if (!decision) {
          throw new AppError(
            "Thiếu quyết định duyệt cho một dòng vật phẩm.",
            400,
          );
        }

        totalRequested = totalRequested.add(line.requestedQty);

        if (line.item.trackingMode === "BULK") {
          if (decision.approvedQty === undefined) {
            throw new AppError(
              `Vui lòng nhập số lượng duyệt cho ${line.item.name}.`,
              400,
            );
          }

          if (decision.serialAssetIds && decision.serialAssetIds.length > 0) {
            throw new AppError(
              `Vật phẩm ${line.item.name} không quản lý theo serial.`,
              400,
            );
          }

          validateQtyPrecision(decision.approvedQty);

          const approvedQty = new Prisma.Decimal(decision.approvedQty);

          if (approvedQty.gt(line.requestedQty)) {
            throw new AppError(
              `Số lượng duyệt của ${line.item.name} không được vượt số lượng yêu cầu.`,
              400,
            );
          }

          await reserveBulkInventory(tx, {
            warehouseId: issue.warehouseId,
            itemId: line.itemId,
            issueLineId: line.id,
            issueCode: issue.code,
            quantity: approvedQty,
          });

          await tx.issueLine.update({
            where: { id: line.id },
            data: { approvedQty },
          });

          totalApproved = totalApproved.add(approvedQty);
          continue;
        }

        if (decision.approvedQty !== undefined) {
          throw new AppError(
            `Vật phẩm ${line.item.name} quản lý theo serial. Hãy chọn serial thay vì nhập số lượng.`,
            400,
          );
        }

        if (!decision.serialAssetIds) {
          throw new AppError(
            `Vui lòng chọn serial được duyệt cho ${line.item.name}.`,
            400,
          );
        }

        const selectedIds = decision.serialAssetIds;

        if (new Set(selectedIds).size !== selectedIds.length) {
          throw new AppError(
            `Serial của ${line.item.name} bị chọn trùng.`,
            400,
          );
        }

        if (selectedIds.length > Number(line.requestedQty.toString())) {
          throw new AppError(
            `Số serial duyệt của ${line.item.name} vượt số lượng yêu cầu.`,
            400,
          );
        }

        const linkedIds = new Set(
          line.serialAssets.map((entry) => entry.serialAssetId),
        );

        for (const serialAssetId of selectedIds) {
          if (!linkedIds.has(serialAssetId)) {
            throw new AppError(
              `Serial được chọn không thuộc dòng vật phẩm ${line.item.name}.`,
              400,
            );
          }

          await reserveSerialAsset(tx, {
            warehouseId: issue.warehouseId,
            itemId: line.itemId,
            issueLineId: line.id,
            issueCode: issue.code,
            serialAssetId,
          });
        }

        const approvedQty = new Prisma.Decimal(selectedIds.length);

        await tx.issueLine.update({
          where: { id: line.id },
          data: { approvedQty },
        });

        totalApproved = totalApproved.add(approvedQty);
      }

      const approvalStatus: "REJECTED" | "APPROVED" | "PARTIALLY_APPROVED" =
        totalApproved.isZero()
          ? "REJECTED"
          : totalApproved.eq(totalRequested)
            ? "APPROVED"
            : "PARTIALLY_APPROVED";

      const issueStatus: "REJECTED" | "RESERVED" | "PARTIALLY_APPROVED" =
        approvalStatus === "REJECTED"
          ? "REJECTED"
          : approvalStatus === "APPROVED"
            ? "RESERVED"
            : "PARTIALLY_APPROVED";

      const approval = await tx.approval.create({
        data: {
          targetType: "ISSUE",
          issueId: issue.id,
          status: approvalStatus,
          approvedById: userId,
          comment: input.comment ?? null,
          decidedAt: new Date(),
        },
      });

      const updatedIssue = await tx.issue.update({
        where: { id: issue.id },
        data: { status: issueStatus },
        include: issueApprovalInclude,
      });

      await writeActivityNotification(tx, {
        userId,
        event:
          approvalStatus === "REJECTED"
            ? "issue.rejected"
            : "issue.approved",
        entityType: "issue",
        entityId: issue.id,
        reference: issue.code,
        status: approvalStatus,
      });

      return {
        approval,
        issue: updatedIssue,
        summary: {
          totalRequested: totalRequested.toString(),
          totalApproved: totalApproved.toString(),
          totalNotApproved: totalRequested.sub(totalApproved).toString(),
          status: approvalStatus,
        },
      };
    },
    {
      maxWait: 10000,
      timeout: 30000,
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export async function rejectIssue(
  issueId: string,
  userId: string,
  input: RejectIssueInput,
) {
  return prisma.$transaction(
    async (tx) => {
      const issue = await getIssueForDecision(tx, issueId);

      const approval = await tx.approval.create({
        data: {
          targetType: "ISSUE",
          issueId: issue.id,
          status: "REJECTED",
          approvedById: userId,
          comment: input.comment,
          decidedAt: new Date(),
        },
      });

      const updatedIssue = await tx.issue.update({
        where: { id: issue.id },
        data: { status: "REJECTED" },
        include: issueApprovalInclude,
      });

      await writeActivityNotification(tx, {
        userId,
        event: "issue.rejected",
        entityType: "issue",
        entityId: issue.id,
        reference: issue.code,
        status: "REJECTED",
      });

      return {
        approval,
        issue: updatedIssue,
        summary: {
          totalRequested: issue.lines
            .reduce(
              (sum, line) => sum.add(line.requestedQty),
              new Prisma.Decimal(0),
            )
            .toString(),
          totalApproved: "0",
          status: "REJECTED" as const,
        },
      };
    },
    {
      maxWait: 10000,
      timeout: 30000,
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}
