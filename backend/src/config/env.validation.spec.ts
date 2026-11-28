import { validateEnv } from './env.validation.js';

const valid = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('accepts postgres:// and postgresql:// URLs', () => {
    for (const url of [
      'postgres://user:pass@localhost:5432/db',
      'postgresql://user:pass@localhost:5432/db?schema=public',
    ]) {
      const config = { ...valid, DATABASE_URL: url };
      expect(validateEnv(config)).toBe(config);
    }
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
