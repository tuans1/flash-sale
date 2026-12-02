import {
  AxiosError,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createUserSession,
  getRedirectTo,
} from "~/features/auth/session.server";
import {
  loadStorefront,
  purchaseSale,
  readStorefront,
  transitionOrder,
} from "~/features/storefront/storefront.server";
import { order, sale, userId } from "~/features/storefront/test/fixtures";
import { httpClient } from "~/shared/lib/http-client";

const adapter = vi.fn<AxiosAdapter>();
const originalAdapter = httpClient.defaults.adapter;
let cookie: string;

function request(
  path: string,
  fields?: Record<string, string>,
  authenticated = true,
) {
  return new Request(`http://frontend.test${path}`, {
    method: fields ? "POST" : "GET",
    headers: authenticated ? { Cookie: cookie } : {},
    body: fields ? new URLSearchParams(fields) : undefined,
  });
}

function respond(
  config: InternalAxiosRequestConfig,
  body: unknown,
  status = 200,
) {
  if (status >= 400) {
    throw new AxiosError(
      "API request failed",
      "ERR_BAD_REQUEST",
      config,
      {},
      {
        data: body,
        status,
        statusText: "Error",
        headers: {},
        config,
      },
    );
  }
  return { data: body, status, statusText: "OK", headers: {}, config };
}

beforeEach(async () => {
  adapter.mockReset();
  httpClient.defaults.adapter = adapter;
  const response = await createUserSession(
    request("/", undefined, false),
    {
      accessToken: "test-bearer-not-a-real-token",
      tokenType: "Bearer",
      expiresIn: 900,
      user: {
        id: userId,
        email: "buyer@example.test",
        createdAt: "",
        updatedAt: "",
      },
    },
    "/",
  );
  cookie = response.headers.get("Set-Cookie")?.split(";")[0] ?? "";
});

afterEach(() => {
  httpClient.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
});

describe("authenticated storefront", () => {
  it.each([
    ["/_.data", "sales", undefined, "/"],
    [
      "/orders.data?page=2&_routes=routes%2Forders",
      "orders",
      undefined,
      "/orders?page=2",
    ],
    [`/orders/${order.id}.data`, "order", order.id, `/orders/${order.id}`],
  ] as const)(
    "uses a page URL, not a data transport URL, when redirecting %s",
    async (path, view, id, destination) => {
      const response = await loadStorefront(
        request(path, undefined, false),
        view,
        id,
      ).catch((error: unknown) => error);
      if (!(response instanceof Response))
        throw new Error("Expected a login redirect");
      const url = new URL(
        response.headers.get("Location") ?? "",
        "http://frontend.test",
      );
      expect(url.searchParams.get("redirectTo")).toBe(destination);
      expect(adapter).not.toHaveBeenCalled();
    },
  );

  it("protects page loaders, actions and polling without calling the backend", async () => {
    await expect(
      loadStorefront(request("/orders", undefined, false), "orders"),
    ).rejects.toMatchObject({ status: 302 });
    await expect(
      purchaseSale(
        request(`/flash-sales/${sale.id}`, { quantity: "1" }, false),
        sale.id,
      ),
    ).rejects.toMatchObject({ status: 302 });
    await expect(
      transitionOrder(
        request(`/orders/${order.id}`, { intent: "confirm" }, false),
        order.id,
      ),
    ).rejects.toMatchObject({ status: 302 });
    const response = await readStorefront(
      request("/api/storefront?view=orders", undefined, false),
    );
    expect(response.status).toBe(401);
    expect(adapter).not.toHaveBeenCalled();
  });

  it("hydrates a user-scoped SSR cache without exposing the bearer token", async () => {
    adapter.mockImplementation(async (config) =>
      respond(config, { items: [order], page: 2, pageSize: 20, total: 21 }),
    );
    const result = await loadStorefront(request("/orders?page=2"), "orders");
    expect(result.dehydratedState.queries[0].queryKey).toEqual([
      "storefront",
      userId,
      "orders",
      2,
    ]);
    expect(JSON.stringify(result)).not.toContain("test-bearer");
    expect(adapter.mock.calls[0][0]).toMatchObject({
      url: "/orders",
      params: { page: 2 },
    });
    expect(adapter.mock.calls[0][0].headers.get("Authorization")).toBe(
      "Bearer test-bearer-not-a-real-token",
    );
  });

  it("clears expired authentication for both pages and polling", async () => {
    adapter.mockImplementation(async (config) =>
      respond(config, { message: "Unauthorized" }, 401),
    );
    const page = await loadStorefront(
      request(`/orders/${order.id}`),
      "order",
      order.id,
    ).catch((error: unknown) => error);
    expect(page).toBeInstanceOf(Response);
    if (!(page instanceof Response)) throw new Error("Expected a redirect");
    expect(page.headers.get("Location")).toContain("/login?redirectTo=");
    expect(page.headers.get("Set-Cookie")).toContain(
      "Expires=Thu, 01 Jan 1970",
    );
    const poll = await readStorefront(
      request(`/api/storefront?view=order&id=${order.id}`),
    );
    expect(poll.status).toBe(401);
    expect(poll.headers.get("Set-Cookie")).toContain(
      "Expires=Thu, 01 Jan 1970",
    );
    expect(poll.headers.get("Cache-Control")).toBe("no-store");
  });

  it("forwards polling to the authenticated API and never caches private responses", async () => {
    adapter.mockImplementation(async (config) => respond(config, order));
    const response = await readStorefront(
      request(`/api/storefront?view=order&id=${order.id}`),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(order);
    expect(adapter.mock.calls[0][0].url).toBe(`/orders/${order.id}`);
  });

  it.each(["?view=unknown", "?view=sale&id=invalid", "?view=orders&page=0"])(
    "rejects malformed proxy requests: %s",
    async (query) => {
      expect(
        (await readStorefront(request(`/api/storefront${query}`))).status,
      ).toBe(400);
      expect(adapter).not.toHaveBeenCalled();
    },
  );

  it("returns a safe message if the backend is unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    adapter.mockImplementation(async (config) =>
      respond(config, { message: "Private database diagnostics" }, 500),
    );
    const response = await readStorefront(
      request("/api/storefront?view=orders"),
    );
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain(
      "Private database",
    );
  });
});

