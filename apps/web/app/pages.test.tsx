/**
 * Unit tests for the routes: one h1 each, the home page sections and their heading outline,
 * project statuses and the scroll reveal markers.
 *
 * @packageDocumentation
 */

import { render, screen, within } from '@testing-library/react';
import ContactPage from './contact/page';
import NotFound from './not-found';
import HomePage from './page';
import { experience } from '@/lib/resume';
import { site } from '@/lib/site';

vi.mock('@/app/contact/actions', () => ({ sendMessage: vi.fn() }));

describe.each([
  ['home', HomePage, /I test the systems that carry calls and content/],
  ['contact', ContactPage, /^Send a message$/],
  ['not found', NotFound, /^404 Not Found$/],
])('%s page', (_name, Page, heading) => {
  it('has exactly one h1 with the expected text', () => {
    render(<Page />);
    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(heading);
  });
});

describe('home page sections', () => {
  it('has Experience and Projects sections the header can link to', () => {
    const { container } = render(<HomePage />);
    // Querying by id: the header links target these fragment ids, so the id is the contract.
    for (const id of ['experience', 'projects']) {
      const section = container.querySelector(`section#${id}`);
      expect(section, `section #${id}`).not.toBeNull();
      expect(section).toHaveAccessibleName(id === 'experience' ? 'Experience' : 'Projects');
    }
  });

  it('keeps a sensible heading outline: sections h2, employers h3, roles h4', () => {
    render(<HomePage />);
    const h2s = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(h2s).toEqual(['How I work', 'Experience', 'Projects']);
    const employers = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent ?? '')
      .filter((text) => experience.some((e) => text.startsWith(e.company)));
    expect(employers.map((n) => n.replace(/ \(.*\)$/, ''))).toEqual(
      experience.map((e) => e.company),
    );
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(
      experience.flatMap((e) => e.roles).length,
    );
  });

  it('gives each role machine-readable dates', () => {
    const { container } = render(<HomePage />);
    // Querying <time> by attribute: it has no implicit ARIA role to find it by.
    const times = container.querySelectorAll('time[datetime]');
    expect(times.length).toBeGreaterThan(0);
    for (const time of times) expect(time.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}$/);
  });

  it('states each project status in words, not colour alone', () => {
    render(<HomePage />);
    const projects = screen.getByRole('region', { name: 'Projects' });
    expect(within(projects).getByText('Live')).toBeVisible();
    expect(within(projects).getAllByText('Planned')).toHaveLength(2);
    expect(
      within(projects).getByRole('link', { name: 'Read the source on GitHub' }),
    ).toHaveAttribute('href', site.repoUrl);
  });

  it('marks blocks for the scroll reveal, but never the hero', () => {
    const { container } = render(<HomePage />);
    expect(container.querySelectorAll('[data-reveal]').length).toBeGreaterThan(10);
    expect(container.querySelector('.hero [data-reveal], .hero[data-reveal]')).toBeNull();
  });
});
