import bcrypt from 'bcrypt';
import { isBcryptSafePassword, PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const passwords = new PasswordService(4);

  it('hashes with bcrypt and verifies the same password', async () => {
    const hash = await passwords.hash('correct horse');

    expect(hash).toMatch(/^\$2[aby]\$04\$/);
    await expect(passwords.verify('correct horse', hash)).resolves.toBe(true);
    await expect(passwords.verify('wrong horse', hash)).resolves.toBe(false);
  });

  it('defaults to cost 12', async () => {
    const hash = await new PasswordService().hash('correct horse');

    expect(bcrypt.getRounds(hash)).toBe(12);
  });

  it('checks a dummy hash for an unknown user and answers false', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');

    await expect(passwords.verify('anything', undefined)).resolves.toBe(false);
    expect(compare).toHaveBeenCalledOnce();
    compare.mockRestore();
  });

  it('does not accept a longer password that shares the first 72 bytes', async () => {
    const stored = 'a'.repeat(72);
    const hash = await passwords.hash(stored);

    await expect(passwords.verify(`${stored}extra`, hash)).resolves.toBe(false);
  });

  it.each([
    ['empty', ''],
    ['over 72 bytes', 'é'.repeat(37)],
    ['containing NUL', 'pass\0word'],
  ])('refuses to hash a password %s', async (_, password) => {
    expect(isBcryptSafePassword(password)).toBe(false);
    await expect(passwords.hash(password)).rejects.toThrow(RangeError);
  });
});
