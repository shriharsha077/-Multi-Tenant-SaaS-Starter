#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -e .env ]]; then
  echo "Keeping existing .env"
  exit 0
fi
umask 077
set -C
secret=$(openssl rand -hex 32)
password=$(openssl rand -hex 24)
printf 'METERFLOW_SECRET=%s\nPOSTGRES_PASSWORD=%s\n' "$secret" "$password" > .env
