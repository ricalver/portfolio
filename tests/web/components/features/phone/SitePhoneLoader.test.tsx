/**
 * Unit tests for a phone that does not load: the page stays, and a small card says so.
 *
 * @packageDocumentation
 */

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usePathname } from 'next/navigation';
import { requestPhoneOpen } from '@/apps/sip-phone/core/open-request';
import { PhoneLoadFailed } from '@/components/features/phone/PhoneLoadFailed';
import { SitePhoneLoader } from '@/components/features/phone/SitePhoneLoader';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/') }));
// The app router's version, which Next.js swaps in when it builds the site.
vi.mock('next/dynamic', async () => {
  const { default: dynamic } = await import('next/dist/shared/lib/app-dynamic');
  return { default: dynamic };
});
// As when the phone's file is gone after a deploy.
vi.mock('@/components/features/phone/SitePhone', () => {
  throw new Error('chunk 42 did not load');
});

afterEach(() => vi.restoreAllMocks());

describe('a phone that does not load', () => {
  it('leaves the page as it is', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <>
        <h1>The page</h1>
        <SitePhoneLoader bridgeHost="example.com" />
      </>,
    );
    expect(await screen.findByText('The phone did not load.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The page' })).toBeInTheDocument();
  });

  it('closes, and comes back when a button on the page asks for the phone', async () => {
    render(<PhoneLoadFailed />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('The phone did not load.')).not.toBeInTheDocument();
    act(() => requestPhoneOpen());
    expect(screen.getByText('The phone did not load.')).toBeInTheDocument();
  });

  it('says nothing on the legal pages, which have no phone', () => {
    vi.mocked(usePathname).mockReturnValueOnce('/privacy');
    const { container } = render(<PhoneLoadFailed />);
    expect(container).toBeEmptyDOMElement();
  });
});
