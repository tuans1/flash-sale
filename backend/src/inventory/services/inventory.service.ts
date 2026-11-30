import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '../../database/generated/prisma/client.js';

@Injectable()
export class InventoryService {
  async reserve(
    tx: Prisma.TransactionClient,
    flashSaleId: string,
    quantity: number,
  ): Promise<void> {
    const { count } = await tx.flashSaleInventory.updateMany({
      where: { flashSaleId, availableQuantity: { gte: quantity } },
      data: {
        availableQuantity: { decrement: quantity },
        reservedQuantity: { increment: quantity },
      },
    });
    if (count !== 1) {
      throw new ConflictException('Insufficient flash sale inventory');
    }
  }
}
