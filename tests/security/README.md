# Security tests

Tests that attack this project's own site: the contact endpoint, and the probes real scanners send to a Next.js site. They only ever target this project's own stack: the local production build, or another deployment of this site given as `BASE_URL`. ZAP rules and SIP scan scripts join them in M3.

## Run them

```sh
pnpm build
pnpm security
```

`pnpm security` starts the production build on port 3100 (or reuses one already running there) and sends the requests with Playwright's HTTP client; no browser opens. Add a filter to run part of it, for example `pnpm security -- -g "Script Injection"`.

Every request and response is logged to the console in full locally. In CI and against a deployed site the console log is off; the report attachments still carry it. `API_LOG_CONSOLE=summary` cuts it to one line per call anywhere, and `API_LOG_FILE=1` also writes rolling log files. See "API test logs" in [docs/local-testing.md](../../docs/local-testing.md).

The rules themselves are also tested against the same list, much faster, in `apps/web/test/lib/contact/naughty-strings.test.ts`, which runs with the unit tests (`pnpm test`). That one can see the value the rules accept, and checks it by parsing it as HTML: anything accepted must come out as plain text.

## Scanner probes

These come from a real scan of this site: one IP sent about 270 requests looking for leaked secrets. Only the probes that fit this stack (Node, Next.js and React, an `.env` file, git, AWS) are kept. The PHP, WordPress, Laravel, Google Cloud and Firebase paths are left out because nothing here uses them.

| Spec                            | What it checks                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `exposure/secret-files.spec.ts` | `.env` variants at the root and under stack folders (`next/`, `api/`, `docker/`, `aws/`...), `.git/config`, credential files, `.aws/credentials` |
| `next/server-actions.spec.ts`   | `POST /` and `/contact` with fake `Next-Action` IDs and crafted React Flight payloads get a clean 4xx: no 5xx, stack trace or echoed input       |
| `next/image-optimizer.spec.ts`  | `/_next/image` refuses every source except this account's GitHub avatar, including the AWS metadata address and look-alike hosts                 |
| `next/static-files.spec.ts`     | No source maps are served, and encoded `../` paths cannot climb out of `/_next/static`                                                           |

Each probe must get a 404 (or 400 for the image optimizer). Against the deployed site Cloudflare may block a probe first with a 403, which also passes. To run only these:

```sh
pnpm security -- exposure next
```

Against the live site, with few workers:

```sh
BASE_URL=https://rcalvert.dev pnpm security -- exposure next --workers 2
```

## Security headers

`next/security-headers.spec.ts` checks the headers from [ADR 0033](../../docs/adr/0033-set-security-headers-in-next-config.md) on pages, the 404 page, the API and other files, and that the static pages are still served from the cache. The browser side is in the e2e suite: every test there fails if the page does something the Content-Security-Policy would block.

## The naughty strings list

[`data/naughty-strings.json`](data/naughty-strings.json) is a selection from the [Big List of Naughty Strings](https://github.com/minimaxir/big-list-of-naughty-strings) by Max Woolf, used under its MIT License (copyright 2015-2020 Max Woolf). The strings are copied unchanged and kept in the list's own categories. The full list has about 500 strings; this selection keeps every category that matters to a contact form, about 40 of the 236 script injection strings (one of each technique rather than every encoding variant), and a short list of numbers. The list's "human injection" entry is left out.

The last category, "Added for this project", is not from the list: the list cannot hold line breaks or NUL, so those cases (email header injection, a NUL byte) and a few link attacks are added there.

To add a string, put it in the category it belongs to, or in "Added for this project". JSON escapes such as `‮` keep invisible characters readable.

## What the tests found

Running the rules against the list found two gaps, both fixed with their own tests:

- A tag left open, such as `<img src=x onerror=alert(1)` with no closing `>`, got past the HTML check.
- A job link could carry control characters, text-direction overrides and zero-width characters in its path.
