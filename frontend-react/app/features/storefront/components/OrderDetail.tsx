import { useQuery } from "@tanstack/react-query";
import { href, Link, useFetcher } from "react-router";
import { orderOptions } from "~/features/storefront/api/storefront.queries";
import { QueryFeedback } from "~/features/storefront/components/StorefrontFeedback";
import { useNow } from "~/features/storefront/hooks/useNow";
import {
  formatAmount,
  formatDate,
  remainingTime,
} from "~/features/storefront/utils/storefront";

export function OrderDetail({
  userId,
  id,
  initialNow,
}: {
  userId: string;
  id: string;
  initialNow: number;
}) {
  const query = useQuery(orderOptions(userId, id));
  const fetcher = useFetcher<{ error: string | null }>();
  const now = useNow(initialNow);
  const order = query.data;
  const busy = fetcher.state !== "idle";
  const expired = order
    ? now >= Date.parse(order.reservation.expiresAt)
    : false;
  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <Link to={href("/orders")} className="text-blue-600 underline">
        Back to my orders
      </Link>
      {query.isError && (
        <QueryFeedback error={query.error} retry={() => void query.refetch()} />
      )}
      {query.isPending && <p role="status">Loading order...</p>}
      {order && (
        <article className="space-y-6 rounded-xl border border-gray-200 p-6 dark:border-gray-800">
          <div className="flex flex-wrap justify-between gap-3">
            <h1 className="break-all text-xl font-bold">Order {order.id}</h1>
            <p role="status" className="font-semibold text-blue-600">
              {order.status}
            </p>
          </div>
          <p className="text-sm text-gray-500">
            Created {formatDate(order.createdAt)}
          </p>
          <ul className="divide-y divide-gray-200 dark:divide-gray-800">
            {order.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-medium">{item.productNameSnapshot}</p>
                  <p className="text-sm text-gray-500">
                    {item.quantity} × {formatAmount(item.unitPriceSnapshot)}
                  </p>
                </div>
                <span>{formatAmount(item.subtotal)}</span>
              </li>
            ))}
          </ul>
          <p className="text-2xl font-bold">
            Total {formatAmount(order.totalAmount)}
          </p>
          <p className="text-sm">
            Inventory reservation: {order.reservation.status}
          </p>
          {order.status === "PENDING" && (
            <div className="space-y-4 rounded-lg bg-gray-50 p-4 dark:bg-gray-900">
              {expired ? (
                <p role="status">
                  Reservation time has elapsed. Waiting for the backend to
                  update the order and release inventory...
                </p>
              ) : (
                <p>
                  Time to confirm:{" "}
                  <strong aria-label="Time remaining">
                    {remainingTime(order.reservation.expiresAt, now)}
                  </strong>
                </p>
              )}
              <p className="text-sm text-gray-500">
                Expires {formatDate(order.reservation.expiresAt)}. Status
                refreshes every 5 seconds. Payment confirmation is simulated.
              </p>
              <fetcher.Form method="post" className="flex flex-wrap gap-3">
                <button
                  name="intent"
                  value="confirm"
                  type="submit"
                  disabled={
                    busy ||
                    expired ||
                    query.isError ||
                    order.reservation.status !== "ACTIVE"
                  }
                  className="rounded-md bg-blue-600 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy && fetcher.formData?.get("intent") === "confirm"
                    ? "Confirming..."
                    : "Confirm demo payment"}
                </button>
                <button
                  name="intent"
                  value="cancel"
                  type="submit"
                  disabled={busy || query.isError}
                  className="rounded-md border border-gray-300 px-4 py-2 font-medium disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy && fetcher.formData?.get("intent") === "cancel"
                    ? "Cancelling..."
                    : "Cancel order"}
                </button>
              </fetcher.Form>
            </div>
          )}
          {fetcher.data?.error && (
            <p role="alert" className="text-red-600">
              {fetcher.data.error}
            </p>
          )}
          {order.status === "CONFIRMED" && (
            <p role="status">
              Demo payment confirmed. Your purchase is complete.
            </p>
          )}
          {order.status === "CANCELLED" && (
            <p role="status">
              Order cancelled. Reserved inventory has been returned.
            </p>
          )}
          {order.status === "EXPIRED" && (
            <p role="status">
              Order expired. Reserved inventory has been returned.
            </p>
          )}
          <Link
            className="inline-block text-blue-600 underline"
            to={href("/flash-sales/:id", { id: order.flashSaleId })}
          >
            View campaign and inventory
          </Link>
        </article>
      )}
    </section>
  );
}
