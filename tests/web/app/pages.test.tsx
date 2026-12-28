/**
 * Unit tests for the routes: one h1 each, the home page sections and their heading outline,
 * project statuses and the scroll reveal markers.
 *
 * @packageDocumentation
 */

import { render, screen, within } from '@testing-library/react';
import ContactPage from '@/app/contact/page';
import NotFound from '@/app/not-found';
import PrivacyPage from '@/app/privacy/page';
import TermsPage from '@/app/terms/page';
import TestsPage from '@/app/tests/page';
import HomePage from '@/app/page';
import { legalUpdated } from '@/lib/legal';
import { experience } from '@/lib/resume';
import { site } from '@/lib/site';

// The tests page asks for its runs once it is open; these tests don't need the answer.
beforeEach(() => vi.stubGlobal('fetch', () => new Promise(() => undefined)));
afterEach(() => vi.unstubAllGlobals());

vi.mock('@/app/contact/actions', () => ({ sendMessage: vi.fn() }));

describe.each([
  ['home', HomePage, /^Senior QA Automation Engineer \| and SDET$/],
  ['contact', ContactPage, /^Let’s talk$/],
  ['not found', NotFound, /^404 Not Found$/],
  ['terms', TermsPage, /^Terms of use$/],
  ['privacy', PrivacyPage, /^Privacy notice$/],
  ['tests', TestsPage, /^Test runs$/],
])('%s page', (_name, Page, heading) => {
  it('has exactly one h1 with the expected text', () => {
    render(<Page />);
    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(heading);
  });
});

