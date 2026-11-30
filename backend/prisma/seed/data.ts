// Seed dataset for development and testing. Edit this file to change what
// `pnpm db:seed` writes; the seed script itself holds no data.
//
// Campaigns and inventory are created only when absent. Orders and
// reservations are created by the purchase flow, never by the seed.

/** Shared by every seeded user. Seed data is public, so never reuse it elsewhere. */
export const SEED_PASSWORD = 'Password123!';

/** Seeded rows get fixed timestamps so list ordering is predictable. */
export const SEED_TIMESTAMP = new Date('2026-01-01T00:00:00.000Z');

export const LOAD_TEST_USER_COUNT = 1000;

/** Builds a stable, valid v4-shaped UUID: `seedId('20000000', 3)` -> 20000000-0000-4000-8000-000000000003. */
export function seedId(prefix: string, n: number): string {
  return `${prefix}-0000-4000-8000-${n.toString().padStart(12, '0')}`;
}

type ProductStatus = 'ACTIVE' | 'INACTIVE';

export interface SeedProduct {
  id: string;
  name: string;
  description: string | null;
  /** Decimal(12,2) as a string, never a float. */
  price: string;
  status: ProductStatus;
}

const product = (
  n: number,
  name: string,
  price: string,
  status: ProductStatus,
  description: string | null,
): SeedProduct => ({
  id: seedId('20000000', n),
  name,
  description,
  price,
  status,
});

export const SEED_PRODUCTS = {
  headphones: product(
    1,
    'Sony WH-1000XM5 Wireless Noise Cancelling Headphones',
    '399.99',
    'ACTIVE',
    'Over-ear Bluetooth headphones with adaptive noise cancelling and 30-hour battery life.',
  ),
  earbuds: product(
    2,
    'Apple AirPods Pro (2nd generation)',
    '249.00',
    'ACTIVE',
    'In-ear wireless earbuds with active noise cancellation and a USB-C MagSafe case.',
  ),
  powerBank: product(
    3,
    'Anker PowerCore 10000 Power Bank',
    '25.99',
    'ACTIVE',
    'Compact 10,000 mAh portable charger with fast charging.',
  ),
  mouse: product(
    4,
    'Logitech MX Master 3S Wireless Mouse',
    '99.99',
    'ACTIVE',
    'Ergonomic mouse with 8K DPI sensor and quiet clicks.',
  ),
  ssd: product(
    5,
    'Samsung 990 PRO 2TB NVMe SSD',
    '169.99',
    'ACTIVE',
    'PCIe 4.0 internal solid state drive, up to 7,450 MB/s read.',
  ),
  console: product(
    6,
    'Nintendo Switch OLED Model',
    '349.99',
    'ACTIVE',
    'Handheld and docked game console with a 7-inch OLED screen.',
  ),
  coffee: product(
    7,
    'Cà phê hòa tan Trung Nguyên G7 3in1 (50 gói)',
    '12.50',
    'ACTIVE',
    'Vietnamese instant coffee, box of 50 sachets.',
  ),
  laptop: product(
    8,
    'Apple MacBook Pro 16-inch (M4 Max, 1TB)',
    '3999.00',
    'ACTIVE',
    'High-end laptop with the M4 Max chip and 1TB of storage.',
  ),
  cable: product(9, 'USB-C to USB-C Cable 1m', '9.99', 'ACTIVE', null),
  freeGift: product(
    10,
    'Flash Sale Tote Bag (Free Gift)',
    '0.00',
    'ACTIVE',
    'Promotional canvas tote bag.',
  ),
  // Deactivated after users had already added it to carts.
  discontinued: product(
    11,
    'Xiaomi Mi Band 7',
    '39.99',
    'INACTIVE',
    'Fitness tracker with a 1.62-inch AMOLED display.',
  ),
  // Never activated: new products start INACTIVE.
  comingSoon: product(
    12,
    'Dyson V15 Detect Cordless Vacuum',
    '749.99',
    'INACTIVE',
    'Cordless vacuum with laser dust detection.',
  ),
} satisfies Record<string, SeedProduct>;

type ProductKey = keyof typeof SEED_PRODUCTS;

interface SeedFlashSale {
  id: string;
  name: string;
  productId: string;
  salePrice: string;
  startAt: Date;
  endAt: Date;
  status: 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'CANCELLED';
  maxQuantityPerUser: number;
  totalQuantity: number;
}

