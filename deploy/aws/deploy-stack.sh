#!/usr/bin/env bash
# Create or update the portfolio CloudFormation stack, then print its outputs.
#
# Run from the repo root, in AWS CloudShell or anywhere the AWS CLI is signed in:
#   deploy/aws/deploy-stack.sh
#
# Optional environment variables (all have safe defaults):
#   STACK_NAME                 default: portfolio
#   AWS_REGION                 default: us-east-2
#   EXISTING_EIP_ALLOCATION_ID reuse an Elastic IP (eipalloc-...) so DNS stays valid
#   EXISTING_OIDC_PROVIDER_ARN reuse the GitHub OIDC provider instead of creating one
#   MANAGE_SES_IDENTITY        "false" if the SES domain identity exists outside the stack
#   BUDGET_EMAIL               address for budget alerts; empty skips the budget
#   INSTANCE_TYPE              default: t4g.small
set -euo pipefail

STACK_NAME="${STACK_NAME:-portfolio}"
REGION="${AWS_REGION:-us-east-2}"
TEMPLATE="$(dirname "$0")/portfolio.yaml"

overrides=(
  "ExistingEipAllocationId=${EXISTING_EIP_ALLOCATION_ID:-}"
  "ExistingOidcProviderArn=${EXISTING_OIDC_PROVIDER_ARN:-}"
  "ManageSesIdentity=${MANAGE_SES_IDENTITY:-true}"
  "BudgetEmail=${BUDGET_EMAIL:-}"
  "InstanceType=${INSTANCE_TYPE:-t4g.small}"
)

echo "Validating ${TEMPLATE}..."
aws cloudformation validate-template --region "$REGION" \
  --template-body "file://${TEMPLATE}" >/dev/null

echo "Deploying stack ${STACK_NAME} in ${REGION}..."
aws cloudformation deploy \
  --region "$REGION" \
  --stack-name "$STACK_NAME" \
  --template-file "$TEMPLATE" \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset \
  --parameter-overrides "${overrides[@]}" \
  --tags "project=${STACK_NAME}"

echo
echo "Stack outputs:"
aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK_NAME" \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
