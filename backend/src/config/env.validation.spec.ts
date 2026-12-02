import { validateEnv } from './env.validation.js';

const valid = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  REDIS_URL: 'redis://localhost:6379',
};

describe('validateEnv', () => {
  it('accepts postgres:// and postgresql:// URLs', () => {
    for (const url of [
      'postgres://user:pass@localhost:5432/db',
      'postgresql://user:pass@localhost:5432/db?schema=public',
    ]) {
      const config = { ...valid, DATABASE_URL: url };
      expect(validateEnv(config)).toMatchObject(config);
    }
  });

  it('applies Phase 4 defaults and parses numeric overrides', () => {
    expect(validateEnv(valid)).toMatchObject({
      REDIS_KEY_PREFIX: 'flash-sale:',
      DATABASE_POOL_SIZE: 10,
      FLASH_SALE_CACHE_TTL_MS: 2000,
      RATE_LIMIT_GLOBAL_LIMIT: 100,
      RATE_LIMIT_AUTH_LIMIT: 10,
      RATE_LIMIT_PURCHASE_LIMIT: 5,
      RESERVATION_EXPIRY_ENABLED: true,
    });
    expect(
      validateEnv({
        ...valid,
        REDIS_URL: 'rediss://user:pass@cache.example:6380',
        FLASH_SALE_CACHE_TTL_MS: '0',
        RATE_LIMIT_AUTH_LIMIT: '1000',
        RESERVATION_EXPIRY_ENABLED: 'false',
      }),
    ).toMatchObject({
      FLASH_SALE_CACHE_TTL_MS: 0,
      RATE_LIMIT_AUTH_LIMIT: 1000,
      RESERVATION_EXPIRY_ENABLED: false,
    });
  });

  it.each([
    [{ JWT_SECRET: valid.JWT_SECRET }, 'DATABASE_URL is required'],
    [{ ...valid, DATABASE_URL: '   ' }, 'DATABASE_URL is required'],
    [
      { ...valid, DATABASE_URL: 'not a url' },
      'DATABASE_URL must be a valid URL',
    ],
    [
      { ...valid, DATABASE_URL: 'mysql://user:pass@localhost:3306/db' },
      'DATABASE_URL must be a PostgreSQL URL',
    ],
    [{ DATABASE_URL: valid.DATABASE_URL }, 'JWT_SECRET is required'],
    [{ ...valid, JWT_SECRET: 'x'.repeat(31) }, 'at least 32 bytes'],
    [{ ...valid, REDIS_URL: undefined }, 'REDIS_URL is required'],
    [
      { ...valid, REDIS_URL: 'http://localhost:6379' },
      'REDIS_URL must be a Redis URL',
    ],
    [
      { ...valid, RATE_LIMIT_PURCHASE_LIMIT: '0' },
      'RATE_LIMIT_PURCHASE_LIMIT must be an integer >= 1',
    ],
    [
      { ...valid, FLASH_SALE_CACHE_TTL_MS: '1.5' },
      'FLASH_SALE_CACHE_TTL_MS must be an integer >= 0',
    ],
    [
      { ...valid, RESERVATION_EXPIRY_ENABLED: 'yes' },
      'RESERVATION_EXPIRY_ENABLED must be true or false',
    ],
  ])('rejects %j', (config, message) => {
    expect(() => validateEnv(config)).toThrow(message);
  });

  it('never echoes credentials', () => {
    expect(() =>
      validateEnv({
        ...valid,
        DATABASE_URL: 'mysql://user:s3cret@localhost/db',
      }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('s3cret'),
      }),
    );
    expect(() =>
      validateEnv({ ...valid, JWT_SECRET: 'tooShortSecret' }),
    ).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('tooShortSecret'),
      }),
    );
  });
});
