import { emailSchema } from './email.schema.js';

describe('emailSchema', () => {
  it('normalizes to trimmed lowercase', () => {
    expect(emailSchema.parse('  Alice@Example.COM ')).toBe('alice@example.com');
  });

  it.each(['not-an-email', '', `${'a'.repeat(250)}@x.com`])(
    'rejects %j',
    (input) => {
      expect(emailSchema.safeParse(input).success).toBe(false);
    },
  );
});
