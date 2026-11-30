import { INestApplication } from '@nestjs/common';
import { TokenService } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type {
  FlashSaleStatus,
  ProductStatus,
} from '../src/database/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { OrdersService } from '../src/orders/services/orders.service.js';
import { ReservationsService } from '../src/reservations/services/reservations.service.js';

interface SaleOptions {
  stock?: number;
  productStatus?: ProductStatus;
  status?: FlashSaleStatus;
  startAt?: Date;
  endAt?: Date;
  salePrice?: string;
  maxQuantityPerUser?: number;
}

describe('Phase 2 order flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let userId: string;
  let otherUserId: string;
  let token: string;
  let otherToken: string;
  const saleIds: string[] = [];
  const productIds: string[] = [];

  const api = () => request(app.getHttpServer());
  const purchase = (id: string, quantity = 1, bearer = token) =>
    api()
      .post(`/flash-sales/${id}/purchase`)
      .auth(bearer, { type: 'bearer' })
      .send({ quantity });

  const createSale = async ({
    stock = 10,
    productStatus = 'ACTIVE',
    ...overrides
  }: SaleOptions = {}) => {
    const product = await prisma.product.create({
      data: {
        name: 'Original product name',
        price: '99.99',
        status: productStatus,
      },
    });
    productIds.push(product.id);
    const sale = await prisma.flashSale.create({
      data: {
        productId: product.id,
        name: 'Test sale',
        salePrice: '19.99',
        status: 'ACTIVE',
        startAt: new Date(Date.now() - 60_000),
        endAt: new Date(Date.now() + 3_600_000),
        maxQuantityPerUser: 3,
        ...overrides,
        inventory: {
          create: { totalQuantity: stock, availableQuantity: stock },
        },
      },
    });
    saleIds.push(sale.id);
    return sale;
  };

  const expectUnchanged = async (flashSaleId: string, stock = 10) => {
    expect(
      await prisma.flashSaleInventory.findUnique({ where: { flashSaleId } }),
    ).toMatchObject({
      totalQuantity: stock,
      availableQuantity: stock,
      reservedQuantity: 0,
      soldQuantity: 0,
    });
    expect(await prisma.order.count({ where: { flashSaleId } })).toBe(0);
    expect(
      await prisma.inventoryReservation.count({ where: { flashSaleId } }),
    ).toBe(0);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const users = await Promise.all(
      [1, 2].map(() =>
        prisma.user.create({
          data: { email: `${randomUUID()}@test.local`, passwordHash: 'unused' },
        }),
      ),
    );
    [userId, otherUserId] = users.map((user) => user.id);
    const tokens = await Promise.all(
      users.map((user) => app.get(TokenService).issue(user.id)),
    );
    [token, otherToken] = tokens.map((result) => result.accessToken);
  });

  afterAll(async () => {
    await prisma.order.deleteMany({
      where: { flashSaleId: { in: saleIds } },
    });
    await prisma.flashSaleInventory.deleteMany({
      where: { flashSaleId: { in: saleIds } },
    });
    await prisma.flashSale.deleteMany({ where: { id: { in: saleIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.user.deleteMany({
      where: { id: { in: [userId, otherUserId] } },
    });
    await app.close();
  });

  it('creates one pending order and reservation with exact price snapshots, without a cart', async () => {
    const sale = await createSale();
    const before = Date.now();
    const response = await purchase(sale.id, 2).expect(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      flashSaleId: sale.id,
      status: 'PENDING',
      totalAmount: '39.98',
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      items: [
        {
          id: expect.any(String),
          productId: sale.productId,
          productNameSnapshot: 'Original product name',
          unitPriceSnapshot: '19.99',
          quantity: 2,
          subtotal: '39.98',
        },
      ],
      reservation: {
        id: expect.any(String),
        quantity: 2,
        status: 'ACTIVE',
        expiresAt: expect.any(String),
      },
    });
    const expiresAt = new Date(response.body.reservation.expiresAt).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + 15 * 60_000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
    expect(await prisma.cart.count({ where: { userId } })).toBe(0);
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({
      totalQuantity: 10,
      availableQuantity: 8,
      reservedQuantity: 2,
      soldQuantity: 0,
    });
    expect(await prisma.order.count({ where: { flashSaleId: sale.id } })).toBe(
      1,
    );
    expect(
      await prisma.inventoryReservation.count({
        where: { flashSaleId: sale.id },
      }),
    ).toBe(1);

    await prisma.product.update({
      where: { id: sale.productId },
      data: { name: 'Changed name', price: '500.00' },
    });
    const detail = await api()
      .get(`/orders/${response.body.id}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(detail.body).toEqual(response.body);
  });

  it('lists only the authenticated user orders and hides other users order IDs', async () => {
    const sale = await createSale();
    const own = await purchase(sale.id, 1, otherToken).expect(201);
    const foreign = await purchase(sale.id).expect(201);
    const history = await api()
      .get('/orders?pageSize=1')
      .auth(otherToken, { type: 'bearer' })
      .expect(200);
    expect(history.body).toEqual({
      items: [own.body],
      total: 1,
      page: 1,
      pageSize: 1,
    });
    const nextPage = await api()
      .get('/orders?page=2&pageSize=1')
      .auth(otherToken, { type: 'bearer' })
      .expect(200);
    expect(nextPage.body.items).toEqual([]);
    await api()
      .get(`/orders/${foreign.body.id}`)
      .auth(otherToken, { type: 'bearer' })
      .expect(404);
  });

  it('lists campaigns and exposes their decimal sale prices and inventory', async () => {
    const sale = await createSale();
    const response = await api()
      .get(`/flash-sales/${sale.id}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(response.body).toMatchObject({
      id: sale.id,
      salePrice: '19.99',
      status: 'ACTIVE',
      product: { id: sale.productId, status: 'ACTIVE' },
      inventory: { totalQuantity: 10, availableQuantity: 10 },
    });
    const list = await api()
      .get('/flash-sales?pageSize=1')
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.total).toBeGreaterThanOrEqual(saleIds.length);
  });

  it('requires authentication on every new route', async () => {
    const id = randomUUID();
    await Promise.all([
      api()
        .post(`/flash-sales/${id}/purchase`)
        .send({ quantity: 1 })
        .expect(401),
      ...['/orders', `/orders/${id}`, '/flash-sales', `/flash-sales/${id}`].map(
        (path) => api().get(path).expect(401),
      ),
    ]);
  });

  it.each([
    {},
    { quantity: 0 },
    { quantity: -1 },
    { quantity: 1.5 },
    { quantity: '1' },
    { quantity: null },
    { quantity: 2_147_483_648 },
    { quantity: 1, userId: randomUUID() },
    { quantity: 1, totalAmount: '0.01' },
  ])(
    'rejects invalid or client-controlled purchase fields: %j',
    async (body) => {
      await api()
        .post(`/flash-sales/${randomUUID()}/purchase`)
        .auth(token, { type: 'bearer' })
        .send(body)
        .expect(400);
    },
  );

  it('rejects malformed IDs, unknown resources and invalid pagination', async () => {
    await Promise.all([
      purchase(randomUUID()).expect(404),
      purchase('invalid').expect(400),
      ...[`/orders/${randomUUID()}`, `/flash-sales/${randomUUID()}`].map(
        (path) => api().get(path).auth(token, { type: 'bearer' }).expect(404),
      ),
      ...[
        '/orders/invalid',
        '/flash-sales/invalid',
        '/orders?page=0',
        '/orders?pageSize=101',
        '/flash-sales?pageSize=bad',
      ].map((path) =>
        api().get(path).auth(token, { type: 'bearer' }).expect(400),
      ),
    ]);
  });

  it.each<SaleOptions>([
    { status: 'DRAFT' },
    { status: 'SCHEDULED' },
    { status: 'ENDED' },
    { status: 'CANCELLED' },
    {
      startAt: new Date('2099-01-01T00:00:00Z'),
      endAt: new Date('2100-01-01T00:00:00Z'),
    },
    {
      startAt: new Date('2019-01-01T00:00:00Z'),
      endAt: new Date('2020-01-01T00:00:00Z'),
    },
    { productStatus: 'INACTIVE' },
  ])(
    'rejects ineligible campaigns without persistence: %j',
    async (options) => {
      const sale = await createSale(options);
      await purchase(sale.id).expect(409);
      await expectUnchanged(sale.id);
    },
  );

  it('rejects insufficient inventory without creating orders or reservations', async () => {
    const sale = await createSale({ stock: 1 });
    await purchase(sale.id, 2).expect(409);
    await expectUnchanged(sale.id, 1);
  });

  it('enforces the cumulative user limit and rolls back a rejected purchase', async () => {
    const sale = await createSale({ maxQuantityPerUser: 2 });
    await purchase(sale.id, 3).expect(409);
    await expectUnchanged(sale.id);
    await purchase(sale.id).expect(201);
    await purchase(sale.id).expect(201);
    const response = await purchase(sale.id).expect(409);
    expect(response.body.message).toBe('Flash sale purchase limit exceeded');
    expect(await prisma.order.count({ where: { flashSaleId: sale.id } })).toBe(
      2,
    );
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({ availableQuantity: 8, reservedQuantity: 2 });
  });

  it('rejects totals outside DECIMAL(12,2) before persisting anything', async () => {
    const sale = await createSale({ salePrice: '9999999999.99' });
    await purchase(sale.id, 2).expect(400);
    await expectUnchanged(sale.id);
  });

  it('rolls back inventory, order and item writes if reservation creation fails', async () => {
    const sale = await createSale();
    const failure = vi
      .spyOn(app.get(ReservationsService), 'create')
      .mockRejectedValueOnce(new Error('Simulated reservation failure'));
    try {
      await expect(
        app.get(OrdersService).purchase(userId, sale.id, 1),
      ).rejects.toThrow('Simulated reservation failure');
      await expectUnchanged(sale.id);
      expect(
        await prisma.orderItem.count({ where: { productId: sale.productId } }),
      ).toBe(0);
    } finally {
      failure.mockRestore();
    }
  });

  it('does not allocate the last unit to two simultaneous buyers', async () => {
    const sale = await createSale({ stock: 1 });
    const responses = await Promise.all([
      purchase(sale.id),
      purchase(sale.id, 1, otherToken),
    ]);
    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
    expect(await prisma.order.count({ where: { flashSaleId: sale.id } })).toBe(
      1,
    );
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({
      totalQuantity: 1,
      availableQuantity: 0,
      reservedQuantity: 1,
      soldQuantity: 0,
    });
  });

  it.each([
    { reservationStatus: 'CONFIRMED', orderStatus: 'CONFIRMED', expected: 409 },
    { reservationStatus: 'RELEASED', orderStatus: 'CANCELLED', expected: 201 },
    { reservationStatus: 'EXPIRED', orderStatus: 'EXPIRED', expected: 201 },
  ] as const)(
    'counts confirmed purchases but excludes released/expired reservations: $reservationStatus',
    async ({ reservationStatus, orderStatus, expected }) => {
      const sale = await createSale({ maxQuantityPerUser: 1 });
      const first = await purchase(sale.id).expect(201);
      const confirmed = reservationStatus === 'CONFIRMED';
      await prisma.$transaction([
        prisma.order.update({
          where: { id: first.body.id },
          data: { status: orderStatus },
        }),
        prisma.inventoryReservation.update({
          where: { orderId: first.body.id },
          data: { status: reservationStatus },
        }),
        prisma.flashSaleInventory.update({
          where: { flashSaleId: sale.id },
          data: {
            availableQuantity: confirmed ? 9 : 10,
            reservedQuantity: 0,
            soldQuantity: confirmed ? 1 : 0,
          },
        }),
      ]);
      await purchase(sale.id).expect(expected);
    },
  );

  it('enforces inventory balance and non-negative counters in PostgreSQL', async () => {
    const sale = await createSale();
    const where = { flashSaleId: sale.id };
    await expect(
      prisma.flashSaleInventory.update({
        where,
        data: { reservedQuantity: 1 },
      }),
    ).rejects.toThrow(/flash_sale_inventories_balance_check/);
    await expect(
      prisma.flashSaleInventory.update({
        where,
        data: { availableQuantity: -1, reservedQuantity: 11 },
      }),
    ).rejects.toThrow(/flash_sale_inventories_non_negative_check/);
    await expectUnchanged(sale.id);
  });

  it('enforces campaign rules and order/reservation identity in PostgreSQL', async () => {
    const sale = await createSale();
    for (const data of [
      { salePrice: '0.00' },
      { maxQuantityPerUser: 0 },
      { endAt: sale.startAt },
      { name: '   ' },
    ]) {
      await expect(
        prisma.flashSale.update({ where: { id: sale.id }, data }),
      ).rejects.toThrow(/flash_sales_.*_check/);
    }
    const response = await purchase(sale.id).expect(201);
    await expect(
      prisma.inventoryReservation.update({
        where: { orderId: response.body.id },
        data: { userId: otherUserId },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      prisma.inventoryReservation.create({
        data: {
          orderId: response.body.id,
          userId,
          flashSaleId: sale.id,
          quantity: 1,
          expiresAt: new Date(Date.now() + 60_000),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.orderItem.update({
        where: { id: response.body.items[0].id },
        data: { subtotal: '0.01' },
      }),
    ).rejects.toThrow(/order_items_subtotal_check/);
  });
});
