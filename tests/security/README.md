# Security tests

Tests that attack this project's own contact endpoint. They only ever target this project's own stack: the local production build, or another deployment of this site given as `BASE_URL`. ZAP rules, SIP scan scripts and header checks join them in M3.

## Run them

```sh
pnpm build
pnpm security
```

`pnpm security` starts the production build on port 3100 (or reuses one already running there) and sends the requests with Playwright's HTTP client; no browser opens. Add a filter to run part of it, for example `pnpm security -- -g "Script Injection"`.

Every request and response is logged to the console: in full locally, and one compact line per call in CI or against a deployed site. `API_LOG_CONSOLE=summary` cuts it to one line per call anywhere, and `API_LOG_FILE=1` also writes rolling log files. See "API test logs" in [docs/local-testing.md](../../docs/local-testing.md).

The rules themselves are also tested against the same list, much faster, in `apps/web/lib/contact/naughty-strings.test.ts`, which runs with the unit tests (`pnpm test`). That one can see the value the rules accept, and checks it by parsing it as HTML: anything accepted must come out as plain text.

## The naughty strings list

[`data/naughty-strings.json`](data/naughty-strings.json) is a selection from the [Big List of Naughty Strings](https://github.com/minimaxir/big-list-of-naughty-strings) by Max Woolf, used under its MIT License (copyright 2015-2020 Max Woolf). The strings are copied unchanged and kept in the list's own categories. The full list has about 500 strings; this selection keeps every category that matters to a contact form, about 40 of the 236 script injection strings (one of each technique rather than every encoding variant), and a short list of numbers. The list's "human injection" entry is left out.

The last category, "Added for this project", is not from the list: the list cannot hold line breaks or NUL, so those cases (email header injection, a NUL byte) and a few link attacks are added there.

To add a string, put it in the category it belongs to, or in "Added for this project". JSON escapes such as `‮` keep invisible characters readable.

## What the tests found

Running the rules against the list found two gaps, both fixed with their own tests:

- A tag left open, such as `<img src=x onerror=alert(1)` with no closing `>`, got past the HTML check.
- A job link could carry control characters, text-direction overrides and zero-width characters in its path.
