/**
 * Unit tests for the header colour pickers. The vanilla-colorful elements are left
 * undefined in jsdom; the tests fire the `color-changed` event they would send.
 *
 * @packageDocumentation
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { contrastRatio, parseHex } from '@/lib/contrast';
import { ColorPickers, colorTargets, storageKey } from './ColorPickers';

vi.mock('vanilla-colorful/hex-color-picker.js', () => ({}));
vi.mock('vanilla-colorful/hex-input.js', () => ({}));

const [background, card] = colorTargets as [
  (typeof colorTargets)[number],
  (typeof colorTargets)[number],
];
const root = document.documentElement;

/** Sends the event the picker element fires when its colour changes. */
function pick(element: Element, value: string) {
  fireEvent(element, new CustomEvent('color-changed', { detail: { value } }));
}

describe('ColorPickers', () => {
  beforeEach(() => {
    localStorage.clear();
    root.removeAttribute('style');
    root.removeAttribute('class');
  });

  /** The contrast between two of the variables set on <html>. */
  function rootContrast(text: string, background: string) {
    return contrastRatio(
      parseHex(root.style.getPropertyValue(text))!,
      parseHex(root.style.getPropertyValue(background))!,
    );
  }

  it('starts closed, with a labelled button for each colour', () => {
    render(<ColorPickers />);
    for (const target of colorTargets) {
      const button = screen.getByRole('button', { name: target.label });
      expect(button).toHaveAttribute('aria-expanded', 'false');
    }
    expect(document.querySelector('hex-color-picker')).toBeNull();
  });

  it('opens a panel with the picker, a hex field and Reset', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: background.label }));

    expect(screen.getByRole('button', { name: background.label })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('group', { name: background.label })).toBeInTheDocument();
    expect(document.querySelector('hex-color-picker')).not.toBeNull();
    expect(screen.getByLabelText(`${background.label}, hex value`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });

  it('sets the CSS variable and remembers the colour when the picker changes', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: card.label }));
    pick(document.querySelector('hex-color-picker')!, '#123456');

    expect(root.style.getPropertyValue(card.variable)).toBe('#123456');
    expect(localStorage.getItem(storageKey(card))).toBe('#123456');
  });

  it('ignores a value that is not a six-digit hex colour', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: card.label }));
    pick(document.querySelector('hex-color-picker')!, 'red; background: url(x)');

    expect(root.style.getPropertyValue(card.variable)).toBe('');
  });

  it('applies a colour saved on an earlier visit', () => {
    localStorage.setItem(storageKey(background), '#abcdef');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue(background.variable)).toBe('#abcdef');
  });

  it('Reset clears the colour and forgets it', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background), '#abcdef');
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: background.label }));
    await user.click(screen.getByRole('button', { name: 'Reset' }));

    expect(root.style.getPropertyValue(background.variable)).toBe('');
    expect(localStorage.getItem(storageKey(background))).toBeNull();
  });

  it('closes on Escape and returns focus to its button', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    const button = screen.getByRole('button', { name: background.label });
    await user.click(button);
    await user.keyboard('{Escape}');

    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('closes when the visitor clicks elsewhere', async () => {
    const user = userEvent.setup();
    render(
      <>
        <p>Elsewhere</p>
        <ColorPickers />
      </>,
    );
    await user.click(screen.getByRole('button', { name: background.label }));
    await user.click(screen.getByText('Elsewhere'));
    expect(screen.queryByRole('group', { name: background.label })).toBeNull();
  });

  it('switches the text to light colours on a dark background', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: background.label }));
    pick(document.querySelector('hex-color-picker')!, '#101010');

    expect(root.style.getPropertyValue('color-scheme')).toBe('dark');
    for (const token of ['--ink', '--muted', '--signal', '--danger']) {
      expect(rootContrast(token, '--paper')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('gives the company boxes their own readable text colours', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: card.label }));
    pick(document.querySelector('hex-color-picker')!, '#1e3a8a');

    expect(root).toHaveClass('custom-card');
    expect(rootContrast('--card-ink', '--card')).toBeGreaterThanOrEqual(4.5);
    expect(rootContrast('--card-muted', '--card')).toBeGreaterThanOrEqual(4.5);
  });

  it('removes every text colour override once both colours are reset', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background), '#101010');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue('--ink')).not.toBe('');

    await user.click(screen.getByRole('button', { name: background.label }));
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(root.style.getPropertyValue('--ink')).toBe('');
    expect(root.style.getPropertyValue('color-scheme')).toBe('');
    expect(root).not.toHaveClass('custom-card');
  });

  it('puts an eye-dropper on each swatch, hidden from screen readers', () => {
    render(<ColorPickers />);
    for (const target of colorTargets) {
      const svg = screen.getByRole('button', { name: target.label }).querySelector('svg');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });
});
