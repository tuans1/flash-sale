---
name: 'Frontend testing'
description: 'Unit, hook, and component testing with Vitest, React Testing Library, and MSW in frontend-react. Use when adding or updating frontend tests.'
applyTo: 'frontend-react/**/*.test.ts, frontend-react/**/*.test.tsx, frontend-react/**/test/**, frontend-react/**/mocks/**, frontend-react/vitest.config.ts'
---

# Unit and Component Testing

Use Vitest, React Testing Library, and MSW when API mocking is useful. Reuse the existing test setup and utilities. If no test runner is configured yet, set it up only when the task requires tests, and report that you did so.

Do not write E2E tests unless explicitly requested.

Add or update tests when functionality is complex, business-critical, or has meaningful behavior to verify.

## What to test

- **Utilities**: transformations, calculations, formatting, validation helpers, business rules (for example, price and discount calculations, countdown math).
- **Hooks**: state transitions, derived values, query and mutation behavior, error handling.
- **Components**: user-observable behavior such as rendering, interactions, form validation, button behavior, and loading, error, empty, and conditional states.
- **Route modules**: test `loader`/`action` functions as plain functions with a constructed `Request`, and render route UI with `createRoutesStub` from `react-router` when needed.

## Principles

- Prefer behavior-oriented tests; do not test implementation details.
- Query elements by role, label, or text as a user would.
- Do not test trivial components or write tests just to increase coverage.
- Cover important edge cases and error scenarios.
- Mock external dependencies at the network boundary (MSW) rather than mocking internal modules; avoid excessive mocking.
- Create a fresh `QueryClient` per test with `retry: false`.
- Place tests next to the code they cover (`ProductForm.test.tsx` beside `ProductForm.tsx`) unless the project uses another convention.
