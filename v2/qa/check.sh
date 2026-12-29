#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm test
npm run build
python3 qa/assets.py
python3 -B qa/archive_restore.py
node qa/database.mjs
node_modules/.bin/vite preview --host 127.0.0.1 --strictPort --port 4180 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for attempt in {1..50};do
  kill -0 "$server"
  if curl -fsS http://127.0.0.1:4180/mirine-namashashin/v2/ >/dev/null 2>&1;then break;fi
  sleep .2
done
kill -0 "$server"
python3 qa/browser.py
python3 qa/network.py
