/**
 * Unit tests for the 404 page's broken-link report, driven like a user with `userEvent`.
 * `fetch` is stubbed so no request leaves the test.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrokenLinkReport } from '@/components/features/broken-link/BrokenLinkReport';

describe('BrokenLinkReport', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.history.pushState({}, '', '/old-page?ref=talk#top');
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://example.com/post');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/');
  });

  it('is a button, not a link to the contact form, once the page has loaded', () => {
    render(<BrokenLinkReport />);
    expect(screen.getByRole('button', { name: 'Tell me about a broken link' })).toBeEnabled();
    expect(screen.queryByRole('link', { name: /broken link/ })).toBeNull();
  });

  it('posts the missing address and referrer, then thanks the visitor and takes focus', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(Response.json({ status: 'sent' }));
    render(<BrokenLinkReport />);

    await user.click(screen.getByRole('button', { name: 'Tell me about a broken link' }));

    const thanks = await screen.findByText(/the link is reported/);
    expect(thanks).toHaveFocus();
    expect(screen.queryByRole('button')).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/broken-link');
    expect(init?.method).toBe('POST');
    // The fragment stays in the browser: it is never sent to a server.
    expect(JSON.parse(String(init?.body))).toEqual({
      path: '/old-page?ref=talk',
      referrer: 'https://example.com/post',
    });
  });

  it('shows "Sending…" and stops a second press while the report is on its way', async () => {
    const user = userEvent.setup();
    let answer: (response: Response) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    render(<BrokenLinkReport />);

    await user.click(screen.getByRole('button', { name: 'Tell me about a broken link' }));
    const sending = screen.getByRole('button', { name: 'Sending…' });
    expect(sending).toBeDisabled();
    answer(Response.json({ status: 'sent' }));
    expect(await screen.findByText(/the link is reported/)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    ['an error answer', () => fetchMock.mockResolvedValueOnce(Response.json({}, { status: 500 }))],
    ['no answer at all', () => fetchMock.mockRejectedValueOnce(new TypeError('offline'))],
  ])('says it did not send after %s and offers another try', async (_case, fail) => {
    const user = userEvent.setup();
    fail();
    render(<BrokenLinkReport />);

    await user.click(screen.getByRole('button', { name: 'Tell me about a broken link' }));

    expect(await screen.findByText(/didn’t send/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'contact form' })).toHaveAttribute('href', '/contact');
    expect(screen.getByRole('button', { name: 'Tell me about a broken link' })).toBeEnabled();
  });

  it('tells a visitor past the limit to come back tomorrow', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(Response.json({ status: 'limited' }, { status: 429 }));
    render(<BrokenLinkReport />);

    await user.click(screen.getByRole('button', { name: 'Tell me about a broken link' }));

    expect(await screen.findByText(/didn’t send.*Try again tomorrow/)).toBeVisible();
  });
});
