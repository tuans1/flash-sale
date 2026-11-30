import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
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
  private readonly logger = new Logger(FlashSalesService.name);
  private readonly cacheTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    config: ConfigService,
  ) {
    this.cacheTtlMs = config.getOrThrow<number>('FLASH_SALE_CACHE_TTL_MS');
  }

  findAll({ page, pageSize }: PaginationDto) {
    return this.cached(`list:${page}:${pageSize}`, async () => {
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
    });
  }

  findById(id: string) {
    return this.cached(`detail:${id}`, async () =>
      toFlashSaleResponse(await this.findSale(this.prisma, id)),
    );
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

  /**
   * Read-through cache for public reads only; purchases always read
   * PostgreSQL. Counters may lag by up to the TTL. Values round-trip through
   * JSON, which is what the HTTP response serializes anyway. Redis errors fall
   * back to the database, and misses (404) are not cached.
   */
  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (this.cacheTtlMs === 0) return load();
    const cacheKey = `flash-sales:${key}`;
    try {
      const hit = await this.cache.get<T>(cacheKey);
      if (hit !== undefined) return hit;
    } catch (error) {
      this.logCacheError(error);
    }
    const value = await load();
    try {
      await this.cache.set(cacheKey, value, this.cacheTtlMs);
    } catch (error) {
      this.logCacheError(error);
    }
    return value;
  }

  private logCacheError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.logger.warn(`Flash sale cache unavailable: ${message}`);
  }
}
