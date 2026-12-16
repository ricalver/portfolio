/**
 * Unit tests for the header and footer links.
 *
 * @packageDocumentation
 */

import { render, screen, within } from '@testing-library/react';
import { site } from '@/lib/site';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

vi.mock('next/navigation', () => ({ usePathname: () => '/contact' }));

describe('SiteHeader', () => {
  it('links home, each section and the source repo', () => {
    render(<SiteHeader />);
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: site.name })).toHaveAttribute('href', '/');
    expect(within(header).getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute(
      'href',
      site.repoUrl,
    );
    const nav = within(header).getByRole('navigation', { name: 'Main' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Experience', 'Projects', 'Contact']);
  });

  it('points Experience and Projects at home page sections', () => {
    render(<SiteHeader />);
    expect(screen.getByRole('link', { name: 'Experience' })).toHaveAttribute(
      'href',
      '/#experience',
    );
    expect(screen.getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/#projects');
  });

  it('marks only the current page, never a section link', () => {
    render(<SiteHeader />);
    expect(screen.getByRole('link', { name: 'Contact' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Experience' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Projects' })).not.toHaveAttribute('aria-current');
  });
});

describe('SiteFooter', () => {
  it('links the repo, GitHub and LinkedIn, and never an email or phone', () => {
    render(<SiteFooter />);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute(
      'href',
      site.repoUrl,
    );
    expect(within(footer).getByRole('link', { name: 'GitHub profile' })).toHaveAttribute(
      'href',
      site.githubUrl,
    );
    expect(within(footer).getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
      'href',
      'https://www.linkedin.com/in/richard-calvert-qa/',
    );
    for (const link of within(footer).getAllByRole('link')) {
      expect(link.getAttribute('href')).not.toMatch(/^(mailto|tel):/);
    }
  });
});
