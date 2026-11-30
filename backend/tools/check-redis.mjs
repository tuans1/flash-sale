import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { createKeyv } from '@keyv/redis';
import { createCache } from 'cache-manager';

const key = `tool-check:${randomUUID()}`;
const store = createKeyv(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
  throwOnConnectError: true,
  throwOnErrors: true,
  connectionTimeout: 5000,
});
store.on('error', () => {
  console.error('Redis connection/store error; check REDIS_URL and Docker.');
});
const cache = createCache({ stores: [store] });

try {
  await cache.set(key, 'ready', 1000);
  assert.equal(await cache.get(key), 'ready', 'Redis cache round-trip failed');
  await setTimeout(1200);
  assert.equal(await cache.get(key), undefined, 'Redis TTL did not expire');
  console.log('Redis OK: cache-manager/Keyv write, read and TTL verified.');
} finally {
  await cache.disconnect();
}
