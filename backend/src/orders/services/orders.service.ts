import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import { Prisma } from '../../database/generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { FlashSalesService } from '../../flash-sales/services/flash-sales.service.js';
import { InventoryService } from '../../inventory/services/inventory.service.js';
import { ReservationsService } from '../../reservations/services/reservations.service.js';
import {
  orderResponseSelect,
  toOrderResponse,
  type OrderResponseDto,
} from '../dto/order-response.dto.js';

// Prisma defaults are 2 s / 5 s. A burst queues for pooled connections and
// the hot inventory row, so allow more headroom before answering 503.
const PURCHASE_TRANSACTION_MAX_WAIT_MS = 10_000;
const PURCHASE_TRANSACTION_TIMEOUT_MS = 10_000;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly flashSales: FlashSalesService,
    private readonly inventory: InventoryService,
    private readonly reservations: ReservationsService,
  ) {}

  async purchase(
    userId: string,
    flashSaleId: string,
    quantity: number,
    idempotencyKey?: string,
  ): Promise<OrderResponseDto> {
    const order = await this.prisma
      .$transaction(
        async (tx) => {
          if (idempotencyKey !== undefined) {
            // Lock before eligibility/stock checks, including retries of sold-out sales.
            // Transaction-scoped locks also coordinate separate application instances.
            await tx.$queryRaw`
            SELECT 1 AS locked FROM pg_advisory_xact_lock(
              hashtextextended(${`purchase:${userId}:${idempotencyKey}`}, 0)
            )
          `;
            const existing = await tx.order.findUnique({
              where: { userId_idempotencyKey: { userId, idempotencyKey } },
              select: orderResponseSelect,
            });
            if (existing) {
              if (
                existing.flashSaleId !== flashSaleId ||
                existing.items.length !== 1 ||
                existing.items[0].quantity !== quantity
              ) {
                throw new ConflictException(
                  'Idempotency-Key was already used for a different purchase',
                );
              }
              return toOrderResponse(existing);
            }
          }

          const sale = await this.flashSales.findForPurchase(tx, flashSaleId);
          if (quantity > sale.maxQuantityPerUser) {
            throw new ConflictException('Flash sale purchase limit exceeded');
          }
          const totalAmount = sale.salePrice.mul(quantity);
          if (totalAmount.gt('9999999999.99')) {
            throw new BadRequestException(
              'Order total exceeds supported amount',
            );
          }
          // A concurrent release can make this sold-out read stale; callers
          // can retry. The conditional update remains the stock safety check.
          if ((sale.inventory?.availableQuantity ?? 0) < quantity) {
            throw new ConflictException('Insufficient flash sale inventory');
          }

          const now = new Date();
          const created = await tx.order.create({
            data: {
              userId,
              flashSaleId,
              idempotencyKey,
              totalAmount,
              items: {
                create: {
                  productId: sale.product.id,
                  productNameSnapshot: sale.product.name,
                  unitPriceSnapshot: sale.salePrice,
                  quantity,
                  subtotal: totalAmount,
                },
              },
            },
            select: orderResponseSelect,
          });
          const reservation = await this.reservations.create(tx, {
            orderId: created.id,
            userId,
            flashSaleId,
            quantity,
            maxQuantityPerUser: sale.maxQuantityPerUser,
            now,
          });
          // Last on purpose: the hot inventory row stays locked only for this
          // update and the commit, instead of for every insert above.
          await this.inventory.reserve(tx, flashSaleId, quantity);
          // The inventory update can wait on another transaction past endAt.
          this.flashSales.assertPurchasable(sale, new Date());
          return toOrderResponse({ ...created, reservation });
        },
        {
          isolationLevel: 'ReadCommitted',
          maxWait: PURCHASE_TRANSACTION_MAX_WAIT_MS,
          timeout: PURCHASE_TRANSACTION_TIMEOUT_MS,
        },
      )
      .catch((error: unknown) => {
        // P2028: no pooled connection within maxWait, or the transaction ran
        // past its timeout. Both mean overload; nothing was committed.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2028'
        ) {
          this.logger.warn(`Purchase transaction timed out: ${error.message}`);
          throw new ServiceUnavailableException(
            'Purchase could not be processed in time, please retry',
          );
        }
        throw error;
      });
    this.logger.log(
      `Purchase resolved to order ${order.id} for flash sale ${flashSaleId}`,
    );
    return order;
  }

  async findAll(userId: string, { page, pageSize }: PaginationDto) {
    const where = { userId };
    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        select: orderResponseSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items: orders.map(toOrderResponse), total, page, pageSize };
  }

  async findById(userId: string, id: string): Promise<OrderResponseDto> {
    const order = await this.prisma.order.findFirst({
      where: { id, userId },
      select: orderResponseSelect,
    });
    if (!order) throw new NotFoundException('Order not found');
    return toOrderResponse(order);
  }

  async transition(
    userId: string,
    id: string,
    target: 'CONFIRMED' | 'CANCELLED',
  ): Promise<OrderResponseDto> {
    const result = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM orders WHERE id = ${id}::uuid AND user_id = ${userId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Order not found');
      const order = await tx.order.findUniqueOrThrow({
        where: { id },
        select: orderResponseSelect,
      });
      if (order.status === target) return toOrderResponse(order);
      if (order.status !== 'PENDING') {
        throw new ConflictException(
          'Order cannot transition to requested status',
        );
      }
      if (!order.reservation || order.reservation.status !== 'ACTIVE') {
        throw new Error(`Pending order ${id} has no active reservation`);
      }

      await this.reservations.transition(
        tx,
        id,
        target === 'CONFIRMED' ? 'CONFIRMED' : 'RELEASED',
      );
      await this.inventory.settle(
        tx,
        order.flashSaleId,
        order.reservation.quantity,
        target === 'CONFIRMED' ? 'confirm' : 'release',
      );
      if (target === 'CONFIRMED') {
        const [clock] = await tx.$queryRaw<{ now: Date }[]>`
          SELECT clock_timestamp() AS now
        `;
        if (clock.now >= order.reservation.expiresAt) {
          throw new ConflictException('Reservation has expired');
        }
      }
      const updated = await tx.order.update({
        where: { id },
        data: { status: target },
        select: orderResponseSelect,
      });
      return toOrderResponse(updated);
    });
    this.logger.log(`Order ${id} resolved to ${result.status}`);
    return result;
  }

  async expire(id: string): Promise<boolean> {
    const expired = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (locked.length === 0) return false;
      const order = await tx.order.findUniqueOrThrow({
        where: { id },
        select: orderResponseSelect,
      });
      if (order.status !== 'PENDING') return false;
      if (!order.reservation || order.reservation.status !== 'ACTIVE') {
        throw new Error(`Pending order ${id} has no active reservation`);
      }
      const [clock] = await tx.$queryRaw<{ now: Date }[]>`
        SELECT clock_timestamp() AS now
      `;
      if (order.reservation.expiresAt > clock.now) return false;
      await this.reservations.transition(tx, id, 'EXPIRED');
      await this.inventory.settle(
        tx,
        order.flashSaleId,
        order.reservation.quantity,
        'release',
      );
      await tx.order.update({ where: { id }, data: { status: 'EXPIRED' } });
      return true;
    });
    if (expired) this.logger.log(`Expired order ${id} and released inventory`);
    return expired;
  }
}
