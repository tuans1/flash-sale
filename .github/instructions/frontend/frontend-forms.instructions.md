---
name: 'Frontend forms'
description: 'Forms with React Hook Form and Zod validation in frontend-react, including submission through route actions, fetchers, or mutations. Use when building or changing forms or validation schemas.'
applyTo: 'frontend-react/app/**/schemas/**, frontend-react/app/**/*.schema.ts, frontend-react/app/**/*Form.tsx'
---

# Forms and Validation

Use React Hook Form, Zod, and `@hookform/resolvers/zod`.

## Responsibilities

Forms handle input state, validation, error messages, dirty/touched/submitting state, reset behavior, field-level behavior, and submission.

## Schemas

Define schemas inside the feature in `app/features/<feature>/schemas/<name>.schema.ts`, and infer types from them:

```ts
export const productSchema = z.object({
  name: z.string().min(1),
  price: z.number().positive(),
});

export type ProductFormValues = z.infer<typeof productSchema>;
```

Share a schema between create and update only when their requirements are genuinely compatible.

## Choosing the submission path

| Situation | Approach |
| --- | --- |
| Simple form whose result should revalidate route data or redirect | `<Form method="post">` + route `action`; validate with the same Zod schema in the action and return `data({ errors }, { status: 400 })` |
| Rich client form (dynamic fields, instant field-level validation) | React Hook Form + `zodResolver`; submit via `useFetcher().submit` / `useSubmit` to an action, or via a TanStack Query mutation |
| Form that updates search/filter URL state | `<Form method="get">` |

When a form posts to an action, validate again on the server with the same schema. Client validation is for UX only.

## Form design

- Keep form state inside React Hook Form; do not duplicate it in Zustand or local state.
- Use reusable form field components when they exist.
- Keep validation messages clear and map server-side field errors back onto fields (`setError`).
- Disable submit while submitting and prevent duplicate submissions. This is critical for flash-sale purchase actions.
- Handle API errors and preserve user input after a failed submission.
- Reset the form correctly after a successful submission.
- Frontend validation never replaces backend validation; the backend is authoritative.
