#!/usr/bin/env bash
# Store the GitHub token that lets the site start visitors' test runs (ADR 0022).
# It is typed at the prompt, not shown, and never written to the repo or shell history.
#
#   deploy/aws/put-test-runs-token.sh
#
# Create it first at https://github.com/settings/personal-access-tokens/new: a fine-grained token
# for this repository only, with the repository permission "Actions: Read and write" and nothing
# else. The site picks it up at the next deploy. To turn visitor runs off, revoke the token.
set -euo pipefail

REGION="${AWS_REGION:-us-east-2}"
PREFIX="${PARAMETER_PREFIX:-/portfolio}"

read -r -s -p "GitHub token: " token
echo
[ -n "$token" ] || { echo "no token given" >&2; exit 2; }

# From a pipe, so the token never shows in the process list.
printf '%s' "$token" | aws ssm put-parameter --region "$REGION" --overwrite \
  --name "${PREFIX}/test-runs-token" --type SecureString --value file:///dev/stdin >/dev/null
echo "stored ${PREFIX}/test-runs-token"
