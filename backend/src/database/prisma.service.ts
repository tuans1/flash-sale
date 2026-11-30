import {
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown
{
  constructor(config: ConfigService) {
    super({
      adapter: new PrismaPg({
        connectionString: config.getOrThrow<string>('DATABASE_URL'),
        max: config.getOrThrow<number>('DATABASE_POOL_SIZE'),
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    // The pg adapter connects lazily; one round-trip makes a bad URL or a down
    // database fail at boot instead of on the first request.
    await this.$queryRaw`SELECT 1`;
  }

  // Nest closes the HTTP server between onModuleDestroy and onApplicationShutdown,
  // so disconnecting here lets in-flight requests finish their queries first.
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
