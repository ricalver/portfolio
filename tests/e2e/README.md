# End-to-end tests

Playwright UI, accessibility and visual tests, and real calls from the browser phone to the IVR. See the `playwright-tests` skill in `.claude/skills/` for the house style.

| Folder      | Specs                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `site/`     | Navigation, titles, repo links, 404, skip link, privacy, scroll reveal, photo, header pickers, share menu, picked-color contrast, console guard |
| `contact/`  | Contact form with and without JavaScript                                                                                                        |
| `call/`     | Browser phone calls through the SIP bridge and TURN relay to Asterisk, with `playwright.call.config.ts`                                         |
| `a11y/`     | axe scans of every page in light and dark mode                                                                                                  |
| `visual/`   | Screenshot comparisons (Linux only)                                                                                                             |
| `fixtures/` | The extended `test`, page list and the contact page object                                                                                      |

Every test also gets two automatic fixtures from `fixtures/index.ts`: `stubPhoto` serves a placeholder for the profile photo, and `failOnConsoleErrors` fails any test that logs a console error or throws an uncaught error. A test that expects one lists it with `test.use({ allowedConsoleErrors: [/pattern/] })`.

## Running

```sh
pnpm build                          # the suite runs against the production standalone build
pnpm e2e                            # all functional projects on this machine
pnpm e2e --project=chromium         # one browser
pnpm call:up; pnpm e2e:call         # browser phone calls, against the whole voice stack
pnpm e2e:docker                     # everything, including visual, in the CI Linux image
pnpm e2e:docker --update-snapshots  # refresh visual baselines after an intended design change
```

A longer guide with debugging tools and exercises is in [docs/local-testing.md](../../docs/local-testing.md).

Set `BASE_URL` to run against another deployment instead of a local server.
