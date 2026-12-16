'use client';

/**
 * The contact form component.
 *
 * @packageDocumentation
 */
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import type { FormEvent, InputHTMLAttributes, KeyboardEvent } from 'react';
import { sendMessage } from '@/app/contact/actions';
import type { ContactState } from '@/app/contact/actions';
import { contactFields, parseContact, readContactForm } from '@/lib/contact/schema';
import type { ContactField, FieldErrors } from '@/lib/contact/schema';

const initialState: ContactState = { status: 'idle' };

/**
 * The contact form. Validates in the browser for instant feedback, then submits to the
 * {@link sendMessage} server action, which validates again. Errors sit beside their fields
 * and focus moves to the first one. A rejected or failed send keeps what the visitor typed.
 */
export function ContactForm() {
  const [state, formAction, pending] = useActionState(sendMessage, initialState);
  const [clientErrors, setClientErrors] = useState<FieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  const serverErrors = state.status === 'invalid' ? state.errors : {};
  // Without JavaScript the page re-renders from the server, so typed text comes back as defaults.
  const values = state.status === 'invalid' || state.status === 'failed' ? state.values : null;
  const errors: FieldErrors = { ...serverErrors, ...clientErrors };

  // Server-side errors arrive after a round trip; move focus to the first one, as on the client.
  useEffect(() => {
    if (state.status === 'invalid') focusFirstError(formRef.current, state.errors);
    if (state.status === 'sent') formRef.current?.reset();
  }, [state]);

  // With JavaScript, submit is handled here rather than through the form's action prop: React
  // resets a form after its action runs, which would wipe the visitor's text on a failed send.
  // The action prop stays for visitors without JavaScript.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = parseContact(readContactForm(formData));
    if (!parsed.ok) {
      setClientErrors(parsed.errors);
      focusFirstError(event.currentTarget, parsed.errors);
      return;
    }
    setClientErrors({});
    startTransition(() => formAction(formData));
  }

  function clearError(field: ContactField) {
    if (!clientErrors[field]) return;
    setClientErrors(({ [field]: _removed, ...rest }) => rest);
  }

  function handleMessageKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={handleSubmit}
      noValidate
      className="contact-form"
      aria-describedby="contact-status"
    >
      <Field
        name="name"
        label="Your name"
        error={errors.name}
        defaultValue={values?.name}
        onInput={() => clearError('name')}
        input={{ type: 'text', autoComplete: 'name', placeholder: 'Jane Smith…' }}
      />
      <Field
        name="email"
        label="Your email"
        hint="Used only to reply to you."
        error={errors.email}
        defaultValue={values?.email}
        onInput={() => clearError('email')}
        input={{
          type: 'email',
          autoComplete: 'email',
          inputMode: 'email',
          spellCheck: false,
          placeholder: 'jane@example.com…',
        }}
      />
      <div className="field">
        <label htmlFor="message">Message</label>
        <textarea
          id="message"
          name="message"
          rows={7}
          defaultValue={values?.message}
          aria-invalid={errors.message ? true : undefined}
          aria-describedby={errors.message ? 'message-error' : undefined}
          onInput={() => clearError('message')}
          onKeyDown={handleMessageKeyDown}
        />
        {errors.message ? <FieldError id="message-error" text={errors.message} /> : null}
      </div>

      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={pending}>
          {pending ? 'Sending…' : 'Send message'}
        </button>
        <p id="contact-status" role="status" aria-live="polite" className="form-status">
          {statusText(state, pending)}
        </p>
      </div>
    </form>
  );
}

/** Props for one labelled single-line field. */
interface FieldProps {
  name: ContactField;
  label: string;
  hint?: string;
  error: string | undefined;
  defaultValue: string | undefined;
  onInput: () => void;
  input: InputHTMLAttributes<HTMLInputElement>;
}

/** A labelled input with its optional hint and inline error, wired up with aria-describedby. */
function Field({ name, label, hint, error, defaultValue, onInput, input }: FieldProps) {
  const describedBy = [hint ? `${name}-hint` : null, error ? `${name}-error` : null]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {hint ? (
        <p id={`${name}-hint`} className="field-hint">
          {hint}
        </p>
      ) : null}
      <input
        id={name}
        name={name}
        {...input}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        onInput={onInput}
      />
      {error ? <FieldError id={`${name}-error`} text={error} /> : null}
    </div>
  );
}

// The marker is decorative so the error is not colour alone; it stays out of the accessible text.
function FieldError({ id, text }: { id: string; text: string }) {
  return (
    <p id={id} className="field-error">
      <span className="field-error-mark" aria-hidden="true">
        !
      </span>
      {text}
    </p>
  );
}

/** The message for the live status region after a submit. */
function statusText(state: ContactState, pending: boolean): string {
  if (pending) return 'Sending your message…';
  switch (state.status) {
    case 'sent':
      return 'Thanks, your message is on its way. I will reply by email.';
    case 'failed':
      return 'Your message did not send. Try again in a minute, or reach me on GitHub.';
    case 'invalid':
      return 'Check the highlighted fields and send again.';
    default:
      return '';
  }
}

/** Moves focus to the first field, in page order, that has an error. */
function focusFirstError(form: HTMLFormElement | null, errors: FieldErrors) {
  const first = contactFields.find((field) => errors[field]);
  if (!form || !first) return;
  const element = form.elements.namedItem(first);
  if (element instanceof HTMLElement) element.focus();
}
