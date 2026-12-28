#!/usr/bin/env bash
# Runs on the DMZ host as root: from deploy.sh, then every 15 minutes from
# portfolio-mail-credentials.timer.
#
# Assumes the role that can only send mail and writes its one-hour credentials where the web
# container reads them (ADR 0045). The container never uses the instance role.
set -euo pipefail

ROLE="${MAIL_ROLE_NAME:-portfolio-web-mail}"
# The user the web container runs as (apps/web/Dockerfile).
WEB_UID=1000
cd "$(dirname "$0")"

account="$(aws sts get-caller-identity --query Account --output text)"

umask 077
# compose.yaml mounts the directory, not the files, so the container sees each replacement.
install -d -m 0750 -o root -g "$WEB_UID" mail-credentials
# The format the AWS SDKs expect from credential_process. With an expiry in it, the SDK rereads
# the file before the credentials run out.
# shellcheck disable=SC2016  # the backticks are a JMESPath literal
aws sts assume-role --role-arn "arn:aws:iam::$account:role/$ROLE" \
  --role-session-name web-mail --duration-seconds 3600 --output json \
  --query 'Credentials.{Version: `1`, AccessKeyId: AccessKeyId, SecretAccessKey: SecretAccessKey, SessionToken: SessionToken, Expiration: Expiration}' \
  >mail-credentials/credentials.json.new
printf '[default]\ncredential_process = cat /run/mail-credentials/credentials.json\n' \
  >mail-credentials/config.new
for f in credentials.json config; do
  chown "$WEB_UID" "mail-credentials/$f.new"
  mv "mail-credentials/$f.new" "mail-credentials/$f"
done
