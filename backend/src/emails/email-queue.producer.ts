import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import type { Environment } from '../config/environment.js';
import { EmailJobProducer, type EmailJobData } from './email.types.js';

export const EMAIL_QUEUE_NAME = 'email-delivery';
export const EMAIL_JOB_NAME = 'send-email';

/**
 * Adapter bàn giao email từ service sang BullMQ.
 *
 * Email ID là stable job ID và correlation ID. Retry policy được gắn trực tiếp
 * vào job, còn completed/failed job được giữ lại để inspection và recovery.
 */
@Injectable()
export class EmailQueueProducer extends EmailJobProducer {
  private readonly logger = new Logger(EmailQueueProducer.name);

  constructor(
    @InjectQueue(EMAIL_QUEUE_NAME)
    private readonly queue: Queue<EmailJobData, void, typeof EMAIL_JOB_NAME>,
    private readonly config: ConfigService<Environment, true>,
  ) {
    super();
  }

  async enqueue(email: EmailJobData): Promise<void> {
    await this.add(email);
  }

  async replay(email: EmailJobData): Promise<void> {
    const existing = await this.queue.getJob(email.emailId);

    if (existing) {
      // Job đang chạy hoặc đã hoàn tất không được xóa; replay chỉ thay thế job
      // failed bằng execution có retry budget mới.
      if ((await existing.getState()) !== 'failed') {
        throw new Error(
          `Email job ${email.emailId} cannot be replayed from ${await existing.getState()}`,
        );
      }

      await existing.remove();
    }

    await this.add(email);
  }

  private async add(email: EmailJobData): Promise<void> {
    await this.queue.add(EMAIL_JOB_NAME, email, {
      // Stable ID giảm duplicate trong thời gian BullMQ còn giữ job, nhưng
      // không chứng minh SMTP được thực thi đúng một lần.
      jobId: email.emailId,
      attempts: this.config.get('EMAIL_JOB_MAX_ATTEMPTS', { infer: true }),
      backoff: {
        type: 'exponential',
        delay: this.config.get('EMAIL_JOB_BACKOFF_MS', { infer: true }),
      },
      removeOnFail: false,
      removeOnComplete: false,
    });

    this.logger.log({
      message: 'Email job enqueued',
      emailId: email.emailId,
      correlationId: email.correlationId,
      jobId: email.emailId,
    });
  }
}
