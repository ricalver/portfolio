/**
 * Unit tests for the contact form, driven like a user with `userEvent`. The server action
 * is mocked so each response can be set per test.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContactForm } from './ContactForm';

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
    message: screen.getByLabelText('Message'),
    submit: screen.getByRole('button', { name: 'Send message' }),
  };
}

describe('ContactForm', () => {
  beforeEach(() => {
    sendMessage.mockReset();
  });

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

  it('sends a valid form to the server action and announces success', async () => {
    sendMessage.mockResolvedValue({ status: 'sent' });
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);

    expect(await screen.findByRole('status')).toHaveTextContent(/on its way/);
    expect(sendMessage).toHaveBeenCalledOnce();
    expect(name).toHaveValue('');
  });

  it('shows server-side errors and focuses the field the server rejected', async () => {
    sendMessage.mockResolvedValue({
      status: 'invalid',
      errors: { message: 'Write at least 10 characters.' },
    });
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'Long enough message');
    await user.click(submit);

    expect(await screen.findByText('Write at least 10 characters.')).toBeInTheDocument();
    expect(message).toHaveFocus();
  });

  it('tells the visitor what to do when delivery fails', async () => {
    sendMessage.mockResolvedValue({ status: 'failed' });
    const { user, name, email, message, submit } = setup();
    await user.type(name, 'Jane Smith');
    await user.type(email, 'jane@example.com');
    await user.type(message, 'We have a senior SDET role.');
    await user.click(submit);

    expect(await screen.findByRole('status')).toHaveTextContent(/did not send\. Try again/);
    expect(name).toHaveValue('Jane Smith');
  });
});
