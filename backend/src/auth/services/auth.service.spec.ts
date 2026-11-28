import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { TokenService } from '@nestjs/authentication';
import type { UsersService } from '../../users/services/users.service.js';
import { AuthService } from './auth.service.js';
import type { PasswordService } from './password.service.js';

describe('AuthService', () => {
  const users = { create: vi.fn(), findCredentials: vi.fn() };
  const passwords = { hash: vi.fn(), verify: vi.fn() };
  const tokens = { issue: vi.fn() };
  const service = new AuthService(
    users as unknown as UsersService,
    passwords as unknown as PasswordService,
    tokens as unknown as TokenService,
  );
  const user = {
    id: '6f1c2e9a-8a52-4d8e-9a3e-0d6c7c5b1e11',
    email: 'alice@example.com',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const credentials = { email: user.email, password: 'correct horse' };

  beforeEach(() => {
    vi.resetAllMocks();
    tokens.issue.mockResolvedValue({ accessToken: 'jwt', expiresIn: 900 });
  });

  describe('register', () => {
    it('stores the hash, never the password, and returns a token', async () => {
      passwords.hash.mockResolvedValue('hashed');
      users.create.mockResolvedValue(user);

      await expect(service.register(credentials)).resolves.toEqual({
        accessToken: 'jwt',
        tokenType: 'Bearer',
        expiresIn: 900,
        user,
      });
      expect(passwords.hash).toHaveBeenCalledWith('correct horse');
      expect(users.create).toHaveBeenCalledWith(user.email, 'hashed');
      expect(tokens.issue).toHaveBeenCalledWith(user.id, {
        method: 'password',
      });
    });

    it('issues no token when the email is taken', async () => {
      passwords.hash.mockResolvedValue('hashed');
      users.create.mockRejectedValue(new ConflictException());

      await expect(service.register(credentials)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tokens.issue).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('returns a token for the right password', async () => {
      users.findCredentials.mockResolvedValue({ user, passwordHash: 'hashed' });
      passwords.verify.mockResolvedValue(true);

      await expect(service.login(credentials)).resolves.toMatchObject({
        accessToken: 'jwt',
        user,
      });
      expect(passwords.verify).toHaveBeenCalledWith('correct horse', 'hashed');
    });

    it('rejects a wrong password with 401', async () => {
      users.findCredentials.mockResolvedValue({ user, passwordHash: 'hashed' });
      passwords.verify.mockResolvedValue(false);

      await expect(service.login(credentials)).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
      expect(tokens.issue).not.toHaveBeenCalled();
    });

    it('still checks a password for an unknown email, then answers the same 401', async () => {
      users.findCredentials.mockResolvedValue(null);
      passwords.verify.mockResolvedValue(false);

      await expect(service.login(credentials)).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
      expect(passwords.verify).toHaveBeenCalledWith('correct horse', undefined);
    });
  });
});
