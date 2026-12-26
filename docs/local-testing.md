# Local testing guide

How to run the site and every test layer on your own machine, with the Playwright tools that make UI testing easier to learn. All commands run from the repo root in PowerShell.

## 1. One-time setup

```powershell
pnpm install
```

```powershell
pnpm --filter @portfolio/e2e exec playwright install chromium firefox webkit
```

Run `pnpm install` again whenever you pull or switch to changes that add a dependency or a new package (a new `package.json` under `apps/` or `tests/`). Until then that package's tools are missing and its commands fail, often with only a short pnpm error.

The second command downloads the browsers Playwright drives. Firefox may be blocked from starting by Windows application control on some machines; use the Docker run in section 5 for Firefox when that happens.

## 2. Look at the site

### In Docker (recommended)

```powershell
pnpm dev:docker
```

Open <http://localhost:3000>. The first start takes about a minute while the container installs packages; watch it with `pnpm dev:docker:logs` until it prints `Ready`. Edits you save in Windows reload in the browser within a few seconds. When `pnpm-lock.yaml` changes, such as after a pull that adds a package, the container installs packages again and restarts the dev server by itself. Stop it with:

```powershell
pnpm dev:docker:down
```

| Command                                          | What it does                                                  |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `pnpm dev:docker:logs`                           | Follow the dev server output (Ctrl+C to stop following)       |
| `docker compose -f compose.dev.yaml restart web` | Restart the dev server                                        |
| `docker compose -f compose.dev.yaml down -v`     | Stop it and delete its package volumes, for a clean reinstall |
| `docker compose -f compose.dev.yaml exec web sh` | A shell inside the container                                  |

The container polls for file changes, because change events from a Windows folder do not reach Docker. That is also why it runs the dev server with webpack rather than Turbopack.

### Without Docker

```powershell
pnpm dev
```

Same URL. Only one of the two can use port 3000 at a time.

### Real test runs from localhost

The `/tests` page simulates runs on a local server. To start real GitHub Actions jobs instead, create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for this repository only, with "Actions: Read and write", and save it in `apps/web/.env.local`, which git ignores:

```powershell
"TEST_RUNS_TOKEN=$(Read-Host 'GitHub token')" | Set-Content -Encoding ascii apps/web/.env.local
```

Restart the dev server to pick it up. Runs test `main`, the version on the live site. To try a change to the workflow itself, add a line `TEST_RUNS_REF=<branch>`: the run then uses that pushed branch's `visitor-tests.yml` and report script, and still tests `main`. Delete the file to go back to simulated runs. See ADR 0022.

### The production build

The tests and the Docker image use the production build:

```powershell
pnpm build
```

```powershell
pnpm --filter @portfolio/web start:standalone
```

Switch your OS between light and dark mode to see both themes, and turn on "reduce motion" (Windows: Settings, Accessibility, Visual effects, Animation effects off) to see the page without the scroll animation.

### Tweaking the scroll animation

Each block marked `data-reveal` lies back, hinged at its bottom edge, and stands up as you scroll it into view. It starts rising when its top edge crosses the start line and is upright once its bottom edge reaches the end line. The angle follows the scroll position: stop part way and it holds, scroll back and it lies back down. A block too tall to reach the end line finishes rising once its top reaches the top of the window. A company box rises as one piece, timed by its name and summary (marked `data-reveal-hinge`), so the box stands up with the company name; the roles inside then rise on their own. There is no duration to tune; three variables at the top of `apps/web/app/globals.css` set it:

| Variable         | Default | Effect                                                                    |
| ---------------- | ------- | ------------------------------------------------------------------------- |
| `--reveal-tilt`  | `40deg` | How far back it lies first (90 is flat)                                   |
| `--reveal-start` | `85%`   | The line, measured down from the window top, where the top edge starts it |
| `--reveal-end`   | `85%`   | The line the bottom edge must reach for the block to be upright           |

