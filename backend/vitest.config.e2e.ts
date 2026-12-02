import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // e2e tests need DATABASE_URL and a running Redis: .env, overridden by
    // .env.test when present. JWT_SECRET falls back to a test-only key so
    // tokens can be signed. Rate limits and read caching are neutralized for
    // the suites that do not test them; test/performance.e2e-spec.ts enables
    // them with its own values and Redis key prefix.
    env: {
      JWT_SECRET: 'e2e-test-only-secret-at-least-32-bytes',
      REDIS_URL: 'redis://127.0.0.1:6379',
      ...loadEnv('test', process.cwd(), ''),
      RESERVATION_EXPIRY_ENABLED: 'false',
      REDIS_KEY_PREFIX: 'flash-sale-e2e:',
      FLASH_SALE_CACHE_TTL_MS: '0',
      RATE_LIMIT_GLOBAL_LIMIT: '1000000',
      RATE_LIMIT_AUTH_LIMIT: '1000000',
      RATE_LIMIT_PURCHASE_LIMIT: '1000000',
    },
    // Every e2e file uses the same database; run them one at a time.
    fileParallelism: false,
  },
});