describe('contact page', () => {
  it('offers the resume as a download, beside the GitHub and LinkedIn links', () => {
    render(<ContactPage />);
    const resume = screen.getByRole('link', { name: 'Download resume (PDF)' });
    expect(resume).toHaveAttribute('href', site.resumeUrl);
    expect(resume).toHaveAttribute('download');
    expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', site.githubUrl);
    expect(screen.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
      'href',
      site.linkedinUrl,
    );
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

  it('leads the projects with this site, marked live, and lists nothing unfinished', () => {
    render(<HomePage />);
    const projects = screen.getByRole('region', { name: 'Projects' });
    expect(
      within(projects).getByRole('heading', { level: 3, name: 'rcalvert.dev (this website)' }),
    ).toBeVisible();
    expect(within(projects).getByText('Live')).toBeVisible();
    expect(within(projects).queryByText('Planned')).toBeNull();
    expect(
      within(projects).getByRole('link', { name: 'See the code and CI runs' }),
    ).toHaveAttribute('href', site.repoUrl);
  });

  it('names the heading with "and", not the bar, for screen readers', () => {
    render(<HomePage />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Senior QA Automation Engineer and SDET' }),
    ).toBeVisible();
  });

  it('offers the phone and the IVR tests only where the site shows the phone', () => {
    const { unmount } = render(<HomePage />);
    expect(screen.queryByRole('button', { name: 'Call the test IVR' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'See the tests that run against it' })).toBeNull();
    unmount();

    vi.stubEnv('VOICE_ENABLED', 'true');
    render(<HomePage />);
    expect(screen.getByRole('button', { name: 'Call the test IVR' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'See the tests that run against it' })).toHaveAttribute(
      'href',
      '/tests',
    );
    vi.unstubAllEnvs();
  });

  it('leads the hero with the contact and resume buttons and the profile links', () => {
    render(<HomePage />);
    const hero = screen.getByRole('region', { name: /Senior QA Automation Engineer/ });
    expect(within(hero).getByRole('link', { name: 'Get in touch' })).toHaveAttribute(
      'href',
      '/contact',
    );
    const resume = within(hero).getByRole('link', { name: 'Download resume' });
    expect(resume).toHaveAttribute('href', site.resumeUrl);
    expect(resume).toHaveAttribute('download');
    expect(within(hero).getByRole('link', { name: 'GitHub profile' })).toHaveAttribute(
      'href',
      site.githubUrl,
    );
    expect(within(hero).getByRole('link', { name: 'LinkedIn profile' })).toHaveAttribute(
      'href',
      site.linkedinUrl,
    );
    expect(within(hero).queryByRole('link', { name: /experience/i })).toBeNull();
  });

  it('shows the three resume numbers in the hero, each with its label', () => {
    render(<HomePage />);
    const hero = screen.getByRole('region', { name: /Senior QA Automation Engineer/ });
    const terms = within(hero)
      .getAllByRole('term')
      .map((term) => term.textContent);
    const values = within(hero)
      .getAllByRole('definition')
      .map((value) => value.textContent);
    expect(terms).toEqual([
      'Automated test suite',
      'Build time reduction',
      'Config permutations per test',
    ]);
    expect(values).toEqual(['10,000+', '50%+', '64']);
  });

  it('marks blocks for the scroll reveal, but never the hero', () => {
    const { container } = render(<HomePage />);
    expect(container.querySelectorAll('[data-reveal]').length).toBeGreaterThan(10);
    expect(container.querySelector('.hero [data-reveal], .hero[data-reveal]')).toBeNull();
  });
});

describe.each([
  ['terms of use', TermsPage],
  ['privacy notice', PrivacyPage],
])('%s', (_name, Page) => {
  it('says when it last changed, as a machine-readable date', () => {
    render(<Page />);
    const time = screen.getByText(legalUpdated.label);
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('datetime', legalUpdated.iso);
  });

  it('points questions to the contact form, never an email address', () => {
    const { container } = render(<Page />);
    expect(screen.getAllByRole('link', { name: /contact (form|me)/i })[0]).toHaveAttribute(
      'href',
      '/contact',
    );
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it('says that demo calls may be recorded and packets captured', () => {
    const { container } = render(<Page />);
    expect(container).toHaveTextContent(/calls (placed )?to or from the .*may be recorded/i);
    expect(container).toHaveTextContent(/packet captures/i);
  });
});

describe('terms of use', () => {
  it('links the security policy, the license and the privacy notice', () => {
    render(<TermsPage />);
    const main = `${site.repoUrl}/blob/main`;
    expect(screen.getByRole('link', { name: 'Security Policy' })).toHaveAttribute(
      'href',
      `${main}/SECURITY.md`,
    );
    expect(screen.getByRole('link', { name: 'MIT License' })).toHaveAttribute(
      'href',
      `${main}/LICENSE`,
    );
    for (const link of screen.getAllByRole('link', { name: 'Privacy Policy' })) {
      expect(link).toHaveAttribute('href', '/privacy');
    }
  });

  it('makes visitors responsible for calls to addresses outside the site', () => {
    const { container } = render(<TermsPage />);
    expect(container).toHaveTextContent(
      'You are responsible for any call you place to an address outside this Site.',
    );
  });
});

describe('privacy notice', () => {
  it('describes the Cloudflare Web Analytics script and does not deny having analytics', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { name: 'Visitor statistics' })).toBeInTheDocument();
    expect(screen.getByText(/Web Analytics service/)).toBeInTheDocument();
    expect(screen.queryByText(/no analytics/i)).toBeNull();
  });

  it('says that Cloudflare may monitor the scripts on its pages', () => {
    render(<PrivacyPage />);
    const heading = screen.getByRole('heading', { level: 2, name: 'Script monitoring' });
    expect(heading.nextElementSibling).toHaveTextContent(/reports go to Cloudflare/);
  });

  it('names calls and IP addresses in its summary, not only the contact form', () => {
    const { container } = render(<PrivacyPage />);
    const summary = container.querySelector('.lede');
    for (const kind of [/contact form/, /calls/, /IP address/]) {
      expect(summary).toHaveTextContent(kind);
    }
  });

  it('covers calls to addresses outside the site, and what the phone stores', () => {
    const { container } = render(<PrivacyPage />);
    expect(container).toHaveTextContent(/SIP addresses outside this site/);
    expect(container).toHaveTextContent(/phone saves its settings/);
    expect(container).toHaveTextContent(/recent calls in the browser’s session storage/);
  });

  it('says the phone can keep its own copy of a call, which never leaves the device', () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/own copy of each call/)).toHaveTextContent(/never leaves your device/);
  });
});
