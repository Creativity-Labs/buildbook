#!/bin/sh
# Buildbook — server statico minimo
cd "$(dirname "$0")" || exit 1
PORT="${1:-8791}"
echo "Buildbook su http://localhost:$PORT/"
exec python3 -m http.server "$PORT"
