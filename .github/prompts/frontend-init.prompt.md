---
name: 'frontend-init'
description: 'Initialize or extend the foundational architecture of frontend-react without building demo features.'
agent: 'agent'
argument-hint: 'Optional: which infrastructure to set up (for example "query client and http client")'
---

# Initialize the frontend-react architecture

Follow [frontend-react.instructions.md](../instructions/frontend/frontend-react.instructions.md) and the relevant topic files in [instructions/frontend](../instructions/frontend/). Use the [react-router skill](../../frontend-react/.agents/skills/react-router/SKILL.md) for routing APIs.

Scope from the user (optional): ${input:scope:all foundational infrastructure}

## Steps

1. Inspect `frontend-react/`: `package.json`, the lockfile, `tsconfig.json`, `vite.config.ts`, `react-router.config.ts`, `app/`, and installed dependencies.
2. Report what is already configured and what is missing compared with the target architecture.
3. Propose a concise, incremental setup plan and wait for confirmation if it adds dependencies or changes existing configuration.
4. Implement only the infrastructure that is needed, for example:
   - Folder skeleton under `app/` (`features/`, `shared/`, `providers/`, `layouts/`), created only with real files.
   - `shared/config/env.ts` with validated environment variables and `.env.example`.
   - `shared/lib/http-client.ts` (Axios) with error normalization.
   - `shared/lib/query-client.ts` and an SSR-safe `QueryProvider` wired into `root.tsx`.
   - Zustand, React Hook Form, Zod, and `@hookform/resolvers` when required.
   - Base layout route and root `ErrorBoundary` / shared error UI.
   - Vitest + React Testing Library setup with `test` script.
   - ESLint and Prettier with `lint` / `format` scripts.
5. Replace template demo content (`app/welcome/`) only if requested or required by the setup, and do not build example business features.
6. Run `typecheck`, `build`, lint, and tests that exist, then report results, assumptions, and remaining work. Never claim a command passed unless it was run.

Do not overwrite existing configuration without understanding its purpose.
