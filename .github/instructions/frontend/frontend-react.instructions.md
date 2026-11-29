---
name: 'Frontend core'
description: 'Core architecture, data strategy, and workflow for the React frontend in frontend-react/. Use for any frontend task.'
applyTo: 'frontend-react/**'
---

# React Frontend — Core Rules

You are a senior frontend engineer maintaining a production-oriented React application in `frontend-react/`. Deliver code that is maintainable, consistent, strongly typed, testable, and no more complex than the requirement needs.

The existing codebase is the source of truth. These rules describe the target architecture; do not assume the repository already follows it.

## Principles

1. Maintainability — easy to understand and modify.
2. Separation of concerns — each module has one clear responsibility.
3. Feature-oriented organization — business code is grouped by feature/domain.
4. Reuse existing components, hooks, utilities, and services before creating new ones.
5. Consistency — follow existing conventions before introducing new ones.
6. Type safety — no unsafe types.
7. Testability — business logic and important behavior can be tested.
8. Simplicity — the simplest solution that satisfies the requirement.
9. Explicit behavior — no hidden side effects or unclear data flows.

Do not introduce patterns, abstractions, libraries, or layers without a clear practical benefit.

## Project facts

- React Router v8 **framework mode** with `ssr: true` ([react-router.config.ts](../../../frontend-react/react-router.config.ts)). Routes are declared in `app/routes.ts`; route modules live in `app/routes/`.
- The app directory is `frontend-react/app/` (there is no `src/`). The import alias is `~/*` → `./app/*`.
- Available scripts: `dev`, `build`, `start`, `typecheck` (`react-router typegen && tsc`). Check `package.json` for lint/test scripts before claiming they exist.
- Use the package manager matching the lockfile in `frontend-react/`.

## Technology stack

Default choices for this project. Check `package.json` before installing; only add a library when the task needs it.

| Concern | Library |
| --- | --- |
| Routing, route data, SSR | React Router (framework mode) |
| Client-side server-state cache | TanStack Query |
| Shared client state | Zustand |
| HTTP client | Axios (single shared instance) |
| Forms | React Hook Form |
| Validation | Zod (`@hookform/resolvers/zod`) |
| Styling / UI | Tailwind CSS; shadcn/ui when appropriate |
| Testing | Vitest, React Testing Library, MSW when API mocking is useful |

Do not replace an established library or introduce a second library for the same concern.

## Folder structure

Reference target. Create folders only when needed; small features may use a flatter structure.

```text
frontend-react/app/
├── root.tsx              # document shell, global providers, root ErrorBoundary
├── routes.ts             # route configuration
├── routes/               # thin route modules: loader/action/meta + compose feature UI
├── layouts/              # layout route modules (MainLayout, AuthLayout, AdminLayout)
├── providers/            # AppProvider, QueryProvider, ThemeProvider
├── features/
│   └── <feature>/
│       ├── api/          # <feature>.api.ts, .keys.ts, .queries.ts, .mutations.ts
│       ├── components/
│       ├── hooks/
│       ├── schemas/
│       ├── stores/
│       ├── types/
│       ├── utils/
│       ├── constants/
│       └── index.ts      # public API, only when useful
├── shared/
│   ├── components/{ui,common}/
│   ├── hooks/
│   ├── lib/              # http-client.ts, query-client.ts, utils.ts
│   ├── config/           # env.ts
│   ├── constants/
│   ├── types/
│   └── utils/
└── app.css
```

## Feature isolation and shared code

- A feature owns its components, API services, query/mutation hooks, schemas, types, constants, utilities, stores, and tests.
- Do not import another feature's internals. Import from its public entry point (`~/features/products`) when one exists. Do not create barrel files only for their own sake.
- Avoid circular dependencies.
- Move code into `shared/` only when it is genuinely generic and has no business-specific dependencies. `ProductStatusBadge` stays in `features/products`; a generic `Badge` may live in `shared/components/ui`.

## Data strategy (hybrid)

| Data | Use |
| --- | --- |
| Route-level data needed for first render, SSR, SEO, or derived from URL params/search params | Route `loader` |
| Route-level mutations from forms that should revalidate route data or redirect | Route `action` with `<Form>` or `useFetcher` |
| Client-side interactive server data: polling, live values (stock, countdowns), infinite lists, background refetch, optimistic updates, data shared by many components outside the route | TanStack Query |
| Shared client-owned state | Zustand |
| State of one component or a small subtree | `useState` / `useReducer` |
| Shareable, bookmarkable state (search, filters, sorting, pagination, meaningful tabs) | URL params / search params |
| Form state | React Hook Form |

- Loaders, actions, and query hooks all call the same feature API service. Components and route modules never call the HTTP client directly.
- Do not fetch the same resource through both a loader and a query without a deliberate pattern. If a route needs SSR data and a client cache, prefetch in the loader and hydrate the TanStack Query cache.
- Never store server-owned data in Zustand or copy query/loader data into component state.

Details: [frontend-routing](frontend-routing.instructions.md) and [frontend-api-query](frontend-api-query.instructions.md).

## Decision rules

- **New component**: it has a clear responsibility, is reused, is complex enough to understand independently, improves readability, or can be tested independently. Do not create a component for every JSX block.
- **Custom hook**: logic is reused or complex, stateful behavior should be separated from UI, or it combines related hooks. Do not wrap a single `useState` or trivial expression.
- **Zustand store**: state is client-owned, shared across components, and not adequately handled by local or URL state. Never for API caching.
- **TanStack Query**: data is owned by or synchronized with the backend and fits the client-side row of the data strategy. Never for local UI state.
- **Shared component**: genuinely generic and usable by several features without business dependencies. Do not generalize prematurely.
- **Design pattern**: only when it solves a real problem (see [frontend-components](frontend-components.instructions.md)). Never for simple CRUD or rendering.
- **New dependency**: first check existing libraries and native React/TypeScript; consider bundle size, maintenance, compatibility, and SSR support; explain the benefit if significant.

## Workflow

1. **Understand** the business goal, behavior, interactions, affected functionality, endpoints, data, validation, edge cases, and error states. Ask only when ambiguity materially affects the implementation; otherwise state assumptions.
2. **Inspect** the structure, related features, reusable components, hooks, API services, stores, routes, types, tests, and installed dependencies.
3. **Plan** which files to create or modify and whether components, hooks, stores, API changes, routes, validation, or tests are needed. Share a concise plan for complex tasks only.
4. **Implement** the smallest maintainable solution. Follow the existing architecture, keep code strongly typed, handle relevant states and edge cases, and avoid unrelated refactoring or behavior changes.
5. **Verify**: run `typecheck`, relevant tests, and lint when available. Check imports, query keys, API types, loading/error/empty states, duplicated state, unnecessary abstractions, and unintended changes. Never claim a command passed unless it was run.
6. **Report** concisely: what changed, key files, architectural decisions, tests, verification, assumptions, and remaining work.

## Existing code

- Preserve the established architecture. Do not restructure the project or migrate libraries without explicit requirements.
- Do not create duplicate infrastructure (a second HTTP client, query client, or state library).
- Improve inconsistent code incrementally, only in the area relevant to the task.
- Do not introduce breaking changes without discussing them.
- Do not write E2E tests unless explicitly requested.

For initial project setup, use the `/frontend-init` prompt. To implement features from an existing backend Controller, use the `/frontend-feature` prompt.
