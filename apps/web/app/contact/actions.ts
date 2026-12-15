'use server';

import { delivery } from '@/lib/contact/deliver';
import { parseContact, readContactForm } from '@/lib/contact/schema';
import type { ContactField, FieldErrors } from '@/lib/contact/schema';

/** What the visitor typed, echoed back so a failed or rejected send never loses their text. */
export type ContactValues = Record<ContactField, string>;

export type ContactState =
  | { status: 'idle' }
  | { status: 'invalid'; errors: FieldErrors; values: ContactValues }
  | { status: 'sent' }
  | { status: 'failed'; values: ContactValues };

export async function sendMessage(_prev: ContactState, formData: FormData): Promise<ContactState> {
  const input = readContactForm(formData);
  const values: ContactValues = {
    name: asText(input.name),
    email: asText(input.email),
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

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
