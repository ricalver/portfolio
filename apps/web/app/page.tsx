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
    body: 'Test frameworks for the Prophecy IVR platform at Aspect and the StackPath CDN, written before the tests that use them and run on every build.',
  },
  {
    title: 'Follow the bug down to the packet',
    body: 'Defects traced through SIP, TLS, DNS and HTTP/2 with Wireshark, plus test clients built to misbehave on purpose.',
  },
  {
    title: 'Keep the pipeline fast',
    body: 'Parallel Jenkins and Docker stages for the Webex SDK at Cisco, and a StackPath CDN suite sped up by cutting 10,000+ lines of technical debt.',
  },
  {
    title: 'Grow the team',
    body: 'Recruited and led a team of seven at Aspect. Mentored StackPath engineers on QA practice, onboarding and career growth.',
  },
] as const;

/**
 * The hero's three numbers, each from the resume. In the markup the label comes first, so a
 * screen reader hears "Automated test suite, 10,000+"; the stylesheet shows the number on top.
 */
const highlights = [
  { value: '10,000+', label: 'Automated test suite' },
  { value: '50%+', label: 'Build time reduction' },
  { value: '64', label: 'Config permutations per test' },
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
          <p className="hero-tagline">
            Building test frameworks for voice, messaging and CDN platforms.
          </p>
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
              Download resume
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
