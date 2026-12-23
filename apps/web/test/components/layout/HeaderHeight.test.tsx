/**
 * Unit tests for HeaderHeight.
 *
 * @packageDocumentation
 */

import { render } from '@testing-library/react';
import { HeaderHeight } from '@/components/layout/HeaderHeight';

describe('HeaderHeight', () => {
  it('sets --header-height to the header height and removes it on unmount', () => {
    const header = document.createElement('header');
    header.className = 'site-header';
    Object.defineProperty(header, 'offsetHeight', { value: 97 });
    document.body.append(header);

    const { unmount } = render(<HeaderHeight />);
    expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('97px');

    unmount();
    expect(document.documentElement.style.getPropertyValue('--header-height')).toBe('');
    header.remove();
  });
});
