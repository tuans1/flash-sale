import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { FlashSalesController } from './controllers/flash-sales.controller.js';
import { FlashSalesService } from './services/flash-sales.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [FlashSalesController],
  providers: [FlashSalesService],
  exports: [FlashSalesService],
})
export class FlashSalesModule {}
