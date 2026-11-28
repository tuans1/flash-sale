import { AxiosError, type AxiosAdapter } from "axios";
import { describe, expect, it } from "vitest";

import { ApiError } from "~/shared/lib/api-error";
import { httpClient } from "~/shared/lib/http-client";

describe("httpClient", () => {
  it("uses the configured API base URL", () => {
    expect(httpClient.defaults.baseURL).toBe("http://api.test");
  });

  it("rejects failed requests with a normalized ApiError", async () => {
    const adapter: AxiosAdapter = (config) =>
      Promise.reject(
        new AxiosError(
          "Not Found",
          "ERR_BAD_REQUEST",
          config,
          {},
          {
            status: 404,
            statusText: "Not Found",
            data: { statusCode: 404, message: "User not found" },
            headers: {},
            config,
          },
        ),
      );

    const request = httpClient.get("/users/1", { adapter });

    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({
      kind: "not-found",
      status: 404,
      message: "User not found",
    });
  });
});
