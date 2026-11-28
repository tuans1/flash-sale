import { Injectable, UnauthorizedException } from '@nestjs/common';
import { TokenService } from '@nestjs/authentication';
import type { UserResponseDto } from '../../users/dto/user-response.dto.js';
import { UsersService } from '../../users/services/users.service.js';
import type { AuthResponseDto } from '../dto/auth-response.dto.js';
import type { LoginDto } from '../dto/login.dto.js';
import type { RegisterDto } from '../dto/register.dto.js';
import { PasswordService } from './password.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const passwordHash = await this.passwords.hash(dto.password);
    // 409 on a taken email comes from the unique index (UsersService).
    const user = await this.users.create(dto.email, passwordHash);
    return this.issueFor(user);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const found = await this.users.findCredentials(dto.email);
    // Always run the hash check, even for an unknown email, and answer both
    // failures identically: neither timing nor body reveals registered emails.
    const valid = await this.passwords.verify(
      dto.password,
      found?.passwordHash,
    );
    if (!valid || !found) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueFor(found.user);
  }

  private async issueFor(user: UserResponseDto): Promise<AuthResponseDto> {
    const { accessToken, expiresIn } = await this.tokens.issue(user.id, {
      method: 'password',
    });
    return { accessToken, tokenType: 'Bearer', expiresIn, user };
  }
}
