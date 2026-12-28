/**
 * Route `/`, the one-page portfolio.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { FileDown } from 'lucide-react';
import { CallFlow } from '@/components/features/home/CallFlow';
import { CallIvr } from '@/components/features/home/CallIvr';
import { ExperienceSection } from '@/components/features/home/ExperienceSection';
import { ProfileLinks } from '@/components/shared/ProfileLinks';
import { ProjectsSection } from '@/components/features/home/ProjectsSection';
import { ShareMenu } from '@/components/features/home/ShareMenu';
import { Button } from '@/components/ui/button';
import { sharedOpenGraph } from '@/lib/open-graph';
import { site } from '@/lib/site';
import { phoneBridgeHost } from '@/lib/voice/bridge';

/** The home page's link preview says what a visitor can do here; the call demo only where it is on. */
export const metadata: Metadata = {
  openGraph: {
    ...sharedOpenGraph,
    description: `Test frameworks for voice, messaging and CDN platforms. ${
      phoneBridgeHost() === undefined ? 'Run' : 'Call the live IVR demo and run'
    } the tests behind this site.`,
  },
};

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
 * Every block below the hero is marked `data-reveal` for the scroll animation. The button that
 * opens the phone is there only where the root layout shows the phone.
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
              preload
            />
            <ShareMenu />
          </div>
          <div className="hero-name">
            <p>{site.name}</p>
            <ProfileLinks />
          </div>
          <h1 id="hero-title">
            Senior QA Automation Engineer <span aria-hidden="true">|</span>{' '}
            <span className="sr-only">and</span> SDET
          </h1>
          <p className="hero-tagline">
            Building test frameworks for voice, messaging and CDN platforms.
          </p>
          <p className="hero-summary">
            14 years of experience in software testing and automation for APIs, hosted SaaS platform
            infrastructure and tooling, and agile CI/CD pipelines across communications and content
            delivery platforms.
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
            <Button asChild>
              <Link href="/contact">Get in touch</Link>
            </Button>
            <Button asChild variant="outline">
              <a href={site.resumeUrl} download>
                <FileDown className="size-5" aria-hidden="true" />
                Download resume
              </a>
            </Button>
          </div>
        </div>
        <div className="hero-call">
          <CallFlow />
          {phoneBridgeHost() === undefined ? null : <CallIvr />}
        </div>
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
