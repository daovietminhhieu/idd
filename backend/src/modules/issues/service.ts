import { Prisma } from "@prisma/client";
import { lockIssue } from "../../core/database/lock-issue.js";
import { prisma } from "../../config/database.js";
import { writeActivityNotification } from "../../core/audit/service.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  CreateIssueInput,
  UpdateIssueInput,
  ApproveIssueInput,
  RejectIssueInput,
} from "./validation.js";

type TransactionClient = Prisma.TransactionClient;

const issueInclude = {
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
  approval: {
    include: {
      approvedBy: {
        select: { id: true, username: true, fullName: true },
      },
    },
  },
  handover: {
    include: {
      operator: {
        select: { id: true, username: true, fullName: true },
      },
    },
  },
} satisfies Prisma.IssueInclude;

async function getDefaultWarehouseId(tx: TransactionClient) {
  const warehouses = await tx.warehouse.findMany({
    where: { isActive: true },
    select: { id: true },
    take: 2,
  });

  if (warehouses.length !== 1) {
    throw new AppError(
      "Hệ thống đang cấu hình không đúng một kho hoạt động.",
      409,
      "INVALID_WAREHOUSE_CONFIGURATION",
    );
  }

  return warehouses[0].id;
}

function generateIssueCode() {
  const date = new Date();
  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("");

  const randomPart = crypto.randomUUID().slice(0, 8).toUpperCase();

  return `PX-${datePart}-${randomPart}`;
}

function decimalQty(value: number) {
  return new Prisma.Decimal(value);
}

function validatePrecision(value: number) {
  const decimalPart = String(value).split(".")[1] ?? "";
  if (decimalPart.length > 3) {
    throw new AppError(
      "Số lượng chỉ được phép có tối đa 3 chữ số thập phân.",
      400,
    );
  }
}

async function createIssueLines(
  tx: TransactionClient,
  issueId: string,
  lines: CreateIssueInput["lines"],
) {
  const itemIds = lines.map((line) => line.itemId);

  if (new Set(itemIds).size !== itemIds.length) {
    throw new AppError(
      "Không được chọn trùng vật phẩm trong một phiếu xuất.",
      400,
    );
  }

  const items = await tx.item.findMany({
    where: {
      id: { in: itemIds },
      isActive: true,
    },
  });

  if (items.length !== itemIds.length) {
    throw new AppError(
      "Có vật phẩm không tồn tại hoặc đã ngừng hoạt động.",
      400,
    );
  }

  const itemMap = new Map(items.map((item) => [item.id, item]));
  const allSerialIds = lines.flatMap((line) => line.serialAssetIds ?? []);

  if (new Set(allSerialIds).size !== allSerialIds.length) {
    throw new AppError(
      "Một tài sản serial không được xuất hiện nhiều lần.",
      400,
    );
  }

  for (const line of lines) {
    validatePrecision(line.requestedQty);

    const item = itemMap.get(line.itemId)!;
    const serialIds = line.serialAssetIds ?? [];

    if (item.trackingMode === "BULK" && serialIds.length > 0) {
      throw new AppError(
        `Vật phẩm ${item.name} quản lý theo số lượng, không nhận serial.`,
        400,
      );
    }

    if (item.trackingMode === "SERIALIZED") {
      if (!Number.isInteger(line.requestedQty)) {
        throw new AppError(`Số lượng ${item.name} phải là số nguyên.`, 400);
      }

      if (serialIds.length !== line.requestedQty) {
        throw new AppError(
          `Vật phẩm ${item.name}: số serial phải bằng số lượng yêu cầu xuất.`,
          400,
        );
      }
    }

    const createdLine = await tx.issueLine.create({
      data: {
        issueId,
        itemId: line.itemId,
        requestedQty: decimalQty(line.requestedQty),
        note: line.note ?? null,
      },
    });

    if (serialIds.length > 0) {
      const assets = await tx.serialAsset.findMany({
        where: {
          id: { in: serialIds },
          itemId: line.itemId,
          status: "AVAILABLE",
        },
        select: { id: true },
      });

      if (assets.length !== serialIds.length) {
        throw new AppError(
          `Vật phẩm ${item.name} có serial không tồn tại hoặc không ở trạng thái AVAILABLE.`,
          409,
        );
      }

      await tx.issueLineSerialAsset.createMany({
        data: serialIds.map((serialAssetId) => ({
          issueLineId: createdLine.id,
          serialAssetId,
        })),
      });
    }
  }
}

