# AWS setup

Status: placeholder for M0. Filled in during M1 (DMZ host) and M3 (private host).

There is no infrastructure as code (see [ADR 0002](adr/0002-host-on-two-ec2-instances-with-compose.md)). Every resource is created once by hand, and each step is recorded here as an AWS CLI command so the setup can be repeated and reviewed.

## Planned steps

1. Budget alarm at $40 a month.
2. VPC with one public and one private subnet.
3. Security groups: DMZ (443, TURN ports) and private (only from the DMZ group).
4. DMZ instance (`t4g.small`) with an Elastic IP; private instance (`t4g.micro`).
5. IAM role for GitHub OIDC deploys, scoped to SSM Run Command on tagged instances.
6. SES domain identity for `rcalvert.dev` and a production access request.
7. Weekly EBS snapshots of the private host.

## DNS (Cloudflare)

DNS for `rcalvert.dev` is on Cloudflare, not Route 53 (see [ADR 0006](adr/0006-register-domain-and-dns-on-cloudflare.md)). Planned records, all DNS-only (gray cloud):

| Name           | Type  | Value               |
| -------------- | ----- | ------------------- |
| `rcalvert.dev` | A     | DMZ host Elastic IP |
| `www`          | CNAME | `rcalvert.dev`      |
| SES DKIM (3)   | CNAME | values from SES     |
| `rcalvert.dev` | TXT   | SPF including SES   |
| `_dmarc`       | TXT   | DMARC policy        |
