# Flash Sale — Frontend

React frontend for the Flash Sale project. It consumes the NestJS API in [`../backend`](../backend).

- React 19 + TypeScript (strict)
- React Router v8 in **framework mode** with server-side rendering
- Vite 8, Tailwind CSS 4
- Axios, TanStack Query, Zod
- Vitest + React Testing Library, ESLint, Prettier

Architecture and coding rules for contributors and AI agents live in [`../.github/instructions/frontend/`](../.github/instructions/frontend/).

## Getting started

Requirements: Node.js 24 (matches the Dockerfile) and npm.

```bash
npm install
cp .env.example .env   # then adjust values
npm run dev
```

The dev server runs at `http://localhost:5173`. Start the backend separately (it listens on port `3000` by default).

## Environment variables

| Variable         | Required | Description                                                                                                |
| ---------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`   | Yes      | Base URL of the backend API, e.g. `http://localhost:3000`. Must be `http(s)`.                              |
| `SESSION_SECRET` | Yes      | Server-only secret (at least 32 characters) that signs the session cookie, e.g. `openssl rand -base64 32`. |

- Public variables are validated with Zod in [`app/shared/config/env.ts`](app/shared/config/env.ts). An invalid or missing value throws a descriptive error when the HTTP client is first loaded.
- Server-only variables are validated in [`app/shared/config/env.server.ts`](app/shared/config/env.server.ts) when the server starts. `npm run dev` loads them from `.env`; `npm run start` does not, so set them in the process environment.
- `VITE_*` variables are inlined into the client bundle at **build time** and are public. Never put secrets in them.
- Tests use a fixed value from [`vitest.config.ts`](vitest.config.ts), so they do not need a `.env` file.

## Scripts

| Script                 | Description                        |
| ---------------------- | ---------------------------------- |
| `npm run dev`          | Start the dev server with HMR      |
| `npm run build`        | Production build into `build/`     |
| `npm run start`        | Serve the production build         |
| `npm run typecheck`    | Generate route types and run `tsc` |
| `npm run lint`         | Run ESLint                         |
| `npm run format`       | Format files with Prettier         |
| `npm run format:check` | Check formatting without writing   |
| `npm test`             | Run unit and component tests once  |
| `npm run test:watch`   | Run tests in watch mode            |

## Architecture

```text
app/
├── root.tsx                  # document shell, QueryProvider, root ErrorBoundary
├── routes.ts                 # route configuration
├── routes/                   # route modules (pages): loader/action/meta + compose feature UI
│   ├── home.tsx
│   ├── flash-sale.tsx       # campaign details + purchase action
│   ├── orders.tsx, order.tsx
│   ├── storefront-resource.ts # authenticated same-origin polling
│   ├── login.tsx, register.tsx
│   └── logout.tsx            # POST-only action
├── layouts/MainLayout.tsx    # base layout route with the session-aware header
├── providers/QueryProvider.tsx
├── features/
│   ├── storefront/          # campaigns, purchasing, order lifecycle
│   │   ├── api/             # backend services, browser proxy, query keys/options
│   │   ├── components/      # sale/order screens and feedback
│   │   ├── schemas/         # quantity, IDs and action validation
│   │   └── storefront.server.ts # SSR loading, authenticated proxy and actions
│   └── auth/
│       ├── api/auth.api.ts           # POST /auth/register, POST /auth/login
│       ├── components/AuthForm.tsx   # shared login/register form
│       ├── schemas/auth.schema.ts    # Zod schemas mirroring the backend DTOs
│       ├── types/auth.types.ts
│       ├── credentials.server.ts     # login/register action logic
│       └── session.server.ts         # HTTP-only cookie session
└── shared/
    ├── config/env.ts         # validated public environment variables
    ├── config/env.server.ts  # validated server-only environment variables
    └── lib/
        ├── api-error.ts      # ApiError + toApiError normalization
        ├── http-client.ts    # single Axios instance
        └── query-client.ts   # QueryClient factory and defaults
```

Key decisions:

- **Feature-based structure.** Business code goes in `app/features/<feature>/` (api, components, hooks, schemas, types). Only generic, reusable code goes in `app/shared/`. Folders are created when first needed.
- **Hybrid data strategy.** Route `loader`/`action` for route-level and SSR data; TanStack Query for client-side interactive data (polling, live stock, caching). Both call feature API services, which use the shared `httpClient`. Components never call Axios directly.
- **Errors.** `httpClient` rejects with an `ApiError` whose `kind` is one of `validation`, `unauthorized`, `forbidden`, `not-found`, `conflict`, `server`, `network`, `timeout`, `cancelled`, or `unknown`. Messages from NestJS error bodies are used for 4xx responses; 5xx responses get a generic message. The raw body is kept in `details`.
- **TanStack Query defaults.** `staleTime` is 60 seconds (avoids refetching right after SSR hydration). Queries retry at most twice and only for `network`, `timeout`, and `server` errors. Mutations are not retried.
- **SSR safety.** `QueryProvider` creates its `QueryClient` once per app instance with `useState`, so cached data is never shared between server requests.
- The import alias `~/*` maps to `app/*`.

## Backend integration

The backend authenticates with `Authorization: Bearer <accessToken>` (15-minute access tokens, no refresh token) and has no global route prefix.

### Authentication

Implemented against `backend/src/auth` (Phase 1):

