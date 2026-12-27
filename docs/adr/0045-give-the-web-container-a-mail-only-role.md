# 0045. Give the web container a mail-only AWS role

- Status: proposed
- Date: 2026-12-27
- Amends: [0018](0018-send-contact-mail-through-ses.md)

## Context

The web container sent contact mail with the instance role (ADR 0018). The host needs that role for more than mail, such as reading the site's parameters on each deploy. The container only needs to send mail.

## Decision

- **Its own role.** `portfolio-web-mail` can only send mail from the domain.
- **Short-lived credentials.** The host assumes the role and writes one-hour credentials to a directory the container mounts read-only. A systemd timer replaces them every 15 minutes, and the AWS SDK rereads them before they expire.
- **No instance role in containers.** The metadata service's hop limit is 1, so its answers reach the host and not the containers. The SDK in the container is also told not to ask, so a missing file fails the send instead of falling back.
- **Checked on deploy.** A deploy stops before it changes the running site if the host can't assume the role.

## Consequences

- The role must exist before a release with this change is deployed.
- Earlier releases send mail with the instance role. Rolling back to one needs hop limit 2 again, and `ses:SendEmail` on the instance role.

## Alternatives considered

- An IAM user's access key in Parameter Store: simpler, but a long-lived key to store and rotate.
