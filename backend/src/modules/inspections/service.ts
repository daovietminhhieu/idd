import { Prisma } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { writeActivityNotification } from "../../core/audit/service.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  CompleteInspectionInput,
  SaveInspectionResultsInput,
  StartInspectionInput,
} from "./validation.js";

type TransactionClient = Prisma.TransactionClient;

const inspectionInclude = {
  template: {
    include: {
      criteria: {
        orderBy: {
          sortOrder: "asc" as const,
        },
      },
    },
  },
  inspector: {
    select: {
      id: true,
      username: true,
      fullName: true,
    },
  },
  results: {
    include: {
      criterion: true,
    },
  },
  receiptLine: {
    include: {
      item: true,
    },
  },
  serialAsset: {
    include: {
      item: true,
    },
  },
} satisfies Prisma.InspectionInclude;

async function getInspectionOrThrow(tx: TransactionClient, id: string) {
  const inspection = await tx.inspection.findUnique({
    where: { id },
    include: inspectionInclude,
  });

  if (!inspection) {
    throw new AppError("Inspection not found", 404, "INSPECTION_NOT_FOUND");
  }

  return inspection;
}

async function getInspectionReceiptIdentity(
  tx: TransactionClient,
  receiptLineId: string | null,
  serialAssetId: string | null,
) {
  if (receiptLineId) {
    const receiptLine = await tx.receiptLine.findUniqueOrThrow({
      where: { id: receiptLineId },
      select: {
        receipt: {
          select: { id: true, code: true },
        },
      },
    });

    return receiptLine.receipt;
  }

  if (!serialAssetId) {
    throw new AppError("Inspection is not linked to a receipt.", 409);
  }

  const serialAsset = await tx.serialAsset.findUniqueOrThrow({
    where: { id: serialAssetId },
    select: {
      receiptLine: {
        select: {
          receipt: {
            select: { id: true, code: true },
          },
        },
      },
    },
  });

  return serialAsset.receiptLine.receipt;
}

function assertInspector(
  inspection: { inspectorId: string },
  userId: string,
): void {
  if (inspection.inspectorId !== userId) {
    throw new AppError(
      "You are not assigned to this inspection",
      403,
      "INSPECTION_FORBIDDEN",
    );
  }
}

function assertInspectionInProgress(status: string): void {
  if (status !== "IN_PROGRESS") {
    throw new AppError(
      "Inspection is not in progress",
      409,
      "INSPECTION_NOT_IN_PROGRESS",
    );
  }
}

async function validateRequiredResults(
  tx: TransactionClient,
  inspectionId: string,
): Promise<boolean> {
  const inspection = await tx.inspection.findUnique({
    where: { id: inspectionId },
    include: {
      template: {
        include: {
          criteria: true,
        },
      },
      results: true,
    },
  });

  if (!inspection) {
    throw new AppError("Inspection not found", 404, "INSPECTION_NOT_FOUND");
  }

  const resultMap = new Map(
    inspection.results.map((result) => [result.criterionId, result.result]),
  );

  for (const criterion of inspection.template.criteria) {
    const result = resultMap.get(criterion.id);

    if (criterion.isRequired && result === undefined) {
      throw new AppError(
        `Required criterion "${criterion.name}" has not been evaluated`,
        400,
        "REQUIRED_CRITERION_MISSING",
      );
    }

    if (criterion.isRequired && result === "NOT_APPLICABLE") {
      throw new AppError(
        `Required criterion "${criterion.name}" cannot be NOT_APPLICABLE`,
        400,
        "REQUIRED_CRITERION_NOT_APPLICABLE",
      );
    }
  }

  return inspection.results.some((result) => result.result === "FAIL");
}

/**
 * Danh sách phiếu đang chờ kiểm tra.
 */
export async function getPendingInspectionReceipts() {
  return prisma.receipt.findMany({
    where: {
      status: {
        in: ["SUBMITTED", "INSPECTING"],
      },
    },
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
          serialAssets: true,
          inspections: {
            select: {
              id: true,
              status: true,
              inspectorId: true,
              inspectedAt: true,
            },
          },
        },
      },
    },
    orderBy: {
      submittedAt: "asc",
    },
  });
}

