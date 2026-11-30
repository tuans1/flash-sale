import {
  Inject,
  Injectable,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createRedisClient,
  REDIS_CLIENT,
  type RedisClient,
} from './redis.client.js';

@Injectable()
class RedisLifecycle implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClient) {}

  // After the HTTP server has closed, like PrismaService.
  async onApplicationShutdown(): Promise<void> {
    if (this.client.isOpen) await this.client.close();
  }
}

/**
 * One shared, eagerly connected client per application instance. Startup
 * fails when Redis is unreachable; PostgreSQL remains the source of truth.
 */
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: async (config: ConfigService): Promise<RedisClient> => {
        const client = createRedisClient(
          config.getOrThrow<string>('REDIS_URL'),
          { failFast: true, name: 'shared' },
        );
        await client.connect();
        await client.ping();
        return client;
      },
    },
    RedisLifecycle,
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule {}
