/**
 * Unit tests for the Projects section.
 *
 * @packageDocumentation
 */

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { site } from '@/lib/site';
import {
  moreProjects,
  projects,
  ProjectsSection,
} from '@/components/features/home/ProjectsSection';

const names = (list: HTMLElement) =>
  within(list)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);

describe('ProjectsSection', () => {
  it('shows the live site first, then the three picked projects', () => {
    render(<ProjectsSection />);
    const [shown] = within(screen.getByRole('region', { name: 'Projects' })).getAllByRole('list');
    expect(names(shown as HTMLElement)).toEqual([
      'rcalvert.dev (this website)',
      'Autobot CDN Test Driver',
      'ProAuto IVR Test Harness',
      'DOA CI/CD Smoke Test',
    ]);
    expect(projects[0]?.status).toBe('Live');
  });

  it('opens and closes the rest with the More Projects button', async () => {
    const user = userEvent.setup();
    render(<ProjectsSection />);
    const button = screen.getByRole('button', { name: 'More Projects' });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(names(screen.getByRole('list', { name: 'More projects' }))).toEqual(
      moreProjects.map((project) => project.name),
    );

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('marks only the live site with a status', () => {
    render(<ProjectsSection />);
    expect(screen.getByText('Live')).toHaveClass('status');
    expect(screen.queryByText('Past work')).toBeNull();
    expect(screen.getByText('StackPath, 2019 to 2023')).toBeInTheDocument();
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
