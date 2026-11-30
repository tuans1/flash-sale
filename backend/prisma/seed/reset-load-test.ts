import { SEED_FLASH_SALES } from './data.js';
import { runWithSeedClient } from './database.js';

/**
 * Restores the seeded "Active sale" campaign (the k6 purchase target) to its
 * seeded stock: deletes its orders (cascading to items and reservations) and
 * resets its inventory counters. Other data is untouched, unlike db:reseed.
 * Same local-database safety rules as seed/reset.
 */
const { id, totalQuantity } = SEED_FLASH_SALES.active;

await runWithSeedClient(async (prisma) => {
  const [orders, inventory] = await prisma.$transaction([
    prisma.order.deleteMany({ where: { flashSaleId: id } }),
    prisma.flashSaleInventory.updateMany({
      where: { flashSaleId: id },
      data: {
        totalQuantity,
        availableQuantity: totalQuantity,
        reservedQuantity: 0,
        soldQuantity: 0,
      },
    }),
  ]);
  if (inventory.count !== 1) {
    throw new Error('Load-test campaign not found. Run pnpm db:seed first.');
  }
  console.log(
    `Load-test campaign ${id} restored to ${totalQuantity} units (${orders.count} orders removed).`,
  );
});
