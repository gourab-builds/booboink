#!/bin/zsh
set -eu
cd -- "${0:A:h}"
PORT=7333
URL="http://127.0.0.1:$PORT/"
if /usr/bin/curl -fsS --max-time 1 "${URL}api/motion/status" >/dev/null 2>&1 && /usr/bin/curl -fsS --max-time 1 "${URL}js/input.js" | /usr/bin/cmp -s - site/js/input.js; then
  /usr/bin/open "$URL"
  print "Booboink is already running: $URL"
  exit 0
fi
if /usr/sbin/lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  print "Port $PORT is in use by another server. Close that server and try again."
  exit 1
fi
print "Serving locally at $URL — keep this Terminal window open."
python3 -u local-tools/serve-mac.py --port "$PORT" &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
trap 'exit 0' INT TERM HUP
for i in {1..50}; do
  if /usr/bin/curl -fsS --max-time 1 "${URL}api/motion/status" >/dev/null 2>&1 && /usr/bin/curl -fsS --max-time 1 "${URL}js/input.js" | /usr/bin/cmp -s - site/js/input.js; then
    /usr/bin/open "$URL"
    wait "$pid"
    exit $?
  fi
  sleep 0.1
done
print "Local server did not start."
exit 1
