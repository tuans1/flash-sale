// Mirrors backend/src/auth/dto and backend/src/users/dto/user-response.dto.ts.

export interface AuthUser {
  id: string;
  email: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** ISO 8601 timestamp. */
  updatedAt: string;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: "Bearer";
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: AuthUser;
}

export interface CredentialsRequest {
  email: string;
  password: string;
}

export interface CredentialsFormErrors {
  fieldErrors: Partial<Record<keyof CredentialsRequest, string[]>>;
  formError?: string;
}

/** Returned by the login/register actions when the submission fails. */
export interface CredentialsActionData {
  email: string;
  errors: CredentialsFormErrors;
}
