/**
 * Unit tests for the contact form, driven like a user with `userEvent`. `fetch` is stubbed so
 * each answer from `/api/contact` can be set per test; the no-JavaScript server action is
 * mocked so it is never called.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContactForm } from '@/components/features/contact/ContactForm';

const sendMessage = vi.fn();
vi.mock('@/app/contact/actions', () => ({
  sendMessage: (...args: unknown[]) => sendMessage(...args),
}));

function setup() {
  const user = userEvent.setup();
  render(<ContactForm />);
  return {
    user,
    name: screen.getByLabelText('Your name'),
    email: screen.getByLabelText('Your email'),
    jobUrl: screen.getByLabelText('Job posting link (optional)'),
    message: screen.getByLabelText('Message'),
    submit: screen.getByRole('button', { name: 'Send message' }),
  };
}

describe('ContactForm', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    sendMessage.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Answers the next POST with this status and JSON body. */
  function answer(status: number, body: unknown) {
    fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
  }

  it('keeps submit enabled before the first attempt', () => {
    const { submit } = setup();
    expect(submit).toBeEnabled();
  });

  it('shows errors beside each field on an empty submit and focuses the first', async () => {
    const { user, name, email, message, submit } = setup();
    await user.click(submit);

    expect(name).toHaveFocus();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('Enter your name.');
    expect(email).toHaveAccessibleDescription(/Used only to reply to you\. Enter your email/);
    expect(message).toHaveAccessibleDescription(/at least 10 characters/);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('clears a field error as soon as the visitor types in it', async () => {
    const { user, name, submit } = setup();
    await user.click(submit);
    await user.type(name, 'J');
    expect(name).not.toHaveAttribute('aria-invalid');
  });

  describe('live checking as the visitor types', () => {
    it('flags a character that is not allowed in the name at once', async () => {
      const { user, name } = setup();
      await user.type(name, 'Jane1');
      expect(name).toHaveAttribute('aria-invalid', 'true');
      expect(name).toHaveAccessibleDescription(/letters, spaces, hyphens/);
    });

    it('flags an HTML tag in the message at once, before it is long enough', async () => {
      const { user, message } = setup();
      await user.type(message, '<b>hi</b>');
      expect(message).toHaveAccessibleDescription(/Remove HTML tags/);
    });

    it('waits until the visitor leaves a field before saying it is unfinished', async () => {
      const { user, email, message } = setup();
      await user.type(email, 'jane@');
      expect(email).not.toHaveAttribute('aria-invalid');

      await user.click(message);
      expect(email).toHaveAttribute('aria-invalid', 'true');
      expect(email).toHaveAccessibleDescription(/like name@example\.com/);
    });

    it('updates a left field with every keystroke once it has an error', async () => {
      const { user, email, message } = setup();
      await user.type(email, 'jane@');
      await user.click(message);
      await user.click(email);
      await user.type(email, 'example.com');
      expect(email).not.toHaveAttribute('aria-invalid');
    });

    it('stays quiet when the visitor tabs through without typing', async () => {
      const { user, name, email } = setup();
      await user.click(name);
      await user.tab();
      expect(name).not.toHaveAttribute('aria-invalid');
      expect(email).toHaveFocus();
    });

    it('clears an error the moment the field becomes valid', async () => {
      const { user, name } = setup();
      await user.type(name, 'Jane1');
      await user.type(name, '{Backspace}');
      expect(name).not.toHaveAttribute('aria-invalid');
    });
  });

  it('posts the form as JSON to /api/contact and announces success', async () => {
    answer(200, { status: 'sent' });
    const { user, name, email, jobUrl, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(jobUrl, 'https://example.com/jobs/1');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);

    expect(await screen.findByRole('status')).toHaveTextContent(/your message was sent/i);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/contact');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String(init?.body))).toEqual({
      name: 'Jane Smith',
      email: 'jane@example.com',
      jobUrl: 'https://example.com/jobs/1',
      message: 'We have a senior SDET role.',
    });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(name).toHaveValue('');
  });

  it('drops the thanks for the last message when the next one is refused', async () => {
    answer(200, { status: 'sent' });
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);
    expect(await screen.findByRole('status')).toHaveTextContent(/your message was sent/i);

    await user.click(submit);
    expect(screen.queryByText(/your message was sent/i)).toBeNull();
    expect(screen.getByText('Enter your name.')).toBeVisible();
  });

  it('sends with the job link left empty: it is optional', async () => {
    answer(200, { status: 'sent' });
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);

    expect(await screen.findByRole('status')).toHaveTextContent(/your message was sent/i);
  });

  it('flags a job link that is not a web address, without posting', async () => {
    const { user, name, email, jobUrl, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(jobUrl, 'javascript:alert(1)');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);

    expect(jobUrl).toHaveAttribute('aria-invalid', 'true');
    expect(jobUrl).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the endpoint errors and focuses the field it rejected', async () => {
    answer(422, { status: 'invalid', errors: { message: 'Write at least 10 characters.' } });
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'Long enough message');
    await user.click(submit);

    expect(await screen.findByText('Write at least 10 characters.')).toBeInTheDocument();
    expect(message).toHaveFocus();
  });

  it.each([
    ['a 500', () => answer(500, { status: 'failed' })],
    ['a 403', () => answer(403, { status: 'forbidden' })],
    ['no answer at all', () => fetchMock.mockRejectedValueOnce(new TypeError('offline'))],
  ])('tells the visitor what to do after %s, keeping their text', async (_label, respond) => {
    respond();
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);

    expect(await screen.findByRole('status')).toHaveTextContent(/did not send\. Try again/);
    expect(name).toHaveValue('Jane Smith');
  });

  it('tells a visitor past the limit to come back tomorrow, keeping their text', async () => {
    answer(429, { status: 'limited', waitSeconds: 3600 });
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);

    expect(await screen.findByRole('status')).toHaveTextContent(/did not send.*Try again tomorrow/);
    expect(message).toHaveValue('We have a senior SDET role.');
  });
});
