/**
 * Unit tests for the contact schema: required fields, limits, trimming and the shape of
 * the errors.
 *
 * @packageDocumentation
 */

import {
  contactFields,
  contactMessages,
  liveFieldError,
  parseContact,
  readContactForm,
  unfinishedMessages,
} from '@/lib/contact/schema';

const valid = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  jobUrl: '',
  message: 'We have a senior SDET role on our voice team.',
};

describe('parseContact', () => {
  it('accepts a valid message and trims every field', () => {
    const result = parseContact({
      name: '  Jane Smith ',
      email: ' jane@example.com  ',
      jobUrl: '  ',
      message: `  ${valid.message}\n`,
    });
    expect(result).toEqual({ ok: true, data: valid });
  });

  it('reports one error per missing field, in page order', () => {
    const result = parseContact({ name: '', email: '', jobUrl: '', message: '' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // The job link is optional, so it is the one field an empty form does not flag.
    expect(Object.keys(result.errors)).toEqual(contactFields.filter((f) => f !== 'jobUrl'));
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
    ['name', 'x'.repeat(101), /100 characters or fewer/],
    ['email', `${'a'.repeat(250)}@example.com`, /too long/],
    ['message', 'x'.repeat(5001), /5,000 characters or fewer/],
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
      jobUrl: `https://example.com/${'a'.repeat(2048 - 20)}`,
      message: 'x'.repeat(5000),
    });
    expect(result.ok).toBe(true);
  });

  it('rejects non-string input instead of coercing it', () => {
    const result = parseContact({ name: 42, email: null, jobUrl: [], message: undefined });
    expect(result.ok).toBe(false);
  });
});

describe('liveFieldError', () => {
  const blank = { name: '', email: '', jobUrl: '', message: '' };

  it.each([
    { field: 'name', value: '', why: 'an empty name' },
    { field: 'email', value: 'jane@', why: 'an email still being typed' },
    { field: 'message', value: 'Hi', why: 'a short message' },
    { field: 'jobUrl', value: 'https://exa', why: 'a link still being typed' },
  ] as const)('holds back $why until the field is finished', ({ field, value }) => {
    const input = { ...blank, [field]: value };
    expect(liveFieldError(input, field, false)).toBeUndefined();
    expect(liveFieldError(input, field, true)).toBeDefined();
  });

  it.each([
    { field: 'name', value: 'Jane1', error: contactMessages.nameCharacters },
    { field: 'name', value: 'J'.repeat(101), error: contactMessages.nameTooLong },
    { field: 'message', value: '<b>hi</b>', error: contactMessages.messageHtml },
    { field: 'message', value: 'Hi\u202E', error: contactMessages.messageBidi },
  ] as const)('shows "$error" at once for $value', ({ field, value, error }) => {
    expect(liveFieldError({ ...blank, [field]: value }, field, false)).toBe(error);
  });

  it('only reports the field asked about', () => {
    expect(liveFieldError({ ...blank, name: 'Jane1' }, 'email', false)).toBeUndefined();
  });

  it('returns nothing for a valid field', () => {
    expect(liveFieldError({ ...blank, name: 'Jane Smith' }, 'name', true)).toBeUndefined();
  });

  it('holds back exactly the not-finished messages', () => {
    expect([...unfinishedMessages].sort()).toEqual(
      [
        contactMessages.nameMissing,
        contactMessages.emailMissing,
        contactMessages.emailFormat,
        contactMessages.jobUrlFormat,
        contactMessages.messageTooShort,
      ].sort(),
    );
  });
});

describe('readContactForm', () => {
  it('reads every field and treats missing ones as empty', () => {
    const form = new FormData();
    form.set('name', 'Jane');
    expect(readContactForm(form)).toEqual({ name: 'Jane', email: '', jobUrl: '', message: '' });
  });
});

