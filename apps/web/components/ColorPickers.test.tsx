/**
 * Unit tests for the header colour pickers. The vanilla-colorful elements are left
 * undefined in jsdom; the tests fire the `color-changed` event they would send.
 *
 * @packageDocumentation
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { contrastRatio, flipLightness, parseHex, toHex } from '@/lib/contrast';
import { ColorPickers, colorGroups, colorTargets, storageKey, themeKey } from './ColorPickers';

vi.mock('vanilla-colorful/hex-color-picker.js', () => ({}));
vi.mock('vanilla-colorful/hex-input.js', () => ({}));

const [background, edge, card] = colorTargets as [
  (typeof colorTargets)[number],
  (typeof colorTargets)[number],
  (typeof colorTargets)[number],
];
/** The background button's name; its panel holds the centre and edge pickers. */
const backgroundButton = 'Background colour';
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
    root.removeAttribute('data-theme');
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
    for (const group of colorGroups) {
      const button = screen.getByRole('button', { name: group.label });
      expect(button).toHaveAttribute('aria-expanded', 'false');
    }
    expect(document.querySelector('hex-color-picker')).toBeNull();
  });

  it('opens a panel with the picker, a hex field and Reset', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));

    expect(screen.getByRole('button', { name: backgroundButton })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('group', { name: backgroundButton })).toBeInTheDocument();
    expect(document.querySelector('hex-color-picker')).not.toBeNull();
    expect(screen.getByLabelText(`${edge.label}, hex value`)).toBeInTheDocument();
    expect(screen.getByLabelText(`${background.label}, hex value`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });

  it('sets the CSS variable and remembers the colour when the picker changes', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: card.label }));
    pick(document.querySelector('hex-color-picker')!, '#123456');

    expect(root.style.getPropertyValue(card.variable)).toBe('#123456');
    expect(localStorage.getItem(storageKey(card, 'light'))).toBe('#123456');
  });

  it('ignores a value that is not a six-digit hex colour', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: card.label }));
    pick(document.querySelector('hex-color-picker')!, 'red; background: url(x)');

    expect(root.style.getPropertyValue(card.variable)).toBe('');
  });

  it('applies a colour saved on an earlier visit', () => {
    localStorage.setItem(storageKey(background, 'light'), '#abcdef');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue(background.variable)).toBe('#abcdef');
  });

  it('Reset clears the colour and forgets it', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background, 'light'), '#abcdef');
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    await user.click(screen.getByRole('button', { name: 'Reset' }));

    expect(root.style.getPropertyValue(background.variable)).toBe('');
    expect(localStorage.getItem(storageKey(background, 'light'))).toBeNull();
  });

  it('closes on Escape and returns focus to its button', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    const button = screen.getByRole('button', { name: backgroundButton });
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
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    await user.click(screen.getByText('Elsewhere'));
    expect(screen.queryByRole('group', { name: backgroundButton })).toBeNull();
  });

  it('switches the text to light colours on a dark background', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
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
    localStorage.setItem(storageKey(background, 'light'), '#101010');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue('--ink')).not.toBe('');

    await user.click(screen.getByRole('button', { name: backgroundButton }));
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(root.style.getPropertyValue('--ink')).toBe('');
    expect(root.style.getPropertyValue('color-scheme')).toBe('');
    expect(root).not.toHaveClass('custom-card');
  });

  it('puts an eye-dropper on each swatch, hidden from screen readers', () => {
    render(<ColorPickers />);
    for (const group of colorGroups) {
      const svg = screen.getByRole('button', { name: group.label }).querySelector('svg');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('has a dark mode switch before the pickers that starts off in light mode', () => {
    render(<ColorPickers />);
    expect(screen.getByRole('switch', { name: 'Dark mode' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    // First in the row, so it sits to the left of the two colour buttons.
    const row = screen.getByRole('switch', { name: 'Dark mode' }).parentElement!;
    expect(row.firstElementChild).toBe(screen.getByRole('switch', { name: 'Dark mode' }));
  });

  it('switches to dark mode and back, and remembers the choice', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    const toggle = screen.getByRole('switch', { name: 'Dark mode' });

    await user.click(toggle);
    expect(root.dataset.theme).toBe('dark');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(themeKey)).toBe('dark');

    await user.click(toggle);
    expect(root.dataset.theme).toBe('light');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('applies a mode saved on an earlier visit', () => {
    localStorage.setItem(themeKey, 'dark');
    render(<ColorPickers />);
    expect(root.dataset.theme).toBe('dark');
  });

  it('carries a picked colour into dark mode as its dark counterpart, and back unchanged', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background, 'light'), '#dbeafe');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue('--paper')).toBe('#dbeafe');

    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    expect(root.style.getPropertyValue('--paper')).toBe(toHex(flipLightness(parseHex('#dbeafe')!)));
    expect(root.style.getPropertyValue('color-scheme')).toBe('dark');

    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    expect(root.style.getPropertyValue('--paper')).toBe('#dbeafe');
  });

  it('keeps a colour picked in dark mode for dark mode only', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelector('hex-color-picker')!, '#2a0a3a');

    expect(localStorage.getItem(storageKey(background, 'dark'))).toBe('#2a0a3a');
    expect(localStorage.getItem(storageKey(background, 'light'))).toBeNull();
  });

  it('Reset clears the colour in both modes', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(card, 'light'), '#fef08a');
    localStorage.setItem(storageKey(card, 'dark'), '#1e3a8a');
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: card.label }));
    await user.click(screen.getByRole('button', { name: 'Reset' }));

    expect(localStorage.getItem(storageKey(card, 'light'))).toBeNull();
    expect(localStorage.getItem(storageKey(card, 'dark'))).toBeNull();
    expect(root.style.getPropertyValue('--card')).toBe('');
  });

  it('moves a colour saved before modes had their own colours', () => {
    localStorage.setItem('portfolio:color:background', '#101010');
    render(<ColorPickers />);
    expect(localStorage.getItem(storageKey(background, 'dark'))).toBe('#101010');
    expect(localStorage.getItem('portfolio:color:background')).toBeNull();
  });

  it('opens two pickers for the background, headed Centre and Edge', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));

    const panel = screen.getByRole('group', { name: backgroundButton });
    expect(panel.querySelectorAll('hex-color-picker')).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'Centre' })).toContainElement(
      screen.getByLabelText(`${background.label}, hex value`),
    );
    expect(screen.getByRole('group', { name: 'Edge' })).toContainElement(
      screen.getByLabelText(`${edge.label}, hex value`),
    );
    expect(screen.getAllByRole('button', { name: 'Reset' })).toHaveLength(1);
  });

  it('gives the company box panel one picker, with no heading', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: card.label }));

    expect(document.querySelectorAll('hex-color-picker')).toHaveLength(1);
    expect(screen.queryByText('Centre')).toBeNull();
  });

  it('sets and remembers the edge colour from the second picker', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelectorAll('hex-color-picker')[1]!, '#2a1040');

    expect(root.style.getPropertyValue('--paper-edge')).toBe('#2a1040');
    expect(localStorage.getItem(storageKey(edge, 'light'))).toBe('#2a1040');
    // The centre was not picked, so it follows the edge (twice as bright, same hue) and is
    // not saved.
    expect(root.style.getPropertyValue('--paper')).toBe('#542080');
    expect(localStorage.getItem(storageKey(background, 'light'))).toBeNull();
  });

  it('derives the edge from a picked centre, so a dark centre gets a dark edge', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelector('hex-color-picker')!, '#101010');

    expect(root.style.getPropertyValue('--paper-edge')).toBe('#080808');
    expect(rootContrast('--ink', '--paper')).toBeGreaterThanOrEqual(4.5);
    expect(rootContrast('--ink', '--paper-edge')).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps every text colour readable on both ends of a picked gradient', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    const [centrePicker, edgePicker] = document.querySelectorAll('hex-color-picker');
    pick(centrePicker!, '#7a3cff');
    pick(edgePicker!, '#120826');

    expect(root.style.getPropertyValue('color-scheme')).toBe('dark');
    for (const token of ['--ink', '--muted', '--signal', '--danger']) {
      expect(rootContrast(token, '--paper')).toBeGreaterThanOrEqual(4.5);
      expect(rootContrast(token, '--paper-edge')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('Reset clears both background colours in both modes', async () => {
    const user = userEvent.setup();
    for (const target of [background, edge]) {
      localStorage.setItem(storageKey(target, 'light'), '#dbeafe');
      localStorage.setItem(storageKey(target, 'dark'), '#101828');
    }
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    await user.click(screen.getByRole('button', { name: 'Reset' }));

    for (const target of [background, edge]) {
      expect(localStorage.getItem(storageKey(target, 'light'))).toBeNull();
      expect(localStorage.getItem(storageKey(target, 'dark'))).toBeNull();
      expect(root.style.getPropertyValue(target.variable)).toBe('');
    }
  });

  it('paints the background swatch as the gradient', () => {
    render(<ColorPickers />);
    const swatch = screen.getByRole('button', { name: backgroundButton }).firstElementChild!;
    expect((swatch as HTMLElement).style.background).toMatch(
      /radial-gradient\(.*var\(--paper\).*var\(--paper-edge\)/,
    );
  });
});
