import { useQuery } from "@tanstack/react-query";
import { href, Link } from "react-router";
import { salesOptions } from "~/features/storefront/api/storefront.queries";
import { Pagination } from "~/features/storefront/components/Pagination";
import { QueryFeedback } from "~/features/storefront/components/StorefrontFeedback";
import { useNow } from "~/features/storefront/hooks/useNow";
import {
  formatAmount,
  formatDate,
  saleAvailability,
} from "~/features/storefront/utils/storefront";

export function SaleList({
  userId,
  page,
  initialNow,
}: {
  userId: string;
  page: number;
  initialNow: number;
}) {
  const query = useQuery(salesOptions(userId, page));
  const now = useNow(initialNow);
  return (
    <section>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-medium uppercase tracking-widest text-blue-600">
            Limited-time offers
          </p>
          <h1 className="text-3xl font-bold">Flash sales</h1>
          <p className="mt-2 text-gray-500">
            Choose a campaign and reserve your items for 15 minutes.
          </p>
        </div>
        <Link to={href("/orders")} className="text-blue-600 underline">
          My orders
        </Link>
      </div>
      {query.isError && (
        <QueryFeedback error={query.error} retry={() => void query.refetch()} />
      )}
      {query.isPending && <p role="status">Loading flash sales...</p>}
      {query.data && (
        <>
          {query.data.items.length === 0 && (
            <p className="rounded-lg border border-dashed border-gray-300 p-8 text-center">
              No campaigns on this page.
            </p>
          )}
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {query.data.items.map((sale) => (
              <article
                key={sale.id}
                className="flex flex-col rounded-xl border border-gray-200 p-6 dark:border-gray-800"
              >
                <p className="mb-3 text-sm font-semibold text-blue-600">
                  {saleAvailability(sale, now)}
                </p>
                <h2 className="text-xl font-semibold">
                  <Link
                    className="hover:underline"
                    to={href("/flash-sales/:id", { id: sale.id })}
                  >
                    {sale.name}
                  </Link>
                </h2>
                <p className="mt-1 text-gray-500">{sale.product.name}</p>
                <p className="my-5 text-3xl font-bold">
                  {formatAmount(sale.salePrice)}
                </p>
                <p className="text-sm">
                  {sale.inventory?.availableQuantity ?? 0} available · Limit{" "}
                  {sale.maxQuantityPerUser} per person
                </p>
                <p className="mt-2 text-xs text-gray-500">
                  Ends {formatDate(sale.endAt)}
                </p>
                <Link
                  className="mt-6 self-start rounded-md bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
                  to={href("/flash-sales/:id", { id: sale.id })}
                >
                  View offer
                </Link>
              </article>
            ))}
          </div>
          <Pagination {...query.data} />
        </>
      )}
    </section>
  );
}
