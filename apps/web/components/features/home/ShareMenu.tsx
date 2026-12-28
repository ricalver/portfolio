'use client';

/**
 * The share button on the profile photo, with share links from react-share.
 *
 * @packageDocumentation
 */
import { useState } from 'react';
import { Link2, Share2 } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
 * A small round button at the bottom right of the profile photo. Pressing it opens a shadcn/ui
 * popover of share links (LinkedIn, X, Facebook, email), a copy-link button and, where the
 * device has one, its own share sheet. Each network opens in a popup only when its button is
 * pressed, so nothing loads from those networks until then. Radix handles Escape, outside
 * clicks and returning focus to the button.
 */
export function ShareMenu() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [native, setNative] = useState(false);

  function onOpenChange(next: boolean) {
    if (next) {
      setCopied(false);
      setNative(canNativeShare({ url: shareUrl, title: shareText }));
    }
    setOpen(next);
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
    <div className="share">
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <Button size="icon" className="share-button rounded-full" aria-label="Share this page">
            <Share2 aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={8}
          collisionPadding={8}
          className="w-max rounded-xl p-4 shadow-xl"
          aria-label="Share this page"
        >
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
          <div className="mt-2 flex items-center gap-2">
            <Button variant="outline" size="sm" className={textButton} onClick={copyLink}>
              <Link2 aria-hidden="true" />
              Copy link
            </Button>
            {native ? (
              <Button
                variant="outline"
                size="sm"
                className={textButton}
                onClick={() => {
                  // Closing the system's share sheet rejects; there is nothing to report.
                  shareNative({ url: shareUrl, title: shareText }).catch(() => undefined);
                }}
              >
                More…
              </Button>
            ) : null}
          </div>
          <p className="share-status" role="status">
            {copied ? 'Link copied.' : ''}
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}

// The panel's small buttons keep the page's ink and rule colors and a 44px height.
const textButton = 'min-h-11 border border-border font-normal text-foreground';
