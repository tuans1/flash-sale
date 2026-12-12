# Email Processing & Delivery Backend

A personal backend learning project focused on asynchronous email processing,
background workers, retries, idempotency, and failure testing.

## Current Status

The backend is a configuration scaffold. Application source, database schema,
tests, environment files, and package scripts have not yet been created.

Planned behavior is documented in:

- [Project overview](docs/project-overview.md)
- [Architecture](docs/architecture.md)
- [Workflows](docs/workflows.md)
- [Testing](docs/testing.md)
- [Implementation roadmap](docs/implementation-roadmap.md)
- [Change history](docs/change-history.md)

## Selected Stack

- TypeScript and Node.js
- NestJS 12
- PostgreSQL and Prisma
- Redis and BullMQ
- SMTP with local Mailpit
- Zod
- Vitest and Supertest
- pnpm

Redis, BullMQ, and Mailpit are architectural choices for upcoming phases; they
are not configured yet.

## Prerequisites

Use the Node.js version selected for the repository when implementation begins.
Local database, Redis, and Mailpit containers will also be required after Phase
1 introduces Docker configuration.

Do not assume that an external email account or real provider credentials are
required.

## Installation and Running

No verified application install, run, or test workflow exists yet. The current
`package.json` contains no scripts and there is no `src/` directory.

Phase 1 of the [implementation roadmap](docs/implementation-roadmap.md) will add
and document:

1. Dependency installation.
2. Environment configuration.
3. Local infrastructure startup.
4. Database migration.
5. API startup.
6. Build and test commands.

Commands will only be added here after they have been configured and run
successfully.

## Repository Scope

The `frontend-react/` project at the repository root belongs to the previous
flash-sale backend. It is not a client for this planned email API.
