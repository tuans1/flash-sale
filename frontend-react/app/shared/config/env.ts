import { z } from "zod";

// Only VITE_* variables are exposed to the client bundle, so they must never hold secrets.
const publicEnvSchema = z.object({
  VITE_API_URL: z.url({ protocol: /^https?$/ }),
});

export interface PublicEnv {
  API_URL: string;
}

export function parsePublicEnv(source: Record<string, unknown>): PublicEnv {
  const result = publicEnvSchema.safeParse(source);

  if (!result.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}`,
    );
  }

  return { API_URL: result.data.VITE_API_URL };
}

export const env = parsePublicEnv(import.meta.env);
