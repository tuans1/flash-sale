import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../database/generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import {
  userResponseSelect,
  type UserResponseDto,
} from '../dto/user-response.dto.js';

export interface UserCredentials {
  user: UserResponseDto;
  passwordHash: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Stores an already-hashed password; hashing is the auth module's job. */
  async create(email: string, passwordHash: string): Promise<UserResponseDto> {
    try {
      return await this.prisma.user.create({
        data: { email, passwordHash },
        select: userResponseSelect,
      });
    } catch (error) {
      // Insert and map the unique violation instead of checking first:
      // a pre-check lets two concurrent sign-ups both pass.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<UserResponseDto> {
    const user = await this.findOptionalById(id);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /** For callers where a missing user is not an HTTP 404 (token validation). */
  findOptionalById(id: string): Promise<UserResponseDto | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: userResponseSelect,
    });
  }

  async findByEmail(email: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: userResponseSelect,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * The only read that includes passwordHash, kept separate from the user so
   * the hash goes no further than the password check.
   */
  async findCredentials(email: string): Promise<UserCredentials | null> {
    const row = await this.prisma.user.findUnique({
      where: { email },
      select: { ...userResponseSelect, passwordHash: true },
    });
    if (!row) return null;
    const { passwordHash, ...user } = row;
    return { user, passwordHash };
  }
}