// Injection guards. Each payload is a classic way to smuggle something through a contact form.
// These tests cover validation only; how the server encodes output is the security suite's job.
describe('injection guards', () => {
  it.each([
    ['CRLF header injection', 'Jane\r\nBcc: victim@example.com'],
    ['bare line feed', 'Jane\nSmith'],
    ['HTML tag', '<b>Jane</b>'],
    ['script tag', '<script>alert(1)</script>'],
    ['SQL fragment', "Robert'); DROP TABLE students;--"],
    ['template expression', '{{7*7}}'],
    ['null byte', 'Jane\u0000Smith'],
    ['zero-width space', 'Jane​Smith'],
    ['right-to-left override', 'Jane‮txt.exe'],
    ['digits', 'Agent 47'],
    ['only punctuation', "'-."],
  ])('rejects a name with a %s', (_label, name) => {
    const result = parseContact({ ...valid, name });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors)).toEqual(['name']);
  });

  it.each([
    'Jane Smith',
    'Seán O’Brien',
    "D'Arcy Smith-Jones",
    'José Núñez',
    'Zoë Brontë',
    'Martin Luther King Jr.',
    '李小龙',
    'Øyvind Ågren',
    'Nguyễn Văn An',
  ])('accepts the real name %j', (name) => {
    expect(parseContact({ ...valid, name }).ok).toBe(true);
  });

  it('treats a name typed with a combining accent the same as the precomposed one', () => {
    const combining = parseContact({ ...valid, name: 'José' });
    expect(combining).toEqual({ ok: true, data: { ...valid, name: 'José' } });
  });

  it.each([
    ['CRLF header injection', 'jane@example.com\r\nBcc: victim@example.com'],
    ['line feed', 'jane@example.com\nCc: victim@example.com'],
    ['two addresses', 'jane@example.com, victim@example.com'],
    ['display name', 'Jane <jane@example.com>'],
    ['angle brackets', '<jane@example.com>'],
    ['null byte', 'jane\u0000@example.com'],
    ['script tag', '<script>@example.com'],
    ['quoted local part', '"jane smith"@example.com'],
  ])('rejects an email with a %s', (_label, email) => {
    const result = parseContact({ ...valid, email });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors)).toEqual(['email']);
  });

  it.each([
    ['script tag', 'Hello <script>alert(1)</script> there'],
    ['image with onerror', 'Look <img src=x onerror=alert(1)> here'],
    ['link', 'Visit <a href="https://example.com">this</a> please'],
    ['closing tag', 'Text that ends badly </div>'],
    ['HTML comment', 'Hidden <!-- comment --> words here'],
    // A tag needs no closing > to be dangerous: an HTML template's own next > closes it.
    ['tag left open', 'Look <img src=x onerror=alert(1) here'],
    ['tag cut off at the end', 'Nice site <iframe src=https://example.com'],
    ['comment left open', 'Hidden <!-- words here and on'],
    ['processing instruction', 'Try <?php echo 1; to see'],
    ['tag with no space before it', 'Ends in a tag<b'],
    ['null byte', 'A message with a \u0000 null byte'],
    ['escape character', 'Color \u001b[31mred\u001b[0m text in a terminal'],
    ['C1 control character', 'A message with a \u0085 next-line control'],
    ['C1 escape sequence', 'Color \u009b31mred\u009b0m in a terminal'],
    ['right-to-left override', 'Invoice attached: report‮fdp.exe'],
    ['left-to-right isolate', 'Some text ⁦hidden⁩ here'],
  ])('rejects a message with a %s', (_label, message) => {
    const result = parseContact({ ...valid, message });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors)).toEqual(['message']);
  });

  it.each([
    ['line breaks and tabs', 'Hi Richard,\r\n\r\nWe have a role.\n\tThanks!'],
    ['a heart', 'I <3 your test suite, can we talk?'],
    ['maths', 'If 2 < 3 and 5 > 4, we should talk.'],
    // Browsers only start a tag at < followed straight away by a letter, / and a letter, ! or ?.
    ['letters spaced from <', 'If a < b and c > d then we agree.'],
    ['a spaced-out tag', 'This < script > is plain text to a browser'],
    ['an arrow', 'Your tests <- my tests, let us compare notes.'],
    ['SQL as text', "Our stack runs SELECT * FROM jobs WHERE role = 'SDET'; interested?"],
    ['a plain URL', 'Details at https://example.com/jobs/123 if you want them.'],
    ['emoji', 'Great site 👏 let us talk about a role.'],
  ])('accepts a message with %s', (_label, message) => {
    expect(parseContact({ ...valid, message }).ok).toBe(true);
  });

  it('explains how to fix an HTML message', () => {
    const result = parseContact({ ...valid, message: 'Hello <b>there</b> friend' });
    expect(result).toEqual({
      ok: false,
      errors: { message: 'Remove HTML tags such as <b> or <a>; send plain text.' },
    });
  });
});

