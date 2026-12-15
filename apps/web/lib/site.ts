// Single source for the owner's public identity and links.
// Privacy rule (CLAUDE.md): no email address or phone number anywhere. Contact goes through the form.
export const site = {
  name: 'Richard Calvert',
  role: 'Senior QA automation engineer',
  domain: 'rcalvert.dev',
  repoUrl: 'https://github.com/ricalver/portfolio',
  githubUrl: 'https://github.com/ricalver',
  // Set once Richard confirms his public profile URL. Links render only when this is a string.
  linkedinUrl: null as string | null,
} as const;

export const nav = [
  { href: '/experience', label: 'Experience' },
  { href: '/projects', label: 'Projects' },
  { href: '/contact', label: 'Contact' },
] as const;
