/**
 * Site-wide identity, links and navigation.
 *
 * @packageDocumentation
 */

/**
 * The owner's public identity and links, used by the header, footer and metadata.
 *
 * @remarks
 * Privacy rule (CLAUDE.md): no email address or phone number belongs here or anywhere else.
 * Visitors reach the owner through the contact form.
 */
export const site = {
  name: 'Richard Calvert',
  role: 'Senior QA automation engineer',
  domain: 'rcalvert.dev',
  repoUrl: 'https://github.com/ricalver/portfolio',
  githubUrl: 'https://github.com/ricalver',
  linkedinUrl: 'https://www.linkedin.com/in/richard-calvert-qa/',
  /**
   * The GitHub profile photo, by account id so a username change cannot break it. GitHub
   * serves the current photo at this address, so changing it on GitHub updates the site.
   * LinkedIn photo URLs expire and LinkedIn's terms forbid fetching them automatically.
   * The image optimizer allows exactly this address, query included (next.config.ts).
   */
  photoUrl: 'https://avatars.githubusercontent.com/u/26770808?s=480',
  /**
   * The downloadable resume, served from `public/`. It is a copy of the owner's resume with the
   * email address, phone number and the entries kept off the site removed; a unit test reads
   * the PDF to make sure they stay out.
   */
  resumeUrl: '/Richard-Calvert-Resume.pdf',
} as const;

/** One link in the main navigation. */
export interface NavItem {
  /** Where the link goes. */
  readonly href: string;
  /** The visible link text. */
  readonly label: string;
  /** Underlined at rest, so it stands out from the section links. */
  readonly underlined?: boolean;
}

/**
 * Main navigation, in display order. Experience and Projects are sections of the home page, so
 * their links carry a fragment; Tests is a page of its own. Contact is left to the hero button
 * and the footer, so the header does not repeat them.
 */
export const nav = [
  { href: '/#experience', label: 'Experience' },
  { href: '/#projects', label: 'Projects' },
  { href: '/tests', label: 'Live test lab', underlined: true },
] as const satisfies readonly NavItem[];
