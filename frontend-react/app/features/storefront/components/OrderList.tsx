import { useQuery } from "@tanstack/react-query";
import { href, Link } from "react-router";
import { ordersOptions } from "~/features/storefront/api/storefront.queries";
import { Pagination } from "~/features/storefront/components/Pagination";
import { QueryFeedback } from "~/features/storefront/components/StorefrontFeedback";
import {
  formatAmount,
  formatDate,
} from "~/features/storefront/utils/storefront";

export function OrderList({ userId, page }: { userId: string; page: number }) {
  const query = useQuery(ordersOptions(userId, page));
  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-bold">My orders</h1>
      <p className="text-gray-500">
        Only your orders are shown. Open a pending order to confirm or cancel
        it.
      </p>
      {query.isError && (
        <QueryFeedback error={query.error} retry={() => void query.refetch()} />
      )}
      {query.isPending && <p role="status">Loading orders...</p>}
      {query.data && (
        <>
          {query.data.items.length === 0 && (
            <p>
              No orders on this page.{" "}
              <Link className="text-blue-600 underline" to={href("/")}>
                Browse flash sales
              </Link>
            </p>
          )}
          <ul className="space-y-4">
            {query.data.items.map((order) => (
              <li
                key={order.id}
                className="rounded-xl border border-gray-200 p-5 dark:border-gray-800"
              >
                <div className="flex flex-wrap justify-between gap-3">
                  <Link
                    className="break-all font-semibold text-blue-600 hover:underline"
                    to={href("/orders/:id", { id: order.id })}
                  >
                    Order {order.id}
                  </Link>
                  <span className="rounded bg-gray-100 px-2 py-1 text-xs font-bold dark:bg-gray-800">
                    {order.status}
                  </span>
                </div>
                <p className="mt-3">
                  {order.items
                    .map(
                      (item) =>
                        `${item.productNameSnapshot} × ${item.quantity}`,
                    )
                    .join(", ")}
                </p>
                <p className="mt-2 font-semibold">
                  Total {formatAmount(order.totalAmount)}
                </p>
                <p className="mt-1 text-sm text-gray-500">
                  Created {formatDate(order.createdAt)}
                </p>
              </li>
            ))}
          </ul>
          <Pagination {...query.data} />
        </>
      )}
    </section>
  );
}
