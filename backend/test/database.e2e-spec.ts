import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { validateEnv } from '../src/config/env.validation.js';
import { DatabaseModule } from '../src/database/database.module.js';
import { PrismaService } from '../src/database/prisma.service.js';

// Runs against a real, migrated PostgreSQL database (DATABASE_URL).
// Every row it creates is removed in afterAll.

async function createDatabaseContext(): Promise<TestingModule> {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
      DatabaseModule,
    ],
  }).compile();
  await moduleRef.init();
  return moduleRef;
}

describe('Database (e2e)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  const runId = randomUUID();
  const productIds: string[] = [];
  const userIds: string[] = [];

  const createUser = async () => {
    const user = await prisma.user.create({
      data: { email: `${randomUUID()}@test.local`, passwordHash: 'hash' },
    });
    userIds.push(user.id);
    return user;
  };

  const createProduct = async (price = '10.00') => {
    const product = await prisma.product.create({
      data: { name: `test-${runId}`, price },
    });
    productIds.push(product.id);
    return product;
  };

  beforeAll(async () => {
    moduleRef = await createDatabaseContext();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    // Users first: their carts and cart items cascade, which unblocks product deletion.
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await moduleRef.close();
  });

  describe('schema defaults', () => {
    it('generates UUID primary keys in the database and defaults products to INACTIVE', async () => {
      const product = await createProduct('19.99');

      expect(product.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(product.status).toBe('INACTIVE');
      expect(product.price.toString()).toBe('19.99');
    });
  });

  describe('CHECK constraints from the migration', () => {
    it('rejects a negative price', async () => {
      await expect(createProduct('-0.01')).rejects.toThrow(
        /products_price_non_negative_check/,
      );
    });

    it('rejects a blank product name', async () => {
      await expect(
        prisma.product.create({ data: { name: '   ', price: '1.00' } }),
      ).rejects.toThrow(/products_name_not_blank_check/);
    });

    it('rejects an email that is not trimmed and lowercased', async () => {
      await expect(
        prisma.user.create({
          data: { email: `Mixed-${runId}@Test.local`, passwordHash: 'hash' },
        }),
      ).rejects.toThrow(/users_email_normalized_check/);
    });

    it('rejects a cart item quantity of zero', async () => {
      const user = await createUser();
      const product = await createProduct();

      await expect(
        prisma.cart.create({
          data: {
            userId: user.id,
            items: { create: { productId: product.id, quantity: 0 } },
          },
        }),
      ).rejects.toThrow(/cart_items_quantity_positive_check/);
    });
  });

  describe('relations', () => {
    it('allows only one cart per user and one row per product in a cart', async () => {
      const user = await createUser();
      const product = await createProduct();
      const cart = await prisma.cart.create({
        data: {
          userId: user.id,
          items: { create: { productId: product.id, quantity: 1 } },
        },
      });

      await expect(
        prisma.cart.create({ data: { userId: user.id } }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await expect(
        prisma.cartItem.create({
          data: { cartId: cart.id, productId: product.id, quantity: 2 },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('restricts deleting a product in a cart, and cascades user deletion to cart and items', async () => {
      const user = await createUser();
      const product = await createProduct();
      const cart = await prisma.cart.create({
        data: {
          userId: user.id,
          items: { create: { productId: product.id, quantity: 3 } },
        },
      });

      await expect(
        prisma.product.delete({ where: { id: product.id } }),
      ).rejects.toMatchObject({ code: 'P2003' });

      await prisma.user.delete({ where: { id: user.id } });

      await expect(
        prisma.cart.findUnique({ where: { id: cart.id } }),
      ).resolves.toBeNull();
      await expect(
        prisma.cartItem.count({ where: { cartId: cart.id } }),
      ).resolves.toBe(0);
    });
  });
});

describe('PrismaService lifecycle (e2e)', () => {
  it('disconnects when the application closes', async () => {
    const moduleRef = await createDatabaseContext();
    const prisma = moduleRef.get(PrismaService);
    await expect(prisma.$queryRaw`SELECT 1`).resolves.toBeDefined();
    const disconnect = vi.spyOn(prisma, '$disconnect');

    await moduleRef.close();

    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('fails startup when the database is unreachable', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [DatabaseModule],
    })
      .useMocker((token) =>
        token === ConfigService
          ? { getOrThrow: () => 'postgres://user:pass@127.0.0.1:1/none' }
          : undefined,
      )
      .compile();

    await expect(moduleRef.init()).rejects.toThrow();
    await moduleRef.close().catch(() => undefined);
  });
});
