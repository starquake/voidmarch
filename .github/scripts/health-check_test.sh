#!/usr/bin/env bash
# health-check_test.sh: runs health-check.sh against a server that answers
# and one that accepts the connection but never answers.
set -uo pipefail

script="$(dirname "$0")/health-check.sh"
failed=0
work="$(mktemp -d)"
pids=()
cleanup() {
  kill "${pids[@]}" 2>/dev/null
  rm -rf "$work"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# serve MODE: starts a server on a free port of 127.0.0.1 and writes the
# port to $work/MODE.port. MODE answer says 200 to every GET; hang reads the
# request and never answers. Not in a command substitution: its subshell
# would keep the pid from cleanup.
serve() {
  python3 -I -c '
import http.server, sys, time
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if sys.argv[1] == "hang":
            time.sleep(3600)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")
    def log_message(self, *args):
        pass
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
print(s.server_address[1], flush=True)
s.serve_forever()
' "$1" > "$work/$1.port" &
  pids+=("$!")
  for _ in $(seq 1 50); do
    [[ -s "$work/$1.port" ]] && break
    sleep 0.1
  done
}

serve answer
serve hang
answer="$(cat "$work/answer.port")"
hang="$(cat "$work/hang.port")"

if ! out="$("$script" "http://127.0.0.1:$answer/healthz" 2>&1)"; then
  fail "a server that answers is not healthy: $out"
fi

start="$SECONDS"
if HEALTH_TRIES=2 HEALTH_SLEEP=0 HEALTH_MAX_TIME=1 "$script" "http://127.0.0.1:$hang/healthz" >/dev/null 2>&1; then
  fail "a server that never answers is healthy"
fi
if [[ $((SECONDS - start)) -gt 10 ]]; then
  fail "health-check.sh waited $((SECONDS - start)) s on a hanging answer, want about 2"
fi

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "health-check.sh: ok"