describe("purchase and order actions", () => {
  const fields = { quantity: "1", idempotencyKey: "test-purchase-attempt" };

  it("preserves the key and quantity after timeout and uses them on retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    adapter.mockRejectedValueOnce(new AxiosError("Timeout", "ECONNABORTED"));
    adapter.mockImplementationOnce(async (config) => respond(config, order));
    const failed = await purchaseSale(
      request(`/flash-sales/${sale.id}`, fields),
      sale.id,
    );
    if (failed instanceof Response) throw new Error("Expected an action error");
    expect(failed.data).toMatchObject({ ...fields, retryable: true });
    const replay = await purchaseSale(
      request(`/flash-sales/${sale.id}`, {
        quantity: failed.data.quantity,
        idempotencyKey: failed.data.idempotencyKey,
      }),
      sale.id,
    );
    expect(replay).toBeInstanceOf(Response);
    if (!(replay instanceof Response)) throw new Error("Expected a redirect");
    expect(replay.headers.get("Location")).toBe(`/orders/${order.id}`);
    for (const [config] of adapter.mock.calls) {
      expect(config.headers.get("Idempotency-Key")).toBe(fields.idempotencyKey);
      expect(JSON.parse(String(config.data))).toEqual({ quantity: 1 });
    }
  });

  it.each(["0", "-1", "1.5", "2147483648", ""])(
    "rejects invalid quantities before purchasing: %s",
    async (quantity) => {
      const response = await purchaseSale(
        request(`/flash-sales/${sale.id}`, { ...fields, quantity }),
        sale.id,
      );
      if (response instanceof Response)
        throw new Error("Expected validation data");
      expect(response.init?.status).toBe(400);
      expect(adapter).not.toHaveBeenCalled();
    },
  );

  it("presents inventory conflicts and preserves the submitted values", async () => {
    adapter.mockImplementation(async (config) =>
      respond(config, { message: "Insufficient flash sale inventory" }, 409),
    );
    const response = await purchaseSale(
      request(`/flash-sales/${sale.id}`, fields),
      sale.id,
    );
    if (response instanceof Response) throw new Error("Expected conflict data");
    expect(response.init?.status).toBe(409);
    expect(response.data).toMatchObject({
      ...fields,
      error: "Insufficient flash sale inventory",
      retryable: false,
    });
  });

  it("shows rate limiting without treating a rejected purchase as an uncertain result", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    adapter.mockImplementation(async (config) =>
      respond(config, { message: "ThrottlerException" }, 429),
    );
    const response = await purchaseSale(
      request(`/flash-sales/${sale.id}`, fields),
      sale.id,
    );
    if (response instanceof Response)
      throw new Error("Expected rate-limit data");
    expect(response.init?.status).toBe(429);
    expect(response.data).toMatchObject({
      ...fields,
      retryable: false,
      error: "Too many requests. Please wait a moment before trying again.",
    });
  });

  it.each(["confirm", "cancel"])(
    "forwards the %s operation without accepting a client user ID",
    async (intent) => {
      adapter.mockImplementation(async (config) => respond(config, order));
      expect(
        await transitionOrder(
          request(`/orders/${order.id}`, { intent, userId: "another-user" }),
          order.id,
        ),
      ).toEqual({ error: null });
      expect(adapter.mock.calls[0][0].url).toBe(
        `/orders/${order.id}/${intent}`,
      );
      expect(adapter.mock.calls[0][0].data).toBeUndefined();
    },
  );

  it("surfaces transition conflicts and rejects unsupported operations", async () => {
    adapter.mockImplementation(async (config) =>
      respond(config, { message: "Reservation has expired" }, 409),
    );
    const response = await transitionOrder(
      request(`/orders/${order.id}`, { intent: "confirm" }),
      order.id,
    );
    if (response instanceof Response || !("data" in response))
      throw new Error("Expected conflict data");
    expect(response.data.error).toBe("Reservation has expired");
    adapter.mockClear();
    await transitionOrder(
      request(`/orders/${order.id}`, { intent: "delete" }),
      order.id,
    );
    expect(adapter).not.toHaveBeenCalled();
  });
});

describe("post-login destination", () => {
  it("keeps local destinations and rejects external, malformed and auth-loop destinations", () => {
    expect(
      getRedirectTo(request("/login?redirectTo=%2Forders%3Fpage%3D2")),
    ).toBe("/orders?page=2");
    for (const target of [
      "https://outside.test",
      "//outside.test",
      "http://[",
      "/login",
      "/login/",
      "/LOGIN",
      "/register",
      "/logout",
      "/api/storefront",
    ]) {
      expect(
        getRedirectTo(
          request(`/login?${new URLSearchParams({ redirectTo: target })}`),
        ),
      ).toBe("/");
    }
  });
});
