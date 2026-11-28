import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { QueryProvider } from "~/providers/QueryProvider";

describe("QueryProvider", () => {
  it("keeps the same QueryClient across rerenders", () => {
    const clients: QueryClient[] = [];
    function CaptureClient() {
      clients.push(useQueryClient());
      return null;
    }

    const { rerender } = render(
      <QueryProvider>
        <CaptureClient />
      </QueryProvider>,
    );
    rerender(
      <QueryProvider>
        <CaptureClient />
      </QueryProvider>,
    );

    expect(clients).toHaveLength(2);
    expect(clients[1]).toBe(clients[0]);
  });

  it("creates a separate QueryClient for each provider instance", () => {
    const clients: QueryClient[] = [];
    function CaptureClient() {
      clients.push(useQueryClient());
      return null;
    }

    render(
      <>
        <QueryProvider>
          <CaptureClient />
        </QueryProvider>
        <QueryProvider>
          <CaptureClient />
        </QueryProvider>
      </>,
    );

    expect(clients[0]).not.toBe(clients[1]);
  });
});
