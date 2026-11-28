import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";

import { ApiError, toApiError } from "~/shared/lib/api-error";

function responseError(status: number, data: unknown) {
  const config = { headers: new AxiosHeaders() };
  const response: AxiosResponse = {
    status,
    statusText: "",
    data,
    headers: {},
    config,
  };
  return new AxiosError(
    "Request failed",
    "ERR_BAD_RESPONSE",
    config,
    {},
    response,
  );
}

describe("toApiError", () => {
  it.each([
    [400, "validation"],
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not-found"],
    [408, "timeout"],
    [409, "conflict"],
    [422, "validation"],
    [429, "unknown"],
    [503, "server"],
  ] as const)("maps HTTP %i to %s", (status, kind) => {
    const error = toApiError(responseError(status, null));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.kind).toBe(kind);
    expect(error.status).toBe(status);
  });

  it("uses the NestJS message and keeps the body as details", () => {
    const body = { statusCode: 409, message: "Sold out", error: "Conflict" };

    const error = toApiError(responseError(409, body));

    expect(error.message).toBe("Sold out");
    expect(error.details).toEqual(body);
  });

  it("joins array messages from validation errors", () => {
    const error = toApiError(
      responseError(400, {
        message: ["email is invalid", "password is too short"],
      }),
    );

    expect(error.message).toBe("email is invalid; password is too short");
  });

  it("falls back to a default message when the body has none", () => {
    expect(toApiError(responseError(404, "")).message).toBe(
      "The requested resource was not found.",
    );
  });

  it("hides server error messages", () => {
    const error = toApiError(
      responseError(500, { message: "relation users does not exist" }),
    );

    expect(error.kind).toBe("server");
    expect(error.message).not.toContain("relation");
  });

  it.each([
    ["ECONNABORTED", "timeout"],
    ["ETIMEDOUT", "timeout"],
    ["ERR_NETWORK", "network"],
    ["ERR_CANCELED", "cancelled"],
  ] as const)("maps request error %s without response to %s", (code, kind) => {
    expect(toApiError(new AxiosError("failed", code)).kind).toBe(kind);
  });

  it("wraps non-Axios errors as unknown and keeps the cause", () => {
    const cause = new TypeError("boom");

    const error = toApiError(cause);

    expect(error.kind).toBe("unknown");
    expect(error.cause).toBe(cause);
  });

  it("returns an existing ApiError unchanged", () => {
    const original = new ApiError({ kind: "forbidden" });

    expect(toApiError(original)).toBe(original);
  });
});
