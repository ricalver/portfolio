// @vitest-environment node
import type { SendEmailCommand } from '@aws-sdk/client-sesv2';
import {
  ContactDailyCapError,
  ContactHeaderError,
  ContactNotAcceptedError,
  ContactNotConfiguredError,
  deliveryFromEnv,
  dropDelivery,
  sesDelivery,
} from '@/lib/contact/deliver';
import type { MailClient } from '@/lib/contact/deliver';

const message = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  jobUrl: 'https://example.com/jobs/123',
  message: 'Hi, we have a senior SDET role on our voice platform team.',
};
const config = { to: 'owner@example.net', from: 'contact@example.org' };

function client(answer: () => Promise<{ MessageId?: string }>) {
  const sent: SendEmailCommand[] = [];
  const mail: MailClient = {
    send(command) {
      sent.push(command);
      return answer();
    },
  };
  return { mail, sent };
}

describe('sesDelivery', () => {
  it('sends a plain-text email from the domain with the visitor in Reply-To', async () => {
    const { mail, sent } = client(async () => ({ MessageId: 'abc' }));
    await sesDelivery(config, mail).send(message);

    const input = sent[0]?.input;
    expect(input?.FromEmailAddress).toBe(config.from);
    expect(input?.Destination?.ToAddresses).toEqual([config.to]);
    expect(input?.ReplyToAddresses).toEqual([message.email]);
    expect(input?.Content?.Simple?.Subject?.Data).toBe('Portfolio contact from Jane Smith');
    expect(input?.Content?.Simple?.Body?.Html).toBeUndefined();
    const text = input?.Content?.Simple?.Body?.Text?.Data ?? '';
    expect(text).toContain(message.message);
    expect(text).toContain(message.jobUrl);
  });

  it('says "none" when there is no job link', async () => {
    const { mail, sent } = client(async () => ({ MessageId: 'abc' }));
    await sesDelivery(config, mail).send({ ...message, jobUrl: '' });
    expect(sent[0]?.input.Content?.Simple?.Body?.Text?.Data).toContain('Job link: none');
  });

  it('fails when SES rejects the message', async () => {
    const rejected = Object.assign(new Error('Email address is not verified.'), {
      name: 'MessageRejected',
    });
    const { mail } = client(() => Promise.reject(rejected));
    await expect(sesDelivery(config, mail).send(message)).rejects.toBe(rejected);
  });

  it('fails when SES answers without a message ID', async () => {
    const { mail } = client(async () => ({}));
    await expect(sesDelivery(config, mail).send(message)).rejects.toBeInstanceOf(
      ContactNotAcceptedError,
    );
  });

  it('refuses a line break in a header field without calling SES', async () => {
    const { mail, sent } = client(async () => ({ MessageId: 'abc' }));
    const delivery = sesDelivery(config, mail);
    await expect(
      delivery.send({ ...message, name: 'Jane\r\nBcc: x@example.com' }),
    ).rejects.toBeInstanceOf(ContactHeaderError);
    await expect(delivery.send({ ...message, email: 'jane@example.com\n' })).rejects.toBeInstanceOf(
      ContactHeaderError,
    );
    expect(sent).toHaveLength(0);
  });

  it('stops at the daily cap and starts again the next day', async () => {
    const { mail, sent } = client(async () => ({ MessageId: 'abc' }));
    let day = '2026-12-19';
    const delivery = sesDelivery(config, mail, 2, () => day);
    await delivery.send(message);
    await delivery.send(message);
    await expect(delivery.send(message)).rejects.toBeInstanceOf(ContactDailyCapError);
    expect(sent).toHaveLength(2);
    day = '2026-12-20';
    await delivery.send(message);
    expect(sent).toHaveLength(3);
  });
});

describe('deliveryFromEnv', () => {
  it('fails every send in production when no inbox is configured', async () => {
    const delivery = deliveryFromEnv({ NODE_ENV: 'production' });
    await expect(delivery.send(message)).rejects.toBeInstanceOf(ContactNotConfiguredError);
  });

  it('fails in production when only one address is set', async () => {
    const delivery = deliveryFromEnv({ NODE_ENV: 'production', CONTACT_TO: config.to });
    await expect(delivery.send(message)).rejects.toBeInstanceOf(ContactNotConfiguredError);
  });

  it('drops messages when asked to, even in production', () => {
    expect(deliveryFromEnv({ NODE_ENV: 'production', CONTACT_DELIVERY: 'drop' })).toBe(
      dropDelivery,
    );
  });

  it('drops messages outside production', () => {
    expect(deliveryFromEnv({ NODE_ENV: 'development' })).toBe(dropDelivery);
  });

  it('uses SES when both addresses are set', () => {
    const delivery = deliveryFromEnv({
      NODE_ENV: 'production',
      CONTACT_TO: config.to,
      CONTACT_FROM: config.from,
    });
    expect(delivery).not.toBe(dropDelivery);
  });
});
