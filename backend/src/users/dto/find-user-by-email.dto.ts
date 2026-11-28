import { z } from 'zod';
import { emailSchema } from './email.schema.js';

export const findUserByEmailSchema = z.strictObject({ email: emailSchema });

export type FindUserByEmailDto = z.infer<typeof findUserByEmailSchema>;
