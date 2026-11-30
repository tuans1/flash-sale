import { Injectable, Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { ExecutionContext } from '@nestjs/common';
import { RedisModule } from '../redis/redis.module.js';
import { REDIS_CLIENT, type RedisClient } from '../redis/redis.client.js';
import { RateLimit, type RateLimitPolicy } from './rate-limit.decorator.js';
import { RedisThrottlerStorage } from './redis-throttler.storage.js';

@Injectable()
class UserOrIpThrottlerGuard extends ThrottlerGuard {
  // Runs after the authentication guard (see RateLimitModule), so signed-in
  // clients are limited per user, anonymous ones per (normalized) IP.
  protected override async getTracker(
    req: Record<string, any>,
  ): Promise<string> {
    const userId: unknown = req.user?.id;
    return typeof userId === 'string'
      ? `user:${userId}`
      : `ip:${await super.getTracker(req)}`;
  }
}

const reflector = new Reflector();
const unlessPolicy = (policy: RateLimitPolicy) => (context: ExecutionContext) =>
  reflector.getAllAndOverride(RateLimit, [
    context.getHandler(),
    context.getClass(),
  ]) !== policy;

/**
 * Must be imported after AuthenticationModule: global guards run in module
 * order, and per-user tracking needs `request.user`.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [ConfigService, REDIS_CLIENT],
      useFactory: (config: ConfigService, redis: RedisClient) => ({
        storage: new RedisThrottlerStorage(redis, config),
        errorMessage: 'Too many requests, please retry later',
        // One counter per policy and client, shared across routes.
        generateKey: (_context, tracker, name) => `${name}:${tracker}`,
        throttlers: [
          {
            name: 'default',
            ttl: 60_000,
            limit: config.getOrThrow<number>('RATE_LIMIT_GLOBAL_LIMIT'),
          },
          {
            name: 'auth',
            ttl: 60_000,
            limit: config.getOrThrow<number>('RATE_LIMIT_AUTH_LIMIT'),
            skipIf: unlessPolicy('auth'),
          },
          {
            name: 'purchase',
            ttl: 10_000,
            limit: config.getOrThrow<number>('RATE_LIMIT_PURCHASE_LIMIT'),
            skipIf: unlessPolicy('purchase'),
          },
        ],
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: UserOrIpThrottlerGuard }],
})
export class RateLimitModule {}
