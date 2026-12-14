export type EmailStatus = 'PENDING' | 'PROCESSING' | 'SENT' | 'FAILED';

export interface CreateEmailInput {
  recipient: string;
  subject: string;
  content: string;
}

export interface EmailRecord extends CreateEmailInput {
  id: string;
  status: EmailStatus;
  providerMessageId: string | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
  processingAt: Date | null;
  sentAt: Date | null;
  failedAt: Date | null;
}

export abstract class EmailRepository {
  abstract createPending(input: CreateEmailInput): Promise<EmailRecord>;
  abstract findById(id: string): Promise<EmailRecord | null>;
  abstract markProcessing(id: string): Promise<EmailRecord>;
  abstract markSent(
    id: string,
    providerMessageId: string | null,
  ): Promise<EmailRecord>;
  abstract markFailed(id: string, message: string): Promise<EmailRecord>;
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

export abstract class EmailJobProducer {
  abstract enqueue(email: EmailJobData): Promise<void>;
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');
