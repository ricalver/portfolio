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
import { contactFields, liveFieldError, parseContact, readContactForm } from '@/lib/contact/schema';
import type { ContactField, FieldErrors } from '@/lib/contact/schema';

const initialState: ContactState = { status: 'idle' };

/** Errors the browser has worked out, per field. A field set to undefined was checked and is fine. */
type ClientErrors = Partial<Record<ContactField, string | undefined>>;

/**
 * The contact form. Checks each field as the visitor types, then submits to the
 * {@link sendMessage} server action, which validates again. Errors sit beside their fields.
 *
 * Live checking: a character or tag that is not allowed, or text that is too long, shows
 * an error at once. "Not finished" errors (empty, too short, an email still being typed) wait
 * until the visitor has typed in the field and left it, then update with every keystroke.
 * Sending checks everything and moves focus to the first error. A rejected or failed send
 * keeps what the visitor typed.
 */
export function ContactForm() {
  const [state, formAction, pending] = useActionState(sendMessage, initialState);
  const [clientErrors, setClientErrors] = useState<ClientErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  // Fields the visitor has typed in, and fields they have typed in and then left.
  const typed = useRef(new Set<ContactField>());
  const finished = useRef(new Set<ContactField>());
  // True while a pointer is held down on Send. See handleBlur.
  const pressingSend = useRef(false);

  const serverErrors = state.status === 'invalid' ? state.errors : {};
  // Without JavaScript the page re-renders from the server, so typed text comes back as defaults.
  const values = state.status === 'invalid' || state.status === 'failed' ? state.values : null;
  // The browser's latest check wins; a field it has not checked shows the server's error.
  const errors: FieldErrors = {};
  for (const field of contactFields) {
    const error = field in clientErrors ? clientErrors[field] : serverErrors[field];
    if (error) errors[field] = error;
  }

  // Server-side errors arrive after a round trip; move focus to the first one, as on the client.
  useEffect(() => {
    if (state.status === 'invalid') focusFirstError(formRef.current, state.errors);
    if (state.status === 'sent') {
      formRef.current?.reset();
      typed.current.clear();
      finished.current.clear();
    }
  }, [state]);

  // With JavaScript, submit is handled here rather than through the form's action prop: React
  // resets a form after its action runs, which would wipe the visitor's text on a failed send.
  // The action prop stays for visitors without JavaScript.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const parsed = parseContact(readContactForm(formData));
    for (const field of contactFields) finished.current.add(field);
    if (!parsed.ok) {
      setClientErrors(
        Object.fromEntries(contactFields.map((field) => [field, parsed.errors[field]])),
      );
      focusFirstError(event.currentTarget, parsed.errors);
      return;
    }
    setClientErrors({});
    startTransition(() => formAction(formData));
  }

  /** Re-checks one field against the whole form's current values. */
  function check(field: ContactField) {
    const form = formRef.current;
    if (!form) return;
    const error = liveFieldError(
      readContactForm(new FormData(form)),
      field,
      finished.current.has(field),
    );
    setClientErrors((previous) => ({ ...previous, [field]: error }));
  }

  function handleInput(field: ContactField) {
    typed.current.add(field);
    check(field);
  }

  // Leaving a field the visitor never typed in stays quiet; Send still catches it.
  // Pressing Send also leaves the field. Showing its error then would push Send down the page
  // between press and release, so the click would miss and nothing would happen. Send checks
  // every field anyway, so the check is left to it.
  function handleBlur(field: ContactField) {
    if (!typed.current.has(field)) return;
    finished.current.add(field);
    if (!pressingSend.current) check(field);
  }

  function handleSendPointerDown() {
    pressingSend.current = true;
    window.addEventListener('pointerup', () => (pressingSend.current = false), { once: true });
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
        onInput={() => handleInput('name')}
        onBlur={() => handleBlur('name')}
        input={{ type: 'text', autoComplete: 'name', placeholder: 'Jane Smith…' }}
      />
      <Field
        name="email"
        label="Your email"
        hint="Used only to reply to you."
        error={errors.email}
        defaultValue={values?.email}
        onInput={() => handleInput('email')}
        onBlur={() => handleBlur('email')}
        input={{
          type: 'email',
          autoComplete: 'email',
          inputMode: 'email',
          spellCheck: false,
          placeholder: 'jane@example.com…',
        }}
      />
      <Field
        name="jobUrl"
        label="Job posting link (optional)"
        hint="Writing about a role? Paste the link to the posting."
        error={errors.jobUrl}
        defaultValue={values?.jobUrl}
        onInput={() => handleInput('jobUrl')}
        onBlur={() => handleBlur('jobUrl')}
        input={{
          type: 'url',
          inputMode: 'url',
          autoComplete: 'url',
          spellCheck: false,
          placeholder: 'https://example.com/jobs/123…',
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
          onInput={() => handleInput('message')}
          onBlur={() => handleBlur('message')}
          onKeyDown={handleMessageKeyDown}
        />
        {errors.message ? <FieldError id="message-error" text={errors.message} /> : null}
      </div>

      <div className="form-actions">
        <button
          type="submit"
          className="button button-primary"
          disabled={pending}
          onPointerDown={handleSendPointerDown}
        >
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
  onBlur: () => void;
  input: InputHTMLAttributes<HTMLInputElement>;
}

/** A labelled input with its optional hint and inline error, wired up with aria-describedby. */
function Field({ name, label, hint, error, defaultValue, onInput, onBlur, input }: FieldProps) {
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
        onBlur={onBlur}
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
