import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailController } from '../src/emails/email.controller.js';
import { EmailService } from '../src/emails/email.service.js';
import {
  EMAIL_PROVIDER,
  EmailRepository,
  type EmailProvider,
  type EmailRecord,
} from '../src/emails/email.types.js';

const emailId = '8bbcf7d9-9c0f-4f0d-8ddc-fc1f02d82aa8';
const now = new Date('2026-12-12T00:00:00.000Z');

describe('Email API', () => {
  let app: INestApplication;
  let records: EmailRecord[];
  let provider: EmailProvider;

  beforeEach(async () => {
    records = [];
    provider = {
      send: vi.fn(async () => ({ messageId: 'mailpit-message-id' })),
    };

    const repository: EmailRepository = {
      createPending: vi.fn(async (input) => {
        const email: EmailRecord = {
          id: emailId,
          ...input,
          status: 'PENDING',
          providerMessageId: null,
          lastError: null,
          createdAt: now,
          updatedAt: now,
          processingAt: null,
          sentAt: null,
          failedAt: null,
        };
        records.push(email);
        return email;
      }),
      findById: vi.fn(
        async (id) => records.find((email) => email.id === id) ?? null,
      ),
      markProcessing: vi.fn(async (id) =>
        update(id, { status: 'PROCESSING', processingAt: now }),
      ),
      markSent: vi.fn(async (id, providerMessageId) =>
        update(id, {
          status: 'SENT',
          providerMessageId,
          sentAt: now,
        }),
      ),
      markFailed: vi.fn(async (id, lastError) =>
        update(id, { status: 'FAILED', lastError, failedAt: now }),
      ),
    };

    const module = await Test.createTestingModule({
      controllers: [EmailController],
      providers: [
        EmailService,
        { provide: EmailRepository, useValue: repository },
        { provide: EMAIL_PROVIDER, useValue: provider },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();

    function update(id: string, changes: Partial<EmailRecord>): EmailRecord {
      const email = records.find((candidate) => candidate.id === id);
      if (!email) {
        throw new Error(`Missing email ${id}`);
      }
      Object.assign(email, changes);
      return email;
    }
  });

  afterEach(async () => {
    await app.close();
  });

  it('creates and delivers a valid email', async () => {
    const response = await request(app.getHttpServer())
      .post('/emails')
      .send({
        recipient: 'learner@example.test',
        subject: 'Phase 1',
        content: 'Mailpit should receive this email',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: emailId,
      recipient: 'learner@example.test',
      status: 'SENT',
      providerMessageId: 'mailpit-message-id',
    });
    expect(records).toHaveLength(1);
    expect(provider.send).toHaveBeenCalledOnce();
  });

  it('rejects invalid content without creating a record', async () => {
    const response = await request(app.getHttpServer())
      .post('/emails')
      .send({
        recipient: 'not-an-email',
        subject: '',
        content: '',
      })
      .expect(400);

    expect(response.body.message).toBeDefined();
    expect(records).toHaveLength(0);
    expect(provider.send).not.toHaveBeenCalled();
  });

  it('returns the durable email status', async () => {
    await request(app.getHttpServer()).post('/emails').send({
      recipient: 'learner@example.test',
      subject: 'Phase 1',
      content: 'Status lookup',
    });

    const response = await request(app.getHttpServer())
      .get(`/emails/${emailId}`)
      .expect(200);

    expect(response.body).toMatchObject({ id: emailId, status: 'SENT' });
  });

  it('returns a clear 502 after persisting an SMTP failure', async () => {
    vi.mocked(provider.send).mockRejectedValueOnce(new Error('SMTP down'));

    const response = await request(app.getHttpServer())
      .post('/emails')
      .send({
        recipient: 'learner@example.test',
        subject: 'Phase 1',
        content: 'Failure path',
      })
      .expect(502);

    expect(response.body.message).toContain(emailId);
    expect(records[0]).toMatchObject({
      status: 'FAILED',
      lastError: 'SMTP down',
    });
  });

  it('rejects an invalid status identifier', async () => {
    await request(app.getHttpServer()).get('/emails/not-a-uuid').expect(400);
  });
});
