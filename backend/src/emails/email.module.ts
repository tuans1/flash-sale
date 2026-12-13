import { Module } from '@nestjs/common';
import { EmailController } from './email.controller.js';
import { EmailService } from './email.service.js';
import { EMAIL_PROVIDER, EmailRepository } from './email.types.js';
import { PrismaEmailRepository } from './prisma-email.repository.js';
import { SmtpEmailProvider } from './smtp-email.provider.js';

@Module({
  controllers: [EmailController],
  providers: [
    EmailService,
    {
      provide: EmailRepository,
      useClass: PrismaEmailRepository,
    },
    {
      provide: EMAIL_PROVIDER,
      useClass: SmtpEmailProvider,
    },
  ],
})
export class EmailModule {}