| Page        | Backend call          | Behavior                                                                                      |
| ----------- | --------------------- | --------------------------------------------------------------------------------------------- |
| `/register` | `POST /auth/register` | Password at least 8 characters and at most 72 bytes. 409 shows "Email is already registered". |
| `/login`    | `POST /auth/login`    | 401 shows the backend's generic "Invalid email or password".                                  |
| `/logout`   | none                  | POST-only action that clears the session cookie.                                              |

- Forms post to route actions, which validate with the Zod schemas, call the backend from the frontend server, and map backend 400 messages (`"field: message"`) back onto fields. Email is trimmed and lowercased like the backend does.
- On success the access token and user are stored in a signed, HTTP-only `__session` cookie (`SameSite=Lax`, `Secure` in production) whose `maxAge` equals the token's `expiresIn`. The token is never sent to browser JavaScript; the header only receives the user's email.
- Login and registration return users to their original local page via `redirectTo` (external URLs are rejected). Without a destination they redirect to `/`.
- Limitations from the backend: there is no refresh token, so the user must log in again after 15 minutes; there is no logout/revocation endpoint, so logging out only removes the cookie and the token stays valid until it expires; there is no `/auth/me`, so the header shows the user stored at login.

### Campaigns and orders

All campaign and order APIs require a bearer token, including read requests.
Unauthenticated page visits redirect to login; each loader and action checks its
own session. A backend 401 clears the expired session. Polling receives JSON 401
and offers a login link rather than following an HTML redirect.

| Page               | Backend calls                                                            | Behavior                                                                                      |
| ------------------ | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `/`                | `GET /flash-sales?page=...`                                              | Paginated campaigns, price, stock and effective availability; refreshes every 15 seconds      |
| `/flash-sales/:id` | `GET /flash-sales/:id`, `POST /flash-sales/:id/purchase`                 | Stock refreshes every 5 seconds; quantity is bounded by visible stock and the per-user limit  |
| `/orders`          | `GET /orders?page=...`                                                   | Own order history; refreshes every 10 seconds while a displayed order is pending              |
| `/orders/:id`      | `GET /orders/:id`, `POST /orders/:id/confirm`, `POST /orders/:id/cancel` | Pending orders refresh every 5 seconds; confirm simulated payment or cancel and release stock |

- Route loaders populate a request-scoped TanStack Query cache and dehydrate it
  for SSR. Browser queries use the authenticated, read-only `/api/storefront`
  resource route, which calls the same backend service. The browser never
  receives the bearer token and no backend CORS change is needed.
- Query keys include the session user ID. Authenticated page and resource
  responses use `Cache-Control: no-store`; backend campaign caching can still
  briefly delay visible stock. Purchases always rely on backend eligibility,
  cumulative limits and inventory checks.
- A purchase intent gets a UUID `Idempotency-Key`. Failed action responses keep
  the submitted key and quantity. After an uncertain timeout/network/server
  failure, the form locks the quantity and allows a same-key retry even if the
  campaign is now sold out or ended. Buttons are disabled throughout submission.
  Reloading or leaving the campaign starts a new intent: check order history
  before buying again if the previous result was uncertain.
- The order countdown disables confirmation at `expiresAt`; it does **not**
  invent an `EXPIRED` state or assume stock has been released. The UI continues
  polling until the backend worker settles the order. The worker's default
  interval is 5 seconds and failed settlements may take longer.
- Prices are displayed as decimal amounts without inventing a currency: the
  current backend contract does not include a currency code. Times use UTC
  consistently on the server and browser.
- There is no real payment, cart checkout or administration UI in this flow.

### Manual browser demo

Start PostgreSQL, Redis and the backend using the backend README, then run
`npm run dev` here. On a seeded development database:

1. Register or log in, open **Active sale**, and buy one unit.
2. Verify `PENDING`, the reservation countdown and the order in **My orders**.
3. Cancel the order, then open its campaign to see returned inventory (allow for
   the brief backend read-cache delay).
4. Buy again and choose **Confirm demo payment**; verify `CONFIRMED`.
5. To check natural expiry, leave a fresh order pending for 15 minutes. Its UI
   should show elapsed time first, then `EXPIRED` after the worker releases stock.
6. Check **Empty inventory sale**, scheduled, ended, cancelled and inactive
   product campaigns: purchases must be disabled. Cumulative limit and
   concurrent inventory conflicts are displayed from the backend.

No new backend migration or frontend dependency is required.

## Testing

Tests sit next to the code they cover (`*.test.ts`, `*.test.tsx`) and run in jsdom with React Testing Library and `@testing-library/jest-dom` matchers ([`vitest.setup.ts`](vitest.setup.ts)). Vitest uses its own [`vitest.config.ts`](vitest.config.ts) because the React Router Vite plugin is not meant to run under Vitest.

## Deployment

```bash
npm run build
npm run start
```

Deploy `package.json`, `package-lock.json`, and the `build/` directory (`build/client` for static assets, `build/server` for the server).

### Docker

```bash
docker build -t flash-sale-frontend .
docker run -p 3000:3000 flash-sale-frontend
```

`VITE_API_URL` is read at build time. Make sure a `.env` file with the production value exists in the build context, or provide the variable to the `npm run build` step. `SESSION_SECRET` is read at runtime: pass it to the container (`docker run -e SESSION_SECRET=...`).
