const POSTGRES_PROTOCOLS = new Set(['postgres:', 'postgresql:']);
const REDIS_PROTOCOLS = new Set(['redis:', 'rediss:']);
const MIN_JWT_SECRET_BYTES = 32;

const INTEGER_DEFAULTS = {
  DATABASE_POOL_SIZE: { default: 10, min: 1 },
  RATE_LIMIT_GLOBAL_LIMIT: { default: 100, min: 1 },
  RATE_LIMIT_AUTH_LIMIT: { default: 10, min: 1 },
  RATE_LIMIT_PURCHASE_LIMIT: { default: 5, min: 1 },
  // 0 disables flash sale read caching.
  FLASH_SALE_CACHE_TTL_MS: { default: 2000, min: 0 },
} as const;

function parseInteger(
  config: Record<string, unknown>,
  name: keyof typeof INTEGER_DEFAULTS,
): number {
  const { default: fallback, min } = INTEGER_DEFAULTS[name];
  const raw = config[name];
  if (raw === undefined || raw === '') return fallback;
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${name} must be an integer >= ${min}`);
  }
  return value;
}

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

  const redisUrl = config.REDIS_URL;
  if (typeof redisUrl !== 'string' || redisUrl.trim() === '') {
    throw new Error('REDIS_URL is required');
  }
  let redisProtocol: string;
  try {
    redisProtocol = new URL(redisUrl).protocol;
  } catch {
    throw new Error('REDIS_URL must be a valid URL');
  }
  if (!REDIS_PROTOCOLS.has(redisProtocol)) {
    throw new Error('REDIS_URL must be a Redis URL (redis:// or rediss://)');
  }

  const integers = Object.fromEntries(
    (Object.keys(INTEGER_DEFAULTS) as (keyof typeof INTEGER_DEFAULTS)[]).map(
      (name) => [name, parseInteger(config, name)],
    ),
  );

  const keyPrefix = config.REDIS_KEY_PREFIX ?? 'flash-sale:';
  if (typeof keyPrefix !== 'string' || keyPrefix === '') {
    throw new Error('REDIS_KEY_PREFIX must be a non-empty string');
  }

  const expiryEnabled = config.RESERVATION_EXPIRY_ENABLED ?? 'true';
  if (expiryEnabled !== 'true' && expiryEnabled !== 'false') {
    throw new Error('RESERVATION_EXPIRY_ENABLED must be true or false');
  }

  return {
    ...config,
    ...integers,
    REDIS_KEY_PREFIX: keyPrefix,
    RESERVATION_EXPIRY_ENABLED: expiryEnabled === 'true',
  };
}
