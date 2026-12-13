import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { EmailService } from './email.service.js';
import {
  createEmailSchema,
  emailIdSchema,
  type CreateEmailDto,
} from './email.schema.js';
import type { EmailRecord } from './email.types.js';

@Controller('emails')
export class EmailController {
  constructor(private readonly service: EmailService) {}

  @Post()
  submit(
    @Body({ schema: createEmailSchema }) input: CreateEmailDto,
  ): Promise<EmailRecord> {
    return this.service.submit(input);
  }

  @Get(':id')
  getById(
    @Param('id', { schema: emailIdSchema }) id: string,
  ): Promise<EmailRecord> {
    return this.service.getById(id);
  }
}
