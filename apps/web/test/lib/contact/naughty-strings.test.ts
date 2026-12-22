/**
 * The contact rules against a curated list of "naughty strings": inputs known to break
 * software, from script and SQL injection to right-to-left text, emoji, control characters
 * and Windows device names. The list lives in `tests/security/data/naughty-strings.json`,
 * taken from the Big List of Naughty Strings (MIT; see `tests/security/README.md`).
 *
 * Each string goes into each field in turn, the rest of the form being valid. The rules may
 * accept it or refuse it, but these must always hold:
 *
 * 1. Validation never throws, and an error names only the field the string went into.
 * 2. Whatever is accepted is plain text to a browser. The final check is the browser's own
 *    HTML parser (jsdom here): the accepted value, parsed as HTML, must give text and nothing
 *    else: no element, no comment.
 * 3. Accepted values hold no control characters (beyond tab and line breaks in the message)
 *    and no text-direction overrides.
 * 4. The one-line fields (name, email, link) never carry a line break, so they cannot add a
 *    line to an email header.
 * 5. An accepted link is http(s) with a real domain name as its host.
 *
 * The message is tested twice: as the string alone, and with the string inside a sentence,
 * so its 10-character minimum does not hide what the other rules do with a short string. The
 * link is also tested with the string as its path.
 *
 * @packageDocumentation
 */

import isFQDN from 'validator/es/lib/isFQDN';
import naughtyStrings from '../../../../../tests/security/data/naughty-strings.json';
import { contactFields, parseContact } from '@/lib/contact/schema';
import type { ContactField, ContactInput } from '@/lib/contact/schema';

interface NaughtyList {
  categories: { name: string; strings: string[] }[];
}

const list: NaughtyList = naughtyStrings;

const valid: ContactInput = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  jobUrl: 'https://example.com/jobs/1',
  message: 'We have a senior SDET role on our voice team.',
};

/** Each way a string is put into the form: which field, and how it is wrapped. */
const placements: { label: string; field: ContactField; wrap: (s: string) => string }[] = [
  { label: 'name', field: 'name', wrap: (s) => s },
  { label: 'email', field: 'email', wrap: (s) => s },
  { label: 'job link', field: 'jobUrl', wrap: (s) => s },
  { label: 'job link path', field: 'jobUrl', wrap: (s) => `https://example.com/jobs/${s}` },
  { label: 'message', field: 'message', wrap: (s) => s },
  { label: 'message sentence', field: 'message', wrap: (s) => `Hello Richard, ${s} thanks!` },
];

/** Node types an HTML parser can produce, named for the failure message. */
const nodeNames: Record<number, string> = {
  [Node.ELEMENT_NODE]: 'element',
  [Node.COMMENT_NODE]: 'comment',
  [Node.PROCESSING_INSTRUCTION_NODE]: 'processing instruction',
  [Node.CDATA_SECTION_NODE]: 'CDATA',
};

/** What a browser makes of the value as HTML: the kinds of node that are not plain text. */
function markupIn(value: string): string[] {
  const template = document.createElement('template');
  template.innerHTML = value;
  return [...template.content.childNodes]
    .filter((node) => node.nodeType !== Node.TEXT_NODE)
    .map((node) => nodeNames[node.nodeType] ?? `node type ${node.nodeType}`);
}

const controlsExceptLineBreaks = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/;
// Any control character or line break, including Unicode's line and paragraph separators.
const lineBreaksAndControls = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const bidiControls = /[‪-‮⁦-⁩]/;

describe.each(list.categories)('naughty strings: $name', ({ strings }) => {
  describe.each(placements)('in the $label', ({ field, wrap }) => {
    it.each(strings)('%j is refused or accepted as plain text', (naughty) => {
      const result = parseContact({ ...valid, [field]: wrap(naughty) });

      if (!result.ok) {
        expect(Object.keys(result.errors)).toEqual([field]);
        return;
      }
      for (const name of contactFields) {
        const value = result.data[name];
        expect(markupIn(value), `${name} parsed as HTML`).toEqual([]);
        expect(value).not.toMatch(bidiControls);
        if (name === 'message') {
          expect(value).not.toMatch(controlsExceptLineBreaks);
        } else {
          expect(value).not.toMatch(lineBreaksAndControls);
        }
      }
      if (result.data.jobUrl !== '') {
        const url = new URL(result.data.jobUrl);
        expect(['http:', 'https:']).toContain(url.protocol);
        expect(isFQDN(url.hostname, { require_tld: true, allow_numeric_tld: false })).toBe(true);
      }
    });
  });
});

// A check on the list itself, so a broken edit of the JSON cannot leave the suite testing
// nothing, and the script injection strings really are markup to a browser.
describe('the naughty strings list', () => {
  it('has every category filled', () => {
    expect(list.categories.length).toBeGreaterThan(20);
    for (const { strings } of list.categories) expect(strings.length).toBeGreaterThan(0);
  });

  it('holds script injection strings that a browser parses into markup', () => {
    const scripts = list.categories.find((c) => c.name === 'Script Injection');
    const markup = scripts?.strings.filter((s) => markupIn(s).length > 0) ?? [];
    expect(markup.length).toBeGreaterThanOrEqual(30);
  });
});
