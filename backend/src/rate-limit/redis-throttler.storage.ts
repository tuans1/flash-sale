import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { REDIS_CLIENT, type RedisClient } from '../redis/redis.client.js';

type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

// Fixed window counter plus a separate block key, evaluated atomically so
// concurrent requests on any instance see one consistent count.
// Returns { totalHits, windowTtlMs, isBlocked, blockTtlMs }.
const INCREMENT_SCRIPT = `
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  local hits = tonumber(redis.call('GET', KEYS[1]) or '0')
  return { hits, math.max(redis.call('PTTL', KEYS[1]), 0), 1, blockTtl }
end
local hits = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return { hits, ttl, 1, tonumber(ARGV[3]) }
end
return { hits, ttl, 0, 0 }
`;

const ERROR_LOG_INTERVAL_MS = 10_000;

const toSeconds = (ms: number) => Math.ceil(ms / 1000);

@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly prefix: string;
  private lastErrorLogAt = 0;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClient,
    config: ConfigService,
  ) {
    this.prefix = `${config.getOrThrow<string>('REDIS_KEY_PREFIX')}throttle:`;
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): Promise<ThrottlerStorageRecord> {
    // The hash tag keeps both keys in one cluster slot for the script.
    const base = `${this.prefix}{${key}}`;
    try {
      const [totalHits, windowTtl, blocked, blockTtl] = (await this.redis.eval(
        INCREMENT_SCRIPT,
        {
          keys: [`${base}:hits`, `${base}:block`],
          arguments: [String(ttl), String(limit), String(blockDuration)],
        },
      )) as [number, number, number, number];
      return {
        totalHits,
        timeToExpire: toSeconds(windowTtl),
        isBlocked: blocked === 1,
        timeToBlockExpire: toSeconds(blockTtl),
      };
    } catch (error) {
      // Fail open: an unavailable limiter must not reject every request.
      // Inventory correctness never depends on Redis.
      this.logFailure(error);
      return {
        totalHits: 0,
        timeToExpire: toSeconds(ttl),
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }
  }

  private logFailure(error: unknown): void {
    const now = Date.now();
    if (now - this.lastErrorLogAt < ERROR_LOG_INTERVAL_MS) return;
    this.lastErrorLogAt = now;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.warn(`Rate limiting skipped, Redis unavailable: ${message}`);
  }
}
