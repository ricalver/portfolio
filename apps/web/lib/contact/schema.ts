import { z } from 'zod';

// One schema, used by the form for instant feedback and by the server action as the source of truth.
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

export type ContactInput = z.infer<typeof contactSchema>;
export type ContactField = keyof ContactInput;
export type FieldErrors = Partial<Record<ContactField, string>>;

/** Field order on the page, used to move focus to the first error. */
export const contactFields: readonly ContactField[] = ['name', 'email', 'message'];

export type ParseResult = { ok: true; data: ContactInput } | { ok: false; errors: FieldErrors };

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
