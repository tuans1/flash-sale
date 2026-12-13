import {
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EMAIL_PROVIDER,
  EmailRepository,
  type CreateEmailInput,
  type EmailProvider,
  type EmailRecord,
} from './email.types.js';

@Injectable()
export class EmailService {
  constructor(
    private readonly repository: EmailRepository,
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
  ) {}

  async submit(input: CreateEmailInput): Promise<EmailRecord> {
    const pending = await this.repository.createPending(input);
    await this.repository.markProcessing(pending.id);

    let providerMessageId: string | null;

    try {
      const result = await this.provider.send(input);
      providerMessageId = result.messageId;
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unknown SMTP delivery error';

      try {
        await this.repository.markFailed(pending.id, message);
      } catch (stateError: unknown) {
        throw new Error(
          `SMTP delivery failed and email ${pending.id} could not be marked FAILED`,
          { cause: stateError },
        );
      }

      throw new HttpException(
        {
          statusCode: 502,
          message: `Email ${pending.id} could not be delivered`,
        },
        502,
        { cause: error },
      );
    }

    return this.repository.markSent(pending.id, providerMessageId);
  }

  async getById(id: string): Promise<EmailRecord> {
    const email = await this.repository.findById(id);

    if (!email) {
      throw new NotFoundException(`Email ${id} was not found`);
    }

    return email;
  }
}
