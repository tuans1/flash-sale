import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../database/generated/prisma/client.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  const prisma = {
    user: { create: vi.fn(), findUnique: vi.fn() },
  };
  const service = new UsersService(prisma as unknown as PrismaService);
  const user = {
    id: '6f1c2e9a-8a52-4d8e-9a3e-0d6c7c5b1e11',
    email: 'alice@example.com',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const publicSelect = {
    id: true,
    email: true,
    createdAt: true,
    updatedAt: true,
  };

  beforeEach(() => vi.resetAllMocks());

  describe('create', () => {
    it('stores the given hash and selects no password hash back', async () => {
      prisma.user.create.mockResolvedValue(user);

      await expect(service.create(user.email, 'hash')).resolves.toBe(user);
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: { email: user.email, passwordHash: 'hash' },
        select: publicSelect,
      });
    });

    it('maps a unique violation to 409', async () => {
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: Prisma.prismaVersion.client,
        }),
      );

      await expect(service.create(user.email, 'hash')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rethrows unexpected errors', async () => {
      const failure = new Error('connection lost');
      prisma.user.create.mockRejectedValue(failure);

      await expect(service.create(user.email, 'hash')).rejects.toBe(failure);
    });
  });

  describe.each([
    ['findById', 'id', user.id],
    ['findByEmail', 'email', user.email],
  ] as const)('%s', (method, field, value) => {
    it('returns the user without passwordHash', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(service[method](value)).resolves.toBe(user);
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { [field]: value },
        select: publicSelect,
      });
    });

    it('throws 404 when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service[method](value)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findCredentials', () => {
    it('separates the hash from the user', async () => {
      prisma.user.findUnique.mockResolvedValue({ ...user, passwordHash: 'h' });

      await expect(service.findCredentials(user.email)).resolves.toEqual({
        user,
        passwordHash: 'h',
      });
    });

    it('returns null for an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.findCredentials(user.email)).resolves.toBeNull();
    });
  });
});
