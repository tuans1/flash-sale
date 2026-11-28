import { registerSchema } from './register.dto.js';

describe('registerSchema', () => {
  it('normalizes the email and keeps the password as typed', () => {
    expect(
      registerSchema.parse({
        email: '  Alice@Example.COM ',
        password: '  spaced  ',
      }),
    ).toEqual({ email: 'alice@example.com', password: '  spaced  ' });
  });

  it('accepts a 72-byte password', () => {
    const password = 'a'.repeat(72);

    expect(
      registerSchema.safeParse({ email: 'a@example.com', password }).success,
    ).toBe(true);
  });

  it.each([
    ['an invalid email', { email: 'nope', password: 'password1' }],
    ['a short password', { email: 'a@example.com', password: 'short' }],
    // 37 two-byte characters: 37 characters but 74 bytes.
    [
      'a password over 72 bytes',
      { email: 'a@example.com', password: 'é'.repeat(37) },
    ],
    ['a NUL character', { email: 'a@example.com', password: 'pass\0word1' }],
    ['a missing password', { email: 'a@example.com' }],
    [
      'an unknown field',
      { email: 'a@example.com', password: 'password1', role: 'admin' },
    ],
  ])('rejects %s', (_, input) => {
    expect(registerSchema.safeParse(input).success).toBe(false);
  });
});
