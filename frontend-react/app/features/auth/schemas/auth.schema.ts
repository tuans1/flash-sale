import { z } from "zod";

// Mirrors backend/src/auth/dto/{login,register}.dto.ts. The backend stays
// authoritative; these schemas give earlier, friendlier feedback.

/** bcrypt reads at most 72 bytes, so the backend rejects longer passwords. */
export const MAX_PASSWORD_BYTES = 72;
export const MIN_PASSWORD_LENGTH = 8;

const emailSchema = z
  .string("Email is required")
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email("Enter a valid email address")
      .max(255, "Email must be at most 255 characters"),
  );

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string("Password is required")
    .min(1, "Password is required")
    .max(1024, "Password is too long"),
});

export const registerSchema = z.object({
  email: emailSchema,
  // Not trimmed: spaces are legitimate password characters.
  password: z
    .string("Password is required")
    .min(
      MIN_PASSWORD_LENGTH,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    )
    .refine(
      (password) =>
        new TextEncoder().encode(password).length <= MAX_PASSWORD_BYTES,
      `Password must be at most ${MAX_PASSWORD_BYTES} bytes`,
    )
    .refine(
      (password) => !password.includes("\0"),
      "Password contains an invalid character",
    ),
});
