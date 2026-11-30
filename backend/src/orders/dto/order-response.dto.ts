import type { Prisma } from '../../database/generated/prisma/client.js';
import { reservationResponseSelect } from '../../reservations/dto/reservation-response.dto.js';

export const orderResponseSelect = {
  id: true,
  flashSaleId: true,
  status: true,
  totalAmount: true,
  createdAt: true,
  updatedAt: true,
  items: {
    select: {
      id: true,
      productId: true,
      productNameSnapshot: true,
      unitPriceSnapshot: true,
      quantity: true,
      subtotal: true,
    },
  },
  reservation: { select: reservationResponseSelect },
} satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{
  select: typeof orderResponseSelect;
}>;

export function toOrderResponse(order: OrderRow) {
  if (!order.reservation) {
    throw new Error(`Order ${order.id} has no inventory reservation`);
  }
  return {
    ...order,
    totalAmount: order.totalAmount.toFixed(2),
    items: order.items.map((item) => ({
      ...item,
      unitPriceSnapshot: item.unitPriceSnapshot.toFixed(2),
      subtotal: item.subtotal.toFixed(2),
    })),
    reservation: order.reservation,
  };
}

export type OrderResponseDto = ReturnType<typeof toOrderResponse>;
