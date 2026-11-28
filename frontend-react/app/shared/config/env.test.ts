import { describe, expect, it } from "vitest";

import { parsePublicEnv } from "~/shared/config/env";

describe("parsePublicEnv", () => {
  it("returns the API URL when valid", () => {
    expect(parsePublicEnv({ VITE_API_URL: "https://api.example.com" })).toEqual(
      { API_URL: "https://api.example.com" },
    );
  });

  it("throws a readable error when VITE_API_URL is missing", () => {
    expect(() => parsePublicEnv({})).toThrow(/VITE_API_URL/);
  });

  it.each(["not a url", "ftp://api.example.com", "javascript:alert(1)"])(
    "rejects %s",
    (value) => {
      expect(() => parsePublicEnv({ VITE_API_URL: value })).toThrow(
        /Invalid environment variables/,
      );
    },
  );
});
