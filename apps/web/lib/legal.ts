/**
 * Shared facts for the legal pages, so the terms, the privacy notice and the footer agree.
 *
 * @packageDocumentation
 */

/**
 * When the terms and privacy notice last changed, shown on both pages. Update it with any
 * change to either page's meaning.
 */
export const legalUpdated = { iso: '2026-12-26', label: 'December 26, 2026' } as const;

/** The legal pages, in the order the footer lists them. */
export const legalPages = [
  { href: '/terms', label: 'Terms of use' },
  { href: '/privacy', label: 'Privacy notice' },
] as const;
