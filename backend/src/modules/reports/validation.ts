import { z } from "zod";

export const createUserReportSchema = z
  .object({
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().min(5).max(10_000),
    page: z.string().trim().max(120).nullable().optional(),
  })
  .strict();

export const userReportListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export type CreateUserReportInput = z.infer<typeof createUserReportSchema>;
export type UserReportListQuery = z.infer<typeof userReportListQuerySchema>;
