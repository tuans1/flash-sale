import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailController } from '../src/emails/email.controller.js';
import { EmailService } from '../src/emails/email.service.js';
import {
  EmailJobProducer,
  EmailRepository,
  type EmailRecord,
} from '../src/emails/email.types.js';

const emailId = '8bbcf7d9-9c0f-4f0d-8ddc-fc1f02d82aa8';
const now = new Date('2026-12-12T00:00:00.000Z');

describe('Email API', () => {
  let app: INestApplication;
  let records: EmailRecord[];
  let producer: EmailJobProducer;

  beforeEach(async () => {
    records = [];
    producer = {
      enqueue: vi.fn(async () => undefined),
      replay: vi.fn(async () => undefined),
    };

    const repository: EmailRepository = {
      createPending: vi.fn(async (input) => {
        const email: EmailRecord = {
          id: emailId,
          ...input,
          status: 'PENDING',
          attemptCount: 0,
          providerMessageId: null,
          lastError: null,
          lastErrorCategory: null,
          lastErrorAt: null,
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
      findByIdempotencyKey: vi.fn(
        async (key) =>
          records.find((email) => email.idempotencyKey === key) ?? null,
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
      markRetryPending: vi.fn(async (id, lastErrorCategory, lastError) =>
        update(id, {
          status: 'PENDING',
          lastError,
          lastErrorCategory,
          lastErrorAt: now,
        }),
      ),
      markFailed: vi.fn(async (id, lastErrorCategory, lastError) =>
        update(id, {
          status: 'FAILED',
          lastError,
          lastErrorCategory,
          lastErrorAt: now,
          failedAt: now,
        }),
      ),
      resetFailed: vi.fn(async (id) =>
        update(id, {
          status: 'PENDING',
          failedAt: null,
          processingAt: null,
        }),
      ),
    };

    const module = await Test.createTestingModule({
      controllers: [EmailController],
      providers: [
        EmailService,
        { provide: EmailRepository, useValue: repository },
        { provide: EmailJobProducer, useValue: producer },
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

  it('creates and queues a valid email', async () => {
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
      status: 'PENDING',
      providerMessageId: null,
    });
    expect(records).toHaveLength(1);
    expect(producer.enqueue).toHaveBeenCalledWith({
      emailId,
      correlationId: emailId,
    });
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
    expect(producer.enqueue).not.toHaveBeenCalled();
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

    expect(response.body).toMatchObject({ id: emailId, status: 'PENDING' });
  });

  it('returns a clear 503 after retaining an unqueued record', async () => {
    vi.mocked(producer.enqueue).mockRejectedValueOnce(
      new Error('Redis unavailable'),
    );

    const response = await request(app.getHttpServer())
      .post('/emails')
      .send({
        recipient: 'learner@example.test',
        subject: 'Phase 1',
        content: 'Failure path',
      })
      .expect(503);

    expect(response.body.message).toContain(emailId);
    expect(records[0]).toMatchObject({
      status: 'PENDING',
      lastError: null,
    });
  });

  it('rejects an invalid status identifier', async () => {
    await request(app.getHttpServer()).get('/emails/not-a-uuid').expect(400);
  });

  it('returns the same durable record for a repeated request', async () => {
    const body = {
      recipient: 'learner@example.test',
      subject: 'Phase 3',
      content: 'Send once',
      idempotencyKey: 'phase-3-request',
    };

    const first = await request(app.getHttpServer())
      .post('/emails')
      .send(body)
      .expect(201);
    const second = await request(app.getHttpServer())
      .post('/emails')
      .send(body)
      .expect(201);

    expect(second.body.id).toBe(first.body.id);
    expect(records).toHaveLength(1);
  });

  it('rejects a payload conflict for an existing idempotency key', async () => {
    await request(app.getHttpServer()).post('/emails').send({
      recipient: 'learner@example.test',
      subject: 'Phase 3',
      content: 'Original',
      idempotencyKey: 'phase-3-request',
    });

    await request(app.getHttpServer())
      .post('/emails')
      .send({
        recipient: 'learner@example.test',
        subject: 'Phase 3',
        content: 'Changed',
        idempotencyKey: 'phase-3-request',
      })
      .expect(409);

    expect(records).toHaveLength(1);
  });
});
