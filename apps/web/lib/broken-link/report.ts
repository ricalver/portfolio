/**
 * The 404 page's broken-link report: the visitor presses one button and the owner gets an
 * email naming the missing address and the page that linked to it. Nothing the visitor types
 * is sent, and no visitor details are collected.
 *
 * @packageDocumentation
 */

import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import {
  ContactDailyCapError,
  ContactNotAcceptedError,
  ContactNotConfiguredError,
  mailModeFromEnv,
} from '@/lib/contact/deliver';
import type { MailClient, SesConfig } from '@/lib/contact/deliver';
import { site } from '@/lib/site';

/** The longest address or referrer accepted, in characters. */
export const maxReportUrl = 2048;

/** One broken-link report, already checked. */
export interface BrokenLinkReport {
  /** The missing page's path and query on this site, such as `/old-page?ref=x`. */
  path: string;
  /** The page the visitor came from, or empty when the browser did not say. */
  referrer: string;
}

/**
 * Characters an address never needs as typed: controls (including line breaks, so nothing can
 * start a new email header), formatting and space characters, quotes, angle brackets,
 * backticks and backslashes. A real address carries these %-encoded.
 */
const unsafeInUrl = /["'`<>\\\p{C}\p{Z}]/u;

/**
 * Checks a report from the browser. The path must be a path on this site (starting with one
 * `/`, never `//`, which would name another host); the referrer must be empty or an http or
 * https address. Both are at most {@link maxReportUrl} characters.
 *
 * @param input - The raw `path` and `referrer` values; anything that is not a string fails.
 * @returns The report, or null when it is not one.
 */
export function parseBrokenLink(input: {
  path: unknown;
  referrer: unknown;
}): BrokenLinkReport | null {
  const { path, referrer = '' } = input;
  if (typeof path !== 'string' || typeof referrer !== 'string') return null;
  if (path.length > maxReportUrl || referrer.length > maxReportUrl) return null;
  if (!/^\/(?!\/)/.test(path) || unsafeInUrl.test(path)) return null;
  if (referrer !== '') {
    if (unsafeInUrl.test(referrer)) return null;
    let url: URL;
    try {
      url = new URL(referrer);
    } catch {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  }
  return { path, referrer };
}

/** The longest path shown in the subject line, so the subject stays readable. */
const subjectPathLength = 120;

/**
 * Builds the plain-text email for one report. Plain text only, so nothing in the address can
 * render as HTML in the inbox.
 *
 * @param report - A checked report.
 * @param config - The owner's inbox and the sender.
 * @returns The `SendEmail` request.
 */
export function brokenLinkEmail(report: BrokenLinkReport, config: SesConfig): SendEmailCommand {
  const shown =
    report.path.length > subjectPathLength
      ? `${report.path.slice(0, subjectPathLength)}…`
      : report.path;
  const lines = [
    'A visitor reported a broken link from the 404 page.',
    '',
    `Missing page: https://${site.domain}${report.path}`,
    `Linked from: ${report.referrer || 'unknown (the browser did not say)'}`,
  ];
  return new SendEmailCommand({
    FromEmailAddress: config.from,
    Destination: { ToAddresses: [config.to] },
    Content: {
      Simple: {
        Subject: { Data: `Broken link: ${shown}`, Charset: 'UTF-8' },
        Body: { Text: { Data: lines.join('\n'), Charset: 'UTF-8' } },
      },
    },
  });
}

/** Sends broken-link reports to the owner. */
export interface ReportDelivery {
  /**
   * Sends one report. A report already sent today for the same path and referrer is accepted
   * without another email.
   *
   * @param report - A checked report.
   * @throws When the email could not be sent.
   */
  send(report: BrokenLinkReport): Promise<void>;
}

/** The most report emails sent per UTC day by one server, unless another cap is given. */
export const dailyReportCap = 20;

/**
 * Report delivery through SES. Like contact delivery, a send counts only once SES answers with
 * a message ID, and at most `cap` emails go out per UTC day per server process. The same
 * missing page and referrer are emailed once a day however often the button is pressed, so a
 * reload loop cannot fill the inbox.
 *
 * @param config - The owner's inbox and the sender.
 * @param client - The SES client; the default uses the instance role's credentials.
 * @param cap - The most sends per UTC day.
 * @param today - Returns the current UTC day; tests pass a fixed one.
 * @returns A delivery that emails the owner.
 */
export function sesReportDelivery(
  config: SesConfig,
  client: MailClient = new SESv2Client({}),
  cap: number = dailyReportCap,
  today: () => string = () => new Date().toISOString().slice(0, 10),
): ReportDelivery {
  let day = '';
  const seen = new Set<string>();
  return {
    async send(report) {
      if (today() !== day) {
        day = today();
        seen.clear();
      }
      const key = `${report.path}\n${report.referrer}`;
      if (seen.has(key)) return;
      if (seen.size >= cap) throw new ContactDailyCapError('The daily report cap is used up.');
      seen.add(key);
      try {
        const answer = await client.send(brokenLinkEmail(report, config));
        if (!answer.MessageId) throw new ContactNotAcceptedError('SES returned no message ID.');
      } catch (error) {
        // A report that did not go out may be tried again.
        seen.delete(key);
        throw error;
      }
    },
  };
}

/** Accepts a report and drops it: for local runs and tests, which must never send email. */
export const dropReportDelivery: ReportDelivery = {
  async send() {},
};

/**
 * Picks report delivery from the environment, by the same rules as contact delivery.
 *
 * @param env - The environment to read; the process environment by default.
 * @returns The delivery to use.
 */
export function reportDeliveryFromEnv(env: NodeJS.ProcessEnv = process.env): ReportDelivery {
  const mode = mailModeFromEnv(env);
  if (mode.kind === 'ses') return sesReportDelivery(mode.config);
  if (mode.kind === 'drop') return dropReportDelivery;
  return {
    async send() {
      throw new ContactNotConfiguredError('Set CONTACT_TO and CONTACT_FROM.');
    },
  };
}

let current: ReportDelivery | undefined;

/**
 * The report delivery for this server, chosen from the environment on first use and kept for
 * later sends.
 */
export const reportDelivery: ReportDelivery = {
  send(report) {
    current ??= reportDeliveryFromEnv();
    return current.send(report);
  },
};
