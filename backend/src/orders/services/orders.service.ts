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
          // Fast rejection once sold out, without locks or writes. The read can
          // only be stale towards "available": the conditional update below
          // remains the authoritative stock check.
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
}
