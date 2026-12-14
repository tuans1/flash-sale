import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { EmailJobProducer, type EmailJobData } from './email.types.js';

export const EMAIL_QUEUE_NAME = 'email-delivery';
export const EMAIL_JOB_NAME = 'send-email';

@Injectable()
export class EmailQueueProducer extends EmailJobProducer {
  private readonly logger = new Logger(EmailQueueProducer.name);

  constructor(
    @InjectQueue(EMAIL_QUEUE_NAME)
    private readonly queue: Queue<EmailJobData, void, typeof EMAIL_JOB_NAME>,
  ) {
    super();
  }

  async enqueue(email: EmailJobData): Promise<void> {
    await this.queue.add(EMAIL_JOB_NAME, email, {
      jobId: email.emailId,
      attempts: 1,
    });

    this.logger.log({
      message: 'Email job enqueued',
      emailId: email.emailId,
      correlationId: email.correlationId,
      jobId: email.emailId,
    });
  }
}
