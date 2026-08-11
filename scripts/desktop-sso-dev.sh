#!/usr/bin/env bash
# Run Buzz desktop with local Google SSO POC enabled.
# Prerequisites (separate terminals or already running):
#   cd ~/Projects/buzz-fork/buzz-sso && ./scripts/start-emulate-google.sh
#   cd ~/Projects/buzz-fork/buzz-sso && \
#     BUZZ_SSO_ISSUER=http://localhost:4002 \
#     BUZZ_SSO_AUDIENCE=buzz-sso-poc.apps.googleusercontent.com \
#     BUZZ_SSO_PROFILE=emulate-google \
#     BUZZ_SSO_DEMO=false \
#     cargo run -p buzz-sso-server
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/desktop"

export VITE_BUZZ_SSO_GOOGLE=1
export VITE_BUZZ_SSO_SERVER_URL="${VITE_BUZZ_SSO_SERVER_URL:-http://127.0.0.1:8799}"
export VITE_EMULATE_GOOGLE_URL="${VITE_EMULATE_GOOGLE_URL:-http://localhost:4002}"
export VITE_GOOGLE_CLIENT_ID="${VITE_GOOGLE_CLIENT_ID:-buzz-sso-poc.apps.googleusercontent.com}"
export VITE_GOOGLE_CLIENT_SECRET="${VITE_GOOGLE_CLIENT_SECRET:-buzz-sso-poc-secret}"
export VITE_GOOGLE_REDIRECT_URI="${VITE_GOOGLE_REDIRECT_URI:-http://127.0.0.1:8765/callback}"
export VITE_BUZZ_SSO_LOOPBACK_PORT="${VITE_BUZZ_SSO_LOOPBACK_PORT:-8765}"

echo "Buzz desktop SSO POC"
echo "  SSO server:  ${VITE_BUZZ_SSO_SERVER_URL}"
echo "  Google IdP:  ${VITE_EMULATE_GOOGLE_URL}"
echo "  Landing: Continue with Google (machine onboarding)"
echo

# Prefer full Tauri so oauth_loopback_await + openUrl work.
if command -v just >/dev/null 2>&1 && [[ -f "$ROOT/Justfile" ]]; then
  cd "$ROOT"
  exec just dev
fi

exec pnpm --dir desktop tauri dev
