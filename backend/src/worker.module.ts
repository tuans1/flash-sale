import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/environment.js';
import { EmailJobProcessor } from './emails/email-job.processor.js';
import { EmailWorker } from './emails/email.worker.js';
import { EMAIL_PROVIDER, EmailRepository } from './emails/email.types.js';
import { PrismaEmailRepository } from './emails/prisma-email.repository.js';
import { SmtpEmailProvider } from './emails/smtp-email.provider.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { QueueModule } from './queue/queue.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnvironment,
    }),
    PrismaModule,
    QueueModule,
  ],
  providers: [
    EmailWorker,
    EmailJobProcessor,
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
export class WorkerModule {}
