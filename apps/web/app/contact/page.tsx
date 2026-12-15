import type { Metadata } from 'next';
import { ContactForm } from '@/components/ContactForm';
import { site } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Contact',
  description: `Send ${site.name} a message about a role or a project.`,
};

export default function ContactPage() {
  return (
    <div className="shell page contact-page">
      <header className="page-header">
        <h1>Send a message</h1>
        <p className="lede">
          Hiring for QA automation, SIP and WebRTC testing, or test infrastructure? Tell me about
          the role and I will reply by email.
        </p>
      </header>
      <ContactForm />
    </div>
  );
}
