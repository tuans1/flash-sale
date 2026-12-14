import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Email as PrismaEmail } from '../generated/prisma/client.js';
import {
  EmailRepository,
  type CreateEmailInput,
  type EmailErrorCategory,
  type EmailRecord,
} from './email.types.js';

/**
 * Repository dùng Prisma để lưu trạng thái email bền vững trong PostgreSQL.
 *
 * API và worker dùng cùng repository để truy cập source of truth. Các state
 * transition dùng điều kiện status hiện tại để hạn chế stale work ghi đè kết
 * quả từ một execution khác.
 */
@Injectable()
export class PrismaEmailRepository extends EmailRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async createPending(input: CreateEmailInput): Promise<EmailRecord> {
    return this.map(await this.prisma.email.create({ data: input }));
  }

  async findById(id: string): Promise<EmailRecord | null> {
    const email = await this.prisma.email.findUnique({ where: { id } });
    return email ? this.map(email) : null;
  }

  async findByIdempotencyKey(key: string): Promise<EmailRecord | null> {
    const email = await this.prisma.email.findUnique({
      where: { idempotencyKey: key },
    });
    return email ? this.map(email) : null;
  }

  async markProcessing(id: string): Promise<EmailRecord | null> {
    // Điều kiện status trong updateMany vừa đọc vừa chuyển state ở một câu lệnh.
    // count = 0 cho biết record không còn ở trạng thái đủ điều kiện để claim.
    const result = await this.prisma.email.updateMany({
      where: { id, status: 'PENDING' },
      data: {
        status: 'PROCESSING',
        attemptCount: { increment: 1 },
        processingAt: new Date(),
      },
    });

    return result.count === 1 ? this.requireExisting(id) : null;
  }

  /**
   * Chỉ record đang ở state PROCESSING mới được ghi nhận là gửi thành công;
   * đồng thời xóa failure metadata từ các retry trước đó.
   */
  async markSent(
    id: string,
    providerMessageId: string | null,
  ): Promise<EmailRecord> {
    await this.requireTransition(
      this.prisma.email.updateMany({
        where: { id, status: 'PROCESSING' },
        data: {
          status: 'SENT',
          providerMessageId,
          sentAt: new Date(),
          lastError: null,
          lastErrorCategory: null,
          lastErrorAt: null,
        },
      }),
      id,
      'PROCESSING',
      'SENT',
    );

    return this.requireExisting(id);
  }

  /**
   * Trả email về PENDING để BullMQ có thể retry sau transient failure và giữ
   * lại thông tin lỗi gần nhất trong PostgreSQL.
   */
  async markRetryPending(
    id: string,
    category: EmailErrorCategory,
    message: string,
  ): Promise<EmailRecord> {
    await this.requireTransition(
      this.prisma.email.updateMany({
        where: { id, status: 'PROCESSING' },
        data: {
          status: 'PENDING',
          lastError: message,
          lastErrorCategory: category,
          lastErrorAt: new Date(),
        },
      }),
      id,
      'PROCESSING',
      'PENDING',
    );

    return this.requireExisting(id);
  }

  /**
   * Ghi terminal failure cho permanent error hoặc transient error đã cạn retry
   * budget; BullMQ và durable email state được cập nhật riêng.
   */
  async markFailed(
    id: string,
    category: EmailErrorCategory,
    message: string,
  ): Promise<EmailRecord> {
    await this.requireTransition(
      this.prisma.email.updateMany({
        where: { id, status: 'PROCESSING' },
        data: {
          status: 'FAILED',
          lastError: message,
          lastErrorCategory: category,
          lastErrorAt: new Date(),
          failedAt: new Date(),
        },
      }),
      id,
      'PROCESSING',
      'FAILED',
    );

    return this.requireExisting(id);
  }

  /**
   * Chuyển email FAILED về PENDING cho manual replay; null nghĩa là record đã
   * không còn ở state FAILED trước khi reset hoàn tất.
   */
  async resetFailed(id: string): Promise<EmailRecord | null> {
    const result = await this.prisma.email.updateMany({
      where: { id, status: 'FAILED' },
      data: {
        status: 'PENDING',
        failedAt: null,
        processingAt: null,
      },
    });

    return result.count === 1 ? this.requireExisting(id) : null;
  }

  /**
   * Đọc lại state sau update để trả record đầy đủ và thời điểm hiện tại.
   * Thao tác này là query riêng, không nằm trong một transaction với update.
   */
  private async requireExisting(id: string): Promise<EmailRecord> {
    const email = await this.prisma.email.findUnique({ where: { id } });

    if (!email) {
      throw new Error(`Email ${id} disappeared after its state transition`);
    }

    return this.map(email);
  }

  private async requireTransition(
    operation: Promise<{ count: number }>,
    id: string,
    from: string,
    to: string,
  ): Promise<void> {
    const result = await operation;

    if (result.count !== 1) {
      // State không còn khớp do stale/concurrent execution; không được
      // chuyển tiếp như thể transition đã thành công.
      throw new Error(`Email ${id} cannot transition from ${from} to ${to}`);
    }
  }

  private map(email: PrismaEmail): EmailRecord {
    return {
      ...email,
      status: email.status as EmailRecord['status'],
      idempotencyKey: email.idempotencyKey ?? undefined,
      lastErrorCategory:
        email.lastErrorCategory as EmailRecord['lastErrorCategory'],
    };
  }
}
