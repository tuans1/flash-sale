import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Email as PrismaEmail } from '../generated/prisma/client.js';
import {
  EmailRepository,
  type CreateEmailInput,
  type EmailErrorCategory,
  type EmailRecord,
} from './email.types.js';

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
