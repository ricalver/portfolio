/**
 * What the server's log says about an error.
 *
 * @packageDocumentation
 */

/**
 * An error's name and message, for the log. Logging the error itself would also print its fields,
 * and an error from an API client carries the whole request and response.
 *
 * @param error - What was caught.
 * @returns One line, such as `HttpError: Bad credentials`.
 */
export function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error';
}
