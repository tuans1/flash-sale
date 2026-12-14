import { describe, expect, it, vi } from 'vitest';
import { EmailJobProcessor } from './email-job.processor.js';
import type {
  CreateEmailInput,
  EmailProvider,
  EmailRecord,
  EmailRepository,
} from './email.types.js';
import { ProviderDeliveryError } from './email.types.js';

const input: CreateEmailInput = {
  recipient: 'learner@example.test',
  subject: 'Phase 2',
  content: 'Processed by the worker',
};

const emailId = '8bbcf7d9-9c0f-4f0d-8ddc-fc1f02d82aa8';

function record(status: EmailRecord['status']): EmailRecord {
  return {
    id: emailId,
    ...input,
    status,
    attemptCount: status === 'PENDING' ? 0 : 1,
    providerMessageId: null,
    lastError: null,
    lastErrorCategory: null,
    lastErrorAt: null,
    createdAt: new Date('2026-12-12T00:00:00.000Z'),
    updatedAt: new Date('2026-12-12T00:00:00.000Z'),
    processingAt: null,
    sentAt: null,
    failedAt: null,
  };
}

function repository(email: EmailRecord | null): EmailRepository {
  return {
    createPending: vi.fn(),
    findById: vi.fn(async () => email),
    findByIdempotencyKey: vi.fn(async () => null),
    markProcessing: vi.fn(async () => record('PROCESSING')),
    markSent: vi.fn(async (_id, messageId) => ({
      ...record('SENT'),
      providerMessageId: messageId,
    })),
    markRetryPending: vi.fn(async (_id, category, message) => ({
      ...record('PENDING'),
      lastError: message,
      lastErrorCategory: category,
    })),
    markFailed: vi.fn(async (_id, category, message) => ({
      ...record('FAILED'),
      lastError: message,
      lastErrorCategory: category,
    })),
    resetFailed: vi.fn(async () => null),
  };
}

describe('EmailJobProcessor', () => {
  it('transitions a pending email and sends it through the provider', async () => {
    const store = repository(record('PENDING'));
    const provider: EmailProvider = {
      send: vi.fn(async () => ({ messageId: 'smtp-message-id' })),
    };
    const processor = new EmailJobProcessor(store, provider);

    await processor.process({ emailId, correlationId: 'request-id' });

    expect(store.markProcessing).toHaveBeenCalledWith(emailId);
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({ id: emailId }),
    );
    expect(store.markSent).toHaveBeenCalledWith(emailId, 'smtp-message-id');
  });

  it('resumes PROCESSING state after an interrupted worker', async () => {
    const store = repository(record('PROCESSING'));
    const provider: EmailProvider = {
      send: vi.fn(async () => ({ messageId: 'smtp-message-id' })),
    };

    await new EmailJobProcessor(store, provider).process({
      emailId,
      correlationId: 'request-id',
    });

    expect(store.markProcessing).not.toHaveBeenCalled();
    expect(provider.send).toHaveBeenCalledOnce();
  });

  it.each(['SENT', 'FAILED'] as const)(
    'does not deliver a terminal %s email',
    async (status) => {
      const store = repository(record(status));
      const provider = { send: vi.fn<EmailProvider['send']>() };

      await new EmailJobProcessor(store, provider).process({
        emailId,
        correlationId: 'request-id',
      });

      expect(provider.send).not.toHaveBeenCalled();
    },
  );

  it('schedules another attempt for a transient provider failure', async () => {
    const store = repository(record('PENDING'));
    const provider: EmailProvider = {
      send: vi.fn(async () => {
        throw new ProviderDeliveryError(
          'TRANSIENT',
          'SMTP temporarily unavailable',
        );
      }),
    };

    await expect(
      new EmailJobProcessor(store, provider).process(
        {
          emailId,
          correlationId: 'request-id',
        },
        { attemptNumber: 1, maxAttempts: 3 },
      ),
    ).rejects.toThrow(`Email ${emailId} could not be delivered`);
    expect(store.markRetryPending).toHaveBeenCalledWith(
      emailId,
      'TRANSIENT',
      'SMTP temporarily unavailable',
    );
    expect(store.markFailed).not.toHaveBeenCalled();
  });

  it('marks a transient failure terminal after retry exhaustion', async () => {
    const store = repository(record('PENDING'));
    const provider: EmailProvider = {
      send: vi.fn(async () => {
        throw new ProviderDeliveryError('TRANSIENT', 'SMTP still unavailable');
      }),
    };

    await expect(
      new EmailJobProcessor(store, provider).process(
        { emailId, correlationId: 'request-id' },
        { attemptNumber: 3, maxAttempts: 3 },
      ),
    ).rejects.toThrow(`Email ${emailId} could not be delivered`);
    expect(store.markFailed).toHaveBeenCalledWith(
      emailId,
      'TRANSIENT',
      'SMTP still unavailable',
    );
  });

  it('does not spend retry budget on a permanent provider failure', async () => {
    const store = repository(record('PENDING'));
    const provider: EmailProvider = {
      send: vi.fn(async () => {
        throw new ProviderDeliveryError('PERMANENT', 'SMTP recipient rejected');
      }),
    };

    await expect(
      new EmailJobProcessor(store, provider).process(
        { emailId, correlationId: 'request-id' },
        { attemptNumber: 1, maxAttempts: 3 },
      ),
    ).rejects.toThrow('failed permanently');
    expect(store.markFailed).toHaveBeenCalledWith(
      emailId,
      'PERMANENT',
      'SMTP recipient rejected',
    );
    expect(store.markRetryPending).not.toHaveBeenCalled();
  });

  it('does not report a persistence failure as an SMTP failure', async () => {
    const store = repository(record('PENDING'));
    vi.mocked(store.markSent).mockRejectedValueOnce(
      new Error('Database unavailable'),
    );
    const provider: EmailProvider = {
      send: vi.fn(async () => ({ messageId: 'smtp-message-id' })),
    };

    await expect(
      new EmailJobProcessor(store, provider).process({
        emailId,
        correlationId: 'request-id',
      }),
    ).rejects.toThrow('Database unavailable');
    expect(store.markFailed).not.toHaveBeenCalled();
  });

  it('skips duplicate work when conditional processing transition loses', async () => {
    const store = repository(record('PENDING'));
    vi.mocked(store.markProcessing).mockResolvedValueOnce(null);
    const provider = { send: vi.fn<EmailProvider['send']>() };

    await new EmailJobProcessor(store, provider).process({
      emailId,
      correlationId: 'request-id',
    });

    expect(provider.send).not.toHaveBeenCalled();
  });
});
