import { data } from "react-router";
import { z } from "zod";

import {
  type ApiError,
  getValidationErrors,
  toApiError,
} from "~/shared/lib/api-error";

import { authApi } from "~/features/auth/api/auth.api";
import {
  loginSchema,
  registerSchema,
} from "~/features/auth/schemas/auth.schema";
import { createUserSession } from "~/features/auth/session.server";
import type {
  AuthResponse,
  CredentialsActionData,
  CredentialsFormErrors,
  CredentialsRequest,
} from "~/features/auth/types/auth.types";

type CredentialsMode = "login" | "register";

const modes: Record<
  CredentialsMode,
  {
    schema: z.ZodType<CredentialsRequest, unknown>;
    submit: (payload: CredentialsRequest) => Promise<AuthResponse>;
  }
> = {
  login: { schema: loginSchema, submit: authApi.login },
  register: { schema: registerSchema, submit: authApi.register },
};

function toFormErrors(
  error: ApiError,
  mode: CredentialsMode,
): CredentialsFormErrors {
  if (error.kind === "validation") {
    const { fieldErrors, formErrors } = getValidationErrors(error);
    const { email, password } = fieldErrors;
    const formError = formErrors.length ? formErrors.join(" ") : undefined;

    return {
      fieldErrors: { email, password },
      formError: email || password || formError ? formError : error.message,
    };
  }

  // 409: the email is already registered.
  if (mode === "register" && error.kind === "conflict") {
    return { fieldErrors: { email: [error.message] } };
  }

  // 401 on login deliberately does not say which field was wrong.
  return { fieldErrors: {}, formError: error.message };
}

/**
 * Handles a login or register form post: validates the fields, calls the
 * backend, and on success stores the session and redirects.
 */
export async function submitCredentials(
  request: Request,
  mode: CredentialsMode,
  redirectTo: string,
) {
  const formData = await request.formData();
  const rawEmail = formData.get("email");
  const email = typeof rawEmail === "string" ? rawEmail : "";
  const { schema, submit } = modes[mode];

  const parsed = schema.safeParse({
    email: rawEmail,
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return data<CredentialsActionData>(
      {
        email,
        errors: { fieldErrors: z.flattenError(parsed.error).fieldErrors },
      },
      { status: 400 },
    );
  }

  let auth: AuthResponse;
  try {
    auth = await submit(parsed.data);
  } catch (error) {
    const apiError = toApiError(error);

    // Log only the classification: the original error holds the password.
    if (["server", "network", "timeout", "unknown"].includes(apiError.kind)) {
      console.error(`Auth ${mode} request failed`, {
        kind: apiError.kind,
        status: apiError.status,
      });
    }

    return data<CredentialsActionData>(
      { email, errors: toFormErrors(apiError, mode) },
      { status: apiError.status ?? 502 },
    );
  }

  return createUserSession(request, auth, redirectTo);
}
