/**
 * Validation rules for the contact form, shared by the browser, the `/api/contact` endpoint
 * and the no-JavaScript server action. The field checks use validator.js; zod holds them
 * together and reports one message per field.
 *
 * @packageDocumentation
 */

import isEmail from 'validator/es/lib/isEmail';
import isFQDN from 'validator/es/lib/isFQDN';
import isLength from 'validator/es/lib/isLength';
import isURL from 'validator/es/lib/isURL';
import { z } from '@/lib/zod';

/** Field limits, shared by the form, the endpoint and the tests. */
export const contactLimits = {
  name: 100,
  email: 254,
  jobUrl: 2048,
  message: 5000,
  messageMin: 10,
} as const;

// Injection guards. These are validation only: output encoding and header handling on the server
// (M1b) are the real defense, and the security suite (M3) checks those.

/** Letters and marks from any script, plus space, straight and curly (U+2019) apostrophes, period and hyphen. */
const namePattern = /^[\p{L}\p{M}](?:[\p{L}\p{M} '\u2019.-]*[\p{L}\p{M}.])?$/u;

/** C0 and C1 control characters and DEL, except tab, line feed and carriage return. */
const controlChars = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/;

/** Bidirectional overrides and isolates, which can make text read differently from what it is. */
const bidiControls = /[\u202A-\u202E\u2066-\u2069]/;

/**
 * The start of HTML markup, by the rule browsers parse with: `<` followed straight away by a
 * letter (a tag), `/` and a letter (a closing tag), `!` (a comment or doctype) or `?`. No
 * closing `>` is needed, since an unclosed `<img src=x onerror=...` is closed by whatever `>`
 * comes next in a page or email. Text like `2 < 3`, `I <3 you` or `< script >` is not markup
 * to a browser and is allowed.
 */
const htmlTag = /<(?:\/?[a-z]|[!?])/i;

/**
 * A plain address: validator.js accepts the full email grammar, including quoted local parts
 * such as `"jane smith"@example.com`, which can carry spaces, quotes and angle brackets. A
 * reply address never needs those, so they are refused before isEmail runs.
 */
const plainAddress = /^[^\s"'<>()[\]\\,;:@]+@[^\s"'<>()[\]\\,;:@]+$/;

/**
 * Characters a link never needs: quotes, backticks and backslashes, which could break out of
 * an HTML attribute, and any control, formatting (such as a text-direction override or a
 * zero-width space) or space character, which a real address carries %-encoded.
 */
const unsafeInLink = /["'`\\\p{C}\p{Z}]/u;

/**
 * A job posting link: http or https only (no `javascript:` or `data:`), a real domain name
 * (not an IP address or `localhost`), no `user:password@`, at most 2,048 characters. isURL
 * also refuses spaces and angle brackets, and quotes, backticks and backslashes are refused
 * here, so no HTML can ride in a link.
 */
function isJobUrl(value: string): boolean {
  if (unsafeInLink.test(value)) return false;
  if (
    !isURL(value, {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_valid_protocol: true,
      require_tld: true,
      disallow_auth: true,
      allow_protocol_relative_urls: false,
      max_allowed_length: contactLimits.jobUrl,
    })
  ) {
    return false;
  }
  // isURL accepts an IP address as the host, so the host is checked again on its own: it must
  // be a fully qualified domain name. It is taken from the WHATWG URL parser, the one browsers
  // use, so an IP written in a disguised form (2130706433, 0x7f.1) is seen as the browser
  // would see it. A link the parser cannot read is refused rather than allowed to throw.
  try {
    return isFQDN(new URL(value).hostname, {
      require_tld: true,
      allow_underscores: false,
      allow_trailing_dot: false,
      allow_numeric_tld: false,
      allow_wildcard: false,
    });
  } catch {
    return false;
  }
}

/** The error for each rule. Exported so the form and the tests can tell the kinds apart. */
export const contactMessages = {
  nameMissing: 'Enter your name.',
  nameTooLong: `Keep your name to ${contactLimits.name} characters or fewer.`,
  nameCharacters: 'Use letters, spaces, hyphens, apostrophes and periods only.',
  emailMissing: 'Enter your email address for the reply.',
  emailTooLong: 'That email address is too long.',
  emailFormat: 'Enter an email address like name@example.com.',
  jobUrlFormat: 'Enter a link that starts with https://, like https://example.com/jobs/123.',
  jobUrlTooLong: 'That link is too long; paste the address of the posting itself.',
  messageTooShort: `Write at least ${contactLimits.messageMin} characters.`,
  messageTooLong: 'Keep your message to 5,000 characters or fewer.',
  messageControl: 'Remove hidden control characters.',
  messageBidi: 'Remove hidden text direction characters.',
  messageHtml: 'Remove HTML tags such as <b> or <a>; send plain text.',
} as const;

/**
 * Errors that only mean "not finished yet": a field that is empty, short, or an email or link
 * still being typed. The form holds these back until the visitor leaves the field, so it does not
 * complain while they type. Every other error (a character or tag that is not allowed, or
 * text that is too long) shows the moment it appears.
 */
export const unfinishedMessages: ReadonlySet<string> = new Set([
  contactMessages.nameMissing,
  contactMessages.emailMissing,
  contactMessages.emailFormat,
  contactMessages.jobUrlFormat,
  contactMessages.messageTooShort,
]);

/**
 * The contact form's rules. The form runs them for instant feedback and the server action runs
 * them again as the source of truth, so the two can never disagree.
 */
export const contactSchema = z.object({
  // isLength counts characters as a reader sees them (an emoji is one), not UTF-16 units.
  name: z
    .string()
    .trim()
    .normalize('NFC')
    .refine((value) => value !== '', contactMessages.nameMissing)
    .refine((value) => isLength(value, { max: contactLimits.name }), contactMessages.nameTooLong)
    // An empty name is "missing", not "wrong characters", so the pattern skips it.
    .refine((value) => value === '' || namePattern.test(value), contactMessages.nameCharacters),
  email: z
    .string()
    .trim()
    .refine((value) => value !== '', contactMessages.emailMissing)
    .refine((value) => isLength(value, { max: contactLimits.email }), contactMessages.emailTooLong)
    .refine(
      (value) =>
        value === '' ||
        !isLength(value, { max: contactLimits.email }) ||
        (plainAddress.test(value) &&
          isEmail(value, {
            allow_display_name: false,
            allow_ip_domain: false,
            allow_utf8_local_part: false,
            require_tld: true,
          })),
      contactMessages.emailFormat,
    ),
  // Optional: an empty field is fine.
  jobUrl: z
    .string()
    .trim()
    .refine(
      (value) => isLength(value, { max: contactLimits.jobUrl }),
      contactMessages.jobUrlTooLong,
    )
    .refine(
      (value) => value === '' || !isLength(value, { max: contactLimits.jobUrl }) || isJobUrl(value),
      contactMessages.jobUrlFormat,
    ),
  message: z
    .string()
    .trim()
    .normalize('NFC')
    .refine(
      (value) => isLength(value, { min: contactLimits.messageMin }),
      contactMessages.messageTooShort,
    )
    .refine(
      (value) => isLength(value, { max: contactLimits.message }),
      contactMessages.messageTooLong,
    )
    .refine((value) => !controlChars.test(value), contactMessages.messageControl)
    .refine((value) => !bidiControls.test(value), contactMessages.messageBidi)
    .refine((value) => !htmlTag.test(value), contactMessages.messageHtml),
});

/** A contact message after validation: trimmed, NFC-normalized and safe to hand to delivery. */
export type ContactInput = z.infer<typeof contactSchema>;

/** The name of one form field: `name`, `email`, `jobUrl` or `message`. */
export type ContactField = keyof ContactInput;

/** The first error message for each invalid field. Fields that passed are absent. */
export type FieldErrors = Partial<Record<ContactField, string>>;

/** Field order on the page, used to move focus to the first error. */
export const contactFields: readonly ContactField[] = ['name', 'email', 'jobUrl', 'message'];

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
 * The error to show for one field while the visitor is still filling the form in.
 *
 * @param input - The whole form's current values.
 * @param field - The field to check.
 * @param finished - True once the visitor has typed in the field and left it. Until then,
 *   errors in {@link unfinishedMessages} are held back.
 * @returns The first error to show, or undefined if there is nothing to show yet.
 */
export function liveFieldError(
  input: Record<ContactField, unknown>,
  field: ContactField,
  finished: boolean,
): string | undefined {
  const result = contactSchema.safeParse(input);
  if (result.success) return undefined;
  const messages = result.error.issues
    .filter((issue) => issue.path[0] === field)
    .map((issue) => issue.message);
  return finished ? messages[0] : messages.find((message) => !unfinishedMessages.has(message));
}

/**
 * Reads the contact fields from submitted form data.
 *
 * @param formData - The submitted form.
 * @returns Each field's raw value, or an empty string where the field is missing.
 */
export function readContactForm(formData: FormData): Record<ContactField, unknown> {
  return {
    name: formData.get('name') ?? '',
    email: formData.get('email') ?? '',
    jobUrl: formData.get('jobUrl') ?? '',
    message: formData.get('message') ?? '',
  };
}

function isContactField(value: string): value is ContactField {
  return (contactFields as readonly string[]).includes(value);
}
