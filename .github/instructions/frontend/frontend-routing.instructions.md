---
name: 'Frontend routing'
description: 'React Router v8 framework-mode routing, layouts, loaders/actions, route guards, and navigation for frontend-react. Use when adding or changing routes, layouts, loaders, actions, or redirects.'
applyTo: 'frontend-react/app/root.tsx, frontend-react/app/routes.ts, frontend-react/app/routes/**, frontend-react/app/layouts/**, frontend-react/react-router.config.ts'
---

# Routing (React Router framework mode)

This app uses **framework mode** with SSR. Do not use declarative or data-mode APIs (`<BrowserRouter>`, `<Routes>`, `createBrowserRouter`, `<RouterProvider>`).

Before changing routing APIs, read the [react-router skill](../../../frontend-react/.agents/skills/react-router/SKILL.md), its `references/framework-mode.md`, and the matching docs in `frontend-react/node_modules/react-router/docs/`. Behavior can be version-specific; the installed version is authoritative.

## Route configuration

- Declare routes centrally in `app/routes.ts` with `index`, `route`, `layout`, and `prefix` from `@react-router/dev/routes`.
- Route modules live in `app/routes/`; layout route modules live in `app/layouts/`.
- Use nested routes and layout routes (`MainLayout`, `AuthLayout`, `AdminLayout`) for shared UI. Do not duplicate layout markup across pages.
- `app/root.tsx` owns the document shell, global providers, global `links`/`meta`, and the root `ErrorBoundary`.
- Handle not-found routes with a catch-all route or by throwing a 404 response.

## Route modules

- Import types from `./+types/<route>` and use `Route.LoaderArgs`, `Route.ActionArgs`, `Route.ComponentProps`, and `Route.ErrorBoundaryProps`. Never edit generated `.react-router/types`.
- Keep route modules thin: parse params/search params, call feature API services, and compose feature components.
- Export `meta` for page metadata. `meta` receives `loaderData`.
- Export an `ErrorBoundary` where a route needs specific error UI.

## Data loading and mutations (hybrid strategy)

- Use `loader` for route-level data needed for first render, SSR, SEO, or derived from the URL. Parse search params in the loader so URLs stay shareable.
- Use `action` with `<Form method="post">` for mutations that should revalidate route data or redirect. Use `useFetcher` for mutations that keep the user on the page.
- Use `<Form method="get">` for search and filter forms that update the URL.
- Use TanStack Query, not loaders, for polling, live values, infinite lists, and client-side caches. See [frontend-api-query](frontend-api-query.instructions.md).
- Loaders and actions call feature API services; they never use the HTTP client inline.
- For missing records, throw `data("Not Found", { status: 404 })`. For action validation failures, return `data({ errors }, { status: 400 })`.
- Loaders run on the server during SSR. Keep server-only code in `*.server.ts` modules or `.server/` folders, and forward the incoming request's cookies or auth headers when the backend needs them.

## Route paths

- Prefer React Router's typed `href()` helper for building links when the installed version provides it.
- Otherwise use a centralized `ROUTES` constant in `app/shared/constants/`. Avoid scattering hardcoded route strings.

## Route guards

- Implement authentication and permission redirects in `loader` (via `redirect()`) or route `middleware`, applied at a layout route so all child routes are covered. Check the installed version and `react-router.config.ts` before using middleware.
- Avoid client-only `ProtectedRoute` wrapper components; they do not protect SSR responses.
- Frontend guards improve UX only. The backend must independently enforce authentication, authorization, and permissions.

## Code splitting

Route modules are code-split automatically. Do not add `React.lazy` for routes.
