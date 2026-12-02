import { createCookieSessionStorage, redirect } from "react-router";

import { serverEnv } from "~/shared/config/env.server";

import type { AuthResponse, AuthUser } from "~/features/auth/types/auth.types";

interface SessionData {
  /** Backend bearer token. Never send it to the browser in loader data. */
  accessToken: string;
  user: AuthUser;
}

const sessionStorage = createCookieSessionStorage<SessionData>({
  cookie: {
    name: "__session",
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: serverEnv.NODE_ENV === "production",
    secrets: [serverEnv.SESSION_SECRET],
  },
});

function getSession(request: Request) {
  return sessionStorage.getSession(request.headers.get("Cookie"));
}

export function getRedirectTo(request: Request) {
  const url = new URL(request.url);
  const rawTarget = url.searchParams.get("redirectTo") || "/";
  if (!URL.canParse(rawTarget, url.origin)) return "/";
  const target = new URL(rawTarget, url.origin);
  return target.origin === url.origin &&
    !/^\/(?:login|register|logout)\/*$/i.test(target.pathname) &&
    !target.pathname.startsWith("/api/")
    ? `${target.pathname}${target.search}${target.hash}`
    : "/";
}

export async function getSessionAuth(request: Request) {
  const session = await getSession(request);
  const accessToken = session.get("accessToken");
  const user = session.get("user");
  return accessToken && user ? { accessToken, user } : null;
}

export async function requireUserSession(request: Request, redirectTo: string) {
  const auth = await getSessionAuth(request);
  if (!auth) {
    throw redirect(`/login?${new URLSearchParams({ redirectTo })}`);
  }
  return auth;
}

export async function getSessionUser(
  request: Request,
): Promise<AuthUser | null> {
  const session = await getSession(request);
  return session.get("user") ?? null;
}

/** Stores the backend token and redirects. The cookie expires with the token. */
export async function createUserSession(
  request: Request,
  auth: AuthResponse,
  redirectTo: string,
) {
  const session = await getSession(request);
  session.set("accessToken", auth.accessToken);
  session.set("user", auth.user);

  return redirect(redirectTo, {
    headers: {
      "Set-Cookie": await sessionStorage.commitSession(session, {
        maxAge: auth.expiresIn,
      }),
    },
  });
}

/**
 * Clears the session cookie. The backend has no logout or revocation
 * endpoint, so the token itself stays valid until it expires.
 */
export async function destroyUserSession(request: Request, redirectTo: string) {
  const session = await getSession(request);

  return redirect(redirectTo, {
    headers: { "Set-Cookie": await sessionStorage.destroySession(session) },
  });
}
