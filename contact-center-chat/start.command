#!/bin/bash
# Speak Plus Contact Center Chat — double-click this file on the Mac to start.
# The first time it installs what it needs (that one time needs internet).
# Keep this window open during class. Close it (or press Ctrl+C) to stop.
cd "$(dirname "$0")"
if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js is not installed. Get the LTS version at https://nodejs.org and try again."
  read -r -p "Press Enter to close."
  exit 1
fi
[ -d node_modules ] || npm install --omit=dev --no-audit --no-fund
PORT=$(node -e "console.log(require('./config.json').port || 3000)" 2>/dev/null || echo 3000)
( sleep 2; command -v open >/dev/null && open "http://localhost:$PORT/teacher" ) &
npm start
