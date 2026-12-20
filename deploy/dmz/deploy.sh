#!/usr/bin/env bash
# Runs on the DMZ host, as root through Systems Manager Run Command, from /opt/portfolio.
# The deploy workflow copies compose.yaml, Caddyfile and this script here first.
#
#   WEB_IMAGE=ghcr.io/ricalver/portfolio-web:sha-<commit> AWS_REGION=us-east-2 ./deploy.sh
#
# Writes the origin certificate and the contact addresses from Parameter Store, pins the image
# in .env, then pulls and restarts the stack. A failure leaves the running containers alone. To roll back, run the
# deploy workflow again on an earlier commit, or copy .env.previous to .env and rerun this
# script with that WEB_IMAGE.
set -euo pipefail

: "${WEB_IMAGE:?WEB_IMAGE is required}"
REGION="${AWS_REGION:-us-east-2}"
PREFIX="${PARAMETER_PREFIX:-/portfolio}"
cd "$(dirname "$0")"

param() {
  aws ssm get-parameter --region "$REGION" --with-decryption \
    --name "$PREFIX/$1" --query Parameter.Value --output text
}

umask 077
install -d -m 0700 certs
param origin-cert >certs/origin.pem.new
param origin-key >certs/origin.key.new
mv certs/origin.pem.new certs/origin.pem
mv certs/origin.key.new certs/origin.key

# Read into variables first: a failed read inside printf's arguments would not stop the script.
CONTACT_TO="$(param contact-to)"
CONTACT_FROM="$(param contact-from)"
# Optional: without it the site shows saved test runs and starts none (ADR 0022).
TEST_RUNS_TOKEN="$(param test-runs-token 2>/dev/null)" || TEST_RUNS_TOKEN=""
export WEB_IMAGE CONTACT_TO CONTACT_FROM TEST_RUNS_TOKEN AWS_REGION="$REGION"

if [ -f .env ]; then cp .env .env.previous; fi
# Still under umask 077: .env holds the owner's inbox address and the GitHub token.
{
  printf 'WEB_IMAGE=%s\n' "$WEB_IMAGE"
  printf 'AWS_REGION=%s\n' "$REGION"
  printf 'CONTACT_TO=%s\n' "$CONTACT_TO"
  printf 'CONTACT_FROM=%s\n' "$CONTACT_FROM"
  printf 'TEST_RUNS_TOKEN=%s\n' "$TEST_RUNS_TOKEN"
} >.env.new
umask 022

# Pull with the new values (exported above, so they win over the old .env) before switching to
# it, so a bad tag never replaces a working one.
docker compose pull --quiet
mv .env.new .env
docker compose up -d --remove-orphans --wait --wait-timeout 120

# Caddy runs with its admin API off, so it only rereads its config or certificate on restart.
config_sum="$(cat Caddyfile certs/origin.pem certs/origin.key | sha256sum)"
if [ ! -f .caddy.sum ] || [ "$(cat .caddy.sum)" != "$config_sum" ]; then
  docker compose restart caddy
  printf '%s\n' "$config_sum" >.caddy.sum
fi
docker compose ps
docker image prune -f >/dev/null
echo "deployed $WEB_IMAGE"
