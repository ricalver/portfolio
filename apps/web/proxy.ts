/**
 * Runs before routing. Answers 400 for a run address with a broken percent escape, such as a
 * lone `%`: Next.js cannot decode it into the route's `id` and would answer 500 before the
 * route's own code runs, so the route cannot catch it itself.
 *
 * @packageDocumentation
 */

import { NextResponse, type NextRequest } from 'next/server';

/**
 * Lets every request through except one whose path cannot be decoded.
 *
 * @param request - The incoming request.
 * @returns A 400 for a malformed path, otherwise nothing, so routing goes on.
 */
export function proxy(request: NextRequest): NextResponse | undefined {
  try {
    decodeURIComponent(request.nextUrl.pathname);
    return undefined;
  } catch {
    return NextResponse.json({ status: 'bad-request' }, { status: 400 });
  }
}

/**
 * Only the site's dynamic routes, whose parameters Next.js decodes; other pages already answer
 * 404 for such addresses. Add any new dynamic route here.
 */
export const config = { matcher: '/api/test-runs/:path*' };
