import { isAxiosError } from "axios";

export type ApiErrorKind =
  | "validation"
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "server"
  | "network"
  | "timeout"
  | "cancelled"
  | "unknown";

const DEFAULT_MESSAGES: Record<ApiErrorKind, string> = {
  validation: "The submitted data is invalid.",
  unauthorized: "Please sign in to continue.",
  forbidden: "You do not have permission to perform this action.",
  "not-found": "The requested resource was not found.",
  conflict: "The request conflicts with the current state of the resource.",
  server: "Something went wrong on our side. Please try again later.",
  network: "Unable to reach the server. Check your connection and try again.",
  timeout: "The request timed out. Please try again.",
  cancelled: "The request was cancelled.",
  unknown: "An unexpected error occurred.",
};

interface ApiErrorOptions {
  kind: ApiErrorKind;
  message?: string;
  status?: number;
  details?: unknown;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status?: number;
  /** Raw response body, for field-level handling. Do not render it directly. */
  readonly details?: unknown;

  constructor({ kind, message, status, details, cause }: ApiErrorOptions) {
    super(message ?? DEFAULT_MESSAGES[kind], { cause });
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.details = details;
  }
}

function kindFromStatus(status: number): ApiErrorKind {
  if (status === 400 || status === 422) return "validation";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not-found";
  if (status === 408) return "timeout";
  if (status === 409) return "conflict";
  if (status >= 500) return "server";
  return "unknown";
}

// NestJS error bodies look like { statusCode, message: string | string[], error }.
function extractMessages(body: unknown): string[] {
  if (typeof body !== "object" || body === null || !("message" in body)) {
    return [];
  }

  const { message } = body;

  if (typeof message === "string") return message.trim() ? [message] : [];

  if (Array.isArray(message)) {
    return message.filter(
      (part): part is string => typeof part === "string" && !!part.trim(),
    );
  }

  return [];
}

function extractMessage(body: unknown): string | undefined {
  const messages = extractMessages(body);
  return messages.length ? messages.join("; ") : undefined;
}

export interface ValidationErrors {
  fieldErrors: Record<string, string[]>;
  formErrors: string[];
}

/**
 * Splits backend validation messages into per-field and form-level lists.
 * The backend validation pipe prefixes issues that have a path with
 * "<path>: " (e.g. "email: Invalid email address").
 */
export function getValidationErrors(error: ApiError): ValidationErrors {
  const result: ValidationErrors = { fieldErrors: {}, formErrors: [] };

  for (const message of extractMessages(error.details)) {
    const match = /^([\w.]+): (.+)$/.exec(message);
    if (match) {
      const [, field, fieldMessage] = match;
      (result.fieldErrors[field] ??= []).push(fieldMessage);
    } else {
      result.formErrors.push(message);
    }
  }

  return result;
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (!isAxiosError(error)) {
    return new ApiError({ kind: "unknown", cause: error });
  }

  if (error.code === "ERR_CANCELED") {
    return new ApiError({ kind: "cancelled", cause: error });
  }

  if (!error.response) {
    const isTimeout =
      error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
    return new ApiError({
      kind: isTimeout ? "timeout" : "network",
      cause: error,
    });
  }

  const { status, data } = error.response;
  const kind = kindFromStatus(status);

  return new ApiError({
    kind,
    status,
    details: data,
    // Server error messages may leak internals; show a generic message instead.
    message: kind === "server" ? undefined : extractMessage(data),
    cause: error,
  });
}
