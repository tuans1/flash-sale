---
name: 'Frontend API and TanStack Query'
description: 'HTTP client, feature API services, DTO mapping, TanStack Query keys/queries/mutations, and error handling for frontend-react. Use when integrating backend APIs or working with server data.'
applyTo: 'frontend-react/app/**/api/**, frontend-react/app/**/*.api.ts, frontend-react/app/**/*.keys.ts, frontend-react/app/**/*.queries.ts, frontend-react/app/**/*.mutations.ts, frontend-react/app/shared/lib/**, frontend-react/app/providers/**'
---

# API Layer, TanStack Query, and Error Handling

## Responsibility flow

```text
Route module / Component
        ↓
loader / action      or      feature query/mutation hook (TanStack Query)
        ↓                                   ↓
              Feature API service (features/<feature>/api/<feature>.api.ts)
                              ↓
                 Shared HTTP client (shared/lib/http-client.ts)
                              ↓
                           Backend
```

Components never call the HTTP client directly.

## HTTP client

Centralize Axios configuration in `app/shared/lib/http-client.ts`: base URL, timeout, default headers, request/response interceptors, auth handling, error normalization, and development logging when useful.

```ts
import axios from "axios";
import { env } from "~/shared/config/env";

export const httpClient = axios.create({
  baseURL: env.API_URL,
  timeout: 15_000,
});
```

- Use one shared instance. Do not duplicate configuration across features or create additional instances without a clear reason.
- The client runs on the server during SSR. Use an absolute base URL, and do not rely on browser-only state (`window`, `localStorage`) in shared request logic.
- When a loader or action calls the backend for the current user, forward the incoming request's cookies or authorization header explicitly. Never share per-user headers through module-level mutable state.

## Feature API services

Place services in `app/features/<feature>/api/<feature>.api.ts`. They own endpoints, HTTP methods, params, payloads, response extraction, and data transformation when appropriate. They must not handle UI rendering, modals, toasts, form state, component lifecycle, or navigation.

```ts
export const productsApi = {
  getProducts: async (params?: ProductQueryParams): Promise<ProductListResponse> => {
    const { data } = await httpClient.get<ProductListResponse>("/products", { params });
    return data;
  },
  getProductById: async (id: string): Promise<Product> => {
    const { data } = await httpClient.get<Product>(`/products/${id}`);
    return data;
  },
  createProduct: async (payload: CreateProductRequest): Promise<Product> => {
    const { data } = await httpClient.post<Product>("/products", payload);
    return data;
  },
  deleteProduct: async (id: string): Promise<void> => {
    await httpClient.delete(`/products/${id}`);
  },
};
```

## API types and DTO mapping

- Define explicit request/response types (`ProductDto`, `Product`, `CreateProductRequest`, `UpdateProductRequest`, `ProductQueryParams`).
- Derive them from the backend contract (`backend/` controllers and DTOs). Do not assume shapes.
- Never use `any` for responses. Use `unknown` and narrow or validate untrusted data.
- Add DTO → model mappers only for practical value: different naming, date conversion, complex or inconsistent structures, or deliberate decoupling. Skip them for simple APIs.

## TanStack Query

Use it for client-side interactive server data (see the data strategy in [frontend-react](frontend-react.instructions.md)): polling, live values such as flash-sale stock and countdowns, infinite lists, background refetch, optimistic updates, and data shared outside a single route.

### Query client and SSR

- Define defaults in `app/shared/lib/query-client.ts` through a `createQueryClient()` factory.
- In the provider, create the client once per app instance with `useState(() => createQueryClient())`. Never use a module-level singleton, because it leaks data between SSR requests.
- When a route needs both SSR data and a client cache, prefetch in the loader with a request-scoped client, dehydrate it, and wrap the route UI in `HydrationBoundary`. Otherwise choose either the loader or the query, not both.

### Query keys

Use hierarchical key factories in `<feature>.keys.ts`:

```ts
export const productKeys = {
  all: ["products"] as const,
  lists: () => [...productKeys.all, "list"] as const,
  list: (filters: ProductFilters) => [...productKeys.lists(), filters] as const,
  details: () => [...productKeys.all, "detail"] as const,
  detail: (id: string) => [...productKeys.details(), id] as const,
};
```

Keys must uniquely identify the data and its parameters. Use the same key for the same resource everywhere.

### Query hooks

```ts
export function useProducts(filters: ProductFilters) {
  return useQuery({
    queryKey: productKeys.list(filters),
    queryFn: () => productsApi.getProducts(filters),
  });
}
```

### Mutation hooks

Use `useMutation` for create, update, delete, and other backend changes when a route `action` is not the better fit. Invalidate or update the cache afterwards:

```ts
export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: productsApi.createProduct,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productKeys.lists() }),
  });
}
```

If data is also loaded by a route loader, call `useRevalidator().revalidate()` or submit via an action so the loader refreshes.

### Query behavior

- Tune `staleTime`, `gcTime`, `retry`, `enabled`, `select`, `refetchInterval`, and `refetchOnWindowFocus` only for a reason. Keep defaults in the query client.
- Avoid unnecessary requests and never copy query data into component state.
- Use optimistic updates only for a meaningful UX gain, with rollback handled.

## Error handling

Distinguish validation, authentication, authorization, not-found, conflict, server, network, timeout, and unknown errors.

- **Centralized**: the HTTP client normalizes errors into one typed application error shape and handles shared auth behavior and logging. Do not put feature-specific behavior in interceptors.
- **Route level**: loaders/actions throw responses (`data(..., { status })`) for route `ErrorBoundary`s, or return validation errors as `actionData`.
- **Feature level**: components and hooks handle business-specific behavior such as showing field errors, notifications, preserving form input after failure, handling conflicts (for example, sold-out stock), redirecting, and offering retry.
- Never swallow errors silently. Do not expose raw backend error details to users. Use the project's error presentation system when one exists.
