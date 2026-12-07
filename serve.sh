#!/bin/sh
# Buildbook — minimal static server
cd "$(dirname "$0")" || exit 1
PORT="${1:-${PORT:-8791}}"
echo "Buildbook on http://localhost:$PORT/"
exec python3 -m http.server "$PORT"
