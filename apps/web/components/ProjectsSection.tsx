/**
 * Home page section `#projects`.
 *
 * @packageDocumentation
 */

import { site } from '@/lib/site';

/**
 * Projects in display order. Only finished work is listed; new projects are added as they
 * ship. Status is shown as a word, not by color alone.
 */
export const projects = [
  {
    id: 'portfolio',
    name: 'This site and its test pipeline',
    status: 'Live',
    body: 'Every change to this site runs lint, type checks, Vitest unit tests, Playwright end-to-end tests on Chromium, Firefox, WebKit and two phones, an axe accessibility gate and visual comparisons. Built with Next.js.',
    link: { href: site.repoUrl, label: 'See the code and CI runs' },
  },
] as const;

/** The Projects section of the home page. */
export function ProjectsSection() {
  return (
    <section id="projects" className="shell band section" aria-labelledby="projects-title">
      <header className="section-header" data-reveal>
        <h2 id="projects-title">Projects</h2>
        <p className="lede">
          Work in public. Each project ships with the tests that prove it works.
        </p>
      </header>

      <ul className="project-list">
        {projects.map((project) => (
          <li key={project.id} className="project" data-reveal>
            <div className="project-head">
              <h3 id={`${project.id}-title`}>{project.name}</h3>
              <p className={`status status-${project.status.toLowerCase()}`}>
                <span className="status-dot" aria-hidden="true" />
                {project.status}
              </p>
            </div>
            <p>{project.body}</p>
            {project.link ? (
              <p>
                <a href={project.link.href}>{project.link.label}</a>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
