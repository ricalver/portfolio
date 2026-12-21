# Deploy

- `aws/`: CloudFormation template for the AWS environment, and the scripts that deploy it and store its secrets. See [docs/aws-setup.md](../docs/aws-setup.md).
- `dmz/`: compose file, Caddyfile and deploy script for the DMZ host. The deploy workflow copies them to `/opt/portfolio` on each deploy.
- `ivr/`: the Asterisk and Piper containers for the sample IVR. See [ivr/README.md](ivr/README.md).
- `private/`: compose file for the Asterisk host (M3).

See [ADR 0003](../docs/adr/0003-deploy-via-ghcr-oidc-and-ssm.md), [ADR 0013](../docs/adr/0013-define-aws-infrastructure-in-cloudformation.md) [ADR 0014](../docs/adr/0014-proxy-the-site-through-cloudflare-with-an-origin-certificate.md) and [ADR 0015](../docs/adr/0015-deploy-the-dmz-host-from-pinned-files-over-ssm.md).
