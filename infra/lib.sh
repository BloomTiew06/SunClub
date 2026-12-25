# Shared by the other scripts.
export AWS_PAGER='' AWS_REGION=us-east-1
cd "$(dirname "${BASH_SOURCE[0]}")"
out() { aws cloudformation describe-stacks --stack-name "$1" --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue" --output text; }
deploy() { aws cloudformation deploy --no-fail-on-empty-changeset --tags Project=SunClub "$@"; }
