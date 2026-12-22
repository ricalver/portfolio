/**
 * Unit tests for turning on smooth scrolling after the first visitor input.
 *
 * @packageDocumentation
 */

import { fireEvent, render } from '@testing-library/react';
import { SmoothScrollAfterInput } from '@/components/layout/SmoothScrollAfterInput';

describe('SmoothScrollAfterInput', () => {
  beforeEach(() => {
    document.documentElement.className = '';
  });

  it('leaves smooth scrolling off until the visitor does something', () => {
    render(<SmoothScrollAfterInput />);
    expect(document.documentElement).not.toHaveClass('smooth-scroll');
  });

  it.each([
    ['a click or tap', () => fireEvent.pointerDown(window)],
    ['a key press', () => fireEvent.keyDown(window, { key: 'Tab' })],
  ])('turns it on after %s', (_name, act) => {
    render(<SmoothScrollAfterInput />);
    act();
    expect(document.documentElement).toHaveClass('smooth-scroll');
  });
});
