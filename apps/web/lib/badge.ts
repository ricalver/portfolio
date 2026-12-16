/**
 * The CI status badge: where it comes from, and what to show when it cannot be fetched.
 *
 * @packageDocumentation
 */

import { site } from './site';

/** GitHub's badge for the CI workflow on `main`. Only the site's server fetches it. */
export const ciBadgeSource = `${site.repoUrl}/actions/workflows/ci.yml/badge.svg?branch=main`;

/** The CI workflow's runs on GitHub, where the badge links. */
export const ciRunsUrl = `${site.repoUrl}/actions/workflows/ci.yml`;

/** Where the site serves the badge to browsers. */
export const ciBadgePath = '/badges/ci.svg';

/** Badges larger than this are refused: GitHub's is about 2 KB. */
export const maxBadgeBytes = 16 * 1024;

/** Shown when GitHub's badge cannot be fetched, so the footer never shows a broken image. */
export const unknownBadge = `<svg xmlns="http://www.w3.org/2000/svg" width="104" height="20" role="img" aria-label="CI: status unknown">
  <title>CI - status unknown</title>
  <rect width="104" height="20" rx="3" fill="#555"/>
  <rect x="24" width="80" height="20" rx="3" fill="#9f9f9f"/>
  <rect x="24" width="4" height="20" fill="#9f9f9f"/>
  <g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
    <text x="6" y="14">CI</text>
    <text x="30" y="14">unknown</text>
  </g>
</svg>
`;