const activeSale = {
  productId: SEED_PRODUCTS.headphones.id,
  salePrice: '199.99',
  startAt: new Date('2020-01-01T00:00:00.000Z'),
  endAt: new Date('2099-01-01T00:00:00.000Z'),
  status: 'ACTIVE',
  maxQuantityPerUser: 2,
  totalQuantity: 100,
} satisfies Omit<SeedFlashSale, 'id' | 'name'>;

const futurePeriod = {
  startAt: new Date('2099-01-01T00:00:00.000Z'),
  endAt: new Date('2100-01-01T00:00:00.000Z'),
};
const pastPeriod = {
  startAt: new Date('2019-01-01T00:00:00.000Z'),
  endAt: new Date('2020-01-01T00:00:00.000Z'),
};

export const SEED_FLASH_SALES = {
  active: { ...activeSale, id: seedId('30000000', 1), name: 'Active sale' },
  lowStock: {
    ...activeSale,
    id: seedId('30000000', 2),
    name: 'Low stock sale',
    totalQuantity: 3,
    maxQuantityPerUser: 5,
  },
  soldOut: {
    ...activeSale,
    id: seedId('30000000', 3),
    name: 'Empty inventory sale',
    totalQuantity: 0,
  },
  scheduled: {
    ...activeSale,
    ...futurePeriod,
    id: seedId('30000000', 4),
    name: 'Scheduled sale',
    status: 'SCHEDULED',
  },
  ended: {
    ...activeSale,
    ...pastPeriod,
    id: seedId('30000000', 5),
    name: 'Ended sale',
    status: 'ENDED',
  },
  cancelled: {
    ...activeSale,
    id: seedId('30000000', 6),
    name: 'Cancelled sale',
    status: 'CANCELLED',
  },
  inactiveProduct: {
    ...activeSale,
    id: seedId('30000000', 7),
    name: 'Inactive product sale',
    productId: SEED_PRODUCTS.discontinued.id,
    salePrice: '19.99',
  },
  notStarted: {
    ...activeSale,
    ...futurePeriod,
    id: seedId('30000000', 8),
    name: 'Active status before start',
  },
  elapsed: {
    ...activeSale,
    ...pastPeriod,
    id: seedId('30000000', 9),
    name: 'Active status after end',
  },
  draft: {
    ...activeSale,
    id: seedId('30000000', 10),
    name: 'Draft sale',
    status: 'DRAFT',
  },
} satisfies Record<string, SeedFlashSale>;

export interface SeedUser {
  id: string;
  email: string;
  /**
   * `undefined`: the user has no cart (carts are created lazily).
   * `[]`: the user has a cart with no items.
   */
  cart?: { product: ProductKey; quantity: number }[];
}

export const SEED_USERS = {
  // Normal flow: several active products in the cart.
  alice: {
    id: seedId('10000000', 1),
    email: 'alice@flash-sale.test',
    cart: [
      { product: 'headphones', quantity: 1 },
      { product: 'powerBank', quantity: 2 },
      { product: 'coffee', quantity: 3 },
    ],
  },
  // Revalidation: the cart holds a product that has since become INACTIVE.
  bob: {
    id: seedId('10000000', 2),
    email: 'bob@flash-sale.test',
    cart: [
      { product: 'discontinued', quantity: 1 },
      { product: 'mouse', quantity: 1 },
    ],
  },
  // A cart row that exists but is empty.
  carol: {
    id: seedId('10000000', 3),
    email: 'carol@flash-sale.test',
    cart: [],
  },
  // No cart yet: the first cart operation must create it.
  dave: {
    id: seedId('10000000', 4),
    email: 'dave@flash-sale.test',
  },
  // Price and quantity boundaries: free item, most expensive item, larger quantity.
  erin: {
    id: seedId('10000000', 5),
    email: 'erin@flash-sale.test',
    cart: [
      { product: 'freeGift', quantity: 1 },
      { product: 'laptop', quantity: 1 },
      { product: 'cable', quantity: 10 },
    ],
  },
} satisfies Record<string, SeedUser>;

/** loadtest-0001@flash-sale.test ... for k6 and concurrency tests. No carts. */
export const LOAD_TEST_USERS = Array.from(
  { length: LOAD_TEST_USER_COUNT },
  (_, i) => ({
    id: seedId('11000000', i + 1),
    email: `loadtest-${String(i + 1).padStart(4, '0')}@flash-sale.test`,
  }),
);
