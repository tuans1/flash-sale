import { z } from "zod";

export const pageSchema = z.coerce.number().int().min(1).max(1_000_000);
export const idSchema = z.uuid();
export const purchaseSchema = z.object({
  quantity: z.coerce.number().int().positive().max(2_147_483_647),
  idempotencyKey: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9._:-]+$/),
});
export const transitionSchema = z.enum(["confirm", "cancel"]);
