/**
 * Unit tests for the share menu on the profile photo.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShareMenu, shareEmail, shareUrl } from '@/components/features/home/ShareMenu';

describe('ShareMenu', () => {
  it('starts closed', () => {
    render(<ShareMenu />);
    expect(screen.getByRole('button', { name: 'Share this page' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('button', { name: 'Share on LinkedIn' })).toBeNull();
  });

  it('opens a menu with each network, Copy link, and nothing linking off-site yet', async () => {
    const user = userEvent.setup();
    render(<ShareMenu />);
    await user.click(screen.getByRole('button', { name: 'Share this page' }));

    for (const name of ['Share on LinkedIn', 'Share on X', 'Share on Facebook', 'Share by email']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    // Buttons, not links: nothing is fetched from a network until a button is pressed.
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('shares the live site address', () => {
    expect(shareUrl).toBe('https://rcalvert.dev/');
  });

  it('writes an email that says who and why, before the link', () => {
    expect(shareEmail.subject).toBe('Worth a look: Richard Calvert, senior QA automation engineer');
    expect(shareEmail.body).toMatch(/^I came across Richard Calvert's portfolio/);
    expect(shareEmail.separator).toBe('\n\n');
    // Names the owner, never a pronoun, and leaves the link for react-share to add.
    expect(`${shareEmail.subject} ${shareEmail.body}`).not.toMatch(/\b(he|him|his|she|her|guy)\b/i);
    expect(shareEmail.body).not.toContain(shareUrl);
  });

  it('copies the link and says so', async () => {
    const user = userEvent.setup();
    render(<ShareMenu />);
    await user.click(screen.getByRole('button', { name: 'Share this page' }));
    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(await navigator.clipboard.readText()).toBe(shareUrl);
    expect(screen.getByRole('status')).toHaveTextContent('Link copied.');
  });

  it('takes a canceled system share quietly', async () => {
    const share = vi.fn(() => Promise.reject(new DOMException('canceled', 'AbortError')));
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { share }));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const user = userEvent.setup();
    render(<ShareMenu />);
    await user.click(screen.getByRole('button', { name: 'Share this page' }));
    await user.click(screen.getByRole('button', { name: 'More…' }));
    await new Promise((resolve) => setTimeout(resolve));

    expect(share).toHaveBeenCalledOnce();
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
    vi.unstubAllGlobals();
  });

  it('closes on Escape and returns focus to the share button', async () => {
    const user = userEvent.setup();
    render(<ShareMenu />);
    const button = screen.getByRole('button', { name: 'Share this page' });
    await user.click(button);
    await user.keyboard('{Escape}');

    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });
});
