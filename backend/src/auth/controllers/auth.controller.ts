import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { RateLimit } from '../../rate-limit/rate-limit.decorator.js';
import type { AuthResponseDto } from '../dto/auth-response.dto.js';
import { loginSchema, type LoginDto } from '../dto/login.dto.js';
import { registerSchema, type RegisterDto } from '../dto/register.dto.js';
import { AuthService } from '../services/auth.service.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // @Public() per route, not on the class, so a future private auth route
  // (e.g. GET /auth/me) is protected by default.
  @Public()
  @RateLimit('auth')
  @Post('register')
  register(
    @Body({ schema: registerSchema }) dto: RegisterDto,
  ): Promise<AuthResponseDto> {
    return this.auth.register(dto);
  }

  @Public()
  @RateLimit('auth')
  @Post('login')
  @HttpCode(200)
  login(
    @Body({ schema: loginSchema }) dto: LoginDto,
  ): Promise<AuthResponseDto> {
    return this.auth.login(dto);
  }
}
