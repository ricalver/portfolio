/**
 * Unit tests for the header color pickers. The vanilla-colorful elements are left
 * undefined in jsdom; the tests fire the `color-changed` event they would send.
 *
 * @packageDocumentation
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { contrastRatio, flipLightness, palettes, parseHex, toHex } from '@/lib/contrast';
import { glowKey } from '@/lib/glow';
import {
  ColorPickers,
  colorGroups,
  colorTargets,
  storageKey,
  themeKey,
} from '@/components/layout/ColorPickers';

vi.mock('vanilla-colorful/hex-color-picker.js', () => ({}));
vi.mock('vanilla-colorful/hex-input.js', () => ({}));

const [background, edge] = colorTargets as [
  (typeof colorTargets)[number],
  (typeof colorTargets)[number],
];
/** The background button's name; its panel holds the center and edge pickers. */
const backgroundButton = 'Background color';
const root = document.documentElement;

/** Sends the event the picker element fires when its color changes. */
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

  it('starts closed, with a labeled button for each color', () => {
    render(<ColorPickers />);
    for (const group of colorGroups) {
      const button = screen.getByRole('button', { name: group.label });
      expect(button).toHaveAttribute('aria-expanded', 'false');
    }
    expect(document.querySelector('hex-color-picker')).toBeNull();
  });

  it('opens a panel with the picker, a hex field and a reset icon', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));

    expect(screen.getByRole('button', { name: backgroundButton })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('dialog', { name: backgroundButton })).toBeInTheDocument();
    expect(document.querySelector('hex-color-picker')).not.toBeNull();
    expect(screen.getByLabelText(`${edge.label}, hex value`)).toBeInTheDocument();
    expect(screen.getByLabelText(`${background.label}, hex value`)).toBeInTheDocument();
    const reset = screen.getByRole('button', { name: 'Reset colors' });
    // An icon, not a word: its name comes from aria-label, and the drawing is hidden.
    expect(reset).toHaveTextContent('');
    expect(reset.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(reset).toHaveAttribute('title', 'Reset colors');
  });

  it('sets the CSS variable and remembers the color when the picker changes', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelector('hex-color-picker')!, '#123456');

    expect(root.style.getPropertyValue(background.variable)).toBe('#123456');
    expect(localStorage.getItem(storageKey(background, 'light'))).toBe('#123456');
  });

  it('ignores a value that is not a six-digit hex color', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelector('hex-color-picker')!, 'red; background: url(x)');

    expect(root.style.getPropertyValue(background.variable)).toBe('');
  });

  it('applies a color saved on an earlier visit', () => {
    localStorage.setItem(storageKey(background, 'light'), '#abcdef');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue(background.variable)).toBe('#abcdef');
  });

  it('shows the switch on when dark mode was saved on an earlier visit', () => {
    localStorage.setItem('portfolio:theme', 'dark');
    render(<ColorPickers />);
    expect(root.dataset.theme).toBe('dark');
    expect(screen.getByRole('switch', { name: 'Dark mode' })).toBeChecked();
  });

  it('Reset clears the color and forgets it', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background, 'light'), '#abcdef');
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    await user.click(screen.getByRole('button', { name: 'Reset colors' }));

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
    expect(screen.queryByRole('dialog', { name: backgroundButton })).toBeNull();
  });

  it('switches the text to light colors on a dark background', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelector('hex-color-picker')!, '#101010');

    expect(root.style.getPropertyValue('color-scheme')).toBe('dark');
    for (const token of ['--ink', '--muted', '--signal', '--danger']) {
      expect(rootContrast(token, '--paper')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('has no company box picker: the boxes take the center color', () => {
    render(<ColorPickers />);
    expect(screen.queryByRole('button', { name: 'Company box color' })).toBeNull();
    expect(colorGroups).toHaveLength(1);
  });

  it('forgets a company box color saved by the old box picker', () => {
    localStorage.setItem('portfolio:color:card:light', '#fef08a');
    localStorage.setItem('portfolio:color:card', '#1e3a8a');
    render(<ColorPickers />);
    expect(localStorage.getItem('portfolio:color:card:light')).toBeNull();
    expect(localStorage.getItem('portfolio:color:card')).toBeNull();
    expect(root.style.getPropertyValue('--card')).toBe('');
  });

  it('removes every text color override once both colors are reset', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background, 'light'), '#101010');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue('--ink')).not.toBe('');

    await user.click(screen.getByRole('button', { name: backgroundButton }));
    await user.click(screen.getByRole('button', { name: 'Reset colors' }));
    expect(root.style.getPropertyValue('--ink')).toBe('');
    expect(root.style.getPropertyValue('color-scheme')).toBe('');
  });

  describe('the eyedropper', () => {
    const label = 'Pick background edge color from the screen';

    afterEach(() => vi.unstubAllGlobals());

    /** Stands in for the browser's eyedropper, which needs a real screen to pick from. */
    function stubEyeDropper(open: () => Promise<{ sRGBHex: string }>) {
      vi.stubGlobal(
        'EyeDropper',
        class {
          open = open;
        },
      );
    }

    it('sets its own end of the background to the picked color, and keeps the panel open', async () => {
      stubEyeDropper(() => Promise.resolve({ sRGBHex: '#1F0215' }));
      const user = userEvent.setup();
      render(<ColorPickers />);
      await user.click(screen.getByRole('button', { name: backgroundButton }));
      expect(
        screen.getByRole('button', { name: 'Pick background center color from the screen' }),
      ).toBeVisible();
      await user.click(screen.getByRole('button', { name: label }));

      expect(root.style.getPropertyValue('--paper-edge')).toBe('#1f0215');
      expect(root.style.getPropertyValue('--paper')).toBe('');
      expect(localStorage.getItem(storageKey(edge, 'light'))).toBe('#1f0215');
      expect(screen.getByRole('dialog', { name: backgroundButton })).toBeVisible();
    });

    it('leaves the color alone when the pick is canceled', async () => {
      stubEyeDropper(() => Promise.reject(new DOMException('canceled', 'AbortError')));
      const user = userEvent.setup();
      render(<ColorPickers />);
      await user.click(screen.getByRole('button', { name: backgroundButton }));
      await user.click(screen.getByRole('button', { name: label }));
      expect(root.style.getPropertyValue('--paper-edge')).toBe('');
    });

    it('is left out where the browser has none', async () => {
      const user = userEvent.setup();
      render(<ColorPickers />);
      await user.click(screen.getByRole('button', { name: backgroundButton }));
      expect(screen.queryByRole('button', { name: label })).toBeNull();
    });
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
    // First in the row, so it sits to the left of the two color buttons.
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

  it('carries a picked center into dark mode as the edge, flipped, and back unchanged', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background, 'light'), '#dbeafe');
    render(<ColorPickers />);
    expect(root.style.getPropertyValue('--paper')).toBe('#dbeafe');

    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    expect(root.style.getPropertyValue('--paper-edge')).toBe(
      toHex(flipLightness(parseHex('#dbeafe')!)),
    );
    expect(root.style.getPropertyValue('color-scheme')).toBe('dark');

    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    expect(root.style.getPropertyValue('--paper')).toBe('#dbeafe');
  });

  it('swaps the ends when switching mode, so the center stays the brighter end', async () => {
    const user = userEvent.setup();
    localStorage.setItem(storageKey(background, 'light'), '#ffffff');
    localStorage.setItem(storageKey(edge, 'light'), '#b8c4d4');
    render(<ColorPickers />);
    const brightness = (variable: string) =>
      contrastRatio(parseHex(root.style.getPropertyValue(variable))!, [0, 0, 0]);
    expect(brightness('--paper')).toBeGreaterThan(brightness('--paper-edge'));

    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    expect(root.style.getPropertyValue('--paper')).toBe(toHex(flipLightness(parseHex('#b8c4d4')!)));
    expect(root.style.getPropertyValue('--paper-edge')).toBe(
      toHex(flipLightness(parseHex('#ffffff')!)),
    );
    expect(brightness('--paper')).toBeGreaterThan(brightness('--paper-edge'));

    // Picks of its own in dark mode win, and are not swapped.
    localStorage.setItem(storageKey(background, 'dark'), '#304050');
    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    expect(root.style.getPropertyValue('--paper')).toBe('#304050');
  });

  it('keeps a color picked in dark mode for dark mode only', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('switch', { name: 'Dark mode' }));
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelector('hex-color-picker')!, '#2a0a3a');

    expect(localStorage.getItem(storageKey(background, 'dark'))).toBe('#2a0a3a');
    expect(localStorage.getItem(storageKey(background, 'light'))).toBeNull();
  });

  it('moves a color saved before modes had their own colors', () => {
    localStorage.setItem('portfolio:color:background', '#101010');
    render(<ColorPickers />);
    expect(localStorage.getItem(storageKey(background, 'dark'))).toBe('#101010');
    expect(localStorage.getItem('portfolio:color:background')).toBeNull();
  });

  it('opens two pickers for the background, headed Center and Edge', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));

    const panel = screen.getByRole('dialog', { name: backgroundButton });
    expect(panel.querySelectorAll('hex-color-picker')).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'Center' })).toContainElement(
      screen.getByLabelText(`${background.label}, hex value`),
    );
    expect(screen.getByRole('group', { name: 'Edge' })).toContainElement(
      screen.getByLabelText(`${edge.label}, hex value`),
    );
    expect(screen.getAllByRole('button', { name: 'Reset colors' })).toHaveLength(1);
  });

  it('sets and remembers the edge color from the second picker, leaving the center', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    pick(document.querySelectorAll('hex-color-picker')[1]!, '#2a1040');

    expect(root.style.getPropertyValue('--paper-edge')).toBe('#2a1040');
    expect(localStorage.getItem(storageKey(edge, 'light'))).toBe('#2a1040');
    // Regression: the center used to follow the edge until it was picked too, so dragging one
    // picker moved the other with it.
    expect(root.style.getPropertyValue('--paper')).toBe('');
    expect(localStorage.getItem(storageKey(background, 'light'))).toBeNull();
  });

  it('leaves the edge where it is when only the center is picked', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    const [centerPicker, edgePicker] = document.querySelectorAll('hex-color-picker');
    const edgeBefore = edgePicker!.getAttribute('color');
    pick(centerPicker!, '#101010');
    pick(centerPicker!, '#202020');

    expect(root.style.getPropertyValue('--paper')).toBe('#202020');
    expect(root.style.getPropertyValue('--paper-edge')).toBe('');
    expect(edgePicker!.getAttribute('color')).toBe(edgeBefore);
    // The boxes, painted with the center, still get readable text.
    expect(rootContrast('--card-ink', '--paper')).toBeGreaterThanOrEqual(4.5);
  });

  it('works out the page text from the edge, and the box text from the center', async () => {
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    const [centerPicker, edgePicker] = document.querySelectorAll('hex-color-picker');
    pick(centerPicker!, '#e7e5f0');
    pick(edgePicker!, '#0a123b');

    // A deep edge: the page reads as dark, with light text.
    expect(root.style.getPropertyValue('color-scheme')).toBe('dark');
    for (const token of ['ink', 'muted', 'signal', 'danger']) {
      expect(rootContrast(`--${token}`, '--paper-edge')).toBeGreaterThanOrEqual(4.5);
      expect(rootContrast(`--card-${token}`, '--paper')).toBeGreaterThanOrEqual(4.5);
    }
    // The page text does not try to suit the pale center: it is the plain dark palette.
    expect(root.style.getPropertyValue('--ink')).toBe(palettes.dark.ink);
  });

  it('works out the box text from the center alone, so a pale center gets dark box text', async () => {
    // Regression: with a deep edge, the box text stayed white until the center was almost
    // pure white.
    const user = userEvent.setup();
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    const [centerPicker, edgePicker] = document.querySelectorAll('hex-color-picker');
    pick(edgePicker!, '#0a123b');
    pick(centerPicker!, '#e7e5f0');

    expect(root.style.getPropertyValue('--card-ink')).not.toBe('');
    for (const token of ['ink', 'muted', 'signal', 'danger']) {
      expect(rootContrast(`--card-${token}`, '--paper')).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('Reset clears both background colors in both modes', async () => {
    const user = userEvent.setup();
    for (const target of [background, edge]) {
      localStorage.setItem(storageKey(target, 'light'), '#dbeafe');
      localStorage.setItem(storageKey(target, 'dark'), '#101828');
    }
    render(<ColorPickers />);
    await user.click(screen.getByRole('button', { name: backgroundButton }));
    await user.click(screen.getByRole('button', { name: 'Reset colors' }));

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

  describe('glow center', () => {
    async function openPad() {
      const user = userEvent.setup();
      render(<ColorPickers />);
      await user.click(screen.getByRole('button', { name: backgroundButton }));
      return { user, pad: screen.getByRole('slider', { name: 'Glow center' }) };
    }

    it('starts 10% across and 30% down, and says so', async () => {
      const { pad } = await openPad();
      expect(pad).toHaveAttribute('aria-valuetext', '10% across, 30% down');
      expect(root.style.getPropertyValue('--glow-x')).toBe('');
    });

    it('moves with the arrow keys, further with Shift, and Home puts it back', async () => {
      const { user, pad } = await openPad();
      pad.focus();
      await user.keyboard('{ArrowDown}{ArrowDown}{ArrowLeft}');
      expect(pad).toHaveAttribute('aria-valuetext', '8% across, 34% down');
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
      expect(pad).toHaveAttribute('aria-valuetext', '28% across, 34% down');
      expect(root.style.getPropertyValue('--glow-x')).toBe('28%');
      expect(root.style.getPropertyValue('--glow-y')).toBe('34%');
      expect(JSON.parse(localStorage.getItem(glowKey)!)).toEqual({ x: 28, y: 34, size: 0.8 });

      await user.keyboard('{Home}');
      expect(pad).toHaveAttribute('aria-valuetext', '10% across, 30% down');
      expect(localStorage.getItem(glowKey)).toBeNull();
    });

    it('stops at the edges of the window', async () => {
      const { user, pad } = await openPad();
      pad.focus();
      await user.keyboard('{Shift>}{ArrowUp}{ArrowUp}{ArrowLeft}{/Shift}');
      expect(pad).toHaveAttribute('aria-valuetext', '0% across, 0% down');
    });

    it('follows a drag across the picture', async () => {
      const { pad } = await openPad();
      vi.spyOn(pad, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 100, y: 200, width: 200, height: 100 }),
      );
      fireEvent.pointerDown(pad, { clientX: 150, clientY: 250, pointerId: 1 });
      expect(pad).toHaveAttribute('aria-valuetext', '25% across, 50% down');
      fireEvent.pointerMove(pad, { clientX: 400, clientY: 210, pointerId: 1 });
      expect(pad).toHaveAttribute('aria-valuetext', '100% across, 10% down');
      // Shown as it goes, but saved only once the drag ends.
      expect(root.style.getPropertyValue('--glow-x')).toBe('100%');
      expect(localStorage.getItem(glowKey)).toBeNull();
      fireEvent.pointerUp(pad, { pointerId: 1 });
      expect(JSON.parse(localStorage.getItem(glowKey)!)).toEqual({ x: 100, y: 10, size: 0.8 });
      // Once let go, moving over the picture does nothing.
      fireEvent.pointerMove(pad, { clientX: 100, clientY: 200, pointerId: 1 });
      expect(pad).toHaveAttribute('aria-valuetext', '100% across, 10% down');
    });

    it('applies a glow saved on an earlier visit, and Reset puts it back', async () => {
      localStorage.setItem(glowKey, JSON.stringify({ x: 20, y: 66, size: 1 }));
      const { user, pad } = await openPad();
      expect(root.style.getPropertyValue('--glow-x')).toBe('20%');
      expect(pad).toHaveAttribute('aria-valuetext', '20% across, 66% down');

      await user.click(screen.getByRole('button', { name: 'Reset colors' }));
      expect(localStorage.getItem(glowKey)).toBeNull();
      expect(root.style.getPropertyValue('--glow-x')).toBe('');
      expect(pad).toHaveAttribute('aria-valuetext', '10% across, 30% down');
    });
  });

  describe('glow radius', () => {
    it('is a labeled slider from 50% to 200% that starts at 80%', async () => {
      const user = userEvent.setup();
      render(<ColorPickers />);
      await user.click(screen.getByRole('button', { name: backgroundButton }));
      const radius = screen.getByRole('slider', { name: 'Radius' });
      expect(radius).toHaveAttribute('min', '50');
      expect(radius).toHaveAttribute('max', '200');
      expect(radius).toHaveValue('80');
      expect(radius).toHaveAttribute('aria-valuetext', '80%');
    });

    it('sets and remembers the size, keeping the center', async () => {
      const user = userEvent.setup();
      localStorage.setItem(glowKey, JSON.stringify({ x: 20, y: 66, size: 1 }));
      render(<ColorPickers />);
      await user.click(screen.getByRole('button', { name: backgroundButton }));
      fireEvent.change(screen.getByRole('slider', { name: 'Radius' }), {
        target: { value: '150' },
      });

      expect(root.style.getPropertyValue('--glow-size')).toBe('1.5');
      expect(JSON.parse(localStorage.getItem(glowKey)!)).toEqual({ x: 20, y: 66, size: 1.5 });
      expect(screen.getByText('150%')).toBeInTheDocument();
    });

    it('goes back to 80% on Reset', async () => {
      const user = userEvent.setup();
      localStorage.setItem(glowKey, JSON.stringify({ size: 0.5 }));
      render(<ColorPickers />);
      await user.click(screen.getByRole('button', { name: backgroundButton }));
      await user.click(screen.getByRole('button', { name: 'Reset colors' }));
      expect(screen.getByRole('slider', { name: 'Radius' })).toHaveValue('80');
      expect(root.style.getPropertyValue('--glow-size')).toBe('');
    });
  });
});
