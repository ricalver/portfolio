# BugHunter scope

Read by the claude-bughunter plugin's `/claude-bughunter:scope` check (`engine/scope.py --md`). Deny wins, and anything not listed is out of scope. A bare domain also covers its subdomains. Only this project's own local production build is in scope. See the "BugHunter" section of `CLAUDE.md`.

## In scope

- re:^localhost$
- 127.0.0.1

## Out of scope

- rcalvert.dev
- github.com
- githubusercontent.com
- cloudflare.com
- amazonaws.com
- 169.254.169.254
