import { HydrationBoundary } from "@tanstack/react-query";
import { OrderList } from "~/features/storefront/components/OrderList";
import { loadStorefront } from "~/features/storefront/storefront.server";
import type { Route } from "./+types/orders";

export { StorefrontError as ErrorBoundary } from "~/features/storefront/components/StorefrontFeedback";
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});
export const meta: Route.MetaFunction = () => [
  { title: "My orders · Flash Sale" },
];

export function loader({ request }: Route.LoaderArgs) {
  return loadStorefront(request, "orders");
}

export default function Orders({ loaderData }: Route.ComponentProps) {
  return (
    <HydrationBoundary state={loaderData.dehydratedState}>
      <OrderList userId={loaderData.userId} page={loaderData.page} />
    </HydrationBoundary>
  );
}
