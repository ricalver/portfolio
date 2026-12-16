'use server';

/**
 * The contact form's server action.
 *
 * @packageDocumentation
 */
import { delivery } from '@/lib/contact/deliver';
import { parseContact, readContactForm } from '@/lib/contact/schema';
import type { ContactField, FieldErrors } from '@/lib/contact/schema';

/** What the visitor typed, echoed back so a failed or rejected send never loses their text. */
export type ContactValues = Record<ContactField, string>;

/**
 * What the contact form shows after a submit: nothing yet, field errors, sent, or a
 * delivery failure.
 */
export type ContactState =
  | { status: 'idle' }
  | { status: 'invalid'; errors: FieldErrors; values: ContactValues }
  | { status: 'sent' }
  | { status: 'failed'; values: ContactValues };

/**
 * Server action behind the contact form. Validates again on the server, whatever the browser
 * said, then hands the message to delivery.
 *
 * @param _prev - The previous state; unused, required by `useActionState`.
 * @param formData - The submitted form.
 * @returns The new state for the form to render.
 */
export async function sendMessage(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const input = readContactForm(formData);
  const values: ContactValues = {
    name: asText(input.name),
    email: asText(input.email),
    jobUrl: asText(input.jobUrl),
    message: asText(input.message),
  };
  const parsed = parseContact(input);
  if (!parsed.ok) return { status: 'invalid', errors: parsed.errors, values };

  try {
    await delivery.send(parsed.data);
    return { status: 'sent' };
  } catch (error) {
    console.error('Contact delivery failed', error);
    return { status: 'failed', values };
  }
}

/** Returns the value when it is a string, else an empty string. */
function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
