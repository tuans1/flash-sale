import { Logger } from '@nestjs/common';
import { createClient, type RedisClientOptions } from '@redis/client';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export type RedisClient = ReturnType<typeof createClient>;

const STARTUP_CONNECT_ATTEMPTS = 3;
const ERROR_LOG_INTERVAL_MS = 10_000;

/**
 * Commands fail immediately while disconnected (no offline queue), so callers
 * can fall back instead of hanging requests until Redis returns. With
 * `failFast`, the first connection gives up after a few attempts so the
 * application refuses to start; after that, reconnection never gives up.
 */
export function createRedisClient(
  url: string,
  { failFast = false, name = 'redis' } = {},
): RedisClient {
  const state = { ready: false, lastErrorLogAt: 0 };
  const options: RedisClientOptions = {
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries, cause) =>
        failFast && !state.ready && retries >= STARTUP_CONNECT_ATTEMPTS
          ? cause
          : Math.min(100 * 2 ** retries, 2000),
    },
  };
  const logger = new Logger(`RedisClient:${name}`);
  const client = createClient(options);
  client.on('ready', () => {
    state.ready = true;
  });
  // Without an 'error' listener a lost connection would crash the process.
  // node-redis emits one per retry, so log at most every few seconds.
  client.on('error', (error: Error) => {
    const now = Date.now();
    if (now - state.lastErrorLogAt >= ERROR_LOG_INTERVAL_MS) {
      state.lastErrorLogAt = now;
      logger.warn(`Redis connection error: ${error.message}`);
    }
  });
  return client;
}
