import Link from 'next/link';
import { CallFlow } from '@/components/CallFlow';
import { site } from '@/lib/site';

const practices = [
  {
    title: 'Build the framework first',
    body: 'At Aspect I designed the test framework for the Prophecy IVR platform and wired it into the build as an early warning. At StackPath I built the libraries that drove a 10,000-test CDN suite.',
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
    title: 'Grow the people around me',
    body: 'I recruited and led a team of seven at Aspect, and mentored engineers at StackPath on QA methods, onboarding and their careers.',
  },
] as const;

export default function HomePage() {
  return (
    <>
      <section className="hero shell" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 id="hero-title">I test the systems that carry calls and content.</h1>
          <p className="lede">
            I am {site.name}, a senior QA automation engineer. For 14 years I have tested real-time
            communications at Voxeo, Aspect and Cisco, and CDN edge services at StackPath.
          </p>
          <div className="actions">
            <Link href="/experience" className="button button-primary">
              See my experience
            </Link>
            <Link href="/contact" className="button button-secondary">
              Send a message
            </Link>
          </div>
        </div>
        <CallFlow />
      </section>

      <section className="shell band" aria-labelledby="practice-title">
        <h2 id="practice-title">How I work</h2>
        <dl className="practice-list">
          {practices.map((item) => (
            <div key={item.title} className="practice">
              <dt>{item.title}</dt>
              <dd>{item.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="shell band repo-band" aria-labelledby="repo-title">
        <h2 id="repo-title">This site is the work sample</h2>
        <div className="prose">
          <p>
            Everything here is public: the Next.js app, its unit, end-to-end, accessibility and
            visual tests, and the CI pipeline that runs them on every change. A browser phone that
            calls a live sample IVR is next, with SIP tests to match.
          </p>
          <p className="actions">
            <a href={site.repoUrl} className="button button-secondary">
              Read the source on GitHub
            </a>
            <Link href="/projects" className="text-link">
              What is built and what is next
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
