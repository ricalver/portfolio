/**
 * Unit tests for the header colour pickers. The vanilla-colorful elements are left
 * undefined in jsdom; the tests fire the `color-changed` event they would send.
 *
 * @packageDocumentation
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  });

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
});
