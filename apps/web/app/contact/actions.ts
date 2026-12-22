'use server';

/**
 * The contact form's no-JavaScript fallback.
 *
 * @packageDocumentation
 */
import { headers } from 'next/headers';
import { readContactForm } from '@/lib/contact/schema';
import type { ContactField, FieldErrors } from '@/lib/contact/schema';
import { submitContact } from '@/lib/contact/submit';
import { visitorOf } from '@/lib/http';

/** What the visitor typed, echoed back so a failed or rejected send never loses their text. */
export type ContactValues = Record<ContactField, string>;

/**
 * What the contact form shows after a submit: nothing yet, field errors, sent, past
 * the visitor's limit, or a delivery failure.
 */
export type ContactState =
  | { status: 'idle' }
  | { status: 'invalid'; errors: FieldErrors; values: ContactValues }
  | { status: 'sent' }
  | { status: 'limited'; values: ContactValues }
  | { status: 'failed'; values: ContactValues };

/**
 * Server action used only when the browser runs no JavaScript: the form posts here and the
 * page re-renders with the result. With JavaScript the form posts JSON to `/api/contact`
 * instead. Both go through {@link submitContact}, so the rules and delivery are the same.
 *
 * @param _prev - The previous state; unused, required by `useActionState`.
 * @param formData - The submitted form.
 * @returns The new state for the form to render.
 */
export async function sendMessage(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const input = readContactForm(formData);
  const values = Object.fromEntries(
    Object.entries(input).map(([field, value]) => [field, typeof value === 'string' ? value : '']),
  ) as ContactValues;
  const result = await submitContact(input, visitorOf({ headers: await headers() }));
  if (result.status === 'invalid') return { ...result, values };
  if (result.status === 'limited') return { status: 'limited', values };
  if (result.status === 'failed') return { ...result, values };
  return result;
}
