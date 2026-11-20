import { Prisma } from "@prisma/client";
import type { Prisma as PrismaTypes } from "@prisma/client";

import { prisma } from "../../config/database.js";
import { AppError } from "../../core/errors/app-error.js";

import type {
  CreateInspectionTemplateInput,
  InspectionTemplateListQuery,
  UpdateInspectionTemplateInput,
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
    throw new AppError(
      "Inspection template code already exists",
      409,
      "INSPECTION_TEMPLATE_CODE_EXISTS",
    );
  }

  throw error;
}

const templateInclude = {
  criteria: {
    orderBy: [
      { sortOrder: "asc" as const },
      { code: "asc" as const },
    ],
  },
  _count: {
    select: {
      inspections: true,
    },
  },
} satisfies PrismaTypes.InspectionTemplateInclude;

export async function getInspectionTemplates(
  query: InspectionTemplateListQuery,
) {
  const {
    page,
    limit,
    search,
    status,
    sortBy,
    sortOrder,
  } = query;

  const where: PrismaTypes.InspectionTemplateWhereInput = {
    ...(status === "active" ? { isActive: true } : {}),
    ...(status === "inactive" ? { isActive: false } : {}),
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

  const orderBy: PrismaTypes.InspectionTemplateOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  const skip = (page - 1) * limit;

  const [templates, total] = await prisma.$transaction([
    prisma.inspectionTemplate.findMany({
      where,
      include: {
        _count: {
          select: {
            criteria: true,
            inspections: true,
          },
        },
      },
      orderBy,
      skip,
      take: limit,
    }),

    prisma.inspectionTemplate.count({ where }),
  ]);

  return {
    items: templates,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getInspectionTemplateById(id: string) {
  const template = await prisma.inspectionTemplate.findUnique({
    where: { id },
    include: templateInclude,
  });

  if (!template) {
    throw new AppError(
      "Inspection template not found",
      404,
      "INSPECTION_TEMPLATE_NOT_FOUND",
    );
  }

  return template;
}

export async function createInspectionTemplate(
  input: CreateInspectionTemplateInput,
) {
  try {
    return await prisma.inspectionTemplate.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        criteria: {
          create: input.criteria.map((criterion) => ({
            code: criterion.code,
            name: criterion.name,
            description: criterion.description ?? null,
            isRequired: criterion.isRequired,
            sortOrder: criterion.sortOrder,
          })),
        },
      },
      include: templateInclude,
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateInspectionTemplate(
  id: string,
  input: UpdateInspectionTemplateInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.inspectionTemplate.findUnique({
        where: { id },
        include: {
          _count: {
            select: {
              inspections: true,
            },
          },
        },
      });

      if (!existing) {
        throw new AppError(
          "Inspection template not found",
          404,
          "INSPECTION_TEMPLATE_NOT_FOUND",
        );
      }

      if (
        input.criteria !== undefined &&
        existing._count.inspections > 0
      ) {
        throw new AppError(
          "Cannot change criteria because this template has already been used for inspections",
          409,
          "INSPECTION_TEMPLATE_CRITERIA_LOCKED",
        );
      }

      if (input.criteria !== undefined) {
        await tx.inspectionCriterion.deleteMany({
          where: { templateId: id },
        });

        await tx.inspectionCriterion.createMany({
          data: input.criteria.map((criterion) => ({
            templateId: id,
            code: criterion.code,
            name: criterion.name,
            description: criterion.description ?? null,
            isRequired: criterion.isRequired,
            sortOrder: criterion.sortOrder,
          })),
        });
      }

      return tx.inspectionTemplate.update({
        where: { id },
        data: {
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.criteria !== undefined
            ? { version: { increment: 1 } }
            : {}),
        },
        include: templateInclude,
      });
    });
  } catch (error) {
    handleDatabaseError(error);
  }
}

export async function updateInspectionTemplateStatus(
  id: string,
  isActive: boolean,
) {
  await getInspectionTemplateById(id);

  return prisma.inspectionTemplate.update({
    where: { id },
    data: { isActive },
    include: templateInclude,
  });
}
