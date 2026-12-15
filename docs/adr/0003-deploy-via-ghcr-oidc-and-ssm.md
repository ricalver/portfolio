# 0003. Deploy with GHCR images, GitHub OIDC and Systems Manager

- Status: accepted
- Date: 2026-12-15

## Context

Deploys must be automatic from `main`, auditable, and must not depend on an open SSH port or long-lived AWS keys stored in GitHub.

## Decision

1. GitHub Actions builds multi-arch images and pushes them to GitHub Container Registry (free for public repos, and visible on the repo page).
2. The deploy job assumes an AWS IAM role through GitHub's OIDC provider. The role's trust policy is scoped to this repo's `main` branch and the `production` environment.
3. The job uses AWS Systems Manager Run Command to run `docker compose pull && docker compose up -d` on each host.
4. Production deploys need approval through a GitHub Environment. A post-deploy `@smoke` Playwright run checks the live site.

## Consequences

- No inbound SSH. Port 22 stays closed on both hosts; Session Manager is the break-glass path.
- No AWS secrets in GitHub; the role's permissions are limited to SSM commands on two tagged instances.
- The private host needs outbound HTTPS to GHCR and SSM endpoints, routed through the DMZ host's NAT.
- A failed deploy leaves the previous containers running; rollback is redeploying the previous image tag.

## Alternatives considered

- SSH from Actions: simpler, but needs an open port and a stored private key.
- Amazon ECR: integrated with IAM, but costs money and hides images from repo visitors.
- CodeDeploy: more moving parts than SSM Run Command for two hosts.
