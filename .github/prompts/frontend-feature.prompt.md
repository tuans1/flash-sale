---
name: 'frontend-feature'
description: 'Implement a frontend-react feature from an existing backend Controller, treating the backend source as the API contract.'
agent: 'agent'
argument-hint: 'Backend Controller or endpoints to implement (for example "backend/src/auth/controllers/auth.controller.ts")'
---

# Backend-driven frontend feature

Follow [frontend-react.instructions.md](../instructions/frontend/frontend-react.instructions.md) and the relevant topic files in [instructions/frontend](../instructions/frontend/). Use the [react-router skill](../../frontend-react/.agents/skills/react-router/SKILL.md) for routing APIs.

Backend scope: ${input:controller:Controller or endpoints to implement}

The backend in `backend/` is the source of truth for API contracts and business behavior. Do not invent contracts or assume behavior the backend source does not support. If the backend source for the selected scope is not in the workspace, ask for the Controller, DTOs, Service, or API documentation instead of guessing.

## Step 1 — Backend analysis

1. Inspect the existing frontend architecture, instructions, skills, and conventions.
2. Read the selected Controller, then trace each relevant endpoint into its Service, DTOs, validation schemas, Prisma model, and business logic.
3. Check `backend/docs/`, `backend/src/main.ts` (prefix, CORS), `backend/src/app.module.ts` (global guards, pipes), and `backend/test/*.e2e-spec.ts` for exact response and error bodies.
4. Determine for each endpoint: HTTP method and path, path/query params, request body and required/optional fields, response shape, authentication, status codes, error bodies, and business rules.
5. Identify dependencies on other Controllers or backend features.

## Step 2 — Frontend plan

Summarize the endpoints and propose the scope before coding. For each endpoint decide whether it needs a route, UI components, an API service function, a TanStack Query hook, request/response types, a Zod schema, form handling, and which states (loading, success, empty, API error, validation, pending, mutation success/failure, business edge cases) apply. Choose loader/action vs TanStack Query using the hybrid data strategy. Report unclear or inconsistent contracts and ask instead of guessing. Wait for approval.

## Step 3 — Implementation

- Implement only the confirmed scope. Organize by frontend feature/domain, not by Controller name alone.
- Keep API calls in `app/features/<feature>/api/`, using the shared `httpClient`. Route modules and components never call the HTTP client directly.
- Match methods, paths, params, payloads, and response types exactly. Respect DTO validation; mirror it in Zod only where it improves feedback. The backend stays authoritative.
- Handle expected backend errors through `ApiError` (`kind`, `status`, `getValidationErrors`). Never expose raw backend details.
- Follow the backend authentication mechanism; never expose tokens to browser JavaScript unnecessarily.
- No mock data in the real implementation, no new dependencies or UI libraries without justification, no unrelated pages, and no premature abstraction.
- Keep styling consistent with the existing Tailwind UI.

## Step 4 — Review

Check for incorrect API contracts, missing edge cases, unnecessary abstraction, duplicate logic, unnecessary dependencies, incorrect state handling, security concerns, and type-safety gaps.

## Step 5 — Validation

Add focused tests for important behavior (services, hooks, components, form validation, error handling) unless the user says otherwise. Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` in `frontend-react/`, and fix issues you introduced. Never claim a check passed without running it.

## Final report

Report the backend Controller and endpoints covered, frontend pages/components, API services and hooks, business behaviors implemented, tests and validation results, remaining limitations or backend dependencies, and unclear requirements needing clarification. Do not implement another Controller or unrelated feature without explicit approval.
