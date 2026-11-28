import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import type { UserResponseDto } from '../../users/dto/user-response.dto.js';
import { UsersService } from '../../users/services/users.service.js';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: UserResponseDto;
    // Access tokens only: TokenService.issue() returns no refresh token.
    refreshTokens: false;
  }
}

/**
 * Authenticates `Authorization: Bearer <jwt>`. The signature, `exp` and
 * algorithm are checked with the module's accessToken options; this class
 * only loads the user, on every request, so a deleted user's token stops
 * working at once.
 */
@Injectable()
export class JwtAuthProvider extends JwtBearerProvider<UserResponseDto> {
  constructor(
    private readonly users: UsersService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  protected validate({
    sub,
  }: JwtClaims): Promise<UserResponseDto | null> | null {
    return sub ? this.users.findOptionalById(sub) : null;
  }
}
