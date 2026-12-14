import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { EmailService } from './emails/email.service.js';
import { emailIdSchema } from './emails/email.schema.js';

async function replayFailedEmail(): Promise<void> {
  const input = process.argv[2];
  const result = emailIdSchema.safeParse(input);

  if (!result.success) {
    throw new Error('Usage: pnpm email:retry <email-uuid>');
  }

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const email = await app.get(EmailService).replayFailed(result.data);
    console.log(
      JSON.stringify({
        message: 'Email queued for replay',
        emailId: email.id,
        status: email.status,
        attemptCount: email.attemptCount,
      }),
    );
  } finally {
    await app.close();
  }
}

void replayFailedEmail().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
