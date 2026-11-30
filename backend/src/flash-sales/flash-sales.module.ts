import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import KeyvRedis from '@keyv/redis';
import { DatabaseModule } from '../database/database.module.js';
import { createRedisClient } from '../redis/redis.client.js';
import { FlashSalesController } from './controllers/flash-sales.controller.js';
import { FlashSalesService } from './services/flash-sales.service.js';

@Module({
  imports: [
    DatabaseModule,
    // Its own connection: cache-manager disconnects its stores on shutdown.
    CacheModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        stores: [
          new KeyvRedis(
            createRedisClient(config.getOrThrow<string>('REDIS_URL'), {
              name: 'cache',
            }),
            {
              namespace: `${config.getOrThrow<string>('REDIS_KEY_PREFIX')}cache`,
            },
          ),
        ],
      }),
    }),
  ],
  controllers: [FlashSalesController],
  providers: [FlashSalesService],
  exports: [FlashSalesService],
})
export class FlashSalesModule {}
