import { type ReactNode, useId } from "react";
import { Form, useNavigation } from "react-router";

import type { CredentialsActionData } from "~/features/auth/types/auth.types";

interface AuthFormProps {
  title: string;
  submitLabel: string;
  pendingLabel: string;
  passwordAutoComplete: "current-password" | "new-password";
  passwordHint?: string;
  minPasswordLength?: number;
  actionData?: CredentialsActionData;
  footer: ReactNode;
}

const inputClassName =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 aria-invalid:border-red-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100";

function FieldErrors({ id, errors }: { id: string; errors?: string[] }) {
  if (!errors?.length) return null;

  return (
    <ul id={id} className="mt-1 space-y-0.5 text-sm text-red-600">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}

export function AuthForm({
  title,
  submitLabel,
  pendingLabel,
  passwordAutoComplete,
  passwordHint,
  minPasswordLength,
  actionData,
  footer,
}: AuthFormProps) {
  const id = useId();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const { fieldErrors, formError } = actionData?.errors ?? { fieldErrors: {} };

  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;
  const emailErrorId = `${emailId}-error`;
  const passwordHelpId = `${passwordId}-help`;

  return (
    <section className="mx-auto w-full max-w-sm">
      <h1 className="mb-6 text-2xl font-semibold">{title}</h1>

      <Form method="post" className="space-y-4">
        {formError && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300"
          >
            {formError}
          </p>
        )}

        <div>
          <label htmlFor={emailId} className="mb-1 block text-sm font-medium">
            Email
          </label>
          <input
            id={emailId}
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={255}
            defaultValue={actionData?.email}
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={fieldErrors.email ? emailErrorId : undefined}
            className={inputClassName}
          />
          <FieldErrors id={emailErrorId} errors={fieldErrors.email} />
        </div>

        <div>
          <label
            htmlFor={passwordId}
            className="mb-1 block text-sm font-medium"
          >
            Password
          </label>
          <input
            id={passwordId}
            name="password"
            type="password"
            autoComplete={passwordAutoComplete}
            required
            minLength={minPasswordLength}
            aria-invalid={fieldErrors.password ? true : undefined}
            aria-describedby={
              fieldErrors.password || passwordHint ? passwordHelpId : undefined
            }
            className={inputClassName}
          />
          {fieldErrors.password ? (
            <FieldErrors id={passwordHelpId} errors={fieldErrors.password} />
          ) : (
            passwordHint && (
              <p
                id={passwordHelpId}
                className="mt-1 text-sm text-gray-500 dark:text-gray-400"
              >
                {passwordHint}
              </p>
            )
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-md bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? pendingLabel : submitLabel}
        </button>
      </Form>

      <div className="mt-6 text-sm text-gray-600 dark:text-gray-400">
        {footer}
      </div>
    </section>
  );
}
