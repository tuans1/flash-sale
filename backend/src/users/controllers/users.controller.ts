import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  findUserByEmailSchema,
  type FindUserByEmailDto,
} from '../dto/find-user-by-email.dto.js';
import type { UserResponseDto } from '../dto/user-response.dto.js';
import { UsersService } from '../services/users.service.js';

const userIdSchema = z.uuid();

// Sign-up is POST /auth/register. These routes need a valid access token
// (the global authentication guard); there are no roles yet.
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  // GET /users?email=... (declared before :id; an email is not a path segment)
  @Get()
  findByEmail(
    @Query({ schema: findUserByEmailSchema }) query: FindUserByEmailDto,
  ): Promise<UserResponseDto> {
    return this.users.findByEmail(query.email);
  }

  @Get(':id')
  findById(
    @Param('id', { schema: userIdSchema }) id: string,
  ): Promise<UserResponseDto> {
    return this.users.findById(id);
  }
}
