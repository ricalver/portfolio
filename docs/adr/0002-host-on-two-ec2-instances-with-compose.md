# 0002. Host on two EC2 instances with Docker Compose, no IaC yet

- Status: accepted (its "no IaC" decision is superseded by [ADR 0013](0013-define-aws-infrastructure-in-cloudformation.md))
- Date: 2026-12-15

## Context

The site, a SIP bridge, a TURN relay and Asterisk must run always-on for under $40 a month. Asterisk must sit in a private network, separate from anything the internet can reach. Every service already runs in a container locally.

## Decision

- Two EC2 instances in one VPC, each running Docker Compose:
  - **DMZ host**, `t4g.small` in a public subnet with one Elastic IP: Caddy (TLS via Let's Encrypt), Next.js, the SIP bridge and coturn.
  - **Private host**, `t4g.micro` in a private subnet with no public IP: Asterisk only. Resize to `t4g.small` if call tests show strain.
- No load balancer and no NAT gateway. Caddy terminates TLS, and the DMZ host acts as NAT for the private host, limited to outbound HTTPS.
- No infrastructure as code for now. The VPC, subnets, security groups, instances, IAM role and SES identity are created once by hand, and every step is recorded as an AWS CLI command in `docs/aws-setup.md` so it can be repeated and reviewed.
- Graviton (ARM) instances, so images build for `linux/arm64` (and `linux/amd64` for CI) with Buildx.

## Consequences

- Estimated cost is about $24 a month (confirm in the AWS Pricing Calculator before launch), well under the $40 ceiling. An AWS Budget alarm at $40 is set on day one.
- The same compose files run locally and in production, so CI tests what ships.
- Avoiding an ALB and NAT gateway saves about $50 a month but makes the DMZ host a single point of failure. That is acceptable for a portfolio.
- Manual setup can drift. `docs/aws-setup.md` is the source of truth; revisit IaC (Terraform or CDK) if the setup grows.

## Alternatives considered

- ECS Fargate or App Runner: simpler scaling, but higher fixed cost and awkward for Asterisk's UDP media.
- Lightsail: cheaper, but weaker private networking and IAM integration.
- One instance for everything: cheaper, but loses the DMZ boundary that the security tests prove.
