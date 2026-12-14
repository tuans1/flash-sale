export type EmailStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED';
export type EmailErrorCategory = 'TRANSIENT' | 'PERMANENT';

export interface CreateEmailInput {
  recipient: string;
  subject: string;
  content: string;
  idempotencyKey?: string;
}

export interface EmailRecord extends CreateEmailInput {
  id: string;
  status: EmailStatus;
  attemptCount: number;
  providerMessageId: string | null;
  lastError: string | null;
  lastErrorCategory: EmailErrorCategory | null;
  lastErrorAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  processingAt: Date | null;
  sentAt: Date | null;
  failedAt: Date | null;
}

export abstract class EmailRepository {
  abstract createPending(input: CreateEmailInput): Promise<EmailRecord>;
  abstract findById(id: string): Promise<EmailRecord | null>;
  abstract findByIdempotencyKey(key: string): Promise<EmailRecord | null>;
  abstract markProcessing(id: string): Promise<EmailRecord | null>;
  abstract markSent(
    id: string,
    providerMessageId: string | null,
  ): Promise<EmailRecord>;
  abstract markRetryPending(
    id: string,
    category: EmailErrorCategory,
    message: string,
  ): Promise<EmailRecord>;
  abstract markFailed(
    id: string,
    category: EmailErrorCategory,
    message: string,
  ): Promise<EmailRecord>;
  abstract resetFailed(id: string): Promise<EmailRecord | null>;
}

export interface ProviderEmail {
  recipient: string;
  subject: string;
  content: string;
}

export interface ProviderResult {
  messageId: string | null;
}

export interface EmailProvider {
  send(email: ProviderEmail): Promise<ProviderResult>;
}

export interface EmailJobData {
  emailId: string;
  correlationId: string;
}

export interface EmailJobExecution {
  attemptNumber: number;
  maxAttempts: number;
}

export abstract class EmailJobProducer {
  abstract enqueue(email: EmailJobData): Promise<void>;
  abstract replay(email: EmailJobData): Promise<void>;
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export class ProviderDeliveryError extends Error {
  constructor(
    readonly category: EmailErrorCategory,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ProviderDeliveryError';
  }
}
