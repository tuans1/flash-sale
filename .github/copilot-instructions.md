# flash_sale monorepo

This repository contains independent projects. Identify which project a task touches before planning or editing, and apply only that project's rules.

| Folder            | Stack                                                                            | Rules                                                    |
| ----------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `backend/`        | NestJS requirement and docs, and the purpose of the repository to follow.        | [backend/AGENTS.md](../backend/docs) and its skills      |
| `frontend-react/` | React 19, React Router v8 framework mode (SSR), TypeScript, Vite, Tailwind CSS 4 | [.github/instructions/frontend/](instructions/frontend/) |

## Frontend tasks

For any task that reads, plans, creates, or modifies code under `frontend-react/`:

1. Read [frontend-react.instructions.md](instructions/frontend/frontend-react.instructions.md) first. It contains the core architecture, data strategy, and workflow.
2. Read the topic files relevant to the task before writing code. They load automatically when matching files are edited, but new files may not match yet:
   - [frontend-components](instructions/frontend/frontend-components.instructions.md) — components, UI states, composition, performance
   - [frontend-routing](instructions/frontend/frontend-routing.instructions.md) — routes, layouts, loaders/actions, guards
   - [frontend-api-query](instructions/frontend/frontend-api-query.instructions.md) — HTTP client, API services, TanStack Query, error handling
   - [frontend-state](instructions/frontend/frontend-state.instructions.md) — state selection, Zustand, custom hooks
   - [frontend-forms](instructions/frontend/frontend-forms.instructions.md) — React Hook Form, Zod
   - [frontend-typescript](instructions/frontend/frontend-typescript.instructions.md) — types, naming, code quality
   - [frontend-testing](instructions/frontend/frontend-testing.instructions.md) — Vitest, React Testing Library, MSW
   - [frontend-security-env](instructions/frontend/frontend-security-env.instructions.md) — auth, secrets, environment variables
3. For React Router APIs, use the skill at [frontend-react/.agents/skills/react-router](../frontend-react/.agents/skills/react-router/SKILL.md) and the docs in `frontend-react/node_modules/react-router/docs/`.

## Cross-project rules

- When the frontend consumes an API, inspect the backend controllers and DTOs instead of guessing request and response shapes.
- Do not change one project's configuration or dependencies while working on the other unless the task requires it.
- Run commands from the project's own folder, using that project's package manager and scripts.
