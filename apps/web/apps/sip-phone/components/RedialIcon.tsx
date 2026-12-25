/**
 * The redial icon: a handset with two arrows turning around it. Lucide has no redial icon, so
 * this draws its Phone (lucide's own path, ISC license, lucide.dev) smaller, with two arrows in
 * the same style.
 *
 * @packageDocumentation
 */

import type { SVGProps } from 'react';

/** Props of {@link RedialIcon}: those of an `svg`. */
export type RedialIconProps = SVGProps<SVGSVGElement>;

/** A handset with two arrows around it, drawn like a lucide icon: 24 units, 2-unit round strokes. */
export function RedialIcon(props: RedialIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {/* Two short arrows in the corners the handset leaves free, turning clockwise. */}
      <path d="M14 2.6a9.5 9.5 0 0 1 7.4 7.4" />
      <path d="M18.6 8.4l2.8 1.6 1.5-2.9" />
      <path d="M10 21.4a9.5 9.5 0 0 1-7.4-7.4" />
      <path d="M5.4 15.6l-2.8-1.6-1.5 2.9" />
      {/* Lucide's Phone at 60 percent, its stroke widened to match the arrows. */}
      <path
        transform="translate(4.8 4.8) scale(0.6)"
        strokeWidth={3.3}
        d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"
      />
    </svg>
  );
}
