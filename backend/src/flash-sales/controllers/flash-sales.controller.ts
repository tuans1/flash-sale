import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  paginationSchema,
  type PaginationDto,
} from '../../common/dto/pagination.dto.js';
import { FlashSalesService } from '../services/flash-sales.service.js';

@Controller('flash-sales')
export class FlashSalesController {
  constructor(private readonly flashSales: FlashSalesService) {}

  @Get()
  findAll(@Query({ schema: paginationSchema }) query: PaginationDto) {
    return this.flashSales.findAll(query);
  }

  @Get(':id')
  findById(@Param('id', { schema: z.uuid() }) id: string) {
    return this.flashSales.findById(id);
  }
}
