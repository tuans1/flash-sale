import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { EmailController } from './email.controller.js';
import {
  EMAIL_QUEUE_NAME,
  EmailQueueProducer,
} from './email-queue.producer.js';
import { EmailService } from './email.service.js';
import { EmailJobProducer, EmailRepository } from './email.types.js';
import { PrismaEmailRepository } from './prisma-email.repository.js';

@Module({
  imports: [BullModule.registerQueue({ name: EMAIL_QUEUE_NAME })],
  controllers: [EmailController],
  providers: [
    EmailService,
    {
      provide: EmailJobProducer,
      useClass: EmailQueueProducer,
    },
    {
      provide: EmailRepository,
      useClass: PrismaEmailRepository,
    },
  ],
})
export class EmailModule {}
