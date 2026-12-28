# AWS setup

The AWS environment is one CloudFormation stack, defined in [`deploy/aws/portfolio.yaml`](../deploy/aws/portfolio.yaml) (see [ADR 0013](adr/hosting.md#0013-aws-resources-in-cloudformation)). Secrets live in Parameter Store, and DNS is on Cloudflare (see [ADR 0014](adr/hosting.md#0014-site-proxied-through-cloudflare)).

Region: `us-east-2` (Ohio), the home Region of the AWS project. Expected cost: about $17.50 a month for the DMZ host, about $24.50 once the Asterisk host is added.

## What the stack creates

| Resource             | Name                        | Notes                                                         |
| -------------------- | --------------------------- | ------------------------------------------------------------- |
| VPC                  | `portfolio-vpc`             | 10.0.0.0/16, one Availability Zone                            |
| Public subnet        | `portfolio-dmz`             | 10.0.1.0/24, route to the internet gateway                    |
| Private subnet       | `portfolio-private`         | 10.0.2.0/24, local route only, no NAT gateway                 |
| Prefix list          | `portfolio-cloudflare-ipv4` | Cloudflare's 15 IPv4 ranges                                   |
| Security group       | `portfolio-web-dmz`         | TCP 443 from the prefix list only; no SSH                     |
| EC2 instance         | `portfolio-dmz`             | `t4g.small`, Amazon Linux 2023 arm64, IMDSv2, Docker on boot  |
| Elastic IP           | `portfolio-dmz`             | new, or an existing one passed in                             |
| Instance role        | `portfolio-dmz-instance`    | SSM core, read `/portfolio/*`, assume the mail role           |
| Mail role            | `portfolio-web-mail`        | The web container's only AWS access: SES send from the domain |
| Deploy role          | `portfolio-github-deploy`   | GitHub OIDC, `production` environment only, SSM Run Command   |
| GitHub OIDC provider | `token.actions.github...`   | created unless an existing ARN is passed in                   |
| SES domain identity  | `rcalvert.dev`              | Easy DKIM 2048-bit, MAIL FROM `mail.rcalvert.dev`             |
| Budget (optional)    | `portfolio-monthly`         | $40, alerts at 50% and 80% actual and 100% forecast           |

Not in the stack: Parameter Store values (secrets), the SES recipient identity (your private inbox), the AWS project's spend limit, and everything in Cloudflare and GitHub.

## Where to run the commands

Use **AWS CloudShell** (the terminal icon at the bottom of the console). It is already signed in and has the AWS CLI.

```bash
git clone https://github.com/ricalver/portfolio
cd portfolio
```

## Build from scratch

1. **Deploy the stack.**

   ```bash
   BUDGET_EMAIL='you@example.com' deploy/aws/deploy-stack.sh
   ```

   The script prints the outputs: the Elastic IP, the deploy role ARN and three DKIM records.

2. **Store the secrets.** Create the Cloudflare Origin Certificate first (see Cloudflare below), save the certificate and key into two files in CloudShell, then:

   ```bash
   deploy/aws/put-parameters.sh origin.pem origin.key
   rm origin.pem origin.key
   ```

   The script asks for the contact inbox and sender address, stores all four values as SecureStrings under `/portfolio/`, and asks SES to verify the inbox. Click the link SES emails you.

   Store the CA certificate for Authenticated Origin Pulls too (see Cloudflare below). Every deploy needs it:

   ```bash
   aws ssm put-parameter --region us-east-2 --overwrite --type SecureString \
     --name /portfolio/aop-ca --value file://aop-ca.pem
   ```

   Use the file, not a paste into the console, which can damage it. Then check that the stored CA signed the client certificate. The last line must say `OK`:

   ```bash
   aws ssm get-parameter --region us-east-2 --with-decryption --name /portfolio/aop-ca \
     --query Parameter.Value --output text > stored-ca.pem
   openssl verify -purpose sslclient -CAfile stored-ca.pem client.pem
   ```

3. **Update Cloudflare** with the Elastic IP and the DKIM records.

4. **Update GitHub** with the deploy role ARN.

5. **Check the host.** EC2 → `portfolio-dmz` → Connect → Session Manager, then `docker compose version`. First-boot output is in `/var/log/cloud-init-output.log`.
6. **Check contact email** once the first deploy is live: follow [Contact email (SES)](#contact-email-ses) below, then send a message from the contact page.

## Adopting the first hand-built environment

The first environment (2026-12-16) was built by hand in the console. Nothing is deployed on it yet, so the stack replaces it rather than importing it, while keeping the three things DNS and GitHub depend on: the Elastic IP, the OIDC provider and the SES domain identity.

1. Note the existing IDs:

   ```bash
   aws ec2 describe-addresses --query 'Addresses[].[PublicIp,AllocationId]' --output text
   aws iam list-open-id-connect-providers --query 'OpenIDConnectProviderList[].Arn' --output text
   ```

2. Disassociate the Elastic IP from the hand-built instance (EC2 → Elastic IPs → Actions → Disassociate). Keep the allocation.
3. Deploy the stack, reusing them:

   ```bash
   EXISTING_EIP_ALLOCATION_ID=eipalloc-... \
   EXISTING_OIDC_PROVIDER_ARN=arn:aws:iam::...:oidc-provider/token.actions.githubusercontent.com \
   MANAGE_SES_IDENTITY=false \
   BUDGET_EMAIL='you@example.com' \
   deploy/aws/deploy-stack.sh
   ```

   Skip `BUDGET_EMAIL` if the hand-made budget stays.

4. Point GitHub's `AWS_DEPLOY_ROLE_ARN` at the new `portfolio-github-deploy` role.
5. Delete the hand-built pieces: the instance `portfolio-dmz` (turn off termination protection first), the security group `web-dmz`, the prefix list `cloudflare-ipv4`, the VPC `portfolio-vpc` (created by the console wizard), and the roles `portfolio-ec2` and `github-deploy`. Check the stack's resources first so the right ones go: the stack's names all start with `portfolio-`, and its VPC carries the tag `aws:cloudformation:stack-name`.

The Parameter Store values and the verified SES identities carry over unchanged, and the Cloudflare A record keeps working because the Elastic IP is the same.

## Contact email (SES)

The contact form and the 404 page's broken-link report send mail through SES ([ADR 0018](adr/email.md#0018-sending-through-amazon-ses)) with the `portfolio-web-mail` role ([ADR 0045](adr/email.md#0045-a-mail-only-role-for-the-web-container)). The server reads `CONTACT_TO` and `CONTACT_FROM`, which `deploy.sh` copies from `/portfolio/contact-to` and `/portfolio/contact-from` on each deploy.

1. **Values.** `contact-to` is the owner's private inbox, and `contact-from` is an address at the domain, such as `contact@rcalvert.dev`. Both are stored by `put-parameters.sh`; never leave a placeholder in either. Check them:

   ```bash
   aws ssm get-parameters --region us-east-2 --with-decryption \
     --names /portfolio/contact-to /portfolio/contact-from \
     --query 'Parameters[].[Name,Value]' --output text
   ```

2. **Identities.** The domain and, while SES is in the sandbox, the inbox must both show `SUCCESS`:

   ```bash
   aws sesv2 list-email-identities --region us-east-2 \
     --query 'EmailIdentities[].[IdentityName,VerificationStatus]' --output text
   ```

3. **No default configuration set.** The SES console's "Get started" wizard creates `my-first-configuration-set` and makes it the default for the identities it touches. SES then also checks `ses:SendEmail` on that set, which the mail role does not grant, so every send fails with `AccessDeniedException`. Each identity should print `None`; detach a set with the second command:

   ```bash
   for I in rcalvert.dev you@example.com; do
     echo "$I: $(aws sesv2 get-email-identity --region us-east-2 --email-identity "$I" --query ConfigurationSetName --output text)"
   done
   aws sesv2 put-email-identity-configuration-set-attributes --region us-east-2 --email-identity rcalvert.dev
   ```

4. **Redeploy** after changing a parameter (Actions → Deploy → Run workflow on `main`), because the values reach the site only through `.env`. Identity and configuration-set changes take effect without a redeploy.
5. **Test** by sending a message from the contact page.

If the form says "did not send", the server logs the error's name only, so no address or message text reaches the log. From CloudShell:

```bash
R=us-east-2
ID=$(aws ec2 describe-instances --region $R --filters Name=tag:Name,Values=portfolio-dmz Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text)
C=$(aws ssm send-command --region $R --instance-ids "$ID" --document-name AWS-RunShellScript \
  --parameters 'commands=["cd /opt/portfolio && docker compose logs web --since 1h 2>&1 | grep -i \"delivery failed\" | tail -3"]' \
  --query Command.CommandId --output text)
sleep 8; aws ssm get-command-invocation --region $R --command-id "$C" --instance-id "$ID" --query StandardOutputContent --output text
```

- `AccessDeniedException`: a missing permission or a default configuration set (step 3). To see the full message, run `aws sesv2 send-email` the same way on the host with the mail role: put `[default]` and `credential_process = cat /opt/portfolio/mail-credentials/credentials.json` in a file and point `AWS_CONFIG_FILE` at it.
- `CredentialsProviderError`: the credentials are missing or expired. On the host, check `systemctl status portfolio-mail-credentials.service`.
- `MessageRejected`: an identity is not verified, or the inbox is not verified while in the sandbox.
- `ContactNotConfiguredError`: `CONTACT_TO` or `CONTACT_FROM` is empty on the host; check the parameters and redeploy.

## Cloudflare

All in the `rcalvert.dev` zone.

| Name               | Type  | Value                                      | Proxy    |
| ------------------ | ----- | ------------------------------------------ | -------- |
| `rcalvert.dev`     | A     | the Elastic IP                             | Proxied  |
| `www`              | CNAME | `rcalvert.dev`                             | Proxied  |
| DKIM (3)           | CNAME | from the stack outputs or SES console      | DNS only |
| `mail`             | MX    | `feedback-smtp.us-east-2.amazonses.com` 10 | DNS only |
| `mail`             | TXT   | `v=spf1 include:amazonses.com ~all`        | DNS only |
| `_dmarc`           | TXT   | `v=DMARC1; p=none` (tighten later)         | DNS only |
| `turn` (voice, M3) | A     | the Elastic IP                             | DNS only |

Settings:

- Rules → Redirect Rules: redirect `www` to the bare domain.
- SSL/TLS → Overview: **Full (strict)**.
- SSL/TLS → Edge Certificates: Always Use HTTPS on, minimum TLS 1.2. HSTS stays off until the site is stable.
- SSL/TLS → Origin Server: Create Certificate (RSA, `rcalvert.dev` and `*.rcalvert.dev`, 15 years). It is shown once; store it with `put-parameters.sh` and keep no other copy.
- Authenticated Origin Pulls ([ADR 0034](adr/hosting.md#0034-cloudflares-client-certificate-at-the-origin)): Caddy refuses any connection without a client certificate signed by our own CA. Set it up in this order, or the site goes down:
  1. Upload the client certificate and its key (signed by the CA) as the **zone-level** certificate.
  2. Turn on zone-level Authenticated Origin Pulls. Uploading the certificate does not turn it on.
  3. Store the CA certificate as `/portfolio/aop-ca`, then deploy. Keep the CA's private key offline: never in AWS, on the host or in the repo.

  If the site returns error 520 after a deploy, roll back by re-running the last good Deploy run on `main`. A run started on a tag is refused by the `production` environment.

  To turn it off, deploy a Caddyfile without `client_auth` first, then turn it off in Cloudflare. To change the CA, put the old and new CA certificates together in `/portfolio/aop-ca` and deploy, replace the client certificate in Cloudflare, then remove the old CA and deploy again. Renew the client certificate before it expires.

- Email → DMARC Management: optional, free reports.
- Domain Registration: auto-renew on.

When Cloudflare changes its IP ranges (rare; see [cloudflare.com/ips-v4](https://www.cloudflare.com/ips-v4)), update the prefix list in the template and redeploy.

## Updates and the host's image

The host installs OS updates every Sunday at 09:00 UTC and restarts if they need it ([ADR 0046](adr/hosting.md#0046-the-host-updates-itself-and-its-image-is-pinned)). On the host, `systemctl list-timers os-updates.timer` shows the next run and `journalctl -u os-updates` the last ones.

Updating the stack keeps the host's image. To move to another one, which **replaces the host**, pass it: `AMI_ID=ami-... deploy/aws/deploy-stack.sh`. The host is protected from termination, so turn that off first.

## GitHub

- Settings → Environments → `production`: required reviewer = the owner, deployment branches = `main` only.
- Environment secret: `AWS_DEPLOY_ROLE_ARN=<DeployRoleArn output>`. It opens nothing by itself, but holds the account number, and deploy logs are public. A variable of the same name works too, and shows it.
- Environment variables (none are sensitive): `AWS_REGION=us-east-2`, `DEPLOY_INSTANCE_TAG=portfolio-dmz`, `SITE_URL=https://rcalvert.dev`.
- No AWS keys, email addresses or certificates in GitHub.
- After the first deploy run pushes the image: Profile → Packages → `portfolio-web` → Package settings → Change visibility → **Public**, then re-run the workflow. The host pulls without credentials ([ADR 0015](adr/hosting.md#0015-the-host-runs-pinned-files)).

## Deploys

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) runs on every push to `main` (each release merge) and from Actions → Deploy → Run workflow on `main`.

1. **Build and push web image:** arm64 image `ghcr.io/ricalver/portfolio-web:sha-<commit>`, then a check that it can be pulled anonymously.
2. **Deploy to the DMZ host:** waits for the owner's approval in the `production` environment, assumes `portfolio-github-deploy`, and sends an SSM command that fetches [`deploy/dmz/`](../deploy/dmz) at that commit into `/opt/portfolio` and runs `deploy.sh`.
3. **Smoke tests:** the `@smoke` Playwright tests against `SITE_URL`, in Chromium and mobile Chrome.

On the host (Session Manager), `cd /opt/portfolio && sudo docker compose ps` shows the stack, and `sudo docker compose logs -f` follows it. To roll back without a new run: `sudo cp .env.previous .env && sudo docker compose up -d --wait`.

If the deploy job fails with `Not authorized to perform sts:AssumeRoleWithWebIdentity`, compare the deploy role's trust policy with the token's subject. Repositories created after 2026-07-15 get [immutable subject claims](https://docs.github.com/en/actions/reference/security/oidc) by default, so this repo's token says `repo:ricalver@26770808/portfolio@1498444949:environment:production`. The stack's trust policy accepts that form and the older `repo:ricalver/portfolio:environment:production`.

Run the smoke tests yourself against the live site, with one worker so the laptop stays responsive:

```bash
BASE_URL=https://rcalvert.dev pnpm e2e --grep @smoke --project chromium --workers 1
```

## Account-level settings (manual, once)

The account uses AWS's new sign-up, so it is a **project**: sign-in is through the owner's Builder ID, and there are no IAM users or groups.

- MFA on the Builder ID and on the Google account behind it.
- Project spend limit: $40, pausing high-cost resources before the limit. It is a hard stop, so keep it above the expected bill.
- Paid plan (not the free plan), so the account does not close after six months.
- Optional hardening: remove the rules from the VPC's default security group so anything launched with it by mistake is isolated.

## Tearing down

```bash
aws ec2 modify-instance-attribute --instance-id <DmzInstanceId> --no-disable-api-termination
aws cloudformation delete-stack --stack-name portfolio
```

An Elastic IP passed in with `EXISTING_EIP_ALLOCATION_ID` is not deleted with the stack and keeps costing $3.65 a month until it is released.
