# Local testing guide

How to run the site and every test layer on your own machine, with the Playwright tools that make UI testing easier to learn. All commands run from the repo root in PowerShell.

## 1. One-time setup

```powershell
pnpm install
```

```powershell
pnpm --filter @portfolio/e2e exec playwright install chromium firefox webkit
```

The second command downloads the browsers Playwright drives. Firefox may be blocked from starting by Windows application control on some machines; use the Docker run in section 5 for Firefox when that happens.

## 2. Look at the site

### In Docker (recommended)

```powershell
pnpm dev:docker
```

Open <http://localhost:3000>. The first start takes about a minute while the container installs packages; watch it with `pnpm dev:docker:logs` until it prints `Ready`. Edits you save in Windows reload in the browser within a few seconds. Stop it with:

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

Each block marked `data-reveal` lies back and stands up once its top edge scrolls above a line near the bottom of the viewport. Scrolling back up lays it down at the same line, so you see it happen both ways. Three variables at the top of `apps/web/app/globals.css` control it:

| Variable            | Default  | Effect                                                   |
| ------------------- | -------- | -------------------------------------------------------- |
| `--reveal-duration` | `1200ms` | How long a block takes to stand up or lie down           |
| `--reveal-tilt`     | `80deg`  | How far back it lies first (90 is flat)                  |
| `--reveal-at`       | `85%`    | Where the line sits, measured down from the viewport top |

Save the file and reload the page. You can also try values live: in the browser dev tools, select `<html>` and edit the variable under Styles. The tests read the duration from the variable, so changing it does not break them.

#### What the reveal tests actually check

A Playwright test cannot watch an animation the way you do, so `tests/e2e/site/reveal.spec.ts` checks three things a visitor would notice:

1. **The state flips at the right place.** The test scrolls to an exact position (a block's top at 80% of the viewport, say) and checks the `is-revealed` class.
2. **The block is on screen when it flips.** `toBeInViewport()` proves the animation happens where you can see it. This is what caught the scroll-up bug: the block used to lie down only after it had left the screen.
3. **An animation is really running.** The browser lists running CSS transitions in `element.getAnimations()`. Right after the class flips, the test expects a running `transform` transition. To make sure this check never loses a race with the end of the animation, the test first sets `--reveal-duration` to 10 seconds with `page.addStyleTag()`. So yes, a long duration during testing helps, and the test sets it itself, whatever value you choose for the site.

Each test's comment lists its steps, and the same steps show as `test.step()` entries in UI mode and in the HTML report.

## 3. Unit tests (Vitest and Testing Library)

Unit tests sit next to the code they test, as `*.test.ts` or `*.test.tsx` in `apps/web`.

| Command                                                           | What it does                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| `pnpm test`                                                       | Runs every unit test once                                           |
| `pnpm --filter @portfolio/web exec vitest`                        | Watch mode: reruns tests as you save files                          |
| `pnpm --filter @portfolio/web exec vitest components/ContactForm` | Only files whose path matches                                       |
| `pnpm --filter @portfolio/web exec vitest -t "focuses the first"` | Only tests whose name matches                                       |
| `pnpm test:coverage`                                              | Runs with coverage; open `apps/web/coverage/lcov-report/index.html` |

Good files to read first: `lib/contact/schema.test.ts` (pure logic, table-driven with `it.each`) and `components/ContactForm.test.tsx` (rendering a component and driving it like a user with `userEvent`).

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
| `tests/e2e/a11y/axe.spec.ts`               | axe accessibility scans, light and dark                        |
| `tests/e2e/visual/` and `__screenshots__/` | Visual specs and their baseline images                         |

Some exercises to try:

1. Break something on purpose, for example change "Send message" to "Submit" in `apps/web/components/ContactForm.tsx`. Rebuild, run `pnpm e2e contact`, read the failure, then open its trace.
2. In UI mode, pick "an empty submit shows each error beside its field" and step through it with the DOM snapshot open.
3. Open `tests/e2e/site/reveal.spec.ts` in UI mode, run "scrolling up lays a block back down", and click through its steps. The DOM snapshot shows the StackPath role tilted part way, because the test slowed the animation down.
4. Run `pnpm e2e contact --grep "live checking"` to watch the form flag errors as the test types.
5. Write a new test in `tests/e2e/site/` that checks the Experience section lists StackPath before Cisco. Run it alone with `--grep`.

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
- **Firefox fails with `spawn UNKNOWN`.** Windows is blocking the Playwright Firefox build. Use `pnpm e2e:docker` for Firefox.
