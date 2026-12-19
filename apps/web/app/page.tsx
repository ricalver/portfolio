/**
 * Route `/`, the one-page portfolio.
 *
 * @packageDocumentation
 */

import Image from 'next/image';
import Link from 'next/link';
import { CallFlow } from '@/components/CallFlow';
import { ExperienceSection } from '@/components/ExperienceSection';
import { ProfileLinks } from '@/components/ProfileLinks';
import { ProjectsSection } from '@/components/ProjectsSection';
import { ShareMenu } from '@/components/ShareMenu';
import { site } from '@/lib/site';

/** The "How I work" points, each backed by something from the resume. */
const practices = [
  {
    title: 'Build the framework first',
    body: 'At Aspect I designed the test framework for the Prophecy IVR platform and ran it in every build as an early warning. At StackPath I built the libraries behind a 10,000-test CDN suite.',
  },
  {
    title: 'Follow the bug down to the packet',
    body: 'Logs, traces and packet captures settle arguments. I have chased defects through SIP, TLS, DNS and HTTP/2 with Wireshark, and written clients that misbehave on purpose.',
  },
  {
    title: 'Keep the pipeline fast',
    body: 'At Cisco I rebuilt the Webex SDK pipeline with parallel Jenkins and Docker stages and cut build times by more than half. A slow suite is a suite people skip.',
  },
  {
    title: 'Grow the team',
    body: 'I recruited and led a team of seven at Aspect, and mentored engineers at StackPath on QA practice, onboarding and their careers.',
  },
] as const;

/**
 * The hero's three numbers, each from the resume. In the markup the label comes first, so a
 * screen reader hears "Automated test suite, 10,000+"; the stylesheet shows the number on top.
 */
const highlights = [
  { value: '10,000+', label: 'Automated test suite' },
  { value: '50%+', label: 'Build time reduction' },
  { value: '100+', label: 'VM test environment' },
] as const;

/**
 * The home page: the hero with the call ladder, How I work, Experience and Projects.
 * Every block below the hero is marked `data-reveal` for the scroll animation.
 */
export default function HomePage() {
  return (
    <>
      <section className="hero shell" aria-labelledby="hero-title">
        <div className="hero-copy">
          <div className="portrait-wrap">
            <Image
              className="portrait"
              src={site.photoUrl}
              alt={`Photo of ${site.name}`}
              width={112}
              height={112}
              priority
            />
            <ShareMenu />
          </div>
          <div className="hero-name">
            <p>{site.name}</p>
            <ProfileLinks />
          </div>
          <h1 id="hero-title">Senior QA Automation Engineer | SDET</h1>
          <p className="hero-tagline">Building test frameworks for complex, distributed systems.</p>
          <p className="hero-summary">
            14 years of experience in API automation, network protocols, test infrastructure and
            CI/CD across communications and content delivery platforms.
          </p>
          <dl className="hero-stats">
            {highlights.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
          <div className="actions">
            <Link href="/contact" className="button button-primary">
              Get in touch
            </Link>
            <a href={site.resumeUrl} download className="button button-secondary button-icon">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 3v5h5M12 11v6M9 14l3 3 3-3" />
              </svg>
              Download résumé
            </a>
          </div>
        </div>
        <CallFlow />
      </section>

      <section className="shell band section" aria-labelledby="practice-title">
        <h2 id="practice-title" data-reveal>
          How I work
        </h2>
        <dl className="practice-list">
          {practices.map((item) => (
            <div key={item.title} className="practice" data-reveal>
              <dt>{item.title}</dt>
              <dd>{item.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <ExperienceSection />
      <ProjectsSection />
    </>
  );
}
