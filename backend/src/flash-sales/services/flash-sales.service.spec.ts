import { ConflictException } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Prisma } from '../../database/generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { FlashSaleRow } from '../dto/flash-sale-response.dto.js';
import { FlashSalesService } from './flash-sales.service.js';

const sale: FlashSaleRow = {
  id: '30000000-0000-4000-8000-000000000001',
  name: 'Boundary sale',
  salePrice: new Prisma.Decimal('19.99'),
  startAt: new Date('2026-01-01T10:00:00.000Z'),
  endAt: new Date('2026-01-01T11:00:00.000Z'),
  status: 'ACTIVE',
  maxQuantityPerUser: 2,
  product: {
    id: '20000000-0000-4000-8000-000000000001',
    name: 'Product',
    description: null,
    status: 'ACTIVE',
  },
  inventory: {
    totalQuantity: 100,
    availableQuantity: 100,
    reservedQuantity: 0,
    soldQuantity: 0,
  },
};

async function createService(prisma: unknown, cache: unknown, ttlMs = 2000) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      FlashSalesService,
      { provide: PrismaService, useValue: prisma },
      { provide: CACHE_MANAGER, useValue: cache },
      {
        provide: ConfigService,
        useValue: new ConfigService({ FLASH_SALE_CACHE_TTL_MS: ttlMs }),
      },
    ],
  }).compile();
  return moduleRef.get(FlashSalesService);
}

describe('Flash sale purchase period', () => {
  let service: FlashSalesService;

  beforeAll(async () => {
    service = await createService({}, {});
  });

  it.each(['2026-01-01T10:00:00.000Z', '2026-01-01T10:59:59.999Z'])(
    'accepts a time within [startAt, endAt): %s',
    (time) => {
      expect(() =>
        service.assertPurchasable(sale, new Date(time)),
      ).not.toThrow();
    },
  );

  it.each(['2026-01-01T09:59:59.999Z', '2026-01-01T11:00:00.000Z'])(
    'rejects a time outside [startAt, endAt): %s',
    (time) => {
      expect(() => service.assertPurchasable(sale, new Date(time))).toThrow(
        ConflictException,
      );
    },
  );
});

describe('Flash sale read cache', () => {
  const prisma = () => ({
    flashSale: { findUnique: vi.fn().mockResolvedValue(sale) },
  });

  it('serves a cached detail without querying the database', async () => {
    const db = prisma();
    const cached = { id: sale.id, salePrice: '19.99' };
    const cache = { get: vi.fn().mockResolvedValue(cached), set: vi.fn() };
    const service = await createService(db, cache);

    await expect(service.findById(sale.id)).resolves.toBe(cached);
    expect(cache.get).toHaveBeenCalledWith(`flash-sales:detail:${sale.id}`);
    expect(db.flashSale.findUnique).not.toHaveBeenCalled();
  });

  it('falls back to the database when Redis fails', async () => {
    const db = prisma();
    const cache = {
      get: vi.fn().mockRejectedValue(new Error('offline')),
      set: vi.fn().mockRejectedValue(new Error('offline')),
    };
    const service = await createService(db, cache);

    await expect(service.findById(sale.id)).resolves.toMatchObject({
      id: sale.id,
      salePrice: '19.99',
    });
    expect(db.flashSale.findUnique).toHaveBeenCalledOnce();
  });

  it('bypasses the cache when the TTL is 0', async () => {
    const db = prisma();
    const cache = { get: vi.fn(), set: vi.fn() };
    const service = await createService(db, cache, 0);

    await service.findById(sale.id);
    expect(cache.get).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });
});
