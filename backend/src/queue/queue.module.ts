import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import type { ConnectionOptions } from 'bullmq';
import type { Environment } from '../config/environment.js';

export const WORKER_BULL_CONFIG = 'email-worker';

function createRedisConnection(
  config: ConfigService<Environment, true>,
): ConnectionOptions {
  const username = config.get('REDIS_USERNAME', { infer: true });
  const password = config.get('REDIS_PASSWORD', { infer: true });

  return {
    host: config.get('REDIS_HOST', { infer: true }),
    port: config.get('REDIS_PORT', { infer: true }),
    db: config.get('REDIS_DB', { infer: true }),
    ...(username ? { username } : undefined),
    ...(password ? { password } : undefined),
  };
}

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => {
        return {
          connection: createRedisConnection(config),
        };
      },
    }),
    BullModule.forRootAsync(WORKER_BULL_CONFIG, {
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => {
        return {
          connection: {
            ...createRedisConnection(config),
            maxRetriesPerRequest: null,
          },
        };
      },
    }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
