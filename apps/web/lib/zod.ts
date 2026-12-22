/**
 * Zod for code that also runs in the browser, set to never compile validators with `eval`.
 *
 * By default zod tries `new Function` once to see if it may. The site's Content-Security-Policy
 * does not allow that, so browsers would report a violation on every page with a schema.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

z.config({ jitless: true });

export { z };
