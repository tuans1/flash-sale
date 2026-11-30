import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import { PrismaService } from '../../database/prisma.service.js';
import { FlashSalesService } from '../../flash-sales/services/flash-sales.service.js';
import { InventoryService } from '../../inventory/services/inventory.service.js';
import { ReservationsService } from '../../reservations/services/reservations.service.js';
import {
  orderResponseSelect,
  toOrderResponse,
  type OrderResponseDto,
} from '../dto/order-response.dto.js';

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
  ): Promise<OrderResponseDto> {
    const order = await this.prisma.$transaction(async (tx) => {
      const sale = await this.flashSales.findForPurchase(tx, flashSaleId);
      if (quantity > sale.maxQuantityPerUser) {
        throw new ConflictException('Flash sale purchase limit exceeded');
      }
      const totalAmount = sale.salePrice.mul(quantity);
      if (totalAmount.gt('9999999999.99')) {
        throw new BadRequestException('Order total exceeds supported amount');
      }

      await this.inventory.reserve(tx, flashSaleId, quantity);
      // The inventory update can wait on another transaction past endAt.
      const now = new Date();
      this.flashSales.assertPurchasable(sale, now);

      const created = await tx.order.create({
        data: {
          userId,
          flashSaleId,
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
      return toOrderResponse({ ...created, reservation });
    });
    this.logger.log(
      `Order ${order.id} created; reserved ${quantity} units for flash sale ${flashSaleId}`,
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
