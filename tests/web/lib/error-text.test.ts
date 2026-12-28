/**
 * Tests for what the server logs about an error.
 *
 * @packageDocumentation
 */

import { errorText } from '@/lib/error-text';

describe('errorText', () => {
  it('leaves out the request an API client attaches to its error', () => {
    const headers = { authorization: 'token made-up' };
    const error = Object.assign(new Error('Bad credentials'), { request: { headers } });
    expect(errorText(error)).toBe('Error: Bad credentials');
  });

  it('says so when what was thrown is no error', () => {
    expect(errorText({ token: 'made-up' })).toBe('unknown error');
  });
});
