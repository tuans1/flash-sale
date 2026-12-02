import { randomUUID } from "node:crypto";
import { dehydrate } from "@tanstack/react-query";
import { data, href, redirect } from "react-router";

import {
  destroyUserSession,
  getSessionAuth,
  requireUserSession,
} from "~/features/auth/session.server";
import { storefrontServerApi } from "~/features/storefront/api/storefront.api.server";
import {
  orderOptions,
  ordersOptions,
  saleOptions,
  salesOptions,
} from "~/features/storefront/api/storefront.queries";
import {
  idSchema,
  pageSchema,
  purchaseSchema,
  transitionSchema,
} from "~/features/storefront/schemas/storefront.schema";
import type { PurchaseResult } from "~/features/storefront/types/storefront.types";
import { toApiError } from "~/shared/lib/api-error";
import { createQueryClient } from "~/shared/lib/query-client";

export async function storefrontFailure(
  request: Request,
  error: unknown,
  {
    resource = false,
    redirectTo = "/",
  }: { resource?: boolean; redirectTo?: string } = {},
) {
  const apiError = toApiError(error);
  if (["server", "network", "timeout", "unknown"].includes(apiError.kind)) {
    console.error("Storefront request failed", {
      kind: apiError.kind,
      status: apiError.status,
    });
  }
  if (apiError.kind === "unauthorized") {
    const response = await destroyUserSession(
      request,
      `${href("/login")}?${new URLSearchParams({ redirectTo })}`,
    );
    if (!resource) return response;
    const headers = new Headers(response.headers);
    headers.delete("Location");
    headers.set("Cache-Control", "no-store");
    return Response.json(
      { message: apiError.message },
      {
        status: 401,
        headers,
      },
    );
  }
  const message =
    apiError.status === 429
      ? "Too many requests. Please wait a moment before trying again."
      : apiError.message;
  return resource
    ? Response.json(
        { message },
        {
          status: apiError.status ?? 502,
          headers: { "Cache-Control": "no-store" },
        },
      )
    : data({ error: message }, { status: apiError.status ?? 502 });
}

function parsePage(request: Request) {
  const parsed = pageSchema.safeParse(
    new URL(request.url).searchParams.get("page") ?? 1,
  );
  if (!parsed.success)
    throw data({ error: "Invalid page number." }, { status: 400 });
  return parsed.data;
}

function parseId(id: string) {
  if (!idSchema.safeParse(id).success)
    throw data({ error: "Not found." }, { status: 404 });
  return id;
}

export async function loadStorefront(
  request: Request,
  view: "sales" | "sale" | "orders" | "order",
  id?: string,
) {
  // Canonical page URLs avoid redirecting back to React Router's .data transport.
  const pathname =
    view === "sales"
      ? href("/")
      : view === "orders"
        ? href("/orders")
        : view === "sale"
          ? href("/flash-sales/:id", { id: id ?? "" })
          : href("/orders/:id", { id: id ?? "" });
  const requestedPage = new URL(request.url).searchParams.get("page");
  const redirectTo =
    pathname +
    (requestedPage ? `?${new URLSearchParams({ page: requestedPage })}` : "");
  const { user, accessToken } = await requireUserSession(request, redirectTo);
  const page = parsePage(request);
  const resourceId =
    view === "sale" || view === "order" ? parseId(id ?? "") : "";
  const client = createQueryClient();
  try {
    switch (view) {
      case "sales":
        await client.fetchQuery({
          ...salesOptions(user.id, page),
          queryFn: () => storefrontServerApi.sales(accessToken, page),
          retry: false,
        });
        break;
      case "sale": {
        const saleId = resourceId;
        await client.fetchQuery({
          ...saleOptions(user.id, saleId),
          queryFn: () => storefrontServerApi.sale(accessToken, saleId),
          retry: false,
        });
        break;
      }
      case "orders":
        await client.fetchQuery({
          ...ordersOptions(user.id, page),
          queryFn: () => storefrontServerApi.orders(accessToken, page),
          retry: false,
        });
        break;
      case "order": {
        const orderId = resourceId;
        await client.fetchQuery({
          ...orderOptions(user.id, orderId),
          queryFn: () => storefrontServerApi.order(accessToken, orderId),
          retry: false,
        });
        break;
      }
    }
    return {
      dehydratedState: dehydrate(client),
      userId: user.id,
      page,
      now: Date.now(),
      idempotencyKey: view === "sale" ? randomUUID() : "",
    };
  } catch (error) {
    throw await storefrontFailure(request, error, { redirectTo });
  }
}

