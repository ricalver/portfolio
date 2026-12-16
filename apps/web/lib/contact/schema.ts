/**
 * Validation rules for the contact form, shared by the browser and the server action.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

/** Field limits, shared by the form, the server action and the tests. */
export const contactLimits = { name: 100, email: 254, message: 5000, messageMin: 10 } as const;

// Injection guards. These are validation only: output encoding and header handling on the server
// (M1b) are the real defence, and the security suite (M3) checks those.

/** Letters and marks from any script, plus space, straight and curly (U+2019) apostrophes, period and hyphen. */
const namePattern = /^[\p{L}\p{M}](?:[\p{L}\p{M} '\u2019.-]*[\p{L}\p{M}.])?$/u;

/** C0 control characters and DEL, except tab, line feed and carriage return. */
const controlChars = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** Bidirectional overrides and isolates, which can make text read differently from what it is. */
const bidiControls = /[\u202A-\u202E\u2066-\u2069]/;

/** Anything shaped like an HTML tag or comment: `<b>`, `</p>`, `<img src=x>`, `<!-- -->`. */
const htmlTag = /<\s*\/?\s*[a-z!][^>]*>/i;

/**
 * The contact form's rules. The form runs them for instant feedback and the server action runs
 * them again as the source of truth, so the two can never disagree.
 */
export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .normalize('NFC')
    .min(1, 'Enter your name.')
    .max(contactLimits.name, `Keep your name under ${contactLimits.name} characters.`)
    .regex(namePattern, 'Use letters, spaces, hyphens, apostrophes and periods only.'),
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email address so I can reply.')
    .max(contactLimits.email, 'That email address is too long.')
    .pipe(z.email('Enter an email address like name@example.com.')),
  message: z
    .string()
    .trim()
    .normalize('NFC')
    .min(contactLimits.messageMin, `Write at least ${contactLimits.messageMin} characters.`)
    .max(contactLimits.message, 'Keep your message under 5,000 characters.')
    .refine((value) => !controlChars.test(value), 'Remove hidden control characters.')
    .refine((value) => !bidiControls.test(value), 'Remove hidden text direction characters.')
    .refine(
      (value) => !htmlTag.test(value),
      'Remove HTML tags such as <b> or <a>; send plain text.',
    ),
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
