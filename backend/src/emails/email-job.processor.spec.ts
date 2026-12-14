import { describe, expect, it, vi } from 'vitest';
import { EmailJobProcessor } from './email-job.processor.js';
import type {
  CreateEmailInput,
  EmailProvider,
  EmailRecord,
  EmailRepository,
} from './email.types.js';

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
    providerMessageId: null,
    lastError: null,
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
    markProcessing: vi.fn(async () => record('PROCESSING')),
    markSent: vi.fn(async (_id, messageId) => ({
      ...record('SENT'),
      providerMessageId: messageId,
    })),
    markFailed: vi.fn(async (_id, message) => ({
      ...record('FAILED'),
      lastError: message,
    })),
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

  it('persists provider failure before failing the job', async () => {
    const store = repository(record('PENDING'));
    const provider: EmailProvider = {
      send: vi.fn(async () => {
        throw new Error('SMTP unavailable');
      }),
    };

    await expect(
      new EmailJobProcessor(store, provider).process({
        emailId,
        correlationId: 'request-id',
      }),
    ).rejects.toThrow(`Email ${emailId} could not be delivered`);
    expect(store.markFailed).toHaveBeenCalledWith(emailId, 'SMTP unavailable');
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
});
