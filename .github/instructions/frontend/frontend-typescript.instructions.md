---
name: 'Frontend TypeScript and conventions'
description: 'TypeScript rules, naming conventions, and code quality for frontend-react. Use when writing any TypeScript in the frontend.'
applyTo: 'frontend-react/**/*.ts, frontend-react/**/*.tsx'
---

# TypeScript, Naming, and Code Quality

## TypeScript

- Avoid `any`. Use `unknown` for unknown data and narrow it safely.
- Avoid unnecessary type assertions and non-null assertions unless the condition is guaranteed.
- Define types for API requests and responses that reflect the real backend contract.
- Use discriminated unions for complex states; avoid broad types that allow invalid states.
- Use generics only when they improve reusable type safety; avoid complex type-level programming.
- Infer types from Zod schemas where appropriate; do not duplicate types.
- Use React Router generated types from `./+types/<route>` in route modules.
- The project uses `verbatimModuleSyntax`: use `import type` for type-only imports.
- Import app modules through the `~/` alias instead of long relative paths.

## File naming

| Pattern | Use |
| --- | --- |
| `PascalCase.tsx` | React components |
| `camelCase.ts` | utilities and non-component modules |
| `useSomething.ts` | custom hooks |
| `*.api.ts` | API service |
| `*.keys.ts` | query keys |
| `*.queries.ts` | TanStack Query hooks |
| `*.mutations.ts` | mutation hooks |
| `*.store.ts` | Zustand stores |
| `*.schema.ts` | Zod schemas |
| `*.types.ts` | type definitions |
| `*.constants.ts` | constants |
| `*.server.ts` | server-only modules |
| `*.test.ts` / `*.test.tsx` | unit / component tests |

Route modules in `app/routes/` follow the existing route file convention (currently kebab-case, for example `home.tsx`). Follow existing conventions when they differ from this table.

## Identifier naming

- Use meaningful names: `products`, `handleCreateProduct`, `filteredOrders`; not `d`, `fn`, `temp`.
- Booleans: `isLoading`, `isOpen`, `hasPermission`, `canEdit`, `shouldRefetch`.
- Event handlers: `handle<Event>` inside components and `on<Event>` for props.

## Code quality

- Keep functions focused and files reasonably small.
- Prefer early returns over deeply nested conditionals.
- Avoid duplicated logic, magic numbers, and unexplained strings; centralize values that need it as constants.
- Keep side effects explicit.
- Keep API calls out of presentational components and business logic out of generic shared UI.
- Do not modify unrelated files.
- Follow the repository's ESLint, Prettier, and TypeScript configuration. Do not bypass lint or type errors without a valid, documented reason.
