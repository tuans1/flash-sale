import { HydrationBoundary } from "@tanstack/react-query";
import { SaleDetail } from "~/features/storefront/components/SaleDetail";
import {
  loadStorefront,
  purchaseSale,
} from "~/features/storefront/storefront.server";
import type { Route } from "./+types/flash-sale";

export { StorefrontError as ErrorBoundary } from "~/features/storefront/components/StorefrontFeedback";
export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});
export const meta: Route.MetaFunction = () => [
  { title: "Campaign · Flash Sale" },
];

export function loader({ request, params }: Route.LoaderArgs) {
  return loadStorefront(request, "sale", params.id);
}

export function action({ request, params }: Route.ActionArgs) {
  return purchaseSale(request, params.id);
}

export default function FlashSale({
  loaderData,
  actionData,
  params,
}: Route.ComponentProps) {
  return (
    <HydrationBoundary state={loaderData.dehydratedState}>
      <SaleDetail
        key={params.id}
        userId={loaderData.userId}
        id={params.id}
        initialNow={loaderData.now}
        idempotencyKey={loaderData.idempotencyKey}
        actionData={actionData}
      />
    </HydrationBoundary>
  );
}
