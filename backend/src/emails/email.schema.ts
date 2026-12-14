import { z } from 'zod';

export const createEmailSchema = z
  .object({
    recipient: z.email().max(320),
    subject: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(100_000),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const emailIdSchema = z.uuid();

export type CreateEmailDto = z.infer<typeof createEmailSchema>;
