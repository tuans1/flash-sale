import type { Prisma } from '../../database/generated/prisma/client.js';

// The only User columns that may leave the service. passwordHash is never
// selected, so it cannot reach a response or a log by accident.
export const userResponseSelect = {
  id: true,
  email: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserSelect;

export type UserResponseDto = Prisma.UserGetPayload<{
  select: typeof userResponseSelect;
}>;
