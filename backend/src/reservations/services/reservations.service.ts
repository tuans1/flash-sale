import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../database/generated/prisma/client.js';
import { reservationResponseSelect } from '../dto/reservation-response.dto.js';

const RESERVATION_TTL_MS = 15 * 60 * 1000;

interface ReserveOrder {
  orderId: string;
  flashSaleId: string;
  userId: string;
  quantity: number;
  maxQuantityPerUser: number;
  now: Date;
}

@Injectable()
export class ReservationsService {
  async transition(
    tx: Prisma.TransactionClient,
    orderId: string,
    status: 'CONFIRMED' | 'RELEASED' | 'EXPIRED',
  ): Promise<void> {
    const { count } = await tx.inventoryReservation.updateMany({
      where: { orderId, status: 'ACTIVE' },
      data: { status },
    });
    if (count !== 1) {
      throw new Error(`Order ${orderId} has no active reservation`);
    }
  }

  async create(
    tx: Prisma.TransactionClient,
    { maxQuantityPerUser, now, ...data }: ReserveOrder,
  ) {
    // Serializes one user's purchases of one campaign (on every instance) so
    // the cumulative limit cannot race, without holding the shared inventory
    // row lock. Callers take the inventory row lock only afterwards.
    await tx.$queryRaw`
      SELECT 1 AS locked FROM pg_advisory_xact_lock(
        hashtextextended(${`purchase-limit:${data.userId}:${data.flashSaleId}`}, 0)
      )
    `;
    const purchased = await tx.inventoryReservation.aggregate({
      where: {
        userId: data.userId,
        flashSaleId: data.flashSaleId,
        status: { in: ['ACTIVE', 'CONFIRMED'] },
      },
      _sum: { quantity: true },
    });
    if ((purchased._sum.quantity ?? 0) + data.quantity > maxQuantityPerUser) {
      throw new ConflictException('Flash sale purchase limit exceeded');
    }
    return tx.inventoryReservation.create({
      data: {
        ...data,
        expiresAt: new Date(now.getTime() + RESERVATION_TTL_MS),
      },
      select: reservationResponseSelect,
    });
  }
}
