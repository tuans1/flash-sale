import { httpClient } from "~/shared/lib/http-client";

import type {
  AuthResponse,
  CredentialsRequest,
} from "~/features/auth/types/auth.types";

export const authApi = {
  /** POST /auth/register: 201, or 409 when the email is already registered. */
  register: async (payload: CredentialsRequest): Promise<AuthResponse> => {
    const { data } = await httpClient.post<AuthResponse>(
      "/auth/register",
      payload,
    );
    return data;
  },

  /** POST /auth/login: 200, or 401 for an unknown email or wrong password. */
  login: async (payload: CredentialsRequest): Promise<AuthResponse> => {
    const { data } = await httpClient.post<AuthResponse>(
      "/auth/login",
      payload,
    );
    return data;
  },
};
