import { Form, href, Link, Outlet, useNavigation } from "react-router";

import { getSessionUser } from "~/features/auth/session.server";

import type { Route } from "./+types/MainLayout";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getSessionUser(request);
  // Only what the header needs: the session also holds the access token.
  return { user: user ? { email: user.email } : null };
}

export default function MainLayout({ loaderData }: Route.ComponentProps) {
  const { user } = loaderData;
  const navigation = useNavigation();
  const isLoggingOut =
    navigation.state !== "idle" && navigation.formAction === href("/logout");

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-gray-200 dark:border-gray-800">
        <nav className="container mx-auto flex items-center justify-between gap-4 px-4 py-3">
          <Link to={href("/")} className="text-lg font-semibold">
            Flash Sale
          </Link>

          {user ? (
            <div className="flex items-center gap-4 text-sm">
              <Link
                to={href("/orders")}
                className="text-blue-600 hover:underline"
              >
                My orders
              </Link>
              <span className="hidden text-gray-600 sm:inline dark:text-gray-400">
                {user.email}
              </span>
              <Form method="post" action={href("/logout")}>
                <button
                  type="submit"
                  disabled={isLoggingOut}
                  className="font-medium text-blue-600 hover:underline disabled:opacity-60"
                >
                  {isLoggingOut ? "Logging out…" : "Log out"}
                </button>
              </Form>
            </div>
          ) : (
            <div className="flex items-center gap-4 text-sm font-medium">
              <Link to={href("/login")} className="hover:underline">
                Log in
              </Link>
              <Link
                to={href("/register")}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-white hover:bg-blue-700"
              >
                Create account
              </Link>
            </div>
          )}
        </nav>
      </header>

      <main className="container mx-auto flex-1 px-4 py-8">
        {navigation.state === "loading" && (
          <p role="status" className="mb-4 text-sm text-gray-500">
            Loading...
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}
