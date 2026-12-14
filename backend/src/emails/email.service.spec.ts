import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { EmailService } from './email.service.js';
import type {
  CreateEmailInput,
  EmailJobProducer,
  EmailRecord,
  EmailRepository,
} from './email.types.js';

const input: CreateEmailInput = {
  recipient: 'learner@example.test',
  subject: 'Phase 1',
  content: 'Hello from the baseline',
};

function record(
  status: EmailRecord['status'],
  overrides: Partial<EmailRecord> = {},
): EmailRecord {
  return {
    id: '8bbcf7d9-9c0f-4f0d-8ddc-fc1f02d82aa8',
    ...input,
    status,
    providerMessageId: null,
    lastError: null,
    createdAt: new Date('2026-12-12T00:00:00.000Z'),
    updatedAt: new Date('2026-12-12T00:00:00.000Z'),
    processingAt: null,
    sentAt: null,
    failedAt: null,
    ...overrides,
  };
}

function repository(): EmailRepository {
  return {
    createPending: vi.fn(async () => record('PENDING')),
    findById: vi.fn(async () => null),
    markProcessing: vi.fn(async () => record('PROCESSING')),
    markSent: vi.fn(async (_id, messageId) =>
      record('SENT', { providerMessageId: messageId }),
    ),
    markFailed: vi.fn(async (_id, message) =>
      record('FAILED', { lastError: message }),
    ),
  };
}

describe('EmailService', () => {
  it('persists and enqueues a pending email without delivering it', async () => {
    const store = repository();
    const producer: EmailJobProducer = {
      enqueue: vi.fn(async () => undefined),
    };
    const service = new EmailService(store, producer);

    const result = await service.submit(input);

    expect(result.status).toBe('PENDING');
    expect(store.createPending).toHaveBeenCalledWith(input);
    expect(producer.enqueue).toHaveBeenCalledWith({
      emailId: result.id,
      correlationId: result.id,
    });
    expect(store.markProcessing).not.toHaveBeenCalled();
    expect(store.markSent).not.toHaveBeenCalled();
  });

  it('reports an enqueue failure after retaining the pending record', async () => {
    const store = repository();
    const producer: EmailJobProducer = {
      enqueue: vi.fn(async () => {
        throw new Error('Redis unavailable');
      }),
    };
    const service = new EmailService(store, producer);

    await expect(service.submit(input)).rejects.toMatchObject({
      status: 503,
    });
    expect(store.createPending).toHaveBeenCalledOnce();
  });

  it('surfaces a missing email as not found', async () => {
    const service = new EmailService(repository(), {
      enqueue: vi.fn(),
    });

    await expect(service.getById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('does not enqueue when persistence fails', async () => {
    const store = repository();
    vi.mocked(store.createPending).mockRejectedValueOnce(
      new Error('Database unavailable'),
    );
    const producer = { enqueue: vi.fn(async () => undefined) };
    const service = new EmailService(store, producer);

    await expect(service.submit(input)).rejects.toThrow('Database unavailable');
    expect(producer.enqueue).not.toHaveBeenCalled();
  });
});
