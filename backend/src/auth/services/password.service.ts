import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';

/** bcrypt reads at most 72 bytes; longer input would be silently truncated. */
export const MAX_PASSWORD_BYTES = 72;
/** ~250 ms per hash on current hardware, on the libuv threadpool. */
export const DEFAULT_BCRYPT_ROUNDS = 12;

/**
 * Whether bcrypt hashes the whole password. Over 72 bytes it would ignore the
 * rest, and the native binding stops at a NUL character.
 */
export function isBcryptSafePassword(password: string): boolean {
  return (
    password.length > 0 &&
    !password.includes('\0') &&
    Buffer.byteLength(password, 'utf8') <= MAX_PASSWORD_BYTES
  );
}

/**
 * bcrypt password hashing. Provided with a factory in AuthModule, so tests
 * can swap in a cheaper cost: new PasswordService(4).
 */
export class PasswordService {
  private dummyHash?: Promise<string>;

  constructor(private readonly rounds = DEFAULT_BCRYPT_ROUNDS) {}

  async hash(password: string): Promise<string> {
    if (!isBcryptSafePassword(password)) {
      throw new RangeError('Password cannot be hashed by bcrypt');
    }
    return bcrypt.hash(password, this.rounds);
  }

  /**
   * Pass `undefined` for an unknown user: a dummy hash of the same cost is
   * compared instead, so the response time does not reveal which emails exist.
   */
  async verify(password: string, hash: string | undefined): Promise<boolean> {
    const target = hash ?? (await this.getDummyHash());
    // A password bcrypt would truncate could match a different, shorter one.
    if (!isBcryptSafePassword(password)) return false;
    const matches = await bcrypt.compare(password, target);
    return matches && hash !== undefined;
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= bcrypt.hash(
      randomBytes(16).toString('hex'),
      this.rounds,
    );
    return this.dummyHash;
  }
}