Both lines are percentages of the window height from its top, so `100%` is the bottom edge of the window and `50%` the middle. Some settings to try:

- `--reveal-start: 85%; --reveal-end: 85%;` (the current setting): rises over the block's own height, starting once its top is 15% of the way up the window.
- `--reveal-start: 100%; --reveal-end: 100%;`: rises over the block's own height as it comes on screen.
- `--reveal-start: 100%; --reveal-end: 75%;`: rises over a longer scroll, finishing when the bottom edge is a quarter of the way up the window.
- `--reveal-start: 90%; --reveal-end: 90%;`: waits until the block is a little way on screen before it starts.

Keep `--reveal-end` at or below `--reveal-start`. The script reads the variables on every frame, so you can tune them live in dev tools on `<html>` and scroll to see the effect, then copy the values you like into `globals.css`.

Save the file and reload the page. You can also try values live: in the browser dev tools, select `<html>` and edit the variable under Styles.

#### What the reveal tests actually check

With a scroll-linked animation there is nothing timed to catch. The script sets `--reveal-progress`, from 0 to 1, on each block, and the CSS turns that one number into both the tilt and the opacity. So `tests/e2e/site/reveal.spec.ts` scrolls to exact positions and reads the block's computed opacity, which is what you see:

1. **It rises in step.** A quarter of the way in, the block is a quarter of the way up; half way in, half way up; fully in, upright.
2. **It holds.** After stopping half way, the test waits two frames and checks nothing moved.
3. **It reverses.** Scrolling back up from upright to half way in, then to the bottom edge, lays it back down in step.
4. **Every Experience block** is upright and on screen once fully in view.

Each test's comment lists its steps, and multi-step tests also show `test.step()` entries in UI mode and in the HTML report.

### Colors and sharing

