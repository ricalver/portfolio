// @vitest-environment node
/**
 * Unit tests for the broken-link report: which addresses are accepted, the email it builds,
 * the once-a-day rule for the same report, the daily cap and the environment switch.
 *
 * @packageDocumentation
 */

import type { SendEmailCommand } from '@aws-sdk/client-sesv2';
import {
  ContactDailyCapError,
  ContactNotAcceptedError,
  ContactNotConfiguredError,
} from '@/lib/contact/deliver';
import type { MailClient } from '@/lib/contact/deliver';
import {
  brokenLinkEmail,
  dropReportDelivery,
  maxReportUrl,
  parseBrokenLink,
  reportDeliveryFromEnv,
  sesReportDelivery,
} from '@/lib/broken-link/report';

const config = { to: 'owner@example.net', from: 'contact@example.org' };
const report = { path: '/old-page?ref=talk', referrer: 'https://example.com/blog/post' };

function client(answer: () => Promise<{ MessageId?: string }> = async () => ({ MessageId: 'm' })) {
  const sent: SendEmailCommand[] = [];
  const mail: MailClient = {
    send(command) {
      sent.push(command);
      return answer();
    },
  };
  return { mail, sent };
}

describe('parseBrokenLink', () => {
  it('accepts a path on this site with an http or https referrer', () => {
    expect(parseBrokenLink(report)).toEqual(report);
    expect(parseBrokenLink({ path: '/a', referrer: 'http://example.com/' })).toEqual({
      path: '/a',
      referrer: 'http://example.com/',
    });
  });

  it('treats a missing or empty referrer as unknown', () => {
    expect(parseBrokenLink({ path: '/a', referrer: undefined })).toEqual({
      path: '/a',
      referrer: '',
    });
    expect(parseBrokenLink({ path: '/a', referrer: '' })).toEqual({ path: '/a', referrer: '' });
  });

  it.each([
    ['another host', '//evil.example/x'],
    ['a full address', 'https://evil.example/x'],
    ['no leading slash', 'old-page'],
    ['a line break that could start a header', '/x\r\nBcc: victim@example.com'],
    ['a space', '/a b'],
    ['markup', '/<script>'],
    ['a quote', '/a"b'],
    ['a text-direction override', '/a\u202Eb'],
    ['an empty path', ''],
    ['a path over the limit', `/${'a'.repeat(maxReportUrl)}`],
  ])('refuses a path with %s', (_case, path) => {
    expect(parseBrokenLink({ path, referrer: '' })).toBeNull();
  });

  it.each([
    ['a javascript: address', 'javascript:alert(1)'],
    ['a data: address', 'data:text/html,hi'],
    ['text that is not an address', 'not a link'],
    ['a line break', 'https://example.com/\nBcc: x'],
    ['an address over the limit', `https://example.com/${'a'.repeat(maxReportUrl)}`],
  ])('refuses a referrer that is %s', (_case, referrer) => {
    expect(parseBrokenLink({ path: '/a', referrer })).toBeNull();
  });

  it('refuses values that are not strings', () => {
    expect(parseBrokenLink({ path: ['/a'], referrer: '' })).toBeNull();
    expect(parseBrokenLink({ path: '/a', referrer: 1 })).toBeNull();
  });
});

describe('brokenLinkEmail', () => {
  it('sends plain text naming the missing page and where it was linked from', () => {
    const input = brokenLinkEmail(report, config).input;
    expect(input.FromEmailAddress).toBe(config.from);
    expect(input.Destination?.ToAddresses).toEqual([config.to]);
    expect(input.ReplyToAddresses).toBeUndefined();
    expect(input.Content?.Simple?.Subject?.Data).toBe('Broken link: /old-page?ref=talk');
    const body = input.Content?.Simple?.Body;
    expect(body?.Html).toBeUndefined();
    expect(body?.Text?.Data).toContain('Missing page: https://rcalvert.dev/old-page?ref=talk');
    expect(body?.Text?.Data).toContain('Linked from: https://example.com/blog/post');
  });

  it('says when the referrer is unknown and shortens a long path in the subject', () => {
    const path = `/${'a'.repeat(300)}`;
    const input = brokenLinkEmail({ path, referrer: '' }, config).input;
    expect(input.Content?.Simple?.Subject?.Data).toBe(`Broken link: ${path.slice(0, 120)}…`);
    expect(input.Content?.Simple?.Body?.Text?.Data).toContain(`https://rcalvert.dev${path}`);
    expect(input.Content?.Simple?.Body?.Text?.Data).toContain('Linked from: unknown');
  });
});

describe('sesReportDelivery', () => {
  it('emails a report once a day however often it is sent', async () => {
    let day = '2026-12-19';
    const { mail, sent } = client();
    const delivery = sesReportDelivery(config, mail, 20, () => day);
    await delivery.send(report);
    await delivery.send(report);
    expect(sent).toHaveLength(1);
    await delivery.send({ ...report, referrer: '' });
    expect(sent).toHaveLength(2);
    day = '2026-12-20';
    await delivery.send(report);
    expect(sent).toHaveLength(3);
  });

  it('stops at the daily cap', async () => {
    const { mail, sent } = client();
    const delivery = sesReportDelivery(config, mail, 2, () => '2026-12-19');
    await delivery.send({ path: '/1', referrer: '' });
    await delivery.send({ path: '/2', referrer: '' });
    await expect(delivery.send({ path: '/3', referrer: '' })).rejects.toBeInstanceOf(
      ContactDailyCapError,
    );
    expect(sent).toHaveLength(2);
  });

  it('fails when SES fails or gives no message ID, and lets the report be tried again', async () => {
    let answer: () => Promise<{ MessageId?: string }> = async () => {
      throw new Error('MessageRejected');
    };
    const { mail, sent } = client(() => answer());
    const delivery = sesReportDelivery(config, mail, 20, () => '2026-12-19');
    await expect(delivery.send(report)).rejects.toThrow('MessageRejected');
    answer = async () => ({});
    await expect(delivery.send(report)).rejects.toBeInstanceOf(ContactNotAcceptedError);
    answer = async () => ({ MessageId: 'm' });
    await delivery.send(report);
    expect(sent).toHaveLength(3);
  });
});

describe('reportDeliveryFromEnv', () => {
  it('drops reports outside production and when asked to', () => {
    expect(reportDeliveryFromEnv({ NODE_ENV: 'development' })).toBe(dropReportDelivery);
    expect(reportDeliveryFromEnv({ NODE_ENV: 'production', CONTACT_DELIVERY: 'drop' })).toBe(
      dropReportDelivery,
    );
  });

  it('fails every send in production when no inbox is configured', async () => {
    const delivery = reportDeliveryFromEnv({ NODE_ENV: 'production' });
    await expect(delivery.send(report)).rejects.toBeInstanceOf(ContactNotConfiguredError);
  });

  it('uses SES when both addresses are set', () => {
    const delivery = reportDeliveryFromEnv({
      NODE_ENV: 'production',
      CONTACT_TO: config.to,
      CONTACT_FROM: config.from,
    });
    expect(delivery).not.toBe(dropReportDelivery);
  });
});
