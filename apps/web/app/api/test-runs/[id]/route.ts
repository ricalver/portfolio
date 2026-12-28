/**
 * `GET /api/test-runs/[id]`: how far a run has got and, once it is done, its full report.
 *
 * @packageDocumentation
 */

import { reply } from '@/lib/http';
import { testRunsBackend } from '@/lib/test-runs/backend';
import { errorText } from '@/lib/error-text';

/**
 * Answers for runs this site started or lists, and no others, so it cannot be used to read
 * GitHub through this server.
 *
 * @param _request - The request; only its address matters.
 * @param context - Holds the run's id from the address.
 * @returns 200 with a `RunProgress`, 404 for any other id, or 503 when GitHub does not answer.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  try {
    const progress = await testRunsBackend().progress(id);
    return progress ? reply(200, progress) : reply(404, { status: 'unknown' });
  } catch (error) {
    console.error('Could not read test run progress:', errorText(error));
    return reply(503, { status: 'error' });
  }
}
