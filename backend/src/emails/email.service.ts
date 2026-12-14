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

/**
 * Điều phối đường submit email: tái sử dụng request idempotent, lưu durable
 * record và enqueue tham chiếu công việc cho worker.
 *
 * Service không gọi SMTP. HTTP chỉ được xác nhận sau khi persistence và enqueue
 * hoàn tất; lỗi queue không xóa record PENDING đã lưu.
 */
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
          // Các request đồng thời có thể cùng vượt qua lookup; unique constraint
          // quyết định một request thắng và các request còn lại phải đọc lại.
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
      // Giữ record đã lưu để caller/operator phân biệt persistence thành công
      // với failure khi bàn giao công việc sang queue.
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
      // Một key đại diện cho một logical operation; payload khác không thể tái
      // sử dụng record cũ mà không làm caller hiểu sai kết quả.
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
        // State có thể đổi giữa lúc kiểm tra eligibility và conditional reset.
        throw new ConflictException(`Email ${id} state changed during replay`);
      }
    }

    try {
      await this.producer.replay({
        emailId: email.id,
        correlationId: email.id,
      });
    } catch (error: unknown) {
      // Reset và enqueue không cùng transaction; lỗi ở đây để lại email PENDING
      // thay vì báo sai rằng replay đã được nhận.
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
