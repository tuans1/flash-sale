import { describe, expect, it } from 'vitest';
import { classifySmtpDeliveryError } from './smtp-email.provider.js';

describe('classifySmtpDeliveryError', () => {
  it.each([
    ['ECONNECTION', undefined],
    ['ETIMEDOUT', undefined],
    [undefined, 421],
    [undefined, 450],
  ])('classifies %s/%s as transient', (code, responseCode) => {
    const error = Object.assign(new Error('SMTP temporarily unavailable'), {
      code,
      responseCode,
    });

    expect(classifySmtpDeliveryError(error).category).toBe('TRANSIENT');
  });

  it.each([
    ['EAUTH', undefined],
    [undefined, 535],
    [undefined, 550],
    [undefined, undefined],
  ])('classifies %s/%s as permanent', (code, responseCode) => {
    const error = Object.assign(new Error('SMTP rejected delivery'), {
      code,
      responseCode,
    });

    expect(classifySmtpDeliveryError(error).category).toBe('PERMANENT');
  });
});
