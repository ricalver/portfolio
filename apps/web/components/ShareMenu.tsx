'use client';

/**
 * The share button on the profile photo, with share links from react-share.
 *
 * @packageDocumentation
 */
import { useEffect, useId, useRef, useState } from 'react';
import {
  EmailIcon,
  EmailShareButton,
  FacebookIcon,
  FacebookShareButton,
  LinkedinIcon,
  LinkedinShareButton,
  XIcon,
  XShareButton,
  canNativeShare,
  shareNative,
} from 'react-share';
import { site } from '@/lib/site';

/** The address every share points at: the live site, never the address being browsed. */
export const shareUrl = `https://${site.domain}/`;

// The role mid-sentence: "Senior QA ..." becomes "senior QA ...", keeping "QA" in capitals.
const role = site.role.charAt(0).toLowerCase() + site.role.slice(1);

/** The text that goes with a share where the network takes some. */
export const shareText = `${site.name}, ${role}`;

/**
 * The email a visitor sends with "Share by email", written like a short personal referral:
 * why they are sending it, who it is about, then the link (react-share adds the link after
 * the body). It names the owner rather than using pronouns, and the visitor can edit it in
 * their mail app before sending.
 */
export const shareEmail = {
  subject: `Worth a look: ${site.name}, ${role}`,
  body:
    `I came across ${site.name}'s portfolio and thought you might find it interesting. ` +
    `${site.name.split(' ')[0]} is a ${role} with 14 years of testing ` +
    'real-time communications and CDN edge services, and the site itself is built and ' +
    'tested in the open on GitHub.',
  separator: '\n\n',
} as const;

/**
 * A small round button at the bottom right of the profile photo. Pressing it opens a menu of
 * share links (LinkedIn, X, Facebook, email), a copy-link button and, where the device has
 * one, its own share sheet. Each network opens in a popup only when its button is pressed, so
 * nothing loads from those networks until then. Escape or a click outside closes the menu.
 */
export function ShareMenu() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [native, setNative] = useState(false);
  const menuId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Outside clicks and Escape close the menu. Escape is heard on the whole document because
  // Safari does not focus a button when it is clicked.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      setCopied(false);
      setNative(canNativeShare({ url: shareUrl, title: shareText }));
    }
    setOpen(!open);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="share" ref={wrapper}>
      <button
        ref={button}
        type="button"
        className="share-button"
        aria-label="Share this page"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
        </svg>
      </button>
      {open ? (
        <div id={menuId} className="share-panel" role="group" aria-label="Share this page">
          <ul className="share-list">
            <li>
              <LinkedinShareButton url={shareUrl} aria-label="Share on LinkedIn">
                <LinkedinIcon size={28} aria-hidden="true" />
              </LinkedinShareButton>
            </li>
            <li>
              <XShareButton url={shareUrl} text={shareText} aria-label="Share on X">
                <XIcon size={28} aria-hidden="true" />
              </XShareButton>
            </li>
            <li>
              <FacebookShareButton url={shareUrl} aria-label="Share on Facebook">
                <FacebookIcon size={28} aria-hidden="true" />
              </FacebookShareButton>
            </li>
            <li>
              <EmailShareButton
                url={shareUrl}
                subject={shareEmail.subject}
                body={shareEmail.body}
                separator={shareEmail.separator}
                aria-label="Share by email"
              >
                <EmailIcon size={28} aria-hidden="true" />
              </EmailShareButton>
            </li>
          </ul>
          <div className="share-actions">
            <button type="button" className="share-text-button" onClick={copyLink}>
              Copy link
            </button>
            {native ? (
              <button
                type="button"
                className="share-text-button"
                onClick={() => void shareNative({ url: shareUrl, title: shareText })}
              >
                More…
              </button>
            ) : null}
          </div>
          <p className="share-status" role="status">
            {copied ? 'Link copied.' : ''}
          </p>
        </div>
      ) : null}
    </div>
  );
}
