import { Link } from "react-router";

export function Pagination({
  page,
  pageSize,
  total,
}: {
  page: number;
  pageSize: number;
  total: number;
}) {
  return (
    <nav
      aria-label="Pagination"
      className="mt-6 flex items-center justify-between gap-4 text-sm"
    >
      {page > 1 ? (
        <Link className="text-blue-600 underline" to={`?page=${page - 1}`}>
          Previous page
        </Link>
      ) : (
        <span />
      )}
      <span>
        Page {page} of {Math.max(1, Math.ceil(total / pageSize))} · {total}{" "}
        results
      </span>
      {page * pageSize < total ? (
        <Link className="text-blue-600 underline" to={`?page=${page + 1}`}>
          Next page
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
