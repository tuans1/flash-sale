import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import type { Prisma } from '../../database/generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  flashSaleResponseSelect,
  toFlashSaleResponse,
  type FlashSaleRow,
} from '../dto/flash-sale-response.dto.js';

@Injectable()
export class FlashSalesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll({ page, pageSize }: PaginationDto) {
    const [sales, total] = await Promise.all([
      this.prisma.flashSale.findMany({
        select: flashSaleResponseSelect,
        orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.flashSale.count(),
    ]);
    return { items: sales.map(toFlashSaleResponse), total, page, pageSize };
  }

  async findById(id: string) {
    return toFlashSaleResponse(await this.findSale(this.prisma, id));
  }

  async findForPurchase(tx: Prisma.TransactionClient, id: string) {
    const sale = await this.findSale(tx, id);
    this.assertPurchasable(sale, new Date());
    return sale;
  }

  assertPurchasable(sale: FlashSaleRow, now: Date): void {
    if (sale.status !== 'ACTIVE' || now < sale.startAt || now >= sale.endAt) {
      throw new ConflictException('Flash sale is not active');
    }
    if (sale.product.status !== 'ACTIVE') {
      throw new ConflictException('Product is not active');
    }
  }

  private async findSale(tx: Prisma.TransactionClient, id: string) {
    const sale = await tx.flashSale.findUnique({
      where: { id },
      select: flashSaleResponseSelect,
    });
    if (!sale) throw new NotFoundException('Flash sale not found');
    return sale;
  }
}
