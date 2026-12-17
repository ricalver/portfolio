/**
 * Links to the owner's GitHub and LinkedIn profiles.
 *
 * @packageDocumentation
 */

import { site } from '@/lib/site';
import { GitHubMark, LinkedInMark } from './BrandMarks';

/** Props for {@link ProfileLinks}. */
export interface ProfileLinksProps {
  /** Show each network's name beside its mark. Without it the marks stand alone. */
  showLabels?: boolean;
  /** Extra class names for the list. */
  className?: string;
}

/**
 * The GitHub and LinkedIn profile links as marks. Each link is named "GitHub profile" or
 * "LinkedIn profile" for screen readers, whether or not the label is shown.
 */
export function ProfileLinks({ showLabels = false, className }: ProfileLinksProps) {
  const links = [
    { href: site.githubUrl, name: 'GitHub profile', label: 'GitHub', Mark: GitHubMark },
    { href: site.linkedinUrl, name: 'LinkedIn profile', label: 'LinkedIn', Mark: LinkedInMark },
  ] as const;
  return (
    <ul
      className={['profile-links', showLabels ? 'profile-links-labeled' : null, className]
        .filter(Boolean)
        .join(' ')}
      aria-label="Profiles"
    >
      {links.map(({ href, name, label, Mark }) => (
        <li key={href}>
          <a href={href} aria-label={showLabels ? undefined : name}>
            <Mark size={showLabels ? 22 : 28} />
            {showLabels ? <span>{label}</span> : null}
          </a>
        </li>
      ))}
    </ul>
  );
}
