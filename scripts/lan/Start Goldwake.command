#!/bin/sh
cd "$(dirname "$0")" || exit 1
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH
if command -v node >/dev/null 2>&1 && node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  node host-lan.cjs
elif command -v deno >/dev/null 2>&1; then
  env -i PATH="$PATH" HOME="$HOME" HOST="$HOST" PORT="${PORT:-4173}" \
    deno run --no-config --no-npm --no-prompt --allow-read=. --allow-env --allow-sys=networkInterfaces --allow-net host-lan.cjs
else
  printf 'Install Node.js 22.18 or later or Deno 2 to run the LAN host.\n'
fi
printf '\nPress Return to close. '
read -r answer
