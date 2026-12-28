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
#   AMI_ID                     image of the host. A new one REPLACES the host. Default: the newest
#                              for a new stack, and no change for an existing one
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

# `aws cloudformation deploy` keeps the current value of a parameter it isn't given. So name the
# image only for a new stack, or when the caller asks for another one.
if [ -z "${AMI_ID:-}" ]; then
  if ! current="$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK_NAME" \
    --query "Stacks[0].Parameters[?ParameterKey=='AmiId'].ParameterValue" --output text 2>&1)"; then
    case "$current" in
      *'does not exist'*)
        AMI_ID="$(aws ssm get-parameter --region "$REGION" --query Parameter.Value --output text \
          --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64)"
        ;;
      *)
        echo "$current" >&2
        exit 1
        ;;
    esac
  fi
fi
if [ -n "${AMI_ID:-}" ]; then
  overrides+=("AmiId=${AMI_ID}")
  echo "Host image: ${AMI_ID}"
fi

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
