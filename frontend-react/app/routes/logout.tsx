import { href, redirect } from "react-router";

import { destroyUserSession } from "~/features/auth/session.server";

import type { Route } from "./+types/logout";

// Visiting /logout directly does nothing.
export function loader() {
  return redirect(href("/"));
}

// POST only: logging out from a GET loader would allow CSRF.
export function action({ request }: Route.ActionArgs) {
  return destroyUserSession(request, href("/"));
}
