---
name: 'Frontend security and environment'
description: 'Security rules, authentication/token handling, secrets, and environment configuration for frontend-react. Use when working on auth, sessions, user data, environment variables, or configuration.'
applyTo: 'frontend-react/app/**/config/**, frontend-react/app/**/*.server.ts, frontend-react/app/**/.server/**, frontend-react/app/features/auth/**, frontend-react/.env*, frontend-react/vite.config.ts'
---

# Security and Environment Configuration

## Security

Frontend security never replaces backend security. Always consider authentication, authorization, permissions, input validation, XSS, exposure of sensitive data, token handling, secure API communication, file upload validation, and logging.

Never:

- Hardcode secrets in frontend code.
- Assume frontend route guards protect backend resources.
- Trust frontend validation alone.
- Store sensitive credentials unnecessarily, or log tokens or confidential user data.
- Expose sensitive backend responses in the UI.
- Use `dangerouslySetInnerHTML` without sanitization and a justified requirement.

Authentication must follow the backend's existing mechanism. Inspect `backend/` before choosing a token or session strategy; do not invent one. With SSR, prefer HTTP-only cookies that loaders/actions can forward over tokens in `localStorage`.

## Environment variables

- Centralize configuration in `app/shared/config/env.ts` and validate required variables at startup, for example with a Zod schema. Do not read environment variables ad hoc across the codebase.
- `VITE_*` variables (`import.meta.env.VITE_API_URL`) are bundled into client code and are **public**. Never put secrets in them.
- Server-only values (secrets, internal URLs) are read from `process.env` only in `*.server.ts` modules or `.server/` folders, so they are never bundled for the browser.
- If the API base URL differs between the server (SSR loaders) and the browser, expose them as separate, clearly named values in `env.ts`.
- Document required variables in a committed `.env.example`; never commit real `.env` files.