/**
 * Chi tiết phiếu nhập và trạng thái kiểm tra.
 */
export async function getReceiptInspectionDetail(receiptId: string) {
  const receipt = await prisma.receipt.findUnique({
    where: { id: receiptId },
    include: {
      warehouse: true,
      createdBy: {
        select: {
          id: true,
          username: true,
          fullName: true,
        },
      },
      lines: {
        include: {
          item: true,
          serialAssets: {
            include: {
              inspections: {
                include: inspectionInclude,
              },
            },
          },
          inspections: {
            include: inspectionInclude,
          },
        },
      },
    },
  });

  if (!receipt) {
    throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
  }

  return receipt;
}

/**
 * Bắt đầu kiểm tra phiếu nhập.
 *
 * BULK: một inspection cho một receipt line.
 * SERIALIZED: một inspection cho mỗi SerialAsset.
 */

export async function startReceiptInspection(
  receiptId: string,
  input: StartInspectionInput,
  inspectorId: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const receipt = await tx.receipt.findUnique({
        where: { id: receiptId },
        include: {
          lines: {
            include: {
              item: true,
              serialAssets: true,
              inspections: true,
            },
          },
        },
      });

      if (!receipt) {
        throw new AppError("Receipt not found", 404, "RECEIPT_NOT_FOUND");
      }

      if (receipt.status !== "SUBMITTED") {
        throw new AppError(
          "Only submitted receipts can start inspection",
          409,
          "RECEIPT_NOT_SUBMITTED",
        );
      }

      if (receipt.lines.length === 0) {
        throw new AppError(
          "Receipt has no items to inspect",
          400,
          "RECEIPT_EMPTY",
        );
      }

      const templateMap = new Map(
        input.templates.map((item) => [item.itemId, item.templateId]),
      );

      const receiptItemIds = new Set(receipt.lines.map((line) => line.itemId));

      for (const itemId of templateMap.keys()) {
        if (!receiptItemIds.has(itemId)) {
          throw new AppError(
            `Item ${itemId} does not belong to this receipt`,
            400,
            "INVALID_INSPECTION_ITEM",
          );
        }
      }

      for (const line of receipt.lines) {
        if (!templateMap.has(line.itemId)) {
          throw new AppError(
            `Inspection template is required for item "${line.item.code}"`,
            400,
            "INSPECTION_TEMPLATE_REQUIRED",
          );
        }

        if (line.inspections.length > 0) {
          throw new AppError(
            `Inspection already exists for item "${line.item.code}"`,
            409,
            "INSPECTION_ALREADY_STARTED",
          );
        }
      }

      // Atomic claim: only one request can start inspection.
      const claim = await tx.receipt.updateMany({
        where: {
          id: receiptId,
          status: "SUBMITTED",
        },
        data: {
          status: "INSPECTING",
        },
      });

      if (claim.count !== 1) {
        throw new AppError(
          "Inspection has already been started by another request",
          409,
          "RECEIPT_ALREADY_STARTED",
        );
      }

      for (const line of receipt.lines) {
        const templateId = templateMap.get(line.itemId)!;

        const template = await tx.inspectionTemplate.findFirst({
          where: {
            id: templateId,
            isActive: true,
          },
          include: {
            criteria: {
              orderBy: {
                sortOrder: "asc",
              },
            },
          },
        });

        if (!template) {
          throw new AppError(
            `Inspection template not found or inactive: ${templateId}`,
            404,
            "INSPECTION_TEMPLATE_NOT_FOUND",
          );
        }

        if (template.criteria.length === 0) {
          throw new AppError(
            `Inspection template "${template.code}" has no criteria`,
            400,
            "INSPECTION_TEMPLATE_EMPTY",
          );
        }

        if (line.item.trackingMode === "BULK") {
          await tx.inspection.create({
            data: {
              templateId,
              receiptLineId: line.id,
              inspectorId,
              status: "IN_PROGRESS",
            },
          });
        } else {
          if (line.serialAssets.length !== Number(line.receivedQty)) {
            throw new AppError(
              `Serial asset quantity mismatch for item "${line.item.code}"`,
              409,
              "SERIAL_ASSET_QUANTITY_MISMATCH",
            );
          }

          for (const asset of line.serialAssets) {
            await tx.inspection.create({
              data: {
                templateId,
                serialAssetId: asset.id,
                inspectorId,
                status: "IN_PROGRESS",
              },
            });
          }
        }
      }

      await writeActivityNotification(tx, {
        userId: inspectorId,
        event: "inspection.started",
        entityType: "receipt",
        entityId: receipt.id,
        reference: receipt.code,
        status: "INSPECTING",
      });

      return tx.receipt.findUniqueOrThrow({
        where: { id: receiptId },
        include: {
          lines: {
            include: {
              item: true,
              serialAssets: {
                include: {
                  inspections: {
                    include: inspectionInclude,
                  },
                },
              },
              inspections: {
                include: inspectionInclude,
              },
            },
          },
        },
      });
    },
    {
      maxWait: 10000,
      timeout: 30000,
    },
  );
}

