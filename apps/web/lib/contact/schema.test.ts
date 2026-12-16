/**
 * Unit tests for the contact schema: required fields, limits, trimming and the shape of
 * the errors.
 *
 * @packageDocumentation
 */

import { contactFields, parseContact, readContactForm } from './schema';

const valid = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  message: 'We have a senior SDET role on our voice team.',
};

describe('parseContact', () => {
  it('accepts a valid message and trims every field', () => {
    const result = parseContact({
      name: '  Jane Smith ',
      email: ' jane@example.com  ',
      message: `  ${valid.message}\n`,
    });
    expect(result).toEqual({ ok: true, data: valid });
  });

  it('reports one error per missing field, in page order', () => {
    const result = parseContact({ name: '', email: '', message: '' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors)).toEqual(contactFields);
    expect(result.errors.name).toBe('Enter your name.');
    expect(result.errors.email).toMatch(/Enter your email address/);
    expect(result.errors.message).toMatch(/at least 10 characters/);
  });

  it.each(['not-an-email', 'jane@', '@example.com', 'jane example.com'])(
    'rejects the malformed email %j',
    (email) => {
      const result = parseContact({ ...valid, email });
      expect(result).toEqual({
        ok: false,
        errors: { email: 'Enter an email address like name@example.com.' },
      });
    },
  );

  it('counts length after trimming', () => {
    const result = parseContact({ ...valid, message: '    short     ' });
    expect(result.ok).toBe(false);
  });

  it.each([
    ['name', 'x'.repeat(101), /under 100/],
    ['email', `${'a'.repeat(250)}@example.com`, /too long/],
    ['message', 'x'.repeat(5001), /under 5,000/],
  ] as const)('rejects a %s over its limit', (field, value, message) => {
    const result = parseContact({ ...valid, [field]: value });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[field]).toMatch(message);
  });

  it('accepts values exactly at each limit', () => {
    const result = parseContact({
      name: 'x'.repeat(100),
      email: valid.email,
      message: 'x'.repeat(5000),
    });
    expect(result.ok).toBe(true);
  });

  it('rejects non-string input instead of coercing it', () => {
    const result = parseContact({ name: 42, email: null, message: undefined });
    expect(result.ok).toBe(false);
  });
});

describe('readContactForm', () => {
  it('reads the three fields and treats missing ones as empty', () => {
    const form = new FormData();
    form.set('name', 'Jane');
    expect(readContactForm(form)).toEqual({ name: 'Jane', email: '', message: '' });
  });
});
