/**
 * Validation rules for the contact form, shared by the browser and the server action.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/**
 * The contact form's rules. The form runs them for instant feedback and the server action runs
 * them again as the source of truth, so the two can never disagree.
 */
export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your name.')
    .max(100, 'Keep your name under 100 characters.'),
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email address so I can reply.')
    .max(254, 'That email address is too long.')
    .pipe(z.email('Enter an email address like name@example.com.')),
  message: z
    .string()
    .trim()
    .min(10, 'Write at least 10 characters.')
    .max(5000, 'Keep your message under 5,000 characters.'),
});

/** A contact message after validation: trimmed, NFC-normalised and safe to hand to delivery. */
export type ContactInput = z.infer<typeof contactSchema>;

/** The name of one form field: `name`, `email` or `message`. */
export type ContactField = keyof ContactInput;

/** The first error message for each invalid field. Fields that passed are absent. */
export type FieldErrors = Partial<Record<ContactField, string>>;

/** Field order on the page, used to move focus to the first error. */
export const contactFields: readonly ContactField[] = ['name', 'email', 'message'];

/** The outcome of {@link parseContact}: the clean message, or the errors to show. */
export type ParseResult = { ok: true; data: ContactInput } | { ok: false; errors: FieldErrors };

/**
 * Validates raw form input against {@link contactSchema}.
 *
 * @param input - Values as read from the form; anything that is not a string is rejected.
 * @returns `{ ok: true, data }` with the cleaned message, or `{ ok: false, errors }` with one
 *   message per invalid field.
 */
export function parseContact(input: Record<ContactField, unknown>): ParseResult {
  const result = contactSchema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };

  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && isContactField(field) && !errors[field]) {
      errors[field] = issue.message;
    }
  }
  return { ok: false, errors };
}

/**
 * Reads the three contact fields from submitted form data.
 *
 * @param formData - The submitted form.
 * @returns Each field's raw value, or an empty string where the field is missing.
 */
export function readContactForm(formData: FormData): Record<ContactField, unknown> {
  return {
    name: formData.get('name') ?? '',
    email: formData.get('email') ?? '',
    message: formData.get('message') ?? '',
  };
}

function isContactField(value: string): value is ContactField {
  return (contactFields as readonly string[]).includes(value);
}
