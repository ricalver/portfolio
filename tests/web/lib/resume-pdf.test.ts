// @vitest-environment node
/**
 * Unit tests for the downloadable resume PDF: it must stay free of the owner's contact details
 * and of the entries the site leaves out.
 *
 * @packageDocumentation
 */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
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

  it('has no email address, phone number, career break or trustee role', async () => {
    const text = await resumeText();
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}/);
    expect(text).not.toMatch(/career break/i);
    expect(text).not.toMatch(/trustee|trust\b/i);
  });

  it('points readers at the site and profiles instead', async () => {
    const text = (await resumeText()).replace(/\s+/g, '');
    expect(text).toContain(site.domain);
    expect(text).toContain('linkedin.com/in/richard-calvert-qa');
    expect(text).toContain('github.com/ricalver');
  });
});
