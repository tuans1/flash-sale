import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import type { Environment } from '../config/environment.js';
import type {
  EmailProvider,
  ProviderEmail,
  ProviderResult,
} from './email.types.js';
import { ProviderDeliveryError } from './email.types.js';

/**
 * Chuẩn hóa lỗi Nodemailer thành retry category mà worker có thể xử lý.
 *
 * Network/DNS timeout và SMTP 4xx được xem là transient; error không khớp
 * policy được giữ là permanent để tránh retry không có cơ sở rõ ràng.
 */
export function classifySmtpDeliveryError(
  error: unknown,
): ProviderDeliveryError {
  if (error instanceof ProviderDeliveryError) {
    return error;
  }

  const details =
    typeof error === 'object' && error !== null
      ? (error as { code?: unknown; responseCode?: unknown })
      : {};
  const code = typeof details.code === 'string' ? details.code : '';
  const responseCode =
    typeof details.responseCode === 'number' ? details.responseCode : null;
  const transientCodes = new Set([
    'ETIMEDOUT',
    'ECONNECTION',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EAI_AGAIN',
  ]);
  const category =
    transientCodes.has(code) ||
    (responseCode !== null && responseCode >= 400 && responseCode < 500)
      ? 'TRANSIENT'
      : 'PERMANENT';
  const message =
    error instanceof Error ? error.message : 'Unknown SMTP delivery error';

  return new ProviderDeliveryError(category, message, { cause: error });
}

/**
 * Adapter SMTP cô lập Nodemailer và connection detail khỏi business processing.
 * Provider chỉ gửi payload đã validate rồi trả message ID nếu SMTP cung cấp.
 */
@Injectable()
export class SmtpEmailProvider implements EmailProvider {
  private readonly from: string;
  private readonly transport: ReturnType<typeof nodemailer.createTransport>;

  constructor(config: ConfigService<Environment, true>) {
    this.from = config.get('SMTP_FROM', { infer: true });
    const user = config.get('SMTP_USER', { infer: true });
    const password = config.get('SMTP_PASSWORD', { infer: true });

    this.transport = nodemailer.createTransport({
      host: config.get('SMTP_HOST', { infer: true }),
      port: config.get('SMTP_PORT', { infer: true }),
      secure: config.get('SMTP_SECURE', { infer: true }),
      ...(user && password ? { auth: { user, pass: password } } : undefined),
    });
  }

  async send(email: ProviderEmail): Promise<ProviderResult> {
    try {
      const result = await this.transport.sendMail({
        from: this.from,
        to: email.recipient,
        subject: email.subject,
        text: email.content,
      });

      return { messageId: result.messageId ?? null };
    } catch (error: unknown) {
      throw classifySmtpDeliveryError(error);
    }
  }
}
