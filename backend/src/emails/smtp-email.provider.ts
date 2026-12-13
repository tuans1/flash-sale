import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import type { Environment } from '../config/environment.js';
import type {
  EmailProvider,
  ProviderEmail,
  ProviderResult,
} from './email.types.js';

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
    const result = await this.transport.sendMail({
      from: this.from,
      to: email.recipient,
      subject: email.subject,
      text: email.content,
    });

    return { messageId: result.messageId ?? null };
  }
}
