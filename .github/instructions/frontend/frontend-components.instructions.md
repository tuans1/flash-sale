---
name: 'Frontend components'
description: 'Component architecture, composition, UI states, design patterns, and React performance for frontend-react. Use when creating or changing React components or route UI.'
applyTo: 'frontend-react/app/**/*.tsx'
---

# Components, UI States, and Performance

## Component categories

### Route modules (pages)

Route modules in `app/routes/` act as pages. They:

- Read route params, search params, and `loaderData` / `actionData`.
- Compose feature components.
- Connect queries, mutations, and fetchers when appropriate.
- Coordinate page-level behavior and page-level loading, error, and empty states.

Keep them thin. Put business UI in feature components and business logic in hooks or utilities.

### Feature components

Business-specific UI such as `ProductTable`, `ProductFilters`, `ProductForm`, `OrderSummary`, `CustomerProfile`. Keep them inside their feature (`app/features/<feature>/components/`).

### Shared UI components

Generic, reusable UI such as `Button`, `Input`, `Modal`, `Select`, `Checkbox`, `Table`, `Pagination`, `Dropdown`, `Tooltip` in `app/shared/components/ui/`. They must not contain API calls or business logic.

## Design principles

- Keep each component focused on one responsibility.
- Prefer composition over components with many boolean props.
- Reuse existing components before creating new ones.
- Extract a component only when its logic or UI becomes hard to understand; do not extract trivial code.
- Do not wrap a component without a meaningful purpose.
- Avoid overly generic components that are hard to configure or maintain.
- Keep props explicit and strongly typed; avoid prop drilling through many layers.
- Avoid deeply nested JSX when it hurts readability.

Prefer composition:

```tsx
<Card>
  <CardHeader>
    <h2>Products</h2>
    <Button>Create Product</Button>
  </CardHeader>
  <CardContent>
    <ProductTable />
  </CardContent>
</Card>
```

Avoid configuration-heavy components such as `<GenericPage showHeader showToolbar showFilters showTable showPagination showActions />` unless the configuration is genuinely a maintainable reusable solution.

## UI states

Every data-driven page or component considers the relevant states: loading, success, empty, error, disabled, submitting, permission denied, not found, and partial data. Do not implement only the happy path.

- Route loader/action errors render through the route `ErrorBoundary`; pending navigation uses `useNavigation`; fetcher-pending uses `fetcher.state`.
- TanStack Query states use `isPending`, `isError`, and `isFetching`.
- Reuse shared state components (`LoadingState`, `ErrorState`, `EmptyState`, `PageLoading`, `NotFoundPage`) when they exist. Do not create an abstraction for a simple local state.

## Design patterns

Apply a pattern only when it solves a real problem.

- **Composition** — build flexible UI from small components instead of inheritance or boolean props.
- **Adapter** — map API DTOs into frontend models when shapes differ meaningfully.
- **Strategy** — interchangeable behaviors selected at runtime (export formats, payment behavior, sorting, processing).
- **Factory** — creation depends on configuration or type (dynamic forms, dynamic tables, widget rendering).
- **Facade** — a hook or service that simplifies interactions between several hooks, services, and state.
- **Observer** — React state, Zustand, and TanStack Query already provide it; do not build custom observer infrastructure.

Do not force patterns into simple components or CRUD operations.

## Performance and React practices

- Keep state as close as possible to where it is used; avoid unnecessary global state.
- Avoid unnecessary `useEffect`. Do not use it for derived values or to fetch route data (use a loader or TanStack Query).
- Do not duplicate derived state; compute it during render.
- Use stable keys; avoid index keys when items can be reordered or removed.
- Use `useMemo` / `useCallback` only for a meaningful benefit or required referential stability. Do not memoize everything, and do not use memoization to compensate for poor component structure.
- Use pagination or virtualization for large datasets.
- Route modules are code-split automatically; avoid `React.lazy` for tiny components.
- Guard browser-only APIs (`window`, `localStorage`, `document`) because components render on the server during SSR.
- Optimize only with evidence or a reasonable expected benefit.
