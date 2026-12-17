# Deploy

- `aws/`: CloudFormation template for the AWS environment, and the scripts that deploy it and store its secrets. See [docs/aws-setup.md](../docs/aws-setup.md).
- `dmz/`: compose file and Caddyfile for the DMZ host (M1).
- `private/`: compose file for the Asterisk host (M3).

See [ADR 0003](../docs/adr/0003-deploy-via-ghcr-oidc-and-ssm.md), [ADR 0013](../docs/adr/0013-define-aws-infrastructure-in-cloudformation.md) and [ADR 0014](../docs/adr/0014-proxy-the-site-through-cloudflare-with-an-origin-certificate.md).
