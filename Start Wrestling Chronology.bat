@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js was not found on this PC.
  echo  Install the LTS build from https://nodejs.org/ and run this file again.
  echo.
  pause
  exit /b 1
)

echo Starting Wrestling Chronology...
node server.js
if errorlevel 1 (
  echo.
  echo The server stopped with an error. See the message above.
  pause
)
