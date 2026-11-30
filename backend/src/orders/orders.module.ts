import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { FlashSalesModule } from '../flash-sales/flash-sales.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ReservationsModule } from '../reservations/reservations.module.js';
import { OrdersController } from './controllers/orders.controller.js';
import { OrdersService } from './services/orders.service.js';

@Module({
  imports: [
    DatabaseModule,
    FlashSalesModule,
    InventoryModule,
    ReservationsModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}