// The field checks come from validator.js; these pin the options chosen for each.
describe('job posting link', () => {
  it.each([
    'https://example.com/jobs/123',
    'http://careers.example.co.uk/role?id=42#apply',
    'https://boards.greenhouse.io/acme/jobs/4012345',
    'https://jobs.bücher.de/123',
  ])('accepts %j', (jobUrl) => {
    expect(parseContact({ ...valid, jobUrl })).toMatchObject({ ok: true, data: { jobUrl } });
  });

  it.each([
    ['no scheme', 'example.com/jobs/1'],
    ['javascript: scheme', 'javascript:alert(1)'],
    ['data: scheme', 'data:text/html,<script>alert(1)</script>'],
    ['ftp', 'ftp://example.com/job.txt'],
    ['credentials in the link', 'https://user:pass@example.com/jobs'],
    ['an IP address', 'http://169.254.169.254/latest/meta-data'],
    ['an IPv6 address', 'http://[::1]/jobs'],
    ['localhost', 'http://localhost:3000/admin'],
    ['an IP written as one number', 'http://2130706433/jobs'],
    ['an IP written in hex', 'http://0x7f.0.0.1/jobs'],
    ['a numeric top-level domain', 'https://example.123/jobs'],
    ['an underscore in the host', 'https://my_host.example.com/jobs'],
    ['a trailing dot on the host', 'https://example.com./jobs'],
    ['HTML in the link', 'https://example.com/<script>alert(1)</script>'],
    ['a quote breaking out of an attribute', 'https://example.com/"onmouseover="alert(1)'],
    ['spaces', 'https://example.com/a job'],
    ['a control character', 'https://example.com/jobs/\u0007ring'],
    ['a C1 control character', 'https://example.com/jobs/\u0085next'],
    ['a right-to-left override', 'https://example.com/jobs/report\u202efdp.exe'],
    ['a zero-width character', 'https://example.com/jobs/\u200b1'],
    ['a no-break space', 'https://example.com/jobs/a\u00a0b'],
    ['protocol-relative', '//example.com/jobs'],
  ])('rejects %s', (_label, jobUrl) => {
    const result = parseContact({ ...valid, jobUrl });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.jobUrl).toBeDefined();
  });

  it('rejects a link over 2,048 characters with its own message', () => {
    const jobUrl = `https://example.com/${'a'.repeat(2100)}`;
    expect(parseContact({ ...valid, jobUrl })).toEqual({
      ok: false,
      errors: { jobUrl: contactMessages.jobUrlTooLong },
    });
  });
});

describe('email checks from validator.js', () => {
  it.each([
    ['a display name', 'Jane <jane@example.com>'],
    ['an IP domain', 'jane@[127.0.0.1]'],
    ['no top-level domain', 'jane@localhost'],
    ['HTML', '<b>jane</b>@example.com'],
  ])('rejects %s', (_label, email) => {
    expect(parseContact({ ...valid, email })).toEqual({
      ok: false,
      errors: { email: contactMessages.emailFormat },
    });
  });

  it('counts characters, not UTF-16 units, towards the message limit', () => {
    // 5,000 emoji are 10,000 UTF-16 units but 5,000 characters: still within the limit.
    expect(parseContact({ ...valid, message: '\u{1F600}'.repeat(5000) }).ok).toBe(true);
  });
});
