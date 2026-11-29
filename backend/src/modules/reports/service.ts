import { prisma } from "../../config/database.js";

import type {
  CreateUserReportInput,
  UserReportListQuery,
} from "./validation.js";

export async function createUserReport(
  authorId: string,
  input: CreateUserReportInput,
) {
  const report = await prisma.userReport.create({
    data: {
      authorId,
      title: input.title,
      description: input.description,
      page: input.page || null,
    },
    select: {
      id: true,
      title: true,
      description: true,
      page: true,
      createdAt: true,
    },
  });

  return {
    ...report,
    createdAt: report.createdAt.toISOString(),
  };
}

export async function getUserReports(query: UserReportListQuery) {
  const { page, limit } = query;
  const skip = (page - 1) * limit;

  const [reports, total] = await prisma.$transaction([
    prisma.userReport.findMany({
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      select: {
        id: true,
        title: true,
        description: true,
        page: true,
        createdAt: true,
        author: {
          select: {
            fullName: true,
            username: true,
            roles: {
              where: { role: { isActive: true } },
              select: {
                role: {
                  select: {
                    code: true,
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.userReport.count(),
  ]);

  return {
    items: reports.map((report) => ({
      id: report.id,
      title: report.title,
      description: report.description,
      page: report.page,
      createdAt: report.createdAt.toISOString(),
      reporter: {
        fullName: report.author.fullName,
        username: report.author.username,
        roles: report.author.roles.map(({ role }) => ({
          code: role.code,
          name: role.name,
        })),
      },
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
