import { HydrationBoundary } from "@tanstack/react-query";
import { SaleList } from "~/features/storefront/components/SaleList";
import { loadStorefront } from "~/features/storefront/storefront.server";
import type { Route } from "./+types/home";

export { StorefrontError as ErrorBoundary } from "~/features/storefront/components/StorefrontFeedback";

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, no-store",
});

export function loader({ request }: Route.LoaderArgs) {
  return loadStorefront(request, "sales");
}

export const meta: Route.MetaFunction = () => [
  { title: "Flash Sale" },
  { name: "description", content: "Flash Sale storefront" },
];

export default function Home({ loaderData }: Route.ComponentProps) {
  return (
    <HydrationBoundary state={loaderData.dehydratedState}>
      <SaleList
        userId={loaderData.userId}
        page={loaderData.page}
        initialNow={loaderData.now}
      />
    </HydrationBoundary>
  );
}
