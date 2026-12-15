@echo off
rem Beat the Teacher - Robot Run: double-click on Windows.
rem Starts the game server and opens the teacher page. Needs Node.js (nodejs.org).
cd /d "%~dp0"
if "%PORT%"=="" set PORT=3000
where node >nul 2>nul
if errorlevel 1 (
  echo This game needs Node.js. Install the LTS version from https://nodejs.org and try again.
  pause
  goto :eof
)
echo Beat the Teacher: http://localhost:%PORT%/host
echo Keep this window open while you play. Close it to stop.
if not exist node_modules call npm install --omit=dev --no-audit --no-fund
start "" /min powershell -NoProfile -Command "Start-Sleep 3; Start-Process 'http://localhost:%PORT%/host'"
node server\index.js
