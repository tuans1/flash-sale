import { Inject, Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';
import {
  EMAIL_PROVIDER,
  EmailRepository,
  ProviderDeliveryError,
  type EmailJobData,
  type EmailJobExecution,
  type EmailProvider,
} from './email.types.js';

@Injectable()
export class EmailJobProcessor {
  private readonly logger = new Logger(EmailJobProcessor.name);

  constructor(
    private readonly repository: EmailRepository,
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
  ) {}

  async process(
    job: EmailJobData,
    execution: EmailJobExecution = { attemptNumber: 1, maxAttempts: 1 },
  ): Promise<void> {
    const email = await this.repository.findById(job.emailId);

    if (!email) {
      throw new Error(`Email ${job.emailId} was not found`);
    }

    if (email.status === 'SENT' || email.status === 'FAILED') {
      this.logger.log({
        message: 'Email job skipped because durable state is terminal',
        emailId: email.id,
        correlationId: job.correlationId,
        status: email.status,
      });
      return;
    }

    if (email.status === 'PENDING') {
      const processing = await this.repository.markProcessing(email.id);

      if (!processing) {
        this.logger.log({
          message: 'Email job skipped because another worker advanced state',
          emailId: email.id,
          correlationId: job.correlationId,
        });
        return;
      }
    }

    this.logger.log({
      message: 'Email delivery started',
      emailId: email.id,
      correlationId: job.correlationId,
    });

    let providerMessageId: string | null;

    try {
      const result = await this.provider.send(email);
      providerMessageId = result.messageId;
    } catch (error: unknown) {
      const providerError =
        error instanceof ProviderDeliveryError
          ? error
          : new ProviderDeliveryError(
              'PERMANENT',
              error instanceof Error
                ? error.message
                : 'Unknown SMTP delivery error',
              { cause: error },
            );

      try {
        const exhausted = execution.attemptNumber >= execution.maxAttempts;

        if (providerError.category === 'TRANSIENT' && !exhausted) {
          await this.repository.markRetryPending(
            email.id,
            providerError.category,
            providerError.message,
          );
        } else {
          await this.repository.markFailed(
            email.id,
            providerError.category,
            providerError.message,
          );
        }
      } catch (stateError: unknown) {
        throw new Error(
          `SMTP delivery failed and email ${email.id} state could not be recorded`,
          { cause: stateError },
        );
      }

      if (providerError.category === 'PERMANENT') {
        throw new UnrecoverableError(
          `Email ${email.id} failed permanently: ${providerError.message}`,
        );
      }

      throw new Error(`Email ${email.id} could not be delivered`, {
        cause: providerError,
      });
    }

    await this.repository.markSent(email.id, providerMessageId);
  }
}
