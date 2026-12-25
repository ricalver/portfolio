/**
 * Unit tests for the Projects section.
 *
 * @packageDocumentation
 */

import { render, screen, within } from '@testing-library/react';
import { site } from '@/lib/site';
import { projects, ProjectsSection, statusClass } from '@/components/features/home/ProjectsSection';

describe('ProjectsSection', () => {
  it('lists every project with its name as a heading, live site first', () => {
    render(<ProjectsSection />);
    const items = within(screen.getByRole('region', { name: 'Projects' })).getAllByRole('listitem');
    expect(items).toHaveLength(projects.length);
    expect(
      items.map((item) => within(item).getByRole('heading', { level: 3 }).textContent),
    ).toEqual(projects.map((project) => project.name));
    expect(projects[0]?.status).toBe('Live');
  });

  it('shows past work with its status word and where it was done', () => {
    render(<ProjectsSection />);
    const autobot = screen
      .getAllByRole('listitem')
      .find((item) => within(item).queryByRole('heading', { name: 'Autobot CDN Test Driver' }));
    expect(autobot).toBeDefined();
    const item = within(autobot as HTMLElement);
    expect(item.getByText('Past work')).toHaveClass('status', 'status-past-work');
    expect(item.getByText('StackPath, 2019 to 2023')).toBeInTheDocument();
    expect(item.queryByRole('link')).toBeNull();
  });

  it('links only to the site repo and to background reading', () => {
    render(<ProjectsSection />);
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toContain(site.repoUrl);
    for (const href of hrefs) {
      expect(href === site.repoUrl || href?.startsWith('https://ej.aisc.org/')).toBe(true);
    }
  });
});

describe('statusClass', () => {
  it('turns a status word into a single class name', () => {
    expect(statusClass('Live')).toBe('status-live');
    expect(statusClass('Past work')).toBe('status-past-work');
  });
});
