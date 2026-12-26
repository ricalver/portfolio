/**
 * Home page section `#projects`.
 *
 * @packageDocumentation
 */

import { ChevronDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { site } from '@/lib/site';

/** A link shown under a project's description. */
export interface ProjectLink {
  /** Where the link goes. */
  readonly href: string;
  /** The visible link text. */
  readonly label: string;
}

/** One entry in the Projects list. */
export interface Project {
  /** Stable id, also used for the heading id. */
  readonly id: string;
  /** The project name, shown as the heading. */
  readonly name: string;
  /** Set on work that is running now, shown as a word next to the name. */
  readonly status?: 'Live';
  /** Where and when the work was done, such as "StackPath, 2019 to 2023". */
  readonly context?: string;
  /** What the project does, in one short paragraph. */
  readonly body: string;
  /** An optional link to the code or to background reading. */
  readonly link?: ProjectLink;
}

/**
 * The projects always on show: the live site first, then past work, newest first. Only finished
 * work is listed. Past work comes from former employers, so it carries no code links and leaves
 * out customer names and internal hostnames.
 */
export const projects: readonly Project[] = [
  {
    id: 'portfolio',
    name: 'rcalvert.dev (this website)',
    status: 'Live',
    body: 'A sample IVR on Asterisk that takes calls from the browser over WebRTC, through a SIP bridge that admits one call per token. In CI, pytest and SIPp call every branch of the IVR, more calls go through the bridge, and each recording is compared with a reference. Playwright then calls it from the browser phone. The site around it is built with Next.js and has its own unit, end-to-end, accessibility and visual tests.',
    link: { href: site.repoUrl, label: 'See the code and CI runs' },
  },
  {
    id: 'autobot',
    name: 'Autobot CDN Test Driver',
    context: 'StackPath, 2019 to 2023',
    body: 'Ruby and RSpec framework behind the CDN suite of 10,000+ tests. It pushes edge configs only when they drift and runs mock origins that return chosen cache headers, compression and redirects. It drives HTTP/1.1, HTTP/2 and WebSocket traffic across 25 suites covering caching, origin pull and shielding, purge, URL signing and edge scripting. Results report to TestRail.',
  },
  {
    id: 'proauto',
    name: 'ProAuto IVR Test Harness',
    context: 'Aspect, 2015',
    body: 'Python harness that tests a voice platform build on many machines in parallel. It provisions OpenStack or EC2 machines through Chef, deploys test apps and places tagged test calls. Each pass is confirmed by finding its tag in the Splunk logs. Results are stored in MySQL and sent as an email report.',
  },
  {
    id: 'doa-smoke-test',
    name: 'DOA CI/CD Smoke Test',
    context: 'Voxeo and Aspect, 2014 to 2016',
    body: 'A “dead on arrival” gate for every new IVR platform build on Windows and Linux. It runs a fresh server install, a fresh developer install and an upgrade from the last public release. Then it starts the services and places DTMF and speech test calls. On failure it collects the logs, and it posts every result to the build status chat.',
  },
];

/** Past work behind the "More Projects" button, newest first. */
export const moreProjects: readonly Project[] = [
  {
    id: 'webex-load-test',
    name: 'Webex Load Test Tooling',
    context: 'Cisco, 2018',
    body: 'Locust load tests for the Webex public REST API, covering messages, rooms, webhooks, bots and JWT guest logins. Runs as a distributed Docker swarm, locally or on AWS ECS with Terraform. Includes generators for room and Elasticsearch test data, bot rate-limit tests and CSV result export.',
  },
  {
    id: 'jira-webex-bot',
    name: 'Jira-Webex Chatbot',
    context: 'Cisco, 2017',
    body: 'Node.js bot that files Jira tickets from Webex chat. A mention like “new bug [OPS] Login fails on Safari” creates the ticket and matches the sender’s email to set the reporter. It lists the valid issue types when the one given is wrong. Deployed serverless on AWS.',
  },
  {
    id: 'chef-test-environments',
    name: 'Chef Test Environment Management',
    context: 'Aspect, 2015',
    body: 'Chef roles, environments and templates that set up a test lab for any build on demand. A template fills in the build and log host, then uploads the environment with knife. A Ruby script creates servers on OpenStack, EC2 or bare metal with the right roles, including W3C conformance-mode configs.',
  },
  {
    id: 'ivr-load-caller',
    name: 'IVR Load Test Call Flow Tool',
    context: 'Voxeo, 2013',
    body: 'CCXML load caller that places outbound SIP calls and acts out callers from XML scripts, using text-to-speech, DTMF and recorded audio with randomized timing. Matching CCXML, VoiceXML and CallXML apps on the far end test call recording, transfers and joins under load. Live call counts go to a counter service.',
  },
  {
    id: 'bolt-group-calculator',
    name: 'Steel Bolt Group Calculator',
    context: 'Structural engineering',
    body: 'Excel and VBA tool that sizes eccentrically loaded bolt groups with the instantaneous center of rotation method. Instead of the static elastic method, it iterates to find the true center of rotation and the group’s ultimate capacity, the same approach behind the AISC eccentric load tables.',
    link: {
      href: 'https://ej.aisc.org/index.php/engj/article/download/378/377',
      label: 'Read about the method (AISC Engineering Journal, PDF)',
    },
  },
  {
    id: 'member-selector',
    name: 'Member Selector',
    context: 'Structural engineering',
    body: 'Database of common structural steel members and their section properties, with a filter widget that picks members by size and property limits. Its results feed straight into automated design calculations.',
  },
];

/** One project's tile; `reveal` tilts it up as it scrolls into view. */
function ProjectTile({
  project,
  reveal = false,
}: {
  readonly project: Project;
  readonly reveal?: boolean;
}) {
  return (
    <li
      className={project.status ? 'project project-featured' : 'project'}
      data-reveal={reveal ? '' : undefined}
    >
      <div className="project-head">
        <h3 id={`${project.id}-title`}>{project.name}</h3>
        {project.status ? (
          <Badge asChild variant="secondary" className="status gap-1.5 px-2.5 text-sm">
            <p>
              <span className="status-dot" aria-hidden="true" />
              {project.status}
            </p>
          </Badge>
        ) : null}
      </div>
      {project.context ? <p className="project-context">{project.context}</p> : null}
      <p>{project.body}</p>
      {project.link ? (
        <p>
          <a href={project.link.href}>{project.link.label}</a>
        </p>
      ) : null}
    </li>
  );
}

/**
 * The Projects section of the home page. The projects under "More Projects" stay in the page
 * while they are hidden, so search engines and visitors without JavaScript get them too.
 */
export function ProjectsSection() {
  return (
    <section id="projects" className="shell band section" aria-labelledby="projects-title">
      <header className="section-header" data-reveal>
        <h2 id="projects-title">Projects</h2>
      </header>

      <ul className="project-list">
        {projects.map((project) => (
          <ProjectTile key={project.id} project={project} reveal />
        ))}
      </ul>

      <Collapsible className="more-projects">
        <CollapsibleTrigger asChild>
          <Button variant="outline" className="group" data-needs-script>
            More Projects
            <ChevronDown
              className="transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent forceMount>
          {/* Radix turns transitions off on its own element while it measures it, so the one
              that opens the list is on this element inside it. */}
          <div className="more-projects-content" data-collapsed>
            <div className="more-projects-slide">
              <ul className="project-list" aria-label="More projects">
                {moreProjects.map((project) => (
                  <ProjectTile key={project.id} project={project} />
                ))}
              </ul>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
