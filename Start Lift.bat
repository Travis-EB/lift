@echo off
rem Starts the Lift local server and opens it in your browser.
cd /d "%~dp0"
start "" "http://localhost:8123/"
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\serve.ps1" -Port 8123
