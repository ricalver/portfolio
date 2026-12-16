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
  it('links home and each section, and leaves the repo link to the footer', () => {
    render(<SiteHeader />);
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: site.name })).toHaveAttribute('href', '/');
    expect(within(header).queryByRole('link', { name: 'Source on GitHub' })).toBeNull();
    const nav = within(header).getByRole('navigation', { name: 'Main' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Experience', 'Projects', 'Contact']);
  });

  it('shows the site icon as decoration beside the name', () => {
    render(<SiteHeader />);
    const home = screen.getByRole('link', { name: site.name });
    const icon = home.querySelector('img');
    expect(icon).toHaveAttribute('alt', '');
    expect(icon?.getAttribute('src')).toContain('site-icon.png');
  });

  it('has the two colour pickers', () => {
    render(<SiteHeader />);
    expect(screen.getByRole('button', { name: 'Background colour' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Company box colour' })).toBeInTheDocument();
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
