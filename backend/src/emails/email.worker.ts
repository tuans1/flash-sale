import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import type { Job, Worker } from 'bullmq';
import type { Environment } from '../config/environment.js';
import { WORKER_BULL_CONFIG } from '../queue/queue.module.js';
import { EmailJobProcessor } from './email-job.processor.js';
import { EMAIL_QUEUE_NAME } from './email-queue.producer.js';
import type { EmailJobData } from './email.types.js';

/**
 * Worker BullMQ chạy trong process riêng với API.
 *
 * WorkerHost chuyển job và metadata retry hiện tại vào EmailJobProcessor,
 * đồng thời ghi lifecycle event để correlation với email bền vững.
 */
@Injectable()
@Processor(
  { name: EMAIL_QUEUE_NAME, configKey: WORKER_BULL_CONFIG },
  { autorun: false },
)
export class EmailWorker
  extends WorkerHost<Worker<EmailJobData, void>>
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(EmailWorker.name);

  constructor(
    private readonly processor: EmailJobProcessor,
    private readonly config: ConfigService<Environment, true>,
  ) {
    super();
  }

  async onApplicationBootstrap(): Promise<void> {
    // Concurrency giới hạn số job đồng thời trong process này; nó không tạo
    // thêm thread hoặc process.
    this.worker.concurrency = this.config.get('WORKER_CONCURRENCY', {
      infer: true,
    });

    void this.worker.run().catch((error: unknown) => {
      this.logger.error({
        message: 'Email worker stopped unexpectedly',
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  async process(job: Job<EmailJobData, void>): Promise<void> {
    await this.processor.process(job.data, {
      // attemptsMade chỉ đếm attempt đã thất bại trước execution hiện tại.
      attemptNumber: job.attemptsMade + 1,
      maxAttempts: job.opts.attempts ?? 1,
    });
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<EmailJobData, void>): void {
    this.logger.log({
      message: 'Email job completed',
      jobId: job.id,
      emailId: job.data.emailId,
      correlationId: job.data.correlationId,
    });
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<EmailJobData, void> | undefined, error: Error): void {
    this.logger.error({
      message: 'Email job failed',
      jobId: job?.id,
      emailId: job?.data.emailId,
      correlationId: job?.data.correlationId,
      error: error.message,
    });
  }

  @OnWorkerEvent('error')
  onError(error: Error): void {
    this.logger.error({
      message: 'Email worker encountered an error',
      error: error.message,
    });
  }
}
