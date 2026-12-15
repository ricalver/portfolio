import { render, screen } from '@testing-library/react';
import ContactPage from './contact/page';
import ExperiencePage from './experience/page';
import NotFound from './not-found';
import HomePage from './page';
import ProjectsPage from './projects/page';
import { experience } from '@/lib/resume';
import { site } from '@/lib/site';

vi.mock('@/app/contact/actions', () => ({ sendMessage: vi.fn() }));

describe.each([
  ['home', HomePage, /I test the systems that carry calls and content/],
  ['experience', ExperiencePage, /^Experience$/],
  ['projects', ProjectsPage, /^Projects$/],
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

describe('experience page', () => {
  it('shows every employer as a level 2 heading, most recent first', () => {
    render(<ExperiencePage />);
    const names = screen
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent ?? '')
      .filter((text) => experience.some((e) => text.startsWith(e.company)));
    expect(names.map((n) => n.replace(/ \(.*\)$/, ''))).toEqual(experience.map((e) => e.company));
  });

  it('gives each role machine-readable dates', () => {
    const { container } = render(<ExperiencePage />);
    // Querying <time> by attribute: it has no implicit ARIA role to find it by.
    const times = container.querySelectorAll('time[datetime]');
    expect(times.length).toBeGreaterThan(0);
    for (const time of times) expect(time.getAttribute('datetime')).toMatch(/^\d{4}-\d{2}$/);
  });
});

describe('projects page', () => {
  it('states each project status in words, not colour alone', () => {
    render(<ProjectsPage />);
    expect(screen.getByText('Live')).toBeVisible();
    expect(screen.getAllByText('Planned')).toHaveLength(2);
  });

  it('links the portfolio project to its source', () => {
    render(<ProjectsPage />);
    expect(screen.getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute(
      'href',
      site.repoUrl,
    );
  });
});
