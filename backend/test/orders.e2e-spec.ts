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

describe('Order flow and Phase 3 concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let userId: string;
  let otherUserId: string;
  let token: string;
  let otherToken: string;
  const saleIds: string[] = [];
  const productIds: string[] = [];
  const extraUserIds: string[] = [];

  const api = () => request(app.getHttpServer());
  const purchase = (id: string, quantity = 1, bearer = token, key?: string) => {
    const operation = api()
      .post(`/flash-sales/${id}/purchase`)
      .auth(bearer, { type: 'bearer' })
      .send({ quantity });
    return key === undefined
      ? operation
      : operation.set('Idempotency-Key', key);
  };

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

  const expectAllocation = async (
    flashSaleId: string,
    stock: number,
    quantity: number,
    orderCount: number,
  ) => {
    expect(
      await prisma.flashSaleInventory.findUnique({ where: { flashSaleId } }),
    ).toMatchObject({
      totalQuantity: stock,
      availableQuantity: stock - quantity,
      reservedQuantity: quantity,
      soldQuantity: 0,
    });
    expect(await prisma.order.count({ where: { flashSaleId } })).toBe(
      orderCount,
    );
    expect(
      await prisma.orderItem.count({ where: { order: { flashSaleId } } }),
    ).toBe(orderCount);
    const reservations = await prisma.inventoryReservation.aggregate({
      where: { flashSaleId, status: 'ACTIVE' },
      _count: true,
      _sum: { quantity: true },
    });
    expect(reservations._count).toBe(orderCount);
    expect(reservations._sum.quantity).toBe(quantity);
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
      where: { id: { in: [userId, otherUserId, ...extraUserIds] } },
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

  it('confirms exactly once and only for the owner', async () => {
    const sale = await createSale({ stock: 3 });
    const order = await purchase(sale.id, 2).expect(201);
    const path = `/orders/${order.body.id}/confirm`;
    await api().post(path).expect(401);
    await api().post(path).auth(otherToken, { type: 'bearer' }).expect(404);
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        api().post(path).auth(token, { type: 'bearer' }).expect(200),
      ),
    );
    for (const response of responses) {
      expect(response.body).toMatchObject({
        status: 'CONFIRMED',
        reservation: { status: 'CONFIRMED' },
      });
    }
    await api()
      .post(`/orders/${order.body.id}/cancel`)
      .auth(token, { type: 'bearer' })
      .expect(409);
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({
      availableQuantity: 1,
      reservedQuantity: 0,
      soldQuantity: 2,
    });
  });

  it('cancels idempotently and restores stock and the purchase limit', async () => {
    const sale = await createSale({ stock: 1, maxQuantityPerUser: 1 });
    const order = await purchase(sale.id).expect(201);
    const path = `/orders/${order.body.id}/cancel`;
    await api().post(path).auth(otherToken, { type: 'bearer' }).expect(404);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        api().post(path).auth(token, { type: 'bearer' }).expect(200),
      ),
    );
    const cancelled = await api()
      .get(`/orders/${order.body.id}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(cancelled.body).toMatchObject({
      status: 'CANCELLED',
      reservation: { status: 'RELEASED' },
    });
    await api()
      .post(`/orders/${order.body.id}/confirm`)
      .auth(token, { type: 'bearer' })
      .expect(409);
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({
      availableQuantity: 1,
      reservedQuantity: 0,
      soldQuantity: 0,
    });
    await purchase(sale.id).expect(201);
  });

  it('rejects late confirmation and expires each reservation only once', async () => {
    const sale = await createSale({ stock: 1, maxQuantityPerUser: 1 });
    const order = await purchase(sale.id).expect(201);
    await prisma.inventoryReservation.update({
      where: { orderId: order.body.id },
      data: {
        createdAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await api()
      .post(`/orders/${order.body.id}/confirm`)
      .auth(token, { type: 'bearer' })
      .expect(409);
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({
      availableQuantity: 0,
      reservedQuantity: 1,
      soldQuantity: 0,
    });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const secondApp = moduleRef.createNestApplication();
    await secondApp.init();
    try {
      const results = await Promise.all(
        Array.from({ length: 5 }, (_, index) =>
          (index % 2 === 0 ? app : secondApp)
            .get(OrdersService)
            .expire(order.body.id),
        ),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
    } finally {
      await secondApp.close();
    }
    const expired = await api()
      .get(`/orders/${order.body.id}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(expired.body).toMatchObject({
      status: 'EXPIRED',
      reservation: { status: 'EXPIRED' },
    });
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({
      availableQuantity: 1,
      reservedQuantity: 0,
      soldQuantity: 0,
    });
    await purchase(sale.id).expect(201);
  });

  it('serializes competing confirmation and cancellation', async () => {
    const sale = await createSale({ stock: 1 });
    const order = await purchase(sale.id).expect(201);
    const responses = await Promise.all(
      ['confirm', 'cancel'].map((action) =>
        api()
          .post(`/orders/${order.body.id}/${action}`)
          .auth(token, { type: 'bearer' }),
      ),
    );
    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([200, 409]);
    const inventory = await prisma.flashSaleInventory.findUniqueOrThrow({
      where: { flashSaleId: sale.id },
    });
    expect(inventory.reservedQuantity).toBe(0);
    expect(inventory.availableQuantity + inventory.soldQuantity).toBe(1);
  });

  it('lets only cancellation or expiration release an overdue reservation', async () => {
    const sale = await createSale({ stock: 1 });
    const order = await purchase(sale.id).expect(201);
    await prisma.inventoryReservation.update({
      where: { orderId: order.body.id },
      data: {
        createdAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const [cancel] = await Promise.all([
      api()
        .post(`/orders/${order.body.id}/cancel`)
        .auth(token, { type: 'bearer' }),
      app.get(OrdersService).expire(order.body.id),
    ]);
    expect([200, 409]).toContain(cancel.status);
    const persisted = await prisma.order.findUniqueOrThrow({
      where: { id: order.body.id },
      include: { reservation: true },
    });
    expect([
      ['CANCELLED', 'RELEASED'],
      ['EXPIRED', 'EXPIRED'],
    ]).toContainEqual([persisted.status, persisted.reservation?.status]);
    expect(
      await prisma.flashSaleInventory.findUnique({
        where: { flashSaleId: sale.id },
      }),
    ).toMatchObject({
      availableQuantity: 1,
      reservedQuantity: 0,
      soldQuantity: 0,
    });
  });

  it('replays a purchase key with its current lifecycle state', async () => {
    const sale = await createSale();
    const key = randomUUID();
    const order = await purchase(sale.id, 1, token, key).expect(201);
    await api()
      .post(`/orders/${order.body.id}/cancel`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const replay = await purchase(sale.id, 1, token, key).expect(201);
    expect(replay.body).toMatchObject({
      id: order.body.id,
      status: 'CANCELLED',
      reservation: { status: 'RELEASED' },
    });
    expect(await prisma.order.count({ where: { flashSaleId: sale.id } })).toBe(
      1,
    );
  });

  it('rejects confirmation if the deadline passes while waiting on inventory', async () => {
    const sale = await createSale({ stock: 1 });
    const order = await purchase(sale.id).expect(201);
    await prisma.inventoryReservation.update({
      where: { orderId: order.body.id },
      data: { expiresAt: new Date(Date.now() + 2_000) },
    });
    let unlock!: () => void;
    let locked!: () => void;
    const hasLock = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const release = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM flash_sale_inventories WHERE flash_sale_id = ${sale.id}::uuid FOR UPDATE`;
        locked();
        await release;
      },
      { timeout: 10_000 },
    );
    await hasLock;
    try {
      const confirming = api()
        .post(`/orders/${order.body.id}/confirm`)
        .auth(token, { type: 'bearer' })
        .then((response) => response);
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      unlock();
      await holder;
      expect((await confirming).status).toBe(409);
      expect(
        await prisma.flashSaleInventory.findUnique({
          where: { flashSaleId: sale.id },
        }),
      ).toMatchObject({
        availableQuantity: 0,
        reservedQuantity: 1,
        soldQuantity: 0,
      });
    } finally {
      unlock();
      await holder;
    }
  }, 15_000);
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
    const key = randomUUID();
    const failure = vi
      .spyOn(app.get(ReservationsService), 'create')
      .mockRejectedValueOnce(new Error('Simulated reservation failure'));
    try {
      await expect(
        app.get(OrdersService).purchase(userId, sale.id, 1, key),
      ).rejects.toThrow('Simulated reservation failure');
      await expectUnchanged(sale.id);
      expect(
        await prisma.orderItem.count({ where: { productId: sale.productId } }),
      ).toBe(0);
    } finally {
      failure.mockRestore();
    }
    await purchase(sale.id, 1, token, key).expect(201);
    await expectAllocation(sale.id, 10, 1, 1);
  });

  it.each(['', 'has space', 'a,b', 'x'.repeat(129)])(
    'rejects invalid Idempotency-Key without persisting: %j',
    async (key) => {
      const sale = await createSale();
      await purchase(sale.id, 1, token, key).expect(400);
      await expectUnchanged(sale.id);
    },
  );

  it('replays the persisted order even after stock, eligibility and purchase limits change', async () => {
    const sale = await createSale({ stock: 1, maxQuantityPerUser: 1 });
    const key = `purchase:${randomUUID()}._retry`;
    const first = await purchase(sale.id, 1, token, key).expect(201);
    await prisma.flashSale.update({
      where: { id: sale.id },
      data: { status: 'ENDED', salePrice: '29.99' },
    });
    await prisma.product.update({
      where: { id: sale.productId },
      data: { status: 'INACTIVE', name: 'Changed product' },
    });
    const replay = await purchase(sale.id, 1, token, key).expect(201);
    expect(replay.body).toEqual(first.body);
    await expectAllocation(sale.id, 1, 1, 1);
  });

  it('rejects reusing a key with a different quantity or campaign', async () => {
    const sale = await createSale();
    const otherSale = await createSale();
    const key = randomUUID();
    await purchase(sale.id, 1, token, key).expect(201);
    for (const [id, quantity] of [
      [sale.id, 2],
      [otherSale.id, 1],
    ] as const) {
      const response = await purchase(id, quantity, token, key).expect(409);
      expect(response.body.message).toBe(
        'Idempotency-Key was already used for a different purchase',
      );
    }
    await expectAllocation(sale.id, 10, 1, 1);
    await expectUnchanged(otherSale.id);
  });

  it('scopes keys to each authenticated user', async () => {
    const sale = await createSale();
    const key = randomUUID();
    const own = await purchase(sale.id, 1, token, key).expect(201);
    const other = await purchase(sale.id, 1, otherToken, key).expect(201);
    expect(own.body.id).not.toBe(other.body.id);
    expect(
      (await purchase(sale.id, 1, otherToken, key).expect(201)).body,
    ).toEqual(other.body);
    await expectAllocation(sale.id, 10, 2, 2);
  });

  it('deduplicates simultaneous retries across two application instances before checking stock', async () => {
    const sale = await createSale({ stock: 1, maxQuantityPerUser: 1 });
    const key = randomUUID();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const secondApp = moduleRef.createNestApplication();
    await secondApp.init();
    try {
      const responses = await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          request(
            index % 2 === 0 ? app.getHttpServer() : secondApp.getHttpServer(),
          )
            .post(`/flash-sales/${sale.id}/purchase`)
            .auth(token, { type: 'bearer' })
            .set('Idempotency-Key', key)
            .send({ quantity: 1 }),
        ),
      );
      expect(responses.map((response) => response.status)).toEqual(
        Array(20).fill(201),
      );
      for (const response of responses) {
        expect(response.body).toEqual(responses[0].body);
      }
      await expectAllocation(sale.id, 1, 1, 1);
    } finally {
      await secondApp.close();
    }
  });

  it('serializes conflicting concurrent uses of a key across different campaigns', async () => {
    const sales = await Promise.all([createSale(), createSale()]);
    const key = randomUUID();
    const responses = await Promise.all(
      sales.map((sale) => purchase(sale.id, 1, token, key)),
    );
    expect(
      responses.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
    for (const [index, response] of responses.entries()) {
      if (response.status === 201) {
        await expectAllocation(sales[index].id, 10, 1, 1);
      } else {
        await expectUnchanged(sales[index].id);
      }
    }
  });

  it('enforces the cumulative user limit under concurrent requests with different keys', async () => {
    const sale = await createSale({ stock: 30, maxQuantityPerUser: 5 });
    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        purchase(sale.id, 2, token, randomUUID()),
      ),
    );
    expect(
      responses.filter((response) => response.status === 201),
    ).toHaveLength(2);
    const rejected = responses.filter((response) => response.status !== 201);
    expect(rejected).toHaveLength(18);
    for (const response of rejected) {
      expect(response.status).toBe(409);
      expect(response.body.message).toBe('Flash sale purchase limit exceeded');
    }
    await expectAllocation(sale.id, 30, 4, 2);
  });

  it('never oversells when many buyers compete for limited inventory', async () => {
    const sale = await createSale({ stock: 10 });
    const buyers = await Promise.all(
      Array.from({ length: 24 }, async () => {
        const user = await prisma.user.create({
          data: { email: `${randomUUID()}@test.local`, passwordHash: 'unused' },
        });
        extraUserIds.push(user.id);
        return app.get(TokenService).issue(user.id);
      }),
    );
    const responses = await Promise.all(
      buyers.map((buyer) =>
        purchase(sale.id, 1, buyer.accessToken, randomUUID()),
      ),
    );
    expect(
      responses.filter((response) => response.status === 201),
    ).toHaveLength(10);
    const rejected = responses.filter((response) => response.status !== 201);
    expect(rejected).toHaveLength(14);
    for (const response of rejected) {
      expect(response.status).toBe(409);
      expect(response.body.message).toBe('Insufficient flash sale inventory');
    }
    await expectAllocation(sale.id, 10, 10, 10);
  });

  it('does not consume a key on a rejected purchase', async () => {
    const unavailable = await createSale({ stock: 0 });
    const available = await createSale();
    const key = randomUUID();
    await purchase(unavailable.id, 1, token, key).expect(409);
    await expectUnchanged(unavailable.id, 0);
    await purchase(available.id, 1, token, key).expect(201);
    await expectAllocation(available.id, 10, 1, 1);
  });

  it('enforces key uniqueness and format in PostgreSQL while preserving unkeyed purchases', async () => {
    const sale = await createSale();
    const key = randomUUID();
    const first = await purchase(sale.id, 1, token, key).expect(201);
    await expect(
      prisma.order.create({
        data: {
          userId,
          flashSaleId: sale.id,
          idempotencyKey: key,
          totalAmount: '19.99',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.order.update({
        where: { id: first.body.id },
        data: { idempotencyKey: '' },
      }),
    ).rejects.toThrow(/orders_idempotency_key_format_check/);
    await purchase(sale.id).expect(201);
    await purchase(sale.id).expect(201);
    expect(
      await prisma.order.count({
        where: { flashSaleId: sale.id, idempotencyKey: null },
      }),
    ).toBe(2);
    await expectAllocation(sale.id, 10, 3, 3);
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
