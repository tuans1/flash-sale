import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EMAIL_PROVIDER,
  EmailRepository,
  type EmailJobData,
  type EmailProvider,
} from './email.types.js';

@Injectable()
export class EmailJobProcessor {
  private readonly logger = new Logger(EmailJobProcessor.name);

  constructor(
    private readonly repository: EmailRepository,
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
  ) {}

  async process(job: EmailJobData): Promise<void> {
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
      await this.repository.markProcessing(email.id);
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
      const message =
        error instanceof Error ? error.message : 'Unknown SMTP delivery error';

      try {
        await this.repository.markFailed(email.id, message);
      } catch (stateError: unknown) {
        throw new Error(
          `SMTP delivery failed and email ${email.id} could not be marked FAILED`,
          { cause: stateError },
        );
      }

      throw new Error(`Email ${email.id} could not be delivered`, {
        cause: error,
      });
    }

    await this.repository.markSent(email.id, providerMessageId);
  }
}
