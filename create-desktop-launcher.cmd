@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0create-desktop-launcher.ps1"
pause
