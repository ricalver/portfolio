/**
 * Route `/call`: the browser phone, which calls the sample Asterisk IVR (M2). Rendered per
 * request, because the phone is on only where the voice settings are (VOICE_ENABLED); elsewhere
 * the page is not found.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { CallDemo } from '@/components/CallDemo';
import { voiceSettings } from '@/lib/voice/token';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Call the sample IVR',
  description: 'Call a small Asterisk IVR from your browser over WebRTC and try its menu.',
};

/** What each key does on the IVR's main menu (apps/ivr/extensions.conf). */
const menu = [
  { key: '1', does: 'Hear a sample prompt, spoken by Piper text to speech.' },
  { key: '2', does: 'Test your keypad: enter up to eight digits, then press #.' },
  { key: '3', does: 'Echo test: speak and hear yourself. Press # to go back.' },
  { key: '4', does: 'DTMF echo app: it names each key you press. Press 0 to go back.' },
] as const;

/** The browser phone and what the IVR's menu offers. */
export default async function CallPage() {
  await connection();
  if (!voiceSettings().enabled) notFound();
  return (
    <div className="shell page">
      <header className="page-header">
        <h1>Call the sample IVR</h1>
        <p className="lede">
          This phone runs in your browser. It calls a small Asterisk IVR over WebRTC: SIP through a
          bridge that admits one call per token, and audio through a TURN relay that can reach
          Asterisk and nothing else.
        </p>
      </header>
      <div className="flex flex-col items-start gap-8 md:flex-row">
        <CallDemo />
        <section aria-labelledby="menu-title" className="prose min-w-0">
          <h2 id="menu-title">The menu</h2>
          <p>Once the IVR answers, press a key:</p>
          <ul className="mt-0 mb-6 flex list-none flex-col gap-3 p-0">
            {menu.map((item) => (
              <li key={item.key} className="flex items-baseline gap-3">
                <kbd className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border font-mono">
                  {item.key}
                </kbd>
                <span>{item.does}</span>
              </li>
            ))}
          </ul>
          <p>
            Your browser asks for the microphone when you call. Calls end after a little over three
            minutes.
          </p>
        </section>
      </div>
    </div>
  );
}
