import { href, Link, redirect } from "react-router";

import { AuthForm } from "~/features/auth/components/AuthForm";
import { submitCredentials } from "~/features/auth/credentials.server";
import { getRedirectTo, getSessionUser } from "~/features/auth/session.server";

import type { Route } from "./+types/login";

export const meta: Route.MetaFunction = () => [
  { title: "Log in · Flash Sale" },
];

export async function loader({ request }: Route.LoaderArgs) {
  const redirectTo = getRedirectTo(request);
  if (await getSessionUser(request)) throw redirect(redirectTo);
  return { redirectTo };
}

export function action({ request }: Route.ActionArgs) {
  return submitCredentials(request, "login", getRedirectTo(request));
}

export default function Login({
  actionData,
  loaderData,
}: Route.ComponentProps) {
  return (
    <AuthForm
      title="Log in"
      submitLabel="Log in"
      pendingLabel="Logging in…"
      passwordAutoComplete="current-password"
      actionData={actionData}
      footer={
        <>
          No account yet?{" "}
          <Link
            to={`${href("/register")}?${new URLSearchParams({ redirectTo: loaderData.redirectTo })}`}
            className="text-blue-600 underline"
          >
            Create one
          </Link>
        </>
      }
    />
  );
}
