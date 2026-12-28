/**
 * Route `/terms`: the terms of use.
 *
 * @remarks
 * The owner wrote this text; change its wording only when they ask. It describes what the site
 * may do, now or later, so it is broader than what the site does today.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { legalUpdated } from '@/lib/legal';
import { site } from '@/lib/site';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Terms of use',
  description: `The terms for using ${site.domain}.`,
};

/** The terms of use. */
export default function TermsPage() {
  return (
    <div className="shell page legal-page">
      <header className="page-header">
        <h1>Terms of use</h1>
        <p className="legal-updated">
          Last updated <time dateTime={legalUpdated.iso}>{legalUpdated.label}</time>
        </p>
      </header>
      <div className="prose">
        <h2>Acceptance of Terms</h2>
        <p>
          By accessing or using this website, including its interactive demos, test console, and
          contact form (collectively, the &ldquo;Site&rdquo;), you agree to be bound by these Terms
          of Use (&ldquo;Terms&rdquo;) and our <Link href="/privacy">Privacy Policy</Link>, and you
          consent to the call recording, packet capture, and diagnostic logging described below. If
          you do not agree to all of these Terms, do not access or use the Site.
        </p>

        <h2>Eligibility</h2>
        <p>
          You must be at least 18 years old (or the age of legal majority in your jurisdiction) to
          use the interactive telephony demos, CI/CD test console, and contact form on this Site.
        </p>

        <h2>Demo Telemetry, Call Recording &amp; Packet Captures</h2>
        <p>
          To demonstrate real-world VoIP troubleshooting, monitor system health, and prevent abuse,
          interactions with the demo infrastructure are actively logged and recorded:
        </p>
        <ul>
          <li>
            <strong>Call &amp; Media Recording:</strong> Audio streams and calls placed to or from
            the Asterisk, SBC or SIP bridge demo environment may be recorded, processed, and stored
            for quality analysis, call-flow verification, and debugging. Do not transmit sensitive,
            confidential, or personally identifiable information during demo calls.
          </li>
          <li>
            <strong>Packet Captures &amp; Signaling Logs:</strong> Certain diagnostic workflows,
            automated tests, and server sessions generate packet captures (e.g., PCAPs), SIP
            signaling traces, RTP statistics, WebRTC ICE/SDP diagnostics, and server logs.
          </li>
          <li>
            <strong>Connection Metadata &amp; Test Output:</strong> IP addresses, user-agent
            details, timestamps, SIP headers, and test execution outputs triggered through the CI/CD
            console may be logged and displayed in public or semi-public test reports.
          </li>
          <li>
            <strong>Data Handling:</strong> Recorded audio, packet captures, and diagnostic logs are
            used strictly for technical demonstration, debugging, and security monitoring, and are
            periodically purged. See our <Link href="/privacy">Privacy Policy</Link> for additional
            details on retention and data handling.
          </li>
        </ul>

        <h2>Prohibited Activities</h2>
        <p>
          You agree to use this Site (including the WebRTC SIP client, Asterisk, SBC or SIP bridge
          sandbox, CI/CD test runner console, and contact form) solely for lawful, non-commercial
          evaluation and demonstration purposes. You agree not to:
        </p>
        <ul>
          <li>
            <strong>Abuse Telephony &amp; Signaling Infrastructure:</strong> Initiate automated,
            high-volume, or concurrent SIP requests (such as <code>INVITE</code>,{' '}
            <code>REGISTER</code>, or <code>OPTIONS</code> floods), generate synthetic RTP/media
            traffic outside normal interactive demo usage, attempt toll fraud, or use the WebRTC/SIP
            endpoints to relay traffic to unauthorized third-party destinations. You are responsible
            for any call you place to an address outside this Site.
          </li>
          <li>
            <strong>Exhaust Compute or CI/CD Resources:</strong> Trigger excessive, repetitive, or
            scripted test runs in the GitHub Actions test console, or attempt to consume
            disproportionate bandwidth, CPU, or cloud runner minutes.
          </li>
          <li>
            <strong>Probe, Fuzz, or Exploit Systems:</strong> Perform vulnerability scanning, load
            testing, port scanning, credential stuffing, SIP fuzzing, packet injection, or
            denial-of-service (DoS/DDoS) attacks against the Site, Session Border Controller (SBC),
            Asterisk server, SIP bridge, or underlying cloud infrastructure.
          </li>
          <li>
            <strong>Bypass Security Controls:</strong> Circumvent rate limits, authentication
            tokens, WebSocket origin restrictions, TURN/STUN relay controls, or firewall rules.
          </li>
          <li>
            <strong>Transmit Harmful or Unlawful Content:</strong> Transmit malware, malicious
            payloads, spam, phishing links, or harassing, defamatory, or unlawful communications via
            the contact form, audio/media streams, or SIP headers.
          </li>
          <li>
            <strong>Scrape or Misrepresent:</strong> Use bots, scrapers, or automated scripts to
            harvest data from the Site beyond what is permitted by <code>robots.txt</code>, or
            impersonate any person or entity when submitting inquiries or initiating demo sessions.
          </li>
        </ul>
        <p>
          <strong>Enforcement:</strong> Access to the demo environment, SIP/WebRTC endpoints, and
          test console is provided on a best-effort basis and may be rate-limited, suspended, or
          blocked at any time without notice if abusive or anomalous traffic is detected.
        </p>
        <p>
          <strong>Vulnerability Reporting:</strong> Do not test vulnerabilities on the live Site. If
          you discover a security issue, please report it responsibly as outlined in the
          repository&rsquo;s <a href={`${site.repoUrl}/blob/main/SECURITY.md`}>Security Policy</a>.
        </p>

        <h2>No Warranty &amp; Limitation of Liability</h2>
        <p>
          The Site is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; for informational
          and demonstration purposes, without warranties of any kind, express or implied. You use
          the Site at your own discretion and risk. Features, endpoints, and demos may change,
          reset, or go offline at any time, and nothing on this Site constitutes professional or
          legal advice. To the fullest extent permitted by law, the Site Owner shall not be liable
          for any direct, indirect, incidental, or consequential damages arising from your use of,
          or inability to use, the Site.
        </p>

        <h2>Intellectual Property and Open-Source Licensing</h2>
        <ul>
          <li>
            <strong>
              Original Source Code (<a href={`${site.repoUrl}/blob/main/LICENSE`}>MIT License</a>):
            </strong>{' '}
            Unless otherwise noted, the underlying original source code created by the Site Owner
            for this Site is licensed under the MIT License. You may copy, modify, merge, publish,
            distribute, sublicense, and/or sell copies of the original code subject to the
            conditions of the MIT License, provided that the original copyright notice and
            permission notice are included in all copies or substantial portions of the software.
          </li>
          <li>
            <strong>Third-Party Components:</strong> This Site incorporates third-party open-source
            libraries, frameworks, packages, and assets (collectively, &ldquo;Third-Party
            Components&rdquo;). Each Third-Party Component remains the property of its respective
            owner and is governed by its own applicable license terms (such as MIT, Apache 2.0, BSD,
            GPL, or ISC). Nothing in these Terms grants you any rights to Third-Party Components
            beyond what is permitted by their respective licenses.
          </li>
          <li>
            <strong>Non-Code Content and Trademarks:</strong> Except for the open-source code
            explicitly licensed above, all text, graphics, logos/brands, visual designs on the Site
            are the property of the Site Owner or their respective owners and may not be used
            without prior written permission.
          </li>
        </ul>

        <h2>Changes to These Terms</h2>
        <p>
          These Terms may be updated from time to time. Your continued use of the Site after any
          changes take effect constitutes acceptance of the revised Terms.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about these Terms? <Link href="/contact">Contact me</Link>
        </p>
        <p>~ {site.name} (Site Owner)</p>
      </div>
    </div>
  );
}