/**
 * Chi tiết một phiên kiểm tra.
 */
export async function getInspectionById(id: string) {
  const inspection = await prisma.inspection.findUnique({
    where: { id },
    include: inspectionInclude,
  });

  if (!inspection) {
    throw new AppError("Inspection not found", 404, "INSPECTION_NOT_FOUND");
  }

  return inspection;
}

/**
 * Lưu kết quả kiểm tra từng tiêu chí.
 */
export async function saveInspectionResults(
  id: string,
  input: SaveInspectionResultsInput,
  inspectorId: string,
) {
  return prisma.$transaction(async (tx) => {
    const inspection = await getInspectionOrThrow(tx, id);

    assertInspector(inspection, inspectorId);
    assertInspectionInProgress(inspection.status);

    const criterionIds = new Set(
      inspection.template.criteria.map((criterion) => criterion.id),
    );

    for (const result of input.results) {
      if (!criterionIds.has(result.criterionId)) {
        throw new AppError(
          `Criterion ${result.criterionId} does not belong to this template`,
          400,
          "INVALID_INSPECTION_CRITERION",
        );
      }
    }

    for (const result of input.results) {
      await tx.inspectionResult.upsert({
        where: {
          inspectionId_criterionId: {
            inspectionId: id,
            criterionId: result.criterionId,
          },
        },
        create: {
          inspectionId: id,
          criterionId: result.criterionId,
          result: result.result,
          note: result.note ?? null,
        },
        update: {
          result: result.result,
          note: result.note ?? null,
        },
      });
    }

    const receipt = await getInspectionReceiptIdentity(
      tx,
      inspection.receiptLineId,
      inspection.serialAssetId,
    );
    await writeActivityNotification(tx, {
      userId: inspectorId,
      event: "inspection.results_saved",
      entityType: "receipt",
      entityId: receipt.id,
      reference: receipt.code,
      status: inspection.status,
    });

    return tx.inspection.findUniqueOrThrow({
      where: { id },
      include: inspectionInclude,
    });
  });
}

/**
 * Hoàn tất phiên kiểm tra.
 *
 * BULK:
 * - passedQty + failedQty phải bằng receivedQty.
 * - acceptedQty vẫn bằng 0, chờ quản lý phê duyệt.
 *
 * SERIALIZED:
 * - Trạng thái từng tài sản được cập nhật theo kết quả.
 * - PASS vẫn giữ PENDING_INSPECTION cho đến khi được duyệt.
 * - FAIL chuyển QUARANTINED.
 */
