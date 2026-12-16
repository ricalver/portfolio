# 0011. Post the contact form to a JSON endpoint and validate with validator.js

- Status: proposed
- Date: 2026-12-16

## Context

The owner asked for the contact form to post its data to an API that will later send the email, with validation on that API as well as in the browser, and for the field checks to use the validator.js package with HTML refused. The form also gains an optional job posting link.

## Decision

- **Endpoint:** `POST /api/contact`, a Next.js route handler in the existing web app (no separate backend service). It accepts only `application/json` up to 32 KB (read in pieces, so a chunked or mislabelled body cannot exhaust memory), refuses requests the browser marks as cross-site (Origin host differs from Host, or `Sec-Fetch-Site: cross-site`), reads only the known fields, and runs the shared validation. Answers: 200 sent, 422 field errors, 400/403/413/415 for bad requests, 500 for a delivery failure with no detail. Responses are `Cache-Control: no-store`.
- **One server path:** the endpoint and the no-JavaScript server action both call `submitContact`, so validation, delivery and any future rate limit or bot check live in one place. The server action's body limit is lowered to 32 KB to match.
- **Validation:** validator.js (`isEmail`, `isURL`, `isIP`, `isLength`) does the field checks inside the existing zod schema, which the browser and server share. HTML tags, control and bidirectional-override characters are refused; the job link must be http(s) on a real domain, with no credentials, IP address, quotes or backslashes.
- **Delivery stays a stub** until the owner approves the AWS side. Before real sending, the items in the threat model's "before sending email" list must be in place.

## Consequences

- Scripts and attackers hit the same rules as visitors; Playwright's `api` project tests the endpoint with no browser.
- Validation regex alone is not an output defence: the email must be sent as text/plain (or every field HTML-escaped), with the visitor's address only in Reply-To.
- Two runtime dependencies for validation (zod and validator.js) to keep updated.

## Alternatives considered

- A separate Python service for the API: another container and deploy for one endpoint; the route handler shares the schema with the browser directly.
- Replacing zod entirely with validator.js: validator.js checks strings but does not describe an object or collect one message per field; zod keeps doing that.
- Form-encoded posts to the endpoint: those can be sent cross-site by a plain HTML form with no CORS preflight; JSON-only cannot.
