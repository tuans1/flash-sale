import { HydrationBoundary } from "@tanstack/react-query";
import { OrderDetail } from "~/features/storefront/components/OrderDetail";
import {
  loadStorefront,
  transitionOrder,
} from "~/features/storefront/storefront.server";
import type { Route } from "./+types/order";

export { StorefrontError as ErrorBoundary } from "~/features/storefront/components/StorefrontFeedback";
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});
export const meta: Route.MetaFunction = () => [{ title: "Order · Flash Sale" }];

export function loader({ request, params }: Route.LoaderArgs) {
  return loadStorefront(request, "order", params.id);
}

export function action({ request, params }: Route.ActionArgs) {
  return transitionOrder(request, params.id);
}

export default function Order({ loaderData, params }: Route.ComponentProps) {
  return (
    <HydrationBoundary state={loaderData.dehydratedState}>
      <OrderDetail
        key={params.id}
        userId={loaderData.userId}
        id={params.id}
        initialNow={loaderData.now}
      />
    </HydrationBoundary>
  );
}
