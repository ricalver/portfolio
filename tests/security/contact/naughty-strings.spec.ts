/**
 * `POST /api/contact` fed the curated naughty strings list (`../data/naughty-strings.json`),
 * the way a script would send them: straight to the endpoint, with no browser or form.
 *
 * For each category of the list and each field, one test sends every string in that field
 * (the other fields valid) and checks the endpoint's answers:
 *
 * 1. The status is 200 (accepted) or 422 (refused), never a 5xx: no string breaks the server.
 * 2. Every answer is JSON and marked `Cache-Control: no-store`.
 * 3. A 422 names only the field the string went into.
 * 4. The answer never repeats the string back, so nothing sent can be reflected into a page.
 *
 * Every request and response is logged by the shared fixture in
 * `tests/e2e/fixtures/api-logging.ts`; with over 1,000 calls, `API_LOG_CONSOLE=summary` keeps the
 * console readable.
 *
 * What an accepted value may contain is checked in `tests/web/lib/contact/naughty-strings.test.ts`,
 * which can see the cleaned value; this suite checks the server as a black box.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';
import { newVisitor } from '@portfolio/e2e/fixtures/visitor';
import type { APIRequestContext } from '@playwright/test';
import naughtyStrings from '@portfolio/security/data/naughty-strings.json' with { type: 'json' };

const valid = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  jobUrl: 'https://example.com/jobs/1',
  message: 'We have a senior SDET role on our voice team.',
};

type Field = keyof typeof valid;
const fields = Object.keys(valid) as Field[];

/**
 * Sends one string in one field and returns what the endpoint answered. Each is a new visitor, so
 * the limit on accepted messages per visitor never hides an answer.
 */
async function send(request: APIRequestContext, field: Field, naughty: string) {
  const response = await request.post('/api/contact', {
    data: { ...valid, [field]: naughty },
    headers: newVisitor(),
  });
  return {
    status: response.status(),
    headers: response.headers(),
    body: await response.text(),
  };
}

for (const { name, strings } of naughtyStrings.categories) {
  test.describe(`naughty strings: ${name}`, () => {
    for (const field of fields) {
      test(`in the ${field} field, every string is accepted or refused cleanly`, async ({
        request,
      }) => {
        const answers = await Promise.all(strings.map((s) => send(request, field, s)));

        answers.forEach((answer, i) => {
          const naughty = strings[i] ?? '';
          const label = `${field} = ${JSON.stringify(naughty)}`;
          expect([200, 422], label).toContain(answer.status);
          expect(answer.headers['content-type'], label).toMatch(/^application\/json/);
          expect(answer.headers['cache-control'], label).toBe('no-store');
          if (answer.status === 422) {
            const { errors } = JSON.parse(answer.body) as { errors: Record<string, string> };
            expect(Object.keys(errors), label).toEqual([field]);
          }
          // Short strings such as "1" or "null" can turn up in any text; longer ones cannot.
          if (naughty.trim().length >= 8) expect(answer.body, label).not.toContain(naughty);
        });
      });
    }
  });
}
