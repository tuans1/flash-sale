import { readStorefront } from "~/features/storefront/storefront.server";
import type { Route } from "./+types/storefront-resource";

export function loader({ request }: Route.LoaderArgs) {
  return readStorefront(request);
}
