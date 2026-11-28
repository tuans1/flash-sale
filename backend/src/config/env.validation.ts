const POSTGRES_PROTOCOLS = new Set(['postgres:', 'postgresql:']);
const MIN_JWT_SECRET_BYTES = 32;

/**
 * Fails startup on invalid configuration instead of on the first request.
 * Error messages never include values: they are credentials.
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const databaseUrl = config.DATABASE_URL;

  if (typeof databaseUrl !== 'string' || databaseUrl.trim() === '') {
    throw new Error('DATABASE_URL is required');
  }

  let protocol: string;
  try {
    protocol = new URL(databaseUrl).protocol;
  } catch {
    throw new Error('DATABASE_URL must be a valid URL');
  }

  if (!POSTGRES_PROTOCOLS.has(protocol)) {
    throw new Error(
      'DATABASE_URL must be a PostgreSQL URL (postgres:// or postgresql://)',
    );
  }

  // HS256 needs a key at least as long as its 32-byte hash; the token module
  // refuses a shorter one, so say why here instead.
  const jwtSecret = config.JWT_SECRET;
  if (
    typeof jwtSecret !== 'string' ||
    Buffer.byteLength(jwtSecret, 'utf8') < MIN_JWT_SECRET_BYTES
  ) {
    throw new Error(
      `JWT_SECRET is required and must be at least ${MIN_JWT_SECRET_BYTES} bytes (openssl rand -base64 32)`,
    );
  }

  return config;
}
