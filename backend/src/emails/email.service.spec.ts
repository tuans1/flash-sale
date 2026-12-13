import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { EmailService } from './email.service.js';
import type {
  CreateEmailInput,
  EmailProvider,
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
  it('persists the state transitions after a successful delivery', async () => {
    const store = repository();
    const provider: EmailProvider = {
      send: vi.fn(async () => ({ messageId: 'smtp-message-id' })),
    };
    const service = new EmailService(store, provider);

    const result = await service.submit(input);

    expect(result.status).toBe('SENT');
    expect(store.createPending).toHaveBeenCalledWith(input);
    expect(store.markProcessing).toHaveBeenCalledWith(result.id);
    expect(provider.send).toHaveBeenCalledWith(input);
    expect(store.markSent).toHaveBeenCalledWith(result.id, 'smtp-message-id');
  });

  it('marks a provider failure as FAILED and reports the delivery error', async () => {
    const store = repository();
    const provider: EmailProvider = {
      send: vi.fn(async () => {
        throw new Error('SMTP unavailable');
      }),
    };
    const service = new EmailService(store, provider);

    await expect(service.submit(input)).rejects.toMatchObject({
      status: 502,
    });
    expect(store.markFailed).toHaveBeenCalledWith(
      '8bbcf7d9-9c0f-4f0d-8ddc-fc1f02d82aa8',
      'SMTP unavailable',
    );
    expect(store.markSent).not.toHaveBeenCalled();
  });

  it('surfaces a missing email as not found', async () => {
    const service = new EmailService(repository(), {
      send: vi.fn(),
    });

    await expect(service.getById('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('does not report a persistence failure as an SMTP failure', async () => {
    const store = repository();
    vi.mocked(store.markSent).mockRejectedValueOnce(
      new Error('Database unavailable'),
    );
    const service = new EmailService(store, {
      send: vi.fn(async () => ({ messageId: 'smtp-message-id' })),
    });

    await expect(service.submit(input)).rejects.toThrow('Database unavailable');
    expect(store.markFailed).not.toHaveBeenCalled();
  });
});
