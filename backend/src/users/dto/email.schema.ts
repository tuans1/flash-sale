import { z } from 'zod';

// Trim + lowercase before validating, so every write and lookup uses the same
// canonical form the database CHECK (users_email_normalized_check) requires.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(255));
