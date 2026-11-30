import { Module } from '@nestjs/common';
import { InventoryService } from './services/inventory.service.js';

@Module({
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
