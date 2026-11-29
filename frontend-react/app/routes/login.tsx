import { href, Link, redirect } from "react-router";

import { AuthForm } from "~/features/auth/components/AuthForm";
import { submitCredentials } from "~/features/auth/credentials.server";
import { getSessionUser } from "~/features/auth/session.server";

import type { Route } from "./+types/login";

export const meta: Route.MetaFunction = () => [
  { title: "Log in · Flash Sale" },
];

export async function loader({ request }: Route.LoaderArgs) {
  if (await getSessionUser(request)) throw redirect(href("/"));
  return null;
}

export function action({ request }: Route.ActionArgs) {
  return submitCredentials(request, "login", href("/"));
}

export default function Login({ actionData }: Route.ComponentProps) {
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
          <Link to={href("/register")} className="text-blue-600 underline">
            Create one
          </Link>
        </>
      }
    />
  );
}