export async function readStorefront(request: Request) {
  const auth = await getSessionAuth(request);
  if (!auth)
    return Response.json(
      { message: "Please sign in to continue." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  const url = new URL(request.url);
  const view = url.searchParams.get("view");
  const page = pageSchema.safeParse(url.searchParams.get("page") ?? 1);
  const id = idSchema.safeParse(url.searchParams.get("id"));
  if (
    !page.success ||
    !["sales", "sale", "orders", "order"].includes(view ?? "") ||
    ((view === "sale" || view === "order") && !id.success)
  ) {
    return Response.json(
      { message: "Invalid storefront request." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const token = auth.accessToken;
    let result;
    if (view === "sales")
      result = await storefrontServerApi.sales(token, page.data);
    else if (view === "orders")
      result = await storefrontServerApi.orders(token, page.data);
    else if (view === "sale" && id.success)
      result = await storefrontServerApi.sale(token, id.data);
    else if (view === "order" && id.success)
      result = await storefrontServerApi.order(token, id.data);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const response = await storefrontFailure(request, error, {
      resource: true,
    });
    if (response instanceof Response) return response;
    throw new Error("Expected a JSON resource error response", {
      cause: error,
    });
  }
}

export async function purchaseSale(request: Request, id: string) {
  const redirectTo = href("/flash-sales/:id", { id });
  const { accessToken } = await requireUserSession(request, redirectTo);
  parseId(id);
  const form = await request.formData();
  const quantity = String(form.get("quantity") ?? "");
  const key = String(form.get("idempotencyKey") ?? "");
  const parsed = purchaseSchema.safeParse({ quantity, idempotencyKey: key });
  const failure = (error: string, status: number, retryable = false) =>
    data<PurchaseResult>(
      { error, quantity, idempotencyKey: key, retryable },
      { status },
    );
  if (!parsed.success)
    return failure(
      "Enter a positive whole-number quantity and a valid purchase key.",
      400,
    );
  try {
    const order = await storefrontServerApi.purchase(
      accessToken,
      id,
      parsed.data.quantity,
      parsed.data.idempotencyKey,
    );
    return redirect(href("/orders/:id", { id: order.id }));
  } catch (error) {
    const apiError = toApiError(error);
    if (apiError.kind === "unauthorized")
      throw await storefrontFailure(request, apiError, { redirectTo });
    const response = await storefrontFailure(request, apiError);
    if (response instanceof Response) return response;
    return failure(
      response.data.error,
      apiError.status ?? 502,
      apiError.status !== 429 &&
        ["network", "timeout", "server", "unknown"].includes(apiError.kind),
    );
  }
}

export async function transitionOrder(request: Request, id: string) {
  const redirectTo = href("/orders/:id", { id });
  const { accessToken } = await requireUserSession(request, redirectTo);
  parseId(id);
  const form = await request.formData();
  const intent = transitionSchema.safeParse(form.get("intent"));
  if (!intent.success)
    return data({ error: "Invalid order operation." }, { status: 400 });
  try {
    await storefrontServerApi.transition(accessToken, id, intent.data);
    return { error: null };
  } catch (error) {
    return storefrontFailure(request, error, { redirectTo });
  }
}
