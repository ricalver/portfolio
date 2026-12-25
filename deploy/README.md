# Deploy

- `aws/`: CloudFormation template for the AWS environment, and the scripts that deploy it and store its secrets. See [docs/aws-setup.md](../docs/aws-setup.md).
- `dmz/`: compose file, Caddyfile and deploy script for the DMZ host. The deploy workflow copies them to `/opt/portfolio` on each deploy.
- `ivr/`: the Asterisk and Piper containers for the sample IVR. See [ivr/README.md](ivr/README.md).
- `private/`: compose file for the Asterisk host (M3).

See [ADR 0003](../docs/adr/hosting.md#0003-deploys-through-ghcr-oidc-and-systems-manager), [ADR 0013](../docs/adr/hosting.md#0013-aws-resources-in-cloudformation) [ADR 0014](../docs/adr/hosting.md#0014-site-proxied-through-cloudflare) and [ADR 0015](../docs/adr/hosting.md#0015-the-host-runs-pinned-files).