The page background is a radial gradient (a glow from `--paper` at its center fading to `--paper-edge`) with faint grid lines drawn in the text color. The round button at the right of the header opens the background panel ([vanilla-colorful](https://github.com/web-padawan/vanilla-colorful) pickers): **Center** and **Edge** set the two ends of the gradient, each with a hex field; each end keeps its own color, so picking one never moves the other. Below them, drag the handle in the small picture of the backdrop (or focus it and use the arrow keys, Shift for bigger steps, Home to put it back) to move the glow's center, and the **Radius** slider sizes it from 50% to 200%. The refresh icon in the panel's top-right corner resets everything. The company boxes take the center color. A choice applies at once and is saved in your browser's localStorage, so it survives a reload. The text follows the colors. Text on the page follows the edge color, which fills most of the window: the page switches to its light or dark palette, whichever reads better on the edge, and each text color (body, muted, links, errors) is nudged only as far as it must go to reach the WCAG 4.5:1 contrast ratio on it. Text in the company boxes follows the center color they are painted with, worked out the same way. `tests/e2e/a11y/custom-colors.spec.ts` runs axe on extreme and mid-gray picks to prove it. To the left is a light/dark switch (sun on the left, moon on the right). Until you use it the page follows your system setting; after that your choice is remembered. Each mode keeps its own picked colors: a gradient picked in light mode carries into dark mode with its ends swapped and each turned into its dark counterpart (same hue, lightness flipped), so the center stays the brighter end, until you pick colors there too; switching back restores your original. The glow's center and radius are shared by both modes. To try it from a clean slate, clear the site's storage in DevTools (Application, Local storage). To change the defaults for everyone, edit `--paper`, `--paper-edge`, `--glow-x`, `--glow-y` and `--glow-size` in `globals.css`.

The small button on the photo opens share links from [react-share](https://github.com/nygardk/react-share): LinkedIn, X, Facebook, email and Copy link. They always share `https://rcalvert.dev/`, not the address you are browsing. The email button opens your mail app with a subject and a short note ("I came across Richard Calvert's portfolio...") ahead of the link, which you can edit before sending, and nothing loads from those networks until a button is pressed.

### The contact endpoint

The form posts JSON to `POST /api/contact`, which validates everything again (ADR 0011). On the dev server and in the Playwright suites nothing is emailed: a valid message is accepted and dropped (`CONTACT_DELIVERY=drop`; ADR 0018). Only the production server with `CONTACT_TO` and `CONTACT_FROM` set sends through SES. Try it by hand against the dev server:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/api/contact -ContentType 'application/json' -Body '{"name":"Jane Smith","email":"jane@example.com","jobUrl":"https://example.com/jobs/1","message":"We have a senior SDET role."}'
```

Change a field to see a 422 with its error, for example `"name":"<b>Jane</b>"` or `"jobUrl":"javascript:alert(1)"`. `Invoke-RestMethod` throws on non-2xx answers; use `Invoke-WebRequest -SkipHttpErrorCheck` to see the status and body instead. The Playwright `api` project runs these checks without a browser: `pnpm e2e -- --project=api`.

## 3. Unit tests (Vitest and Testing Library)

Unit tests live in `tests/web/`, as `*.test.ts` or `*.test.tsx`. Its folders mirror the code they test, so the tests for `apps/web/lib/http.ts` are in `tests/web/lib/http.test.ts`. The voice code has its tests in `tests/telephony/`, by topic.

| Command                                                                 | What it does                                                         |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm test`                                                             | Runs every unit test once                                            |
| `pnpm --filter @portfolio/web-tests exec vitest`                        | Watch mode: reruns tests as you save files                           |
| `pnpm --filter @portfolio/web-tests exec vitest ContactForm`            | Only files whose path matches                                        |
| `pnpm --filter @portfolio/web-tests exec vitest -t "focuses the first"` | Only tests whose name matches                                        |
| `pnpm test:coverage`                                                    | Runs with coverage; open `tests/web/coverage/lcov-report/index.html` |

Good files to read first: `test/lib/contact/schema.test.ts` (pure logic, table-driven with `it.each`) and `test/components/features/contact/ContactForm.test.tsx` (rendering a component and driving it like a user with `userEvent`).

## 4. End-to-end tests (Playwright)

Playwright starts the production server for you, so build first whenever the app changed:

```powershell
pnpm build
```

### Run them

| Command                                | What it does                                                        |
| -------------------------------------- | ------------------------------------------------------------------- |
| `pnpm e2e`                             | Every functional spec on every browser project                      |
| `pnpm e2e --project=chromium`          | One browser (`firefox`, `webkit`, `mobile-chrome`, `mobile-safari`) |
| `pnpm e2e contact`                     | Only spec files whose path contains `contact`                       |
| `pnpm e2e --grep "@smoke"`             | Only tests tagged `@smoke`                                          |
| `pnpm e2e --grep "empty submit"`       | Only tests whose title matches                                      |
| `pnpm e2e --project=chromium --headed` | Watch the browser do it                                             |

### Calls from the browser phone

These place real calls to the IVR, so they need Docker and have a config of their own:

```powershell
pnpm call:up      # the site with the phone on (http://127.0.0.1:8080), and the whole IVR stack
pnpm e2e:call     # Chromium, then Firefox, one call at a time; about two and a half minutes
pnpm e2e:call --project=chromium --headed --grep "spoken choice"
pnpm ivr:down
```

You will hear the IVR and the test tones if your sound is on. `pnpm e2e:call` needs no microphone: the browser uses a made-up one, and the test decides what it hears. It asks Piper to say "echo test", then checks both ends. The IVR's log must show those words, and the FFT of what the browser receives must show each test tone. On a Linux machine without a sound card, start a virtual one first (`pulseaudio --start`), or Firefox's audio never runs.

### Learn and debug

| Command                                                                       | What it does                                                                   |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `pnpm e2e --ui`                                                               | UI mode: pick tests, watch each step, time-travel through the DOM. Start here. |
| `pnpm e2e --project=chromium --debug contact`                                 | Opens the inspector and pauses on each step                                    |
| `pnpm --filter @portfolio/e2e exec playwright show-report`                    | The HTML report from the last run                                              |
| `pnpm --filter @portfolio/e2e exec playwright show-trace <path to trace.zip>` | Replays a failed test; the path is printed in the failure output               |
| `pnpm --filter @portfolio/e2e exec playwright codegen http://localhost:3000`  | Records your clicks as test code (start the dev server first)                  |

Codegen is good for finding locators, but rewrite what it records in the house style before committing: role and label locators, no fixed waits, shared setup in fixtures. See `.claude/skills/playwright-tests/SKILL.md`.

### Where things are

| Path                                       | What it holds                                                  |
| ------------------------------------------ | -------------------------------------------------------------- |
| `tests/e2e/playwright.config.ts`           | Browser projects, web server, traces and screenshot settings   |
| `tests/e2e/fixtures/`                      | The extended `test`, the page list and the contact page object |
| `tests/e2e/site/`, `contact/`              | Functional specs                                               |
| `tests/e2e/call/`                          | Browser phone calls, run by `playwright.call.config.ts`        |
| `tests/e2e/a11y/axe.spec.ts`               | axe accessibility scans, light and dark                        |
| `tests/e2e/visual/` and `__screenshots__/` | Visual specs and their baseline images                         |

Some exercises to try:

1. Break something on purpose, for example change "Send message" to "Submit" in `apps/web/components/features/contact/ContactForm.tsx`. Rebuild, run `pnpm e2e contact`, read the failure, then open its trace.
2. In UI mode, pick "an empty submit shows each error beside its field" and step through it with the DOM snapshot open.
3. Open `tests/e2e/site/reveal.spec.ts` in UI mode, run "a block rises in step with the scroll", and click through its steps. The DOM snapshots show the StackPath role a quarter, then half way up.
4. Run `pnpm e2e contact --grep "live checking"` to watch the form flag errors as the test types.
5. Write a new test in `tests/e2e/site/` that checks the Experience section lists StackPath before Cisco. Run it alone with `--grep`.

### API test logs

The endpoint tests (`pnpm e2e -- --project=api`) and the security tests (`pnpm security`) log every call they make: the method and URL, the request headers and payload, then the response status, headers and body, and how long it took. Authorization and cookie headers are shown as `[redacted]`. On your machine the log goes to the console in full. In CI (`CI` set) and against a deployed site (`BASE_URL` set, such as the `@smoke` run against rcalvert.dev after a deploy), the console log is off, so CI and deploy output stay short. Each test's report attachments still carry its calls. Set `API_LOG_CONSOLE` to pick a level yourself in either place; the settings live in `tests/logging.config.json`, and environment variables override them for one run:

| Variable              | Values                                      | Default |
| --------------------- | ------------------------------------------- | ------- |
| `API_LOG_CONSOLE`     | `auto`, `full`, `compact`, `summary`, `off` | `auto`  |
| `API_LOG_STYLE`       | `table` (boxes) or `list` (plain lines)     | `table` |
| `API_LOG_FILE`        | `1` to also write files                     | off     |
| `API_LOG_DIR`         | folder, relative to the test package        | `logs`  |
| `API_LOG_MAX_SIZE_KB` | roll a file over before it passes this      | `1024`  |
| `API_LOG_MAX_FILES`   | files kept per worker, current included     | `5`     |

The levels:

- `full`: the test name, method and URL, request body and headers table, then the response status, time, body and headers table.
- `compact`: one line, `[time]: POST https://.../api/contact {"name":...} -> 200 OK (71 ms)`. No headers.
- `summary`: the same line without the request data.
- `off`: nothing on the console (files and attachments are still written).
- `auto`: `off` when `CI` or `BASE_URL` is set, otherwise `full`.

To see compact lines locally, or the full log in CI:

```powershell
$env:API_LOG_CONSOLE='compact'; pnpm e2e -- --project=api; Remove-Item Env:API_LOG_CONSOLE
```

Where to read it:

- **Terminal** (`pnpm e2e -- --project=api`, `pnpm security`): the default `table` style; the boxes line up in the terminal's fixed-width font.
- **UI mode** (`pnpm e2e -- --ui`): its console pane uses a proportional font, so the boxes do not line up there. Open the test's **Attachments** tab and the `api-log.txt` file instead, which shows the same tables in a fixed-width font, or start UI mode with `$env:API_LOG_STYLE='list'` for plain `name: 'value'` header lines in the console pane.
- **HTML report** (`pnpm --filter @portfolio/e2e exec playwright show-report`): open a test and expand `api-log.txt` under Attachments.

The security tests make about 6,000 calls, so one line each is easier to read:

```powershell
$env:API_LOG_CONSOLE='summary'; pnpm security; Remove-Item Env:API_LOG_CONSOLE
```

To keep the log on disk as well, with small files so the rollover is easy to watch:

```powershell
$env:API_LOG_FILE='1'; $env:API_LOG_MAX_SIZE_KB='64'; pnpm security; Remove-Item Env:API_LOG_FILE, Env:API_LOG_MAX_SIZE_KB
```

Files go to `tests/security/logs/` (or `tests/e2e/logs/` for the e2e package), one per Playwright worker: `api-worker-0.log`, then `api-worker-0.log.1` and so on as they roll over, oldest deleted first. Each line is one call as JSON. The folder is ignored by git. To turn files on for every run, set `"enabled": true` under `file` in `tests/logging.config.json`.

### Security tests

`tests/security` sends a curated list of naughty strings (script and SQL injection, control characters, right-to-left text and more) to `/api/contact`, in every field, and checks the server never fails and never echoes them back. Build first, as for the e2e tests:

```powershell
pnpm build
pnpm security
```

The same list runs against the validation rules with the unit tests (`pnpm test`), where each accepted value is parsed as HTML and must come out as plain text. See [tests/security/README.md](../tests/security/README.md).

## 5. Visual tests and the full CI run (Docker)

Screenshot pixels differ between Windows and Linux, so visual tests only run in the same Linux image CI uses. Docker Desktop must be running.

```powershell
pnpm e2e:docker
```

That runs everything CI runs, including Firefox and the visual comparisons. When you change the design on purpose, refresh the baselines and review the new images in the PR diff:

```powershell
pnpm e2e:docker --update-snapshots
```

The first run downloads the image and installs packages into Docker volumes, so it is slow; later runs take about two minutes.

## 6. API docs (TypeDoc)

Every exported function, component, type and constant in `apps/web` and `tests/e2e` carries a TSDoc comment, and each file starts with a short summary of what it holds or tests.

```powershell
pnpm docs:api
```

That writes HTML docs to `docs/api` (open `docs/api/index.html`). It fails if any export is undocumented or a `{@link}` is broken, and CI runs it on every change. ESLint checks the comment syntax (`tsdoc/syntax`).

## 7. Before you push

```powershell
pnpm check
```

That runs lint, type checks, unit tests and the build, in the order CI does.

## Troubleshooting

- **A page returns 500 right after a rebuild.** An old server is still running on port 3100 and Playwright is reusing it. Stop it, or close the terminal that started it, and run again.
- **"No standalone build found".** Run `pnpm build`. If the build fails on Windows with a locked file, stop any running `start:standalone` server first.
- **`ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` from `pnpm security`, `pnpm e2e` or another script.** The package's dependencies are not installed yet, usually after pulling a change that added them. Run `pnpm install` and try again.
- **Firefox fails with `spawn UNKNOWN`.** Windows is blocking the Playwright Firefox build. Use `pnpm e2e:docker` for Firefox.
