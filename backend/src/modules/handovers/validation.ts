import { z } from "zod";

export const createHandoverSchema = z
  .object({
    handoverNote: z.string().trim().max(5000).nullable().optional(),
  })
  .strict();

export type CreateHandoverInput = z.infer<typeof createHandoverSchema>;
