/**
 * Route `/contact`.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import { ContactForm } from '@/components/ContactForm';
import { site } from '@/lib/site';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Contact',
  description: `Send ${site.name} a message about a role or a project.`,
};

/** The contact page: a short invitation and the form. */
export default function ContactPage() {
  return (
    <div className="shell page contact-page">
      <header className="page-header">
        <h1>Let’s talk</h1>
        <p className="lede">
          Hiring for QA automation, SIP and WebRTC testing, or test infrastructure? Tell me about
          the role and I’ll get back to you by email.
        </p>
      </header>
      <ContactForm />
    </div>
  );
}
