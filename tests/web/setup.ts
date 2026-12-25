/**
 * Vitest setup: adds the jest-dom matchers, such as `toBeVisible`, to `expect`, and the browser
 * APIs jsdom lacks that Radix parts use, such as `ResizeObserver` for the slider.
 *
 * @packageDocumentation
 */

import '@testing-library/jest-dom/vitest';
import ResizeObserver from 'resize-observer-polyfill';

globalThis.ResizeObserver ??= ResizeObserver;
