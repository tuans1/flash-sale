import bcrypt from 'bcrypt';
import { DEFAULT_BCRYPT_ROUNDS } from '../../src/auth/services/password.service.js';
import type {
  Prisma,
  PrismaClient,
} from '../../src/database/generated/prisma/client.js';
import {
  LOAD_TEST_USERS,
  SEED_PASSWORD,
  SEED_FLASH_SALES,
  SEED_PRODUCTS,
  SEED_TIMESTAMP,
  SEED_USERS,
  type SeedUser,
} from './data.js';
import { resetDatabase, runWithSeedClient } from './database.js';

// A fixed salt makes the hash, and so the whole dataset, identical on every
// run. Acceptable only because the seed password is public anyway.
const FIXED_SALT = `$2b$${DEFAULT_BCRYPT_ROUNDS}$FlashSaleSeedFixedSalu`;

const timestamps = { createdAt: SEED_TIMESTAMP, updatedAt: SEED_TIMESTAMP };

/**
 * Upserts the dataset by natural or fixed keys, so re-running never duplicates
 * rows and restores seeded rows that tests changed. Rows that are not part of
 * the dataset are left alone; use `--reset` for a database with only seed data.
 */
async function seedDatabase(prisma: PrismaClient): Promise<void> {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, FIXED_SALT);

  await prisma.$transaction(
    async (tx) => {
      for (const { id, ...fields } of Object.values(SEED_PRODUCTS)) {
        await tx.product.upsert({
          where: { id },
          create: { id, ...fields, ...timestamps },
          update: { ...fields, ...timestamps },
        });
      }

      for (const { totalQuantity, ...sale } of Object.values(
        SEED_FLASH_SALES,
      )) {
        await tx.flashSale.upsert({
          where: { id: sale.id },
          create: {
            ...sale,
            ...timestamps,
            inventory: {
              create: {
                totalQuantity,
                availableQuantity: totalQuantity,
                updatedAt: SEED_TIMESTAMP,
              },
            },
          },
          // Replenishing counters or changing a live campaign would invalidate
          // existing purchases. Only reset/reseed starts a fresh scenario.
          update: {},
        });
      }

      const users: SeedUser[] = Object.values(SEED_USERS);
      for (const user of users) {
        const { id: userId } = await tx.user.upsert({
          where: { email: user.email },
          create: {
            id: user.id,
            email: user.email,
            passwordHash,
            ...timestamps,
          },
          update: { passwordHash, updatedAt: SEED_TIMESTAMP },
          select: { id: true },
        });
        await syncCart(tx, userId, user.cart);
      }

      const loadTestEmails = LOAD_TEST_USERS.map(({ email }) => email);
      await tx.user.createMany({
        data: LOAD_TEST_USERS.map((user) => ({
          ...user,
          passwordHash,
          ...timestamps,
        })),
        skipDuplicates: true,
      });
      await tx.user.updateMany({
        where: { email: { in: loadTestEmails } },
        data: { passwordHash, updatedAt: SEED_TIMESTAMP },
      });
      await tx.cart.deleteMany({
        where: { user: { email: { in: loadTestEmails } } },
      });
    },
    { timeout: 30_000 },
  );

  const [users, products, carts, cartItems, flashSales] = await Promise.all([
    prisma.user.count(),
    prisma.product.count(),
    prisma.cart.count(),
    prisma.cartItem.count(),
    prisma.flashSale.count(),
  ]);
  console.log(
    `Seeded. Database now has ${users} users, ${products} products, ` +
      `${carts} carts, ${cartItems} cart items, ${flashSales} flash sales.`,
  );
}

/** Makes the user's cart match the dataset exactly, including "no cart". */
async function syncCart(
  tx: Prisma.TransactionClient,
  userId: string,
  items: SeedUser['cart'],
): Promise<void> {
  if (!items) {
    await tx.cart.deleteMany({ where: { userId } });
    return;
  }

  const { id: cartId } = await tx.cart.upsert({
    where: { userId },
    create: { userId, ...timestamps },
    update: { updatedAt: SEED_TIMESTAMP },
    select: { id: true },
  });

  const productIds = items.map((item) => SEED_PRODUCTS[item.product].id);
  await tx.cartItem.deleteMany({
    where: { cartId, productId: { notIn: productIds } },
  });

  for (const item of items) {
    const productId = SEED_PRODUCTS[item.product].id;
    await tx.cartItem.upsert({
      where: { cartId_productId: { cartId, productId } },
      create: { cartId, productId, quantity: item.quantity, ...timestamps },
      update: { quantity: item.quantity, updatedAt: SEED_TIMESTAMP },
    });
  }
}

await runWithSeedClient(async (prisma) => {
  if (process.argv.includes('--reset')) await resetDatabase(prisma);
  await seedDatabase(prisma);
});
