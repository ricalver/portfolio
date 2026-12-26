/**
 * Route `/privacy`: the privacy notice.
 *
 * @remarks
 * A plain-language draft written for this site, not legal advice. It describes the site as
 * designed: contact messages are emailed to the owner once delivery is switched on (M1b), and
 * the retention periods below must be configured to match when the site is hosted (M1c).
 * Cloudflare adds its Web Analytics script to the live pages; it is not in this repo.
 * Calls to the phone demo are recorded (M2g).
 * Update this page before adding anything else that collects data.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { legalUpdated } from '@/lib/legal';
import { site } from '@/lib/site';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Privacy notice',
  description: `What ${site.domain} collects, why, and for how long.`,
};

/** The privacy notice, in plain language. */
export default function PrivacyPage() {
  return (
    <div className="shell page legal-page">
      <header className="page-header">
        <h1>Privacy notice</h1>
        <p className="lede">
          The short version: no cookies, no ads, and only anonymous visitor statistics. The only
          personal details this site collects are the ones you type into the contact form, and they
          are used only to reply to you. Further, all calls are recorded for quality and security
          purposes.
        </p>
        <p className="legal-updated">
          Last updated <time dateTime={legalUpdated.iso}>{legalUpdated.label}</time>
        </p>
      </header>
      <div className="prose">
        <h2>Who is responsible</h2>
        <p>
          I, {site.name}, run {site.domain} and decide how the information below is used. You can
          reach me through the <Link href="/contact">contact form</Link>.
        </p>

        <h2>What the contact form collects</h2>
        <p>
          When you send a message, the site receives your name, your email address, the job posting
          link if you add one, and your message. It checks them and emails them to me, so I can read
          your message and reply to the address you gave. They are not used for anything else, not
          added to any mailing list, and not sold or shared.
        </p>
        <p>
          Messages are kept in my mailbox for as long as the conversation is useful, and deleted on
          request.
        </p>
        <p>
          To stop one visitor from flooding my mailbox, the server also keeps your IP address in
          memory, with a count of your messages, for up to 24 hours after the first one.
        </p>

        <h2>Calls to the phone demo</h2>
        <p>
          Every call you place with the phone demo is recorded. The recording holds your voice, the
          keys you press and the demo&rsquo;s own prompts, along with the time and length of the
          call. Call recordings are used for quality and security purposes only. No recordings, or
          metrics therein, are sold or shared.
        </p>
        <p>
          Your browser asks before the demo can use your microphone, and sound is sent only while a
          call is up. When you start a call, the site&rsquo;s server keeps your IP address in memory
          for about a minute, to limit how often calls can be started. Recordings are kept for as
          long as they are useful, and deleted on request. If you would rather not be recorded, do
          not place a call: the rest of the site works without it.
        </p>
        <p>
          The phone can also keep its own copy of each call, which you can play back or download
          from its recent calls. That copy is made by your browser and held in its memory only, and
          it never leaves your device. Turning it off in the phone&rsquo;s settings changes only
          that copy, not the recording described above.
        </p>

        <h2>Broken-link reports</h2>
        <p>
          If you press &ldquo;Tell me about a broken link&rdquo; on a page-not-found page, the site
          emails me the address you tried and the page you came from, if your browser shares it, so
          I can fix the link. Nothing about you is included. As with contact messages, the server
          keeps your IP address in memory for up to 24 hours to limit how many reports one visitor
          can send.
        </p>

        <h2>Test runs</h2>
        <p>
          If you run tests on the test runs page, the site&rsquo;s server asks GitHub to run them
          and passes on which tests and browsers you picked, nothing about you. The server keeps
          your IP address in memory for up to twenty minutes to space out runs. The run itself is
          public on GitHub.
        </p>

        <h2>What the server records</h2>
        <p>
          Like most web servers, this site&rsquo;s server keeps a short log of requests: your IP
          address, the page asked for, the time, and your browser&rsquo;s name. The log is used only
          to keep the site running and to stop abuse, such as a flood of form posts, and is deleted
          after 30 days.
        </p>

        <h2>Visitor statistics</h2>
        <p>
          Cloudflare, which carries this site&rsquo;s traffic, adds a small script to each page for
          its Web Analytics service. The script sends Cloudflare the address of the page, the page
          you came from, and how fast the page loaded and responded, so I can see which pages are
          visited and whether they are slow.
        </p>
        <p>
          The script sets no cookies and stores nothing in your browser. Cloudflare says it discards
          your IP address instead of storing it with the statistics, and does not follow visitors
          over time. See{' '}
          <a href="https://developers.cloudflare.com/speed/observatory/rum-beacon/">
            what the script collects
          </a>{' '}
          and{' '}
          <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare&rsquo;s privacy policy</a>.
          A content blocker that stops the script does not affect the rest of the site.
        </p>

        <h2>What stays in your browser</h2>
        <p>
          If you pick colors or switch between light and dark mode, your choice is saved in your
          browser&rsquo;s local storage so it is still there next time. It never leaves your device,
          and clearing your browser&rsquo;s site data removes it. The site sets no cookies.
        </p>

        <h2>Other services</h2>
        <ul>
          <li>
            The profile photo and the build status badge come from GitHub, but the site&rsquo;s
            server fetches them, so your browser does not contact GitHub to show them.
          </li>
          <li>
            The share buttons and the links to GitHub and LinkedIn are ordinary links. Nothing is
            sent to those sites unless you click one, and then their own privacy policies apply.
          </li>
          <li>
            This site is hosted by <a href="https://aws.amazon.com/privacy/">Amazon Web Services</a>{' '}
            fronted by <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a>.
          </li>
        </ul>

        <h2>Your choices</h2>
        <p>
          You can ask what information about you is held, ask for it to be corrected or deleted, or
          object to its use, through the <Link href="/contact">contact form</Link>. Depending on
          where you live, you may also be able to complain to your data protection authority.
        </p>

        <h2>Changes</h2>
        <p>
          This notice will be updated before the site starts collecting anything new. The date at
          the top shows when it last changed.
        </p>
      </div>
    </div>
  );
}
