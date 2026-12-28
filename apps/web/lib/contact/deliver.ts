/**
 * Where a contact message goes once it is valid: an email to the owner through Amazon SES.
 *
 * @packageDocumentation
 */

import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import type { ContactInput } from './schema';

/** Sends a validated contact message to the owner. */
export interface Delivery {
  /**
   * Delivers one message.
   *
   * @param message - A message that has already passed `parseContact`.
   * @throws When delivery fails; the caller reports a failure to the visitor.
   */
  send(message: ContactInput): Promise<void>;
}

/** The part of the SES client that delivery uses, so tests can stand in for it. */
export interface MailClient {
  /**
   * Sends one command to SES.
   *
   * @param command - The `SendEmail` request.
   * @returns SES's answer; a `MessageId` means SES accepted the message.
   */
  send(command: SendEmailCommand): Promise<{ MessageId?: string | undefined }>;
}

/** Addresses for contact mail, read from the server's environment. */
export interface SesConfig {
  /** The owner's inbox. In the SES sandbox it must be a verified identity. */
  to: string;
  /** The sender, an address at the verified domain, such as `contact@rcalvert.dev`. */
  from: string;
}

/** Thrown when SES answers without a message ID, so it cannot be said to have accepted it. */
export class ContactNotAcceptedError extends Error {
  override name = 'ContactNotAcceptedError';
}

/** Thrown once the day's send cap is used up, so a flood of posts cannot run up SES sends. */
export class ContactDailyCapError extends Error {
  override name = 'ContactDailyCapError';
}

/** Thrown when a header field holds a line break; validation refuses these, so this is a backstop. */
export class ContactHeaderError extends Error {
  override name = 'ContactHeaderError';
}

/** The most emails sent per UTC day by one server, unless `sesDelivery` is given another cap. */
export const dailySendCap = 50;

/** Line breaks of any kind, which could start a new header line. */
const lineBreak = /[\r\n\u0085\u2028\u2029]/;

/** Thrown in production when no inbox or sender is configured, rather than drop the message. */
export class ContactNotConfiguredError extends Error {
  override name = 'ContactNotConfiguredError';
}

/**
 * Builds the plain-text email for one message. Plain text only, so nothing the visitor typed
 * can render as HTML in the inbox. The visitor's address goes in Reply-To, never From, so the
 * owner can answer with one click and SES still sends from the verified domain.
 *
 * @param message - A validated message.
 * @param config - The owner's inbox and the sender.
 * @returns The `SendEmail` request.
 * @throws {@link ContactHeaderError} when the name or address holds a line break.
 */
export function contactEmail(message: ContactInput, config: SesConfig): SendEmailCommand {
  if (lineBreak.test(message.name) || lineBreak.test(message.email)) {
    throw new ContactHeaderError('A header field holds a line break.');
  }
  const lines = [
    `Name: ${message.name}`,
    `Email: ${message.email}`,
    `Job link: ${message.jobUrl || 'none'}`,
    '',
    message.message,
  ];
  return new SendEmailCommand({
    FromEmailAddress: config.from,
    Destination: { ToAddresses: [config.to] },
    ReplyToAddresses: [message.email],
    Content: {
      Simple: {
        Subject: { Data: `Portfolio contact from ${message.name}`, Charset: 'UTF-8' },
        Body: { Text: { Data: lines.join('\n'), Charset: 'UTF-8' } },
      },
    },
  });
}

/**
 * Delivery through SES. A send counts only once SES answers with a message ID; any error
 * from SES (sandbox recipient not verified, throttling, missing permission) is rethrown, so
 * the visitor sees "did not send" instead of a thank-you for a message that went nowhere.
 * At most `cap` emails go out per UTC day; the count is per server process.
 *
 * @param config - The owner's inbox and the sender.
 * @param client - The SES client; the default uses the credentials in the server's environment.
 * @param cap - The most sends per UTC day.
 * @param today - Returns the current UTC day; tests pass a fixed one.
 * @returns A delivery that emails the owner.
 */
export function sesDelivery(
  config: SesConfig,
  client: MailClient = new SESv2Client({}),
  cap: number = dailySendCap,
  today: () => string = () => new Date().toISOString().slice(0, 10),
): Delivery {
  let day = '';
  let sent = 0;
  return {
    async send(message) {
      const email = contactEmail(message, config);
      if (today() !== day) {
        day = today();
        sent = 0;
      }
      if (sent >= cap) throw new ContactDailyCapError('The daily send cap is used up.');
      sent += 1;
      const answer = await client.send(email);
      if (!answer.MessageId) throw new ContactNotAcceptedError('SES returned no message ID.');
    },
  };
}

/** Accepts a message and drops it: for local runs and tests, which must never send email. */
export const dropDelivery: Delivery = {
  async send() {},
};

/** Used in production when no inbox is configured: every send fails, and says why in the log. */
const notConfigured: Delivery = {
  async send() {
    throw new ContactNotConfiguredError('Set CONTACT_TO and CONTACT_FROM.');
  },
};

/** How the server sends mail, as read from the environment. */
export type MailMode = { kind: 'ses'; config: SesConfig } | { kind: 'drop' } | { kind: 'unset' };

/**
 * Reads how mail is sent from the environment. Shared by contact delivery and the 404 page's
 * broken-link report, so both follow the same rules:
 *
 * - `CONTACT_TO` and `CONTACT_FROM` both set: email through SES (region from `AWS_REGION`).
 * - Otherwise, `CONTACT_DELIVERY=drop` or any non-production run: drop the mail.
 * - Otherwise (production with no inbox): unset, so every send fails rather than vanish.
 *
 * @param env - The environment to read; the process environment by default.
 * @returns The mail mode.
 */
export function mailModeFromEnv(env: NodeJS.ProcessEnv = process.env): MailMode {
  const to = env.CONTACT_TO?.trim();
  const from = env.CONTACT_FROM?.trim();
  if (to && from) return { kind: 'ses', config: { to, from } };
  if (env.CONTACT_DELIVERY === 'drop' || env.NODE_ENV !== 'production') return { kind: 'drop' };
  return { kind: 'unset' };
}

/**
 * Picks the delivery from the environment with {@link mailModeFromEnv}: SES, drop, or (in
 * production with no inbox) fail every send, so a misconfigured server never thanks a visitor
 * for a message nobody receives.
 *
 * @param env - The environment to read; the process environment by default.
 * @returns The delivery to use.
 */
export function deliveryFromEnv(env: NodeJS.ProcessEnv = process.env): Delivery {
  const mode = mailModeFromEnv(env);
  if (mode.kind === 'ses') return sesDelivery(mode.config);
  if (mode.kind === 'drop') return dropDelivery;
  return notConfigured;
}

let current: Delivery | undefined;

/**
 * The delivery for this server, chosen from the environment on first use (at run time, not
 * at build time, so one image works everywhere) and kept for later sends.
 */
export const delivery: Delivery = {
  send(message) {
    current ??= deliveryFromEnv();
    return current.send(message);
  },
};
