#!/usr/bin/env bash
# health-check.sh URL: waits for URL to answer 2xx, trying 12 times 5 s apart.
# A try gives up after 30 s, so an answer that hangs doesn't hold the job: a
# preview's first visit also gets its name a certificate, which takes a while.
# HEALTH_TRIES, HEALTH_SLEEP and HEALTH_MAX_TIME change those numbers.
set -euo pipefail

tries="${HEALTH_TRIES:-12}"
pause="${HEALTH_SLEEP:-5}"
max_time="${HEALTH_MAX_TIME:-30}"
for i in $(seq 1 "$tries"); do
  if curl -fsS --max-time "$max_time" "$1" >/dev/null; then
    echo "healthy after ${i} attempt(s)"
    exit 0
  fi
  if [[ "$i" -lt "$tries" ]]; then
    sleep "$pause"
  fi
done
echo "error: $1 not healthy after ${tries} attempt(s)" >&2
exit 1
