# 0009. Load the profile photo from GitHub through the site's image service

- Status: proposed
- Date: 2026-12-16

## Context

The owner wants a profile photo on the home page that updates by itself when the photo changes elsewhere, ideally on LinkedIn. LinkedIn photo URLs are signed and expire, and LinkedIn's User Agreement forbids automated scraping, so fetching the LinkedIn photo would break and break the terms. The official LinkedIn API returns the photo only with the member's OAuth token, which means registering an app and refreshing tokens: an external service this milestone does not allow.

GitHub serves every account's current photo at a stable public address, `https://avatars.githubusercontent.com/u/<account id>`.

## Decision

The hero shows the GitHub avatar for account 26770808 with `next/image`. `next.config.ts` allows that one path on `avatars.githubusercontent.com` and nothing else. The site's image service fetches, resizes and caches the photo for up to an hour (`minimumCacheTTL: 3600`), so visitors' browsers only talk to this site and GitHub never sees their addresses.

The image service offers only the two widths the photo is drawn at (128px for 1x, 256px for 2x), one quality (75), and no local files (`localPatterns: []`). Any other request gets a 400 before anything is fetched or resized, so nobody can make the small DMZ host resize on demand for sizes the site never shows.

Tests never fetch the real photo: the `stubPhoto` fixture answers `/_next/image` requests with a local placeholder.

## Consequences

- Changing the GitHub photo updates the site within an hour. To match LinkedIn, upload the same photo to both.
- The server now makes outbound HTTPS requests to `avatars.githubusercontent.com`. The M1c network rules must allow it, and the threat model should list it.
- If GitHub is unreachable, the photo is missing but the page still works; its alt text names the owner.

## Alternatives considered

- Scrape or hotlink the LinkedIn photo: the URLs expire and the terms forbid it.
- LinkedIn API with OAuth: works, but needs an app, token refresh and an external service.
- A copy in the repo: simplest and fully offline, but does not update by itself.
- Let browsers load the GitHub URL directly: no server fetch, but tells GitHub about every visitor.
