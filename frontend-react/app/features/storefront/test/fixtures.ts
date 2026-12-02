import type {
  FlashSale,
  Order,
} from "~/features/storefront/types/storefront.types";

export const now = Date.parse("2026-12-03T10:00:00.000Z");
export const userId = "10000000-0000-4000-8000-000000000001";

export const sale: FlashSale = {
  id: "30000000-0000-4000-8000-000000000001",
  name: "Demo campaign",
  salePrice: "199.99",
  startAt: "2026-12-03T09:00:00.000Z",
  endAt: "2026-12-03T12:00:00.000Z",
  status: "ACTIVE",
  maxQuantityPerUser: 2,
  product: {
    id: "20000000-0000-4000-8000-000000000001",
    name: "Demo product",
    description: null,
    status: "ACTIVE",
  },
  inventory: {
    totalQuantity: 100,
    availableQuantity: 99,
    reservedQuantity: 1,
    soldQuantity: 0,
  },
};

export const order: Order = {
  id: "40000000-0000-4000-8000-000000000001",
  flashSaleId: sale.id,
  status: "PENDING",
  totalAmount: "199.99",
  createdAt: new Date(now).toISOString(),
  updatedAt: new Date(now).toISOString(),
  items: [
    {
      id: "50000000-0000-4000-8000-000000000001",
      productId: sale.product.id,
      productNameSnapshot: sale.product.name,
      unitPriceSnapshot: sale.salePrice,
      quantity: 1,
      subtotal: "199.99",
    },
  ],
  reservation: {
    id: "60000000-0000-4000-8000-000000000001",
    quantity: 1,
    status: "ACTIVE",
    expiresAt: new Date(now + 15 * 60_000).toISOString(),
  },
};
