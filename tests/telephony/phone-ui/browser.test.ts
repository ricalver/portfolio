/**
 * Tests for telling Safari's engine from other browsers.
 *
 * @packageDocumentation
 */

import { isSafariEngine } from '@/apps/sip-phone/core/browser';

const webKit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';
const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0';
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

describe('isSafariEngine', () => {
  it.each([
    ['Safari on a Mac', `${mac} ${webKit} Version/26.1 Safari/605.1.15`, 0, true],
    [
      'Safari on an iPad, which says it is a Mac',
      `${mac} ${webKit} Version/26.1 Safari/605.1.15`,
      5,
      true,
    ],
    [
      'Chrome on an iPhone',
      `Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) ${webKit} CriOS/149.0 Mobile/15E148 Safari/604.1`,
      5,
      true,
    ],
    ['Chrome on a Mac', `${mac} ${chrome} Safari/537.36`, 0, false],
    [
      'Edge',
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36 Edg/149.0.0.0`,
      10,
      false,
    ],
    [
      'an Android browser that gives a version',
      `Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/149.0 Mobile Safari/537.36`,
      5,
      false,
    ],
    ['Firefox', 'Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0', 0, false],
  ])('%s', (_, userAgent, maxTouchPoints, expected) => {
    expect(isSafariEngine({ userAgent, maxTouchPoints })).toBe(expected);
  });
});
