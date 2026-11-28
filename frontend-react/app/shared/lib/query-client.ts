import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "~/shared/lib/api-error";

const MAX_QUERY_RETRIES = 2;
const RETRYABLE_KINDS = new Set<ApiError["kind"]>([
  "network",
  "timeout",
  "server",
]);

// Retry only transient failures; client errors (4xx) will not succeed on retry.
export function shouldRetryQuery(failureCount: number, error: unknown) {
  return (
    failureCount < MAX_QUERY_RETRIES &&
    error instanceof ApiError &&
    RETRYABLE_KINDS.has(error.kind)
  );
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Non-zero so data hydrated from SSR is not refetched immediately on the client.
        staleTime: 60_000,
        retry: shouldRetryQuery,
      },
    },
  });
}
