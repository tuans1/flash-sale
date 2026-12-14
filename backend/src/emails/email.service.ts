import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  EmailJobProducer,
  EmailRepository,
  type CreateEmailInput,
  type EmailRecord,
} from './email.types.js';

@Injectable()
export class EmailService {
  constructor(
    private readonly repository: EmailRepository,
    private readonly producer: EmailJobProducer,
  ) {}

  async submit(input: CreateEmailInput): Promise<EmailRecord> {
    let email: EmailRecord;

    if (input.idempotencyKey) {
      const existing = await this.repository.findByIdempotencyKey(
        input.idempotencyKey,
      );

      if (existing) {
        this.assertSamePayload(existing, input);
        email = existing;
      } else {
        try {
          email = await this.repository.createPending(input);
        } catch (error: unknown) {
          const concurrent = await this.repository.findByIdempotencyKey(
            input.idempotencyKey,
          );

          if (!concurrent) {
            throw error;
          }

          this.assertSamePayload(concurrent, input);
          email = concurrent;
        }
      }
    } else {
      email = await this.repository.createPending(input);
    }

    return this.enqueue(email);
  }

  private async enqueue(email: EmailRecord): Promise<EmailRecord> {
    try {
      await this.producer.enqueue({
        emailId: email.id,
        correlationId: email.id,
      });
    } catch (error: unknown) {
      throw new ServiceUnavailableException(
        {
          statusCode: 503,
          message: `Email ${email.id} was persisted but could not be queued`,
        },
        { cause: error },
      );
    }

    return email;
  }

  private assertSamePayload(
    existing: EmailRecord,
    input: CreateEmailInput,
  ): void {
    if (
      existing.recipient !== input.recipient ||
      existing.subject !== input.subject ||
      existing.content !== input.content
    ) {
      throw new ConflictException(
        `Idempotency key ${input.idempotencyKey} was already used with different email content`,
      );
    }
  }

  async getById(id: string): Promise<EmailRecord> {
    const email = await this.repository.findById(id);

    if (!email) {
      throw new NotFoundException(`Email ${id} was not found`);
    }

    return email;
  }

  async replayFailed(id: string): Promise<EmailRecord> {
    const email = await this.getById(id);

    if (email.status !== 'FAILED' && email.status !== 'PENDING') {
      throw new ConflictException(`Email ${id} is not eligible for replay`);
    }

    if (email.status === 'FAILED') {
      const reset = await this.repository.resetFailed(id);

      if (!reset) {
        throw new ConflictException(`Email ${id} state changed during replay`);
      }
    }

    try {
      await this.producer.replay({
        emailId: email.id,
        correlationId: email.id,
      });
    } catch (error: unknown) {
      throw new ServiceUnavailableException(
        {
          statusCode: 503,
          message: `Email ${email.id} was reset but could not be replayed`,
        },
        { cause: error },
      );
    }

    return this.getById(id);
  }
}
