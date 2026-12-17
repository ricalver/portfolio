#!/usr/bin/env bash
# Store the site's private settings in Parameter Store as SecureStrings.
# Values are typed at the prompt and never written to the repo or shell history.
#
#   deploy/aws/put-parameters.sh path/to/origin.pem path/to/origin.key
#
# The two files are the Cloudflare Origin Certificate and its private key.
# Delete them once this script succeeds. Rerunning overwrites existing values.
set -euo pipefail

REGION="${AWS_REGION:-us-east-2}"
PREFIX="${PARAMETER_PREFIX:-/portfolio}"

if [ "$#" -ne 2 ]; then
  echo "usage: $0 ORIGIN_CERT_FILE ORIGIN_KEY_FILE" >&2
  exit 2
fi
cert_file="$1"
key_file="$2"
for f in "$cert_file" "$key_file"; do
  [ -r "$f" ] || { echo "cannot read $f" >&2; exit 1; }
done

put() {
  aws ssm put-parameter --region "$REGION" --overwrite \
    --name "$1" --type SecureString --value "$2" >/dev/null
  echo "stored $1"
}

read -r -p "Inbox that receives contact messages: " contact_to
read -r -p "Sender address at your domain [contact@rcalvert.dev]: " contact_from
contact_from="${contact_from:-contact@rcalvert.dev}"

put "${PREFIX}/contact-to" "$contact_to"
put "${PREFIX}/contact-from" "$contact_from"
put "${PREFIX}/origin-cert" "file://${cert_file}"
put "${PREFIX}/origin-key" "file://${key_file}"

# In the SES sandbox the recipient must be a verified identity too.
if ! aws sesv2 get-email-identity --region "$REGION" --email-identity "$contact_to" >/dev/null 2>&1; then
  aws sesv2 create-email-identity --region "$REGION" --email-identity "$contact_to" >/dev/null
  echo "SES sent a verification link to the contact inbox; click it."
fi

echo
aws ssm get-parameters-by-path --region "$REGION" --path "$PREFIX" \
  --query 'Parameters[].Name' --output text
