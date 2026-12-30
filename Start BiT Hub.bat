@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
if not exist node_modules\electron\dist\electron.exe (
  echo First run: downloading what BiT Hub needs. This takes a few minutes.
  call npm install
  if errorlevel 1 (
    echo Setup failed. Copy the text above and send it to Claude.
    pause
    exit /b 1
  )
)
rem Start BiT Hub on its own so this window can close.
start "" "node_modules\electron\dist\electron.exe" .
exit /b 0