export async function completeInspection(
  id: string,
  input: CompleteInspectionInput,
  inspectorId: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const inspection = await getInspectionOrThrow(tx, id);

      assertInspector(inspection, inspectorId);
      assertInspectionInProgress(inspection.status);

      const hasFailedCriterion = await validateRequiredResults(tx, id);

      let finalStatus: "PASSED" | "FAILED";

      if (inspection.receiptLineId) {
        if (input.passedQty === undefined || input.failedQty === undefined) {
          throw new AppError(
            "passedQty and failedQty are required for bulk inspection",
            400,
            "BULK_INSPECTION_QUANTITY_REQUIRED",
          );
        }

        const receivedQty = Number(inspection.receiptLine!.receivedQty);

        const passedQty = Number(input.passedQty);
        const failedQty = Number(input.failedQty);

        if (passedQty + failedQty !== receivedQty) {
          throw new AppError(
            "passedQty + failedQty must equal receivedQty",
            400,
            "INSPECTION_QUANTITY_MISMATCH",
          );
        }

        if (hasFailedCriterion && passedQty > 0) {
          throw new AppError(
            "A failed required criterion prevents passing quantities in this inspection",
            400,
            "INSPECTION_CRITERION_FAILED",
          );
        }

        finalStatus = failedQty > 0 || hasFailedCriterion ? "FAILED" : "PASSED";

        await tx.receiptLine.update({
          where: {
            id: inspection.receiptLineId,
          },
          data: {
            passedQty: input.passedQty,
            failedQty: input.failedQty,
            acceptedQty: 0,
          },
        });
      } else {
        if (input.passedQty !== undefined || input.failedQty !== undefined) {
          throw new AppError(
            "Serial asset inspection does not accept quantity fields",
            400,
            "SERIAL_INSPECTION_QUANTITY_NOT_ALLOWED",
          );
        }

        finalStatus = hasFailedCriterion ? "FAILED" : "PASSED";

        if (inspection.serialAssetId && hasFailedCriterion) {
          await tx.serialAsset.update({
            where: {
              id: inspection.serialAssetId,
            },
            data: {
              status: "QUARANTINED",
            },
          });
        }
      }

      await tx.inspection.update({
        where: { id },
        data: {
          status: finalStatus,
          generalNote: input.generalNote ?? null,
          inspectedAt: new Date(),
        },
      });

      // Chỉ chuyển phiếu sang chờ duyệt khi tất cả phiên
      // kiểm tra đã kết thúc.
      const receiptLineId =
        inspection.receiptLineId ??
        (
          await tx.serialAsset.findUniqueOrThrow({
            where: {
              id: inspection.serialAssetId!,
            },
            select: {
              receiptLineId: true,
            },
          })
        ).receiptLineId;

      // Đồng bộ số lượng kiểm định SERIALIZED về ReceiptLine.
      // Mỗi SerialAsset có một Inspection riêng.
      if (inspection.serialAssetId) {
        const serialAssets = await tx.serialAsset.findMany({
          where: {
            receiptLineId,
          },
          select: {
            inspections: {
              select: {
                status: true,
              },
            },
          },
        });

        const passedQty = serialAssets.filter((asset) =>
          asset.inspections.some(
            (result) => result.status === "PASSED",
          ),
        ).length;

        const failedQty = serialAssets.filter((asset) =>
          asset.inspections.some(
            (result) => result.status === "FAILED",
          ),
        ).length;

        await tx.receiptLine.update({
          where: {
            id: receiptLineId,
          },
          data: {
            passedQty: new Prisma.Decimal(passedQty),
            failedQty: new Prisma.Decimal(failedQty),
          },
        });
      }

      const receipt = await tx.receiptLine.findUniqueOrThrow({
        where: {
          id: receiptLineId,
        },
        select: {
          receiptId: true,
          receipt: {
            select: { code: true },
          },
        },
      });

      const unfinishedInspections = await tx.inspection.count({
        where: {
          OR: [
            {
              receiptLine: {
                receiptId: receipt.receiptId,
              },
            },
            {
              serialAsset: {
                receiptLine: {
                  receiptId: receipt.receiptId,
                },
              },
            },
          ],
          status: {
            in: ["PENDING", "IN_PROGRESS"],
          },
        },
      });

      if (unfinishedInspections === 0) {
        await tx.receipt.updateMany({
          where: {
            id: receipt.receiptId,
            status: "INSPECTING",
          },
          data: {
            status: "PENDING_APPROVAL",
          },
        });
      }

      await writeActivityNotification(tx, {
        userId: inspectorId,
        event: "inspection.completed",
        entityType: "receipt",
        entityId: receipt.receiptId,
        reference: receipt.receipt.code,
        status: finalStatus,
      });

      return tx.inspection.findUniqueOrThrow({
        where: { id },
        include: inspectionInclude,
      });
    },
    {
      maxWait: 10000,
      timeout: 30000,
    },
  );
}