export async function getIssues() {
  return prisma.issue.findMany({
    include: issueInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function getIssueById(issueId: string) {
  const issue = await prisma.issue.findUnique({
    where: { id: issueId },
    include: issueInclude,
  });

  if (!issue) {
    throw new AppError("Không tìm thấy phiếu xuất.", 404, "ISSUE_NOT_FOUND");
  }

  return issue;
}

export async function createIssue(userId: string, input: CreateIssueInput) {
  return prisma.$transaction(
    async (tx) => {
      const warehouseId = await getDefaultWarehouseId(tx);

      const issue = await tx.issue.create({
        data: {
          code: generateIssueCode(),
          warehouseId,
          createdById: userId,
          recipientType: input.recipientType,
          recipientName: input.recipientName,
          recipientCode: input.recipientCode ?? null,
          recipientPhone: input.recipientPhone ?? null,
          recipientAddress: input.recipientAddress ?? null,
          purpose: input.purpose ?? null,
          note: input.note ?? null,
        },
      });

      await createIssueLines(tx, issue.id, input.lines);

      await writeActivityNotification(tx, {
        userId,
        event: "issue.created",
        entityType: "issue",
        entityId: issue.id,
        reference: issue.code,
        status: issue.status,
      });

      return tx.issue.findUniqueOrThrow({
        where: { id: issue.id },
        include: issueInclude,
      });
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function updateIssue(
  issueId: string,
  input: UpdateIssueInput,
  userId: string,
) {
  return prisma.$transaction(
    async (tx) => {
	await lockIssue(tx, issueId);
      const issue = await tx.issue.findUnique({
        where: { id: issueId },
        select: { id: true, code: true, status: true },
      });

      if (!issue) throw new AppError("Không tìm thấy phiếu xuất.", 404);
      if (issue.status !== "DRAFT") {
        throw new AppError("Chỉ được sửa phiếu xuất ở trạng thái DRAFT.", 409);
      }

      await tx.issueLineSerialAsset.deleteMany({
        where: { issueLine: { issueId } },
      });

      await tx.issueLine.deleteMany({
        where: { issueId },
      });

      await tx.issue.update({
        where: { id: issueId },
        data: {
          recipientType: input.recipientType,
          recipientName: input.recipientName,
          recipientCode: input.recipientCode ?? null,
          recipientPhone: input.recipientPhone ?? null,
          recipientAddress: input.recipientAddress ?? null,
          purpose: input.purpose ?? null,
          note: input.note ?? null,
        },
      });

      await createIssueLines(tx, issueId, input.lines);

      await writeActivityNotification(tx, {
        userId,
        event: "issue.updated",
        entityType: "issue",
        entityId: issueId,
        reference: issue.code,
        status: issue.status,
      });

      return tx.issue.findUniqueOrThrow({
        where: { id: issueId },
        include: issueInclude,
      });
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function submitIssue(issueId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockIssue(tx, issueId);
	const issue = await tx.issue.findUnique({
      where: { id: issueId },
      include: { lines: true },
    });

    if (!issue) throw new AppError("Không tìm thấy phiếu xuất.", 404);
    if (issue.status !== "DRAFT") {
      throw new AppError("Chỉ được gửi phiếu xuất ở trạng thái DRAFT.", 409);
    }
    if (issue.lines.length === 0) {
      throw new AppError("Phiếu xuất chưa có vật phẩm.", 400);
    }

    await writeActivityNotification(tx, {
      userId,
      event: "issue.submitted",
      entityType: "issue",
      entityId: issueId,
      reference: issue.code,
      status: "PENDING_APPROVAL",
    });

    return tx.issue.update({
      where: { id: issueId },
      data: {
        status: "PENDING_APPROVAL",
        submittedAt: new Date(),
      },
      include: issueInclude,
    });
  });
}

export async function cancelIssue(issueId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
     await lockIssue(tx, issueId);
	const issue = await tx.issue.findUnique({
      where: { id: issueId },
      select: {
        id: true,
        code: true,
        status: true,
        approval: { select: { id: true } },
      },
    });

    if (!issue) throw new AppError("Không tìm thấy phiếu xuất.", 404);
    if (!["DRAFT", "SUBMITTED", "PENDING_APPROVAL"].includes(issue.status)) {
      throw new AppError(
        "Không thể hủy phiếu xuất ở trạng thái hiện tại.",
        409,
      );
    }
    if (issue.approval) {
      throw new AppError("Phiếu xuất đã có quyết định duyệt.", 409);
    }

    await writeActivityNotification(tx, {
      userId,
      event: "issue.cancelled",
      entityType: "issue",
      entityId: issueId,
      reference: issue.code,
      status: "CANCELLED",
    });

    return tx.issue.update({
      where: { id: issueId },
      data: { status: "CANCELLED" },
      include: issueInclude,
    });
  });
}
