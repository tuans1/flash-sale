import type { INestApplication } from '@nestjs/common';
import { TokenService } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { createClient } from '@redis/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';

// Must be set before AppModule (and ConfigModule) is imported.
const prefix = `flash-sale-e2e:${randomUUID()}:`;
Object.assign(process.env, {
  REDIS_KEY_PREFIX: prefix,
  RATE_LIMIT_AUTH_LIMIT: '2',
  RATE_LIMIT_PURCHASE_LIMIT: '2',
  FLASH_SALE_CACHE_TTL_MS: '60000',
});
const { AppModule } = await import('../src/app.module.js');
const { PrismaService } = await import('../src/database/prisma.service.js');

// Real PostgreSQL and Redis; rows and Redis keys are removed in afterAll.
describe('Phase 4 rate limiting and caching (e2e)', () => {
  let app: INestApplication<App>;
  let secondApp: INestApplication<App>;
  let prisma: InstanceType<typeof PrismaService>;
  const userIds: string[] = [];
  let saleId: string;
  let productId: string;

  const createApp = async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const instance = moduleRef.createNestApplication<INestApplication<App>>();
    await instance.init();
    return instance;
  };
  const createToken = async () => {
    const user = await prisma.user.create({
      data: { email: `${randomUUID()}@test.local`, passwordHash: 'unused' },
    });
    userIds.push(user.id);
    return (await app.get(TokenService).issue(user.id)).accessToken;
  };
  const purchase = (
    target: INestApplication<App>,
    token: string,
    id = saleId,
  ) =>
    request(target.getHttpServer())
      .post(`/flash-sales/${id}/purchase`)
      .auth(token, { type: 'bearer' })
      .send({ quantity: 1 });

  beforeAll(async () => {
    [app, secondApp] = await Promise.all([createApp(), createApp()]);
    prisma = app.get(PrismaService);
    const product = await prisma.product.create({
      data: { name: 'Cached product', price: '10.00', status: 'ACTIVE' },
    });
    productId = product.id;
    const sale = await prisma.flashSale.create({
      data: {
        productId,
        name: 'Cached sale',
        salePrice: '5.00',
        status: 'ACTIVE',
        startAt: new Date(Date.now() - 60_000),
        endAt: new Date(Date.now() + 3_600_000),
        maxQuantityPerUser: 5,
        inventory: { create: { totalQuantity: 10, availableQuantity: 10 } },
      },
    });
    saleId = sale.id;
  });

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { flashSaleId: saleId } });
    await prisma.flashSaleInventory.deleteMany({
      where: { flashSaleId: saleId },
    });
    await prisma.flashSale.deleteMany({ where: { id: saleId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await Promise.all([app.close(), secondApp.close()]);

    const redis = createClient({ url: process.env.REDIS_URL });
    await redis.connect();
    for await (const keys of redis.scanIterator({ MATCH: `${prefix}*` })) {
      if (keys.length > 0) await redis.del(keys);
    }
    await redis.close();
  });

  it('limits login and register together per IP, with Retry-After', async () => {
    const credentials = { email: `${randomUUID()}@test.local`, password: 'x' };
    const api = () => request(app.getHttpServer());
    await api().post('/auth/login').send(credentials).expect(401);
    await api().post('/auth/login').send(credentials).expect(401);

    const limited = await api()
      .post('/auth/login')
      .send(credentials)
      .expect(429);
    expect(Number(limited.headers['retry-after-auth'])).toBeGreaterThan(0);
    await api().post('/auth/register').send(credentials).expect(429);
    // Other public routes only use the global limit.
    await api().get('/').expect(200);
  });

  it('shares purchase limits per user across application instances', async () => {
    const [token, otherToken] = await Promise.all([
      createToken(),
      createToken(),
    ]);
    const unknownSale = randomUUID();
    await purchase(app, token, unknownSale).expect(404);
    await purchase(secondApp, token, unknownSale).expect(404);
    await purchase(app, token, unknownSale).expect(429);
    await purchase(secondApp, otherToken, unknownSale).expect(404);
  });

  it('serves cached campaign reads while purchases still use PostgreSQL stock', async () => {
    const token = await createToken();
    const read = () =>
      request(app.getHttpServer())
        .get(`/flash-sales/${saleId}`)
        .auth(token, { type: 'bearer' })
        .expect(200);

    expect((await read()).body.inventory.availableQuantity).toBe(10);
    await prisma.flashSaleInventory.update({
      where: { flashSaleId: saleId },
      data: { availableQuantity: 0, reservedQuantity: 10 },
    });
    // Cached for the TTL (here 60 s), on the other instance too.
    expect((await read()).body.inventory.availableQuantity).toBe(10);
    const fromSecond = await request(secondApp.getHttpServer())
      .get(`/flash-sales/${saleId}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(fromSecond.body.inventory.availableQuantity).toBe(10);

    const rejected = await purchase(app, token).expect(409);
    expect(rejected.body.message).toBe('Insufficient flash sale inventory');
    expect(await prisma.order.count({ where: { flashSaleId: saleId } })).toBe(
      0,
    );
  });
});
