import { describe, expect, it } from "vitest";

import { ApiError, type ApiErrorKind } from "~/shared/lib/api-error";
import { shouldRetryQuery } from "~/shared/lib/query-client";

const apiError = (kind: ApiErrorKind) => new ApiError({ kind });

describe("shouldRetryQuery", () => {
  it.each(["network", "timeout", "server"] as const)(
    "retries transient %s errors up to two times",
    (kind) => {
      expect(shouldRetryQuery(0, apiError(kind))).toBe(true);
      expect(shouldRetryQuery(1, apiError(kind))).toBe(true);
      expect(shouldRetryQuery(2, apiError(kind))).toBe(false);
    },
  );

  it.each([
    "validation",
    "unauthorized",
    "forbidden",
    "not-found",
    "conflict",
    "cancelled",
    "unknown",
  ] as const)("does not retry %s errors", (kind) => {
    expect(shouldRetryQuery(0, apiError(kind))).toBe(false);
  });

  it("does not retry non-API errors", () => {
    expect(shouldRetryQuery(0, new Error("render bug"))).toBe(false);
  });
});
