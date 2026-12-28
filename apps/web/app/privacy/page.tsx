/**
 * Route `/privacy`: the privacy notice.
 *
 * @remarks
 * Plain language, not legal advice. It goes with the terms of use: both say what the site may
 * collect, now or later, and neither states exact retention periods. Cloudflare adds its Web
 * Analytics script to the live pages; it is not in this repo.
 * Update this page before adding anything that collects data it doesn't cover.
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
  description: `What ${site.domain} collects, why, and how it is handled.`,
};

/** The privacy notice, in plain language. */
export default function PrivacyPage() {
  return (
    <div className="shell page legal-page">
      <header className="page-header">
        <h1>Privacy notice</h1>
        <p className="lede">
          The short version: no cookies, no ads, and only anonymous visitor statistics. The site
          handles what you type into the contact form, calls to the phone demo, which may be
          recorded, and technical details such as your IP address. They are used to reply to you, to
          run and demonstrate the site, and to prevent abuse. They are not sold.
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
          your message and reply to the address you gave. They are not added to any mailing list,
          and not sold.
        </p>
        <p>
          Messages are kept in my mailbox for as long as the conversation is useful, and deleted on
          request.
        </p>
        <p>
          To stop one visitor from flooding my mailbox, the server also keeps your IP address in
          memory for a limited time, with a count of your messages.
        </p>

        <h2>Calls to the phone demo</h2>
        <p>
          Calls to or from the phone demo may be recorded, processed and stored. A recording can
          hold your voice, the keys you press and the demo&rsquo;s own prompts, along with the time
          and length of the call. What you say may also go through speech recognition, so the demo
          can respond to it. Please do not share sensitive or personal information during a call.
        </p>
        <p>
          The demo may also produce signaling logs, call statistics and packet captures, which can
          include your IP address, your browser&rsquo;s name and the call&rsquo;s audio. Recordings,
          captures and logs are used for technical demonstration, quality, debugging and security.
          They are cleared out periodically, and deleted on request. They are not sold.
        </p>
        <p>
          Your browser asks before the phone can use your microphone, and sound is sent only while a
          call is up. When you start a call, the site&rsquo;s server also keeps your IP address in
          memory for a limited time, to limit how often calls can be started. If you would rather
          not be recorded, do not place a call: the rest of the site works without it.
        </p>
        <p>
          The phone can also call SIP addresses outside this site. Those calls go from your browser
          to that address&rsquo;s own server, not through this site&rsquo;s phone system. Whoever
          runs that server can see your IP address and may record the call, and their privacy policy
          applies, not this one.
        </p>
        <p>
          The phone can also keep its own copy of each call, which you can play back or download
          from its recent calls. That copy is made by your browser and held in its memory only, and
          it never leaves your device. Turning it off in the phone&rsquo;s settings changes only
          that copy, not any recording described above.
        </p>

        <h2>Broken-link reports</h2>
        <p>
          If you press &ldquo;Tell me about a broken link&rdquo; on a page-not-found page, the site
          emails me the address you tried and the page you came from, if your browser shares it, so
          I can fix the link. As with contact messages, the server keeps your IP address in memory
          for a limited time, to limit how many reports one visitor can send.
        </p>

        <h2>Test runs</h2>
        <p>
          If you run tests on the test runs page, the site&rsquo;s server asks GitHub to run them
          and passes on which tests and browsers you picked. The server keeps your IP address in
          memory for a limited time, to space out runs. The run itself is public on GitHub, and its
          reports may show connection details and test output, as the{' '}
          <Link href="/terms">terms of use</Link> describe.
        </p>

        <h2>What the server records</h2>
        <p>
          Like most web servers, this site&rsquo;s server keeps a log of requests: your IP address,
          the page asked for, the page you came from, the time, your browser&rsquo;s name and
          similar technical details. The log is used to keep the site running, to find problems and
          to stop abuse, such as a flood of form posts, and is cleared out periodically.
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

        <h2>Script monitoring</h2>
        <p>
          Cloudflare may also watch for unexpected or harmful scripts on these pages. To do that, it
          can ask your browser to report which scripts a page loads and what they connect to, and it
          can note any cookies it sees in the site&rsquo;s traffic. Those reports go to Cloudflare,
          and like any request they carry technical details such as your IP address and your
          browser&rsquo;s name. They are used for security.
        </p>

        <h2>What stays in your browser</h2>
        <p>
          If you pick colors or switch between light and dark mode, your choice is saved in your
          browser&rsquo;s local storage so it is still there next time. The phone saves its settings
          there too, such as its look, size, microphone and recording choices.
        </p>
        <p>
          The phone also keeps a list of your recent calls in the browser&rsquo;s session storage,
          with the address called, the time, how the call ended and its signaling messages. The list
          is for that browser tab only, and older calls drop off it. The list itself is not sent to
          the site, though the site handles the signaling of demo calls as they happen. Clearing
          your browser&rsquo;s site data removes the list and the settings. The site sets no
          cookies.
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
          This notice may be updated as the site changes. The date at the top shows when it last
          changed.
        </p>
      </div>
    </div>
  );
}
