#!/bin/bash
set -euo pipefail

# ProfitPulse deploy script
source /home/eratner/.nvm/nvm.sh && nvm use 20

CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-WaOgl2AeqUuw4Wy0FePLG664VznimozLnQiTYuPH}"
CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-f7a9b24f679e1d3952921ee5e72e677e}"

echo "==> Typecheck..."
npx tsc --noEmit

echo "==> Deploying profitpulse..."
CLOUDFLARE_API_TOKEN="$CLOUDFLARE_API_TOKEN" \
CLOUDFLARE_ACCOUNT_ID="$CLOUDFLARE_ACCOUNT_ID" \
npx wrangler deploy

echo "==> Done!"
