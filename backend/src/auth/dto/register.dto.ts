import { z } from 'zod';
import { emailSchema } from '../../users/dto/email.schema.js';
import { MAX_PASSWORD_BYTES } from '../services/password.service.js';

// Not trimmed: spaces are legitimate password characters.
const newPasswordSchema = z
  .string()
  .min(8)
  .refine(
    (password) => Buffer.byteLength(password, 'utf8') <= MAX_PASSWORD_BYTES,
    `Too big: expected at most ${MAX_PASSWORD_BYTES} bytes`,
  )
  .refine((password) => !password.includes('\0'), 'Invalid character');

export const registerSchema = z.strictObject({
  email: emailSchema,
  password: newPasswordSchema,
});

export type RegisterDto = z.infer<typeof registerSchema>;
