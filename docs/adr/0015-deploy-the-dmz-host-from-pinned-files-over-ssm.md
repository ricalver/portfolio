# 0015. Deploy the DMZ host from pinned files over SSM

- Status: accepted
- Date: 2026-12-17
- Refines: [ADR 0003](0003-deploy-via-ghcr-oidc-and-ssm.md)

## Context

ADR 0003 chose GHCR images, GitHub OIDC and SSM Run Command. Putting it into practice left three questions: how the compose file and Caddyfile reach the host, how the host pulls images without credentials, and which architectures to build. The deploy role from ADR 0013 can only send shell commands to the instance tagged `portfolio-dmz`, with no S3 or ECR access.

## Decision

- The workflow sends a short SSM shell command that downloads `deploy/dmz/compose.yaml`, `Caddyfile` and `deploy.sh` from `raw.githubusercontent.com` **at the deployed commit**, then runs `deploy.sh` with the image tag `sha-<commit>`.
- `deploy.sh` reads the origin certificate from Parameter Store with the instance role, pulls the new image before switching `.env` to it, and waits for healthy containers.
- The `portfolio-web` package on GHCR is **public**, so the host pulls anonymously and no registry token passes through SSM. The workflow fails early with a clear message if the package is not public.
- Images are **arm64 only**, built natively on GitHub's `ubuntu-24.04-arm` runner, because the only host is Graviton.
- Deploys run on every push to `main`, which in git-flow means each release merge. The `production` environment allows `main` only.

## Consequences

- What runs on the host is exactly the reviewed commit, and the host keeps no repo checkout or Git credentials.
- Rollback is rerunning the workflow on an earlier commit, or `.env.previous` on the host.
- Release tags (`v*`) do not trigger a deploy by themselves; the merge to `main` does.
- An x86 host later would need a multi-arch build again.

## Alternatives considered

- Embedding the files in the SSM command: works, but hides them from review in the SSM console and approaches the parameter size limit as the voice stack grows.
- `docker login` on the host with the job's `GITHUB_TOKEN`: works for a private package, but puts a token into SSM command parameters.
- QEMU multi-arch builds: slower `next build` for an architecture nothing runs.
