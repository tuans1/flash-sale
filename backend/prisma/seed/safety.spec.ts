import { ALLOW_REMOTE_FLAG, assertSafeDatabase } from './safety.js';

const LOCAL_URL = 'postgresql://postgres:postgres@localhost:5432/flash_sale';
const REMOTE_URL = 'postgresql://app:secret@db.example.com:5432/flash_sale';

describe('assertSafeDatabase', () => {
  it.each([
    LOCAL_URL,
    'postgres://postgres:postgres@127.0.0.1:5432/flash_sale',
    'postgres://postgres:postgres@[::1]:5432/flash_sale',
  ])('accepts a local database: %s', (url) => {
    expect(assertSafeDatabase({ DATABASE_URL: url })).toBe(url);
  });

  it('refuses production even for a local database', () => {
    expect(() =>
      assertSafeDatabase({ NODE_ENV: 'production', DATABASE_URL: LOCAL_URL }),
    ).toThrow(/production/);
  });

  it('refuses a remote host unless explicitly allowed', () => {
    expect(() => assertSafeDatabase({ DATABASE_URL: REMOTE_URL })).toThrow(
      /non-local/,
    );
    expect(
      assertSafeDatabase({
        DATABASE_URL: REMOTE_URL,
        [ALLOW_REMOTE_FLAG]: 'true',
      }),
    ).toBe(REMOTE_URL);
  });

  it('refuses production even when remote hosts are allowed', () => {
    expect(() =>
      assertSafeDatabase({
        NODE_ENV: 'production',
        DATABASE_URL: REMOTE_URL,
        [ALLOW_REMOTE_FLAG]: 'true',
      }),
    ).toThrow(/production/);
  });

  it('requires a valid DATABASE_URL', () => {
    expect(() => assertSafeDatabase({})).toThrow(/required/);
    expect(() => assertSafeDatabase({ DATABASE_URL: 'not a url' })).toThrow(
      /valid URL/,
    );
  });
});
