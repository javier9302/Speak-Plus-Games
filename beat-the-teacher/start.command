#!/bin/bash
# Beat the Teacher – Robot Run: double-click on a Mac (or run ./start.command on Linux).
# Starts the game server and opens the teacher page. Needs Node.js (nodejs.org).
cd "$(dirname "$0")"
PORT=${PORT:-3000}
URL="http://localhost:$PORT/host"
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "This game needs Node.js. Install the LTS version from https://nodejs.org and try again."
  read -r -p "Press Enter to close."
  exit 1
fi
echo "Beat the Teacher: $URL"
echo "Keep this window open while you play. Close it to stop."
[ -d node_modules ] || npm install --omit=dev --no-audit --no-fund
( sleep 2; (command -v open >/dev/null && open "$URL") || (command -v xdg-open >/dev/null && xdg-open "$URL") ) &
PORT=$PORT node server/index.js
