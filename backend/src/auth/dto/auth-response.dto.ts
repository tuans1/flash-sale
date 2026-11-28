import type { UserResponseDto } from '../../users/dto/user-response.dto.js';

export interface AuthResponseDto {
  accessToken: string;
  tokenType: 'Bearer';
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: UserResponseDto;
}
