/**
 * Unit tests for the resume data and date formatting.
 *
 * @packageDocumentation
 */

import { experience, formatYearMonth, summary } from '@/lib/resume';

describe('formatYearMonth', () => {
  it('formats a year-month as a short month and year', () => {
    expect(formatYearMonth('2022-07')).toBe('Jul 2022');
    expect(formatYearMonth('2010-08')).toBe('Aug 2010');
  });

  it('does not shift a month across time zones', () => {
    expect(formatYearMonth('2019-12')).toBe('Dec 2019');
    expect(formatYearMonth('2013-01')).toBe('Jan 2013');
  });

  it('throws on malformed input', () => {
    // @ts-expect-error: checking the runtime guard with a value the type forbids
    expect(() => formatYearMonth('July 2022')).toThrow(/Invalid year-month/);
  });
});

describe('experience data', () => {
  const roles = experience.flatMap((employer) => employer.roles);

  it('lists employers most recent first with no overlapping roles', () => {
    for (let i = 1; i < roles.length; i += 1) {
      const newer = roles.at(i - 1);
      const older = roles.at(i);
      expect(older && newer && older.end <= newer.start).toBe(true);
    }
  });

  it('has a start before the end of every role', () => {
    for (const role of roles) expect(role.start < role.end).toBe(true);
  });

  it('gives every employer a unique anchor id', () => {
    const ids = experience.map((employer) => employer.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('contains no email address or phone number', () => {
    const text = JSON.stringify({ summary, experience });
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
  });
});
