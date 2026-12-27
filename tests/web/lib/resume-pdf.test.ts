// @vitest-environment node
/**
 * Unit tests for the downloadable resume PDF: it must stay free of the owner's contact details,
 * and its dates must match the site's.
 *
 * @packageDocumentation
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { education, experience } from '@/lib/resume';
import { site } from '@/lib/site';

/** Reads the PDF from `public/` and returns all of its text, page by page. */
async function resumeText(): Promise<string> {
  const path = fileURLToPath(new URL(`../../../apps/web/public${site.resumeUrl}`, import.meta.url));
  const data = new Uint8Array(await readFile(path));
  const pdf = await getDocument({ data, useSystemFonts: false }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const content = await (await pdf.getPage(n)).getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
  }
  return pages.join('\n');
}

describe('resume PDF', () => {
  it('is the owner’s resume', async () => {
    const text = await resumeText();
    expect(text).toContain(site.name);
    expect(text).toContain('StackPath');
  });

  it('has no email address or phone number', async () => {
    const text = await resumeText();
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/);
  });

  it('has the same dates as the site', async () => {
    const months = new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const roles = experience.flatMap((employer) => employer.roles);
    const known = new Set([
      ...[...roles.flatMap(({ start, end }) => [start, end]), education.graduated].map((month) =>
        months.format(new Date(`${month}-01T00:00:00Z`)),
      ),
      // An employer's note, such as "dissolved June 2024".
      ...experience.flatMap(({ note }) => note?.match(/[A-Z][a-z]+ \d{4}/) ?? []),
    ]);
    const dates = (await resumeText()).match(/\b[A-Z][a-z]+ \d{4}\b|\b[Pp]resent\b/g) ?? [];
    expect(new Set(dates)).toEqual(known);
  });

  it('points readers at the site and profiles instead', async () => {
    const text = (await resumeText()).replace(/\s+/g, '');
    expect(text).toContain(site.domain);
    expect(text).toContain('linkedin.com/in/richard-calvert-qa');
    expect(text).toContain('github.com/ricalver');
  });
});
