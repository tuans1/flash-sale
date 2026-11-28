import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // e2e tests need DATABASE_URL: .env, overridden by .env.test when present.
    // JWT_SECRET falls back to a test-only key so tokens can be signed.
    env: {
      JWT_SECRET: 'e2e-test-only-secret-at-least-32-bytes',
      ...loadEnv('test', process.cwd(), ''),
    },
    // Every e2e file uses the same database; run them one at a time.
    fileParallelism: false,
  },
});
