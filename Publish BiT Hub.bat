@echo off
cd /d "%~dp0"
echo Publishing BiT Hub to everyone. Close this window now if you did not mean to.
pause
call npm install
if errorlevel 1 (
  echo Setup failed. Copy the text above and send it to Claude.
  pause
  exit /b 1
)
call npm run publish
pause
