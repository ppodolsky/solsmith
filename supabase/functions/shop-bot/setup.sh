#!/usr/bin/env bash
# Deploys the shop bot to Supabase and connects it to Telegram. Safe to run again.
#   npx supabase login            (once)
#   ./setup.sh <supabase-project-ref>
set -euo pipefail
ref="${1:?usage: ./setup.sh <supabase-project-ref>}"
[[ "$ref" =~ ^[a-z0-9]{20}$ ]] || { echo "That does not look like a Supabase project ref." >&2; exit 1; }
owner="${SHOP_BOT_OWNER:-pashapodolsky}"
shop_url="${SHOP_BOT_SHOP_URL:-https://ppodolsky.github.io/pile-setout/#/shop/catalog}"
cd "$(dirname "$0")/../../.."

if [[ -z "${SHOP_BOT_TOKEN:-}" ]]; then
  read -rsp "Bot token from @BotFather (hidden): " SHOP_BOT_TOKEN; echo
fi
[[ "$SHOP_BOT_TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "That does not look like a bot token." >&2; exit 1; }

# The token goes through stdin, never through the command line, where other processes could see it.
telegram() { # method json
  printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$SHOP_BOT_TOKEN" "$1" |
    curl -sS --config - -H 'content-type: application/json' --data-raw "$2"
}

me="$(telegram getMe '{}')"
grep -q '"ok":true' <<<"$me" || { echo "Telegram rejected the token." >&2; exit 1; }
if ! grep -q '"can_connect_to_business":true' <<<"$me"; then
  echo "Turn on Secretary Mode for this bot in @BotFather, then run this again." >&2
  exit 1
fi

secret="$(od -An -N32 -tx1 /dev/urandom | tr -d " \n")"
umask 077
env_file="$(mktemp)"
trap 'rm -f "$env_file"' EXIT
printf '%s\n' "SHOP_BOT_TOKEN=$SHOP_BOT_TOKEN" "SHOP_BOT_WEBHOOK_SECRET=$secret" "SHOP_BOT_OWNER=$owner" \
  "SHOP_BOT_SHOP_URL=\"$shop_url\"" >"$env_file"

npx --yes supabase secrets set --project-ref "$ref" --env-file "$env_file"
# Telegram cannot send a Supabase login, so the function checks the webhook secret instead.
npx --yes supabase functions deploy shop-bot --project-ref "$ref" --no-verify-jwt --use-api

answer="$(telegram setWebhook "{\"url\":\"https://$ref.supabase.co/functions/v1/shop-bot\",\"secret_token\":\"$secret\",\"allowed_updates\":[\"message\",\"business_message\"]}")"
grep -q '"ok":true' <<<"$answer" || { echo "Setting the webhook failed: $answer" >&2; exit 1; }
echo "Done. Now connect the bot in Telegram: Settings > Telegram Business > Chatbots, and allow it to reply."
