import { ConflictException, NotFoundException } from '@nestjs/common';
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
    attemptCount: 0,
    providerMessageId: null,
    lastError: null,
    lastErrorCategory: null,
    lastErrorAt: null,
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
    findByIdempotencyKey: vi.fn(async () => null),
    markProcessing: vi.fn(async () => record('PROCESSING')),
    markSent: vi.fn(async (_id, messageId) =>
      record('SENT', { providerMessageId: messageId }),
    ),
    markRetryPending: vi.fn(async (_id, category, message) =>
      record('PENDING', { lastError: message, lastErrorCategory: category }),
    ),
    markFailed: vi.fn(async (_id, category, message) =>
      record('FAILED', { lastError: message, lastErrorCategory: category }),
    ),
    resetFailed: vi.fn(async () => null),
  };
}

describe('EmailService', () => {
  it('persists and enqueues a pending email without delivering it', async () => {
    const store = repository();
    const producer: EmailJobProducer = {
      enqueue: vi.fn(async () => undefined),
      replay: vi.fn(async () => undefined),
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
      replay: vi.fn(async () => undefined),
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
      replay: vi.fn(),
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
    const producer = {
      enqueue: vi.fn(async () => undefined),
      replay: vi.fn(async () => undefined),
    };
    const service = new EmailService(store, producer);

    await expect(service.submit(input)).rejects.toThrow('Database unavailable');
    expect(producer.enqueue).not.toHaveBeenCalled();
  });

  it('reuses an email request with the same idempotency key and payload', async () => {
    const inputWithKey = { ...input, idempotencyKey: 'welcome-email-1' };
    const store = repository();
    const existing = record('SENT', inputWithKey);
    vi.mocked(store.findByIdempotencyKey).mockResolvedValue(existing);
    const producer = {
      enqueue: vi.fn(async () => undefined),
      replay: vi.fn(async () => undefined),
    };

    const result = await new EmailService(store, producer).submit(inputWithKey);

    expect(result).toBe(existing);
    expect(store.createPending).not.toHaveBeenCalled();
    expect(producer.enqueue).toHaveBeenCalledWith({
      emailId: existing.id,
      correlationId: existing.id,
    });
  });

  it('rejects an idempotency key reused with different content', async () => {
    const store = repository();
    vi.mocked(store.findByIdempotencyKey).mockResolvedValue(
      record('PENDING', { idempotencyKey: 'welcome-email-1' }),
    );
    const producer = {
      enqueue: vi.fn(async () => undefined),
      replay: vi.fn(async () => undefined),
    };

    await expect(
      new EmailService(store, producer).submit({
        ...input,
        content: 'Different content',
        idempotencyKey: 'welcome-email-1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(producer.enqueue).not.toHaveBeenCalled();
  });

  it('reuses the winner when concurrent create hits the unique constraint', async () => {
    const inputWithKey = { ...input, idempotencyKey: 'welcome-email-1' };
    const store = repository();
    const winner = record('PENDING', inputWithKey);
    vi.mocked(store.createPending).mockRejectedValueOnce(
      new Error('Unique constraint failed'),
    );
    vi.mocked(store.findByIdempotencyKey)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(winner);
    const producer = {
      enqueue: vi.fn(async () => undefined),
      replay: vi.fn(async () => undefined),
    };

    const result = await new EmailService(store, producer).submit(inputWithKey);

    expect(result).toBe(winner);
    expect(producer.enqueue).toHaveBeenCalledOnce();
  });

  it('replays a failed email through a fresh queue job', async () => {
    const failed = record('FAILED', { attemptCount: 3 });
    const pending = record('PENDING', { attemptCount: 3 });
    const store = repository();
    vi.mocked(store.findById)
      .mockResolvedValueOnce(failed)
      .mockResolvedValueOnce(pending);
    vi.mocked(store.resetFailed).mockResolvedValueOnce(pending);
    const producer = {
      enqueue: vi.fn(async () => undefined),
      replay: vi.fn(async () => undefined),
    };

    const result = await new EmailService(store, producer).replayFailed(
      failed.id,
    );

    expect(store.resetFailed).toHaveBeenCalledWith(failed.id);
    expect(producer.replay).toHaveBeenCalledWith({
      emailId: failed.id,
      correlationId: failed.id,
    });
    expect(result.status).toBe('PENDING');
  });
});
