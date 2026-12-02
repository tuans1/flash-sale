import { href, Link, redirect } from "react-router";

import { AuthForm } from "~/features/auth/components/AuthForm";
import { submitCredentials } from "~/features/auth/credentials.server";
import {
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
} from "~/features/auth/schemas/auth.schema";
import { getRedirectTo, getSessionUser } from "~/features/auth/session.server";

import type { Route } from "./+types/register";

export const meta: Route.MetaFunction = () => [
  { title: "Create account · Flash Sale" },
];

export async function loader({ request }: Route.LoaderArgs) {
  const redirectTo = getRedirectTo(request);
  if (await getSessionUser(request)) throw redirect(redirectTo);
  return { redirectTo };
}

export function action({ request }: Route.ActionArgs) {
  return submitCredentials(request, "register", getRedirectTo(request));
}

export default function Register({
  actionData,
  loaderData,
}: Route.ComponentProps) {
  return (
    <AuthForm
      title="Create account"
      submitLabel="Create account"
      pendingLabel="Creating account…"
      passwordAutoComplete="new-password"
      passwordHint={`At least ${MIN_PASSWORD_LENGTH} characters, at most ${MAX_PASSWORD_BYTES} bytes.`}
      minPasswordLength={MIN_PASSWORD_LENGTH}
      actionData={actionData}
      footer={
        <>
          Already registered?{" "}
          <Link
            to={`${href("/login")}?${new URLSearchParams({ redirectTo: loaderData.redirectTo })}`}
            className="text-blue-600 underline"
          >
            Log in
          </Link>
        </>
      }
    />
  );
}
