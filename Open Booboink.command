#!/bin/zsh
set -eu
cd -- "${0:A:h}"
PORT=7333
URL="http://127.0.0.1:$PORT/"
OPEN_URL="$URL"
extra=()
LIVE=0
if [[ "${1:-}" == "--live" ]]; then
  LIVE=1
  OPEN_URL="https://booboink-gourab.pages.dev/"
  extra=(--allow-live)
fi
bridge_ready() {
  local status
  status=$(/usr/bin/curl -fsS --max-time 1 "${URL}api/motion/status" 2>/dev/null) || return 1
  if (( LIVE )) && [[ "$status" != *'"live_enabled":true'* ]]; then return 1; fi
  /usr/bin/curl -fsS --max-time 1 "${URL}js/input.js" | /usr/bin/cmp -s - site/js/input.js
}
if bridge_ready; then
  /usr/bin/open "$OPEN_URL"
  print "Booboink is already running: $URL"
  exit 0
fi
if /usr/sbin/lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  print "Port $PORT is already in use by a different helper mode or server. Stop the existing Booboink launcher, then open this one again."
  exit 1
fi
print "Serving locally at $URL — keep this Terminal window open."
python3 -u local-tools/serve-mac.py --port "$PORT" "${extra[@]}" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM HUP
for i in {1..50}; do
  if bridge_ready; then
    /usr/bin/open "$OPEN_URL"
    wait "$pid"
    exit $?
  fi
  sleep 0.1
done
print "Local server did not start."
exit 1
