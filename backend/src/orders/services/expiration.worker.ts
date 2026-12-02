import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../../database/prisma.service.js';
import { OrdersService } from './orders.service.js';

const BATCH_SIZE = 100;
const INTERVAL_MS = 5_000;

@Injectable()
export class ExpirationWorker implements OnModuleDestroy {
  private readonly logger = new Logger(ExpirationWorker.name);
  private readonly enabled: boolean;
  private running: Promise<void> | undefined;
  private cursor: { id: string; expiresAt: Date } | undefined;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    config: ConfigService,
  ) {
    this.enabled = config.getOrThrow<boolean>('RESERVATION_EXPIRY_ENABLED');
  }

  @Interval(INTERVAL_MS)
  async run(): Promise<void> {
    if (!this.enabled || this.stopping || this.running) return;
    this.running = this.processBatch().catch((error: unknown) => {
      this.logger.error('Reservation expiry scan failed; will retry', error);
    });
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await this.running;
  }

  private async processBatch(): Promise<void> {
    const [clock] = await this.prisma.$queryRaw<{ now: Date }[]>`
      SELECT clock_timestamp() AS now
    `;
    const cursor = this.cursor;
    const reservations = await this.prisma.inventoryReservation.findMany({
      where: {
        status: 'ACTIVE',
        expiresAt: { lte: clock.now },
        ...(cursor && {
          OR: [
            { expiresAt: { gt: cursor.expiresAt } },
            { expiresAt: cursor.expiresAt, id: { gt: cursor.id } },
          ],
        }),
      },
      select: { id: true, orderId: true, expiresAt: true },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
      take: BATCH_SIZE,
    });
    if (reservations.length === 0) {
      this.cursor = undefined;
      return;
    }
    for (const reservation of reservations) {
      try {
        await this.orders.expire(reservation.orderId);
      } catch (error) {
        this.logger.error(
          `Failed to expire reservation ${reservation.id}; will retry`,
          error,
        );
      }
      this.cursor = { id: reservation.id, expiresAt: reservation.expiresAt };
    }
  }
}
