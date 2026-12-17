# 0007. Define the AWS infrastructure in CloudFormation

- Status: accepted
- Date: 2026-12-17
- Supersedes: the "no infrastructure as code" part of [ADR 0002](0002-host-on-two-ec2-instances-with-compose.md)

## Context

ADR 0002 chose to create the AWS resources by hand and record each step. The first hand setup (VPC, security group, prefix list, IAM roles, instance, Elastic IP, OIDC provider, SES identity) took an evening of console work. Rebuilding it after a mistake, or in a new account, would mean repeating every step and hoping nothing is missed.

The account was created with AWS's new sign-up, so it is a single-Region project (`us-east-2`) with AWS-managed guardrails. IAM roles, OIDC providers, EC2, VPC, SES and Systems Manager all work inside it.

## Decision

Describe the AWS resources in one CloudFormation template, `deploy/aws/portfolio.yaml`, deployed as one stack by `deploy/aws/deploy-stack.sh`.

- The template owns the network, the Cloudflare prefix list and security group, both IAM roles, the instance, the Elastic IP and (optionally) the SES domain identity and the GitHub OIDC provider.
- Secrets never go in the template. `deploy/aws/put-parameters.sh` writes the contact addresses and the Cloudflare origin certificate to Parameter Store as SecureStrings, from values typed at the prompt.
- Cloudflare stays manual and documented in `docs/aws-setup.md`; it is a separate account with a handful of records.
- `cfn-lint` checks the template in CI.

## Consequences

- A rebuild is one command plus the Parameter Store script and a DNS update, instead of an evening of clicking.
- Changes to the infrastructure are reviewed in pull requests like any other code, and drift detection shows hand edits.
- Resources already created by hand can be adopted through parameters (existing Elastic IP, OIDC provider, SES identity) so the domain's DNS records stay valid.
- CloudFormation is AWS-only. That is fine for a single-cloud portfolio.

## Alternatives considered

- Terraform: popular and multi-cloud, but needs a remote state file (an S3 bucket and lock) to look after, and a resource import for each hand-made resource.
- AWS CDK: generates CloudFormation from TypeScript, but adds a build step and a bootstrap stack for a template this small.
- An AWS CLI script: easy to read, but it only creates. Rerunning it after a partial failure, or changing one setting, is manual.
