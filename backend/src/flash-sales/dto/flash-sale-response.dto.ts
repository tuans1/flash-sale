import type { Prisma } from '../../database/generated/prisma/client.js';

export const flashSaleResponseSelect = {
  id: true,
  name: true,
  salePrice: true,
  startAt: true,
  endAt: true,
  status: true,
  maxQuantityPerUser: true,
  product: {
    select: { id: true, name: true, description: true, status: true },
  },
  inventory: {
    select: {
      totalQuantity: true,
      availableQuantity: true,
      reservedQuantity: true,
      soldQuantity: true,
    },
  },
} satisfies Prisma.FlashSaleSelect;

export type FlashSaleRow = Prisma.FlashSaleGetPayload<{
  select: typeof flashSaleResponseSelect;
}>;

export function toFlashSaleResponse(sale: FlashSaleRow) {
  return { ...sale, salePrice: sale.salePrice.toFixed(2) };
}

export type FlashSaleResponseDto = ReturnType<typeof toFlashSaleResponse>;
