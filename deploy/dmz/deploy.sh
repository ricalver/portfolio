#!/usr/bin/env bash
# Runs on the DMZ host, as root through Systems Manager Run Command, from /opt/portfolio.
# The deploy workflow copies compose.yaml, Caddyfile and this script here first.
#
#   WEB_IMAGE=ghcr.io/ricalver/portfolio-web:sha-<commit> AWS_REGION=us-east-2 ./deploy.sh
#
# Writes the origin certificate from Parameter Store, pins the image in .env, then pulls and
# restarts the stack. A failure leaves the running containers alone. To roll back, run the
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

if [ -f .env ]; then cp .env .env.previous; fi
printf 'WEB_IMAGE=%s\n' "$WEB_IMAGE" >.env.new
umask 022

# Pull with the new .env before switching to it, so a bad tag never replaces a working one.
WEB_IMAGE="$WEB_IMAGE" docker compose pull --quiet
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
