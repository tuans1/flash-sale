import {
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
    const pending = await this.repository.createPending(input);

    try {
      await this.producer.enqueue({
        emailId: pending.id,
        correlationId: pending.id,
      });
    } catch (error: unknown) {
      throw new ServiceUnavailableException(
        {
          statusCode: 503,
          message: `Email ${pending.id} was persisted but could not be queued`,
        },
        { cause: error },
      );
    }

    return pending;
  }

  async getById(id: string): Promise<EmailRecord> {
    const email = await this.repository.findById(id);

    if (!email) {
      throw new NotFoundException(`Email ${id} was not found`);
    }

    return email;
  }
}
