import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  orderOptions,
  saleOptions,
} from "~/features/storefront/api/storefront.queries";
import { OrderDetail } from "~/features/storefront/components/OrderDetail";
import { SaleDetail } from "~/features/storefront/components/SaleDetail";
import { now, order, sale, userId } from "~/features/storefront/test/fixtures";
import type {
  FlashSale,
  Order,
  PurchaseResult,
} from "~/features/storefront/types/storefront.types";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderSale(value: FlashSale, actionData?: PurchaseResult) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, enabled: false },
    },
  });
  client.setQueryData(saleOptions(userId, value.id).queryKey, value);
  const Routes = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <SaleDetail
          userId={userId}
          id={value.id}
          initialNow={now}
          idempotencyKey="original-key"
          actionData={actionData}
        />
      ),
    },
  ]);
  return render(
    <QueryClientProvider client={client}>
      <Routes />
    </QueryClientProvider>,
  );
}

function renderOrder(value: Order) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, enabled: false },
    },
  });
  client.setQueryData(orderOptions(userId, value.id).queryKey, value);
  const Routes = createRoutesStub([
    {
      path: "/",
      Component: () => (
        <OrderDetail userId={userId} id={value.id} initialNow={now} />
      ),
    },
  ]);
  render(
    <QueryClientProvider client={client}>
      <Routes />
    </QueryClientProvider>,
  );
  return client;
}

describe("sale purchase controls", () => {
  it("limits the quantity to available stock and enables an active campaign", () => {
    renderSale({
      ...sale,
      inventory: { ...sale.inventory!, availableQuantity: 1 },
    });
    expect(
      screen.getByRole("spinbutton", { name: "Quantity" }),
    ).toHaveAttribute("max", "1");
    expect(
      screen.getByRole("button", { name: "Buy and reserve" }),
    ).toBeEnabled();
  });

  it.each([
    { ...sale, inventory: null },
    { ...sale, inventory: { ...sale.inventory!, availableQuantity: 0 } },
    { ...sale, product: { ...sale.product, status: "INACTIVE" as const } },
    { ...sale, status: "SCHEDULED" as const },
    { ...sale, endAt: new Date(now).toISOString() },
  ])("blocks an unavailable campaign ($status, $inventory)", (value) => {
    renderSale(value);
    expect(
      screen.getByRole("button", { name: "Buy and reserve" }),
    ).toBeDisabled();
  });

  it("allows a safe same-key retry even when the campaign has since sold out", () => {
    renderSale(
      { ...sale, inventory: null },
      {
        error: "Request timed out",
        idempotencyKey: "retained-key",
        quantity: "2",
        retryable: true,
      },
    );
    expect(
      screen.getByRole("button", { name: "Retry purchase safely" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("spinbutton", { name: "Quantity" }),
    ).toHaveAttribute("readonly");
    expect(screen.getByRole("spinbutton", { name: "Quantity" })).toHaveValue(2);
    expect(screen.getByDisplayValue("retained-key")).toHaveAttribute(
      "name",
      "idempotencyKey",
    );
  });

  it("prevents duplicate purchase submissions while the request is pending", async () => {
    let finish: (() => void) | undefined;
    const action = vi.fn(
      () =>
        new Promise<null>((resolve) => {
          finish = () => resolve(null);
        }),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { enabled: false, staleTime: Infinity } },
    });
    client.setQueryData(saleOptions(userId, sale.id).queryKey, sale);
    const Routes = createRoutesStub([
      {
        path: "/",
        action,
        Component: () => (
          <SaleDetail
            userId={userId}
            id={sale.id}
            initialNow={now}
            idempotencyKey="purchase-key"
          />
        ),
      },
    ]);
    render(
      <QueryClientProvider client={client}>
        <Routes />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Buy and reserve" }));
    await act(async () => {});
    const button = screen.getByRole("button", { name: "Reserving..." });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish?.();
    });
  });
});

describe("order state and expiry", () => {
  it("disables confirmation at expiry but waits for backend EXPIRED status", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const client = renderOrder({
      ...order,
      reservation: {
        ...order.reservation,
        expiresAt: new Date(now + 1000).toISOString(),
      },
    });
    expect(
      screen.getByRole("button", { name: "Confirm demo payment" }),
    ).toBeEnabled();
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(
      screen.getByRole("button", { name: "Confirm demo payment" }),
    ).toBeDisabled();
    expect(screen.getByText(/Waiting for the backend/)).toBeInTheDocument();
    expect(screen.getByText("PENDING")).toBeInTheDocument();
    act(() => {
      client.setQueryData(orderOptions(userId, order.id).queryKey, {
        ...order,
        status: "EXPIRED",
        reservation: { ...order.reservation, status: "EXPIRED" },
      });
    });
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(
      screen.queryByRole("button", { name: "Confirm demo payment" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Order expired. Reserved inventory has been returned."),
    ).toBeInTheDocument();
  });

  it.each(["CONFIRMED", "CANCELLED", "EXPIRED"] as const)(
    "hides order mutations for %s",
    (status) => {
      renderOrder({ ...order, status });
      expect(
        screen.queryByRole("button", { name: "Confirm demo payment" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Cancel order" }),
      ).not.toBeInTheDocument();
    },
  );

  it("disables both buttons during an order mutation", async () => {
    let finish: (() => void) | undefined;
    const action = vi.fn(
      () =>
        new Promise<null>((resolve) => {
          finish = () => resolve(null);
        }),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { enabled: false, staleTime: Infinity } },
    });
    client.setQueryData(orderOptions(userId, order.id).queryKey, order);
    const Routes = createRoutesStub([
      {
        path: "/",
        action,
        Component: () => (
          <OrderDetail userId={userId} id={order.id} initialNow={now} />
        ),
      },
    ]);
    render(
      <QueryClientProvider client={client}>
        <Routes />
      </QueryClientProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm demo payment" }),
    );
    await act(async () => {});
    expect(
      screen.getByRole("button", { name: "Confirming..." }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel order" })).toBeDisabled();
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish?.();
    });
  });
});
