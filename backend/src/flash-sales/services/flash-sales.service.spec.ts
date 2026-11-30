import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '../../database/generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { FlashSaleRow } from '../dto/flash-sale-response.dto.js';
import { FlashSalesService } from './flash-sales.service.js';

describe('Flash sale purchase period', () => {
  let service: FlashSalesService;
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

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [FlashSalesService, { provide: PrismaService, useValue: {} }],
    }).compile();
    service = moduleRef.get(FlashSalesService);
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
