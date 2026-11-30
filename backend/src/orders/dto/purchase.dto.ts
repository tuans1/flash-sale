import { z } from 'zod';

export const purchaseSchema = z.strictObject({
  quantity: z.number().int().positive().max(2_147_483_647),
});

export type PurchaseDto = z.infer<typeof purchaseSchema>;

export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(128)
  .regex(
    /^[A-Za-z0-9._:-]+$/,
    'Idempotency-Key must contain only letters, digits, dots, underscores, colons or hyphens',
  )
  .optional();
