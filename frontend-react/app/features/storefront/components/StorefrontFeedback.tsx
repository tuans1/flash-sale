import { href, isRouteErrorResponse, Link, useRouteError } from "react-router";
import { toApiError } from "~/shared/lib/api-error";

export function QueryFeedback({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const apiError = toApiError(error);
  return (
    <div
      role="alert"
      className="my-4 rounded-lg border border-red-300 bg-red-50 p-4 text-red-800 dark:bg-red-950 dark:text-red-200"
    >
      <p>
        {apiError.status === 429
          ? "Too many requests. Please wait before retrying."
          : apiError.message}
      </p>
      {apiError.kind === "unauthorized" ? (
        <Link className="mt-2 inline-block underline" to={href("/login")}>
          Log in again
        </Link>
      ) : (
        <button type="button" className="mt-2 underline" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function StorefrontError() {
  const error = useRouteError();
  let message = "Unable to load the storefront. Please try again.";
  if (isRouteErrorResponse(error)) {
    const body: unknown = error.data;
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      message = body.error;
    }
  }
  return (
    <section className="mx-auto max-w-xl space-y-4 py-12">
      <h1 className="text-2xl font-semibold">Unable to open this page</h1>
      <p role="alert">{message}</p>
      <div className="flex gap-4 text-blue-600">
        <button
          type="button"
          className="underline"
          onClick={() => window.location.reload()}
        >
          Try again
        </button>
        <Link className="underline" to={href("/")}>
          Back to flash sales
        </Link>
      </div>
    </section>
  );
}
