import { z } from 'zod';

export const purchaseSchema = z.strictObject({
  quantity: z.number().int().positive().max(2_147_483_647),
});

export type PurchaseDto = z.infer<typeof purchaseSchema>;
