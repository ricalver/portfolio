import type { Metadata } from 'next';
import { site } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Projects',
  description: 'This portfolio repo, its test suite, and the browser SIP phone coming next.',
};

const projects = [
  {
    id: 'portfolio',
    name: 'This portfolio and its test suite',
    status: 'Live',
    body: 'A Next.js site in a pnpm monorepo. Every change runs lint, type checks, Vitest unit tests, Playwright end-to-end tests on Chromium, Firefox, WebKit and a phone viewport, an axe accessibility gate and visual comparisons.',
    link: { href: site.repoUrl, label: 'Source on GitHub' },
  },
  {
    id: 'sip-phone',
    name: 'Browser SIP phone and sample IVR',
    status: 'Planned',
    body: 'A WebRTC phone in this site that calls a sample Asterisk IVR through a locked-down SIP bridge. SIPp scenarios driven by pytest, and a Playwright test that places a real call and presses keys.',
    link: null,
  },
  {
    id: 'security',
    name: 'Security and load testing',
    status: 'Planned',
    body: 'OWASP ZAP and SIP scans against this project’s own stack, Lighthouse budgets, and k6 and SIPp load profiles, with the reports published here.',
    link: null,
  },
] as const;

export default function ProjectsPage() {
  return (
    <div className="shell page">
      <header className="page-header">
        <h1>Projects</h1>
        <p className="lede">
          The repo behind this site is the project. It grows in milestones, and each one adds a
          capability and the tests that prove it.
        </p>
      </header>

      <ul className="project-list">
        {projects.map((project) => (
          <li key={project.id} className="project">
            <div className="project-head">
              <h2 id={`${project.id}-title`}>{project.name}</h2>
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
    </div>
  );
}
