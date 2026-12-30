@echo off
cd /d "%~dp0"
echo Setting up the BiT Hub Crew service on your Cloudflare account.
pause
call npm install
if errorlevel 1 (
  echo Setup failed. Copy the text above and send it to Claude.
  pause
  exit /b 1
)
call node scripts\crew-setup.js
pause
