import { useQuery } from "@tanstack/react-query";
import { Form, href, Link, useNavigation } from "react-router";
import { saleOptions } from "~/features/storefront/api/storefront.queries";
import { QueryFeedback } from "~/features/storefront/components/StorefrontFeedback";
import { useNow } from "~/features/storefront/hooks/useNow";
import type { PurchaseResult } from "~/features/storefront/types/storefront.types";
import {
  formatAmount,
  formatDate,
  saleAvailability,
} from "~/features/storefront/utils/storefront";

interface SaleDetailProps {
  userId: string;
  id: string;
  initialNow: number;
  idempotencyKey: string;
  actionData?: Partial<PurchaseResult> & { error: string };
}

export function SaleDetail({
  userId,
  id,
  initialNow,
  idempotencyKey,
  actionData,
}: SaleDetailProps) {
  const query = useQuery(saleOptions(userId, id));
  const now = useNow(initialNow);
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const sale = query.data;
  const retrying = actionData?.retryable === true;
  const availability = sale ? saleAvailability(sale, now) : "";
  const maxQuantity = sale
    ? Math.min(sale.maxQuantityPerUser, sale.inventory?.availableQuantity ?? 0)
    : 0;
  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <Link to={href("/")} className="text-blue-600 underline">
        Back to flash sales
      </Link>
      {query.isError && (
        <QueryFeedback error={query.error} retry={() => void query.refetch()} />
      )}
      {query.isPending && <p role="status">Loading campaign...</p>}
      {sale && (
        <article className="rounded-xl border border-gray-200 p-6 sm:p-8 dark:border-gray-800">
          <p className="mb-2 font-semibold text-blue-600">{availability}</p>
          <h1 className="text-3xl font-bold">{sale.name}</h1>
          <h2 className="mt-2 text-xl">{sale.product.name}</h2>
          {sale.product.description && (
            <p className="mt-4 whitespace-pre-wrap text-gray-500">
              {sale.product.description}
            </p>
          )}
          <p className="my-6 text-4xl font-bold">
            {formatAmount(sale.salePrice)}
          </p>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-gray-500">Starts</dt>
              <dd>{formatDate(sale.startAt)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Ends</dt>
              <dd>{formatDate(sale.endAt)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Inventory</dt>
              <dd>
                {sale.inventory?.availableQuantity ?? 0} available ·{" "}
                {sale.inventory?.reservedQuantity ?? 0} reserved ·{" "}
                {sale.inventory?.soldQuantity ?? 0} sold
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Per-person limit</dt>
              <dd>
                {sale.maxQuantityPerUser} across pending and confirmed orders
              </dd>
            </div>
          </dl>
          <p className="my-5 text-xs text-gray-500">
            Stock refreshes every 5 seconds and may be cached briefly.
            Availability is checked again when purchasing.
          </p>
          <Form method="post" className="space-y-4">
            <input
              type="hidden"
              name="idempotencyKey"
              value={actionData?.idempotencyKey || idempotencyKey}
            />
            {actionData?.error && (
              <p
                role="alert"
                className="rounded-md border border-red-300 p-3 text-red-600"
              >
                {actionData.error}
              </p>
            )}
            {retrying && (
              <p role="status">
                The purchase outcome is uncertain. Retry with the same quantity
                and key to retrieve the order safely, or check{" "}
                <Link to={href("/orders")} className="text-blue-600 underline">
                  My orders
                </Link>
                . Do not start a new purchase yet.
              </p>
            )}
            <div>
              <label htmlFor="quantity" className="mb-1 block font-medium">
                Quantity
              </label>
              <input
                id="quantity"
                name="quantity"
                type="number"
                min={1}
                max={retrying ? undefined : Math.max(1, maxQuantity)}
                step={1}
                required
                readOnly={retrying}
                defaultValue={actionData?.quantity || "1"}
                className="w-28 rounded-md border border-gray-300 bg-transparent px-3 py-2"
              />
            </div>
            <button
              type="submit"
              disabled={
                busy ||
                (!retrying && (availability !== "Live" || query.isError))
              }
              className="rounded-md bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? "Reserving..."
                : retrying
                  ? "Retry purchase safely"
                  : "Buy and reserve"}
            </button>
            <p className="text-sm text-gray-500">
              No real payment is collected. Confirm the demo payment on your
              order before the reservation expires.
            </p>
          </Form>
        </article>
      )}
    </section>
  );
}
