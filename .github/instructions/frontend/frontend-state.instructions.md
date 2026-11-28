---
name: 'Frontend state and hooks'
description: 'Choosing state ownership, Zustand stores, and custom hooks in frontend-react. Use when adding state, stores, or custom hooks.'
applyTo: 'frontend-react/app/**/stores/**, frontend-react/app/**/*.store.ts, frontend-react/app/**/hooks/**, frontend-react/app/**/use*.ts, frontend-react/app/**/use*.tsx'
---

# State Management and Custom Hooks

Choose the tool by who owns the state. Do not use one tool for everything.

| State | Tool | Examples |
| --- | --- | --- |
| Route-level server data | Route `loader` | Product detail page, server-rendered lists |
| Interactive server data | TanStack Query | Live stock, polling, infinite lists, cached data across components |
| Shared client-owned state | Zustand | Global modal, sidebar, theme, complex client selections, client-owned cart, multi-step client workflows |
| Local UI state | `useState` / `useReducer` | Dropdown open, selected tab, temporary UI state |
| Shareable / bookmarkable state | URL params / search params | Search, filters, sorting, pagination, meaningful tabs |
| Form state | React Hook Form | Input values, validation, dirty/touched/submitting |

- Do not store server-owned data in Zustand.
- Do not duplicate form state in Zustand unless the form genuinely spans components or must persist across a workflow.
- Do not duplicate the same state across Zustand, React state, URL, and loader/query data.

## Zustand

Use Zustand only when shared client state is necessary. Keep each store focused.

```ts
interface UIState {
  isSidebarOpen: boolean;
  toggleSidebar: () => void;
}
```

- Read state through selectors to avoid unnecessary rerenders: `const isSidebarOpen = useUIStore((state) => state.isSidebarOpen);`
- Update state through store actions. Keep complex transitions inside actions or dedicated hooks, not in components.
- Avoid a single global store, a store per component, and excessive splitting of simple state.
- **SSR**: a module-level store is shared across server requests. Do not put per-user or per-request data in a module-level store. If such state must be initialized from server data, create the store per request (store factory + React context provider). Read persisted or browser-only state after hydration to avoid mismatches.

## Custom hooks

Create hooks for feature behavior, combining several queries, reusable stateful logic, reused UI behavior, complex interactions, or wrapping external integrations.

Examples: `useProducts`, `useProduct`, `useCreateProduct`, `useProductFilters`, `useDebounce`, `useDisclosure`, `usePagination`, `useAuth`, `useCountdown`.

- Do not create a hook that only wraps a single `useState` or a trivial expression unless it clearly improves readability or reuse.
- Avoid hooks that hide too much behavior or have unclear dependencies.
- Give hooks clear names, explicit return types or values, and predictable behavior.
- Place feature hooks in `app/features/<feature>/hooks/` and generic hooks in `app/shared/hooks/`.
