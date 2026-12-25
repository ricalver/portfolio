# Contact and report email

## 0011 Contact endpoint

The contact form posts JSON to `POST /api/contact`, a route in the web app, which repeats the browser's validation. The no-JavaScript form action calls the same function, so checks, limits and delivery live in one place.

- JSON only, because a plain cross-site HTML form can't send it without a CORS preflight. Cross-site requests and bodies over 32 KB are refused.
- validator.js checks the fields inside a zod schema that the browser and server share. HTML tags and control characters are refused, and a job link must be http(s) on a real domain.

## 0018 Sending through Amazon SES

The web container calls SES v2 with the instance role, so there is no SMTP user or stored key.

- A send counts only when SES returns a message ID. On any error the endpoint answers 500 and the form says the message didn't send.
- To and From are fixed by Parameter Store. The visitor's address goes only in Reply-To, and the email is plain text.
- At most 50 messages go out per UTC day. The count restarts with the container.
- It fails closed: a production server with no addresses fails every send. Local runs and Playwright (`CONTACT_DELIVERY=drop`) never send.
- In the SES sandbox, the recipient must be a verified identity.

## 0019 Broken-link reports

One press on the 404 page posts the missing path and the referrer to `POST /api/broken-link`, which emails the owner. The visitor types nothing, and nothing about them is sent. It shares the contact endpoint's request checks and SES setup.

- The same report is sent once per UTC day, and at most 20 reports go out per day, apart from the contact form's 50.
- Without JavaScript the control is a link to the contact form.
- The report test isn't tagged `@smoke`, so a smoke run on the live site never emails the owner.

## 0032 Five emails per visitor

Each visitor can send five emails per 24 hours from each form, so one script can't use up the daily cap that everyone shares. After that they get a 429 and keep what they typed. Messages that fail validation don't count; failed sends do.

- A visitor is the address in `CF-Connecting-IP`, which can be trusted because the origin admits only Cloudflare. IPv6 is counted by /64 network. Without the header, as on a local server, everyone is one visitor.
- Counts are in memory (`rate-limiter-flexible`), restart with the container, and hold addresses for up to 24 hours, as the privacy page says.
