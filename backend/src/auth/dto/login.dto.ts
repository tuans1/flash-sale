import { z } from 'zod';
import { emailSchema } from '../../users/dto/email.schema.js';

export const loginSchema = z.strictObject({
  email: emailSchema,
  // No strength rules at login, so passwords set under older rules still
  // work. The cap only bounds the request; bcrypt limits are checked later.
  password: z.string().min(1).max(1024),
});

export type LoginDto = z.infer<typeof loginSchema>;
