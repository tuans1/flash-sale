import { ConfigService } from '@nestjs/config';
import type { RedisClient } from '../redis/redis.client.js';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

describe('RedisThrottlerStorage', () => {
  const config = new ConfigService({ REDIS_KEY_PREFIX: 'test:' });
  const storage = (evalResult: () => Promise<unknown>) => {
    const redis = { eval: vi.fn(evalResult) };
    return {
      redis,
      storage: new RedisThrottlerStorage(
        redis as unknown as RedisClient,
        config,
      ),
    };
  };

  it('maps the script result to seconds and uses co-located keys', async () => {
    const { redis, storage: subject } = storage(async () => [
      6, 59_001, 1, 60_000,
    ]);
    await expect(
      subject.increment('auth:ip:1.2.3.4', 60_000, 5, 60_000),
    ).resolves.toEqual({
      totalHits: 6,
      timeToExpire: 60,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
    expect(redis.eval).toHaveBeenCalledWith(expect.any(String), {
      keys: [
        'test:throttle:{auth:ip:1.2.3.4}:hits',
        'test:throttle:{auth:ip:1.2.3.4}:block',
      ],
      arguments: ['60000', '5', '60000'],
    });
  });

  it('fails open when Redis is unavailable', async () => {
    const { storage: subject } = storage(async () => {
      throw new Error('The client is closed');
    });
    await expect(
      subject.increment('purchase:user:1', 10_000, 5, 10_000),
    ).resolves.toMatchObject({ isBlocked: false, totalHits: 0 });
  });
});
