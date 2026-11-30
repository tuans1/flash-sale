import type { Prisma } from '../../database/generated/prisma/client.js';

export const reservationResponseSelect = {
  id: true,
  quantity: true,
  status: true,
  expiresAt: true,
} satisfies Prisma.InventoryReservationSelect;
