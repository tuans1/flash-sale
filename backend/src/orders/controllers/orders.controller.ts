import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import { RateLimit } from '../../rate-limit/rate-limit.decorator.js';
import {
  paginationSchema,
  type PaginationDto,
} from '../../common/dto/pagination.dto.js';
import {
  idempotencyKeySchema,
  purchaseSchema,
  type PurchaseDto,
} from '../dto/purchase.dto.js';
import { OrdersService } from '../services/orders.service.js';

@Controller()
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @RateLimit('purchase')
  @Post('flash-sales/:id/purchase')
  purchase(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: z.uuid() }) flashSaleId: string,
    @Body({ schema: purchaseSchema }) dto: PurchaseDto,
    @Headers('idempotency-key') idempotencyKey: unknown,
  ) {
    const key = idempotencyKeySchema.safeParse(idempotencyKey);
    if (!key.success) {
      throw new BadRequestException(
        key.error.issues.map((issue) => issue.message),
      );
    }
    return this.orders.purchase(userId, flashSaleId, dto.quantity, key.data);
  }

  @Get('orders')
  findAll(
    @CurrentUser('id') userId: string,
    @Query({ schema: paginationSchema }) query: PaginationDto,
  ) {
    return this.orders.findAll(userId, query);
  }

  @Get('orders/:id')
  findById(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    return this.orders.findById(userId, id);
  }

  @Post('orders/:id/confirm')
  @HttpCode(200)
  confirm(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    return this.orders.transition(userId, id, 'CONFIRMED');
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    return this.orders.transition(userId, id, 'CANCELLED');
  }
}
