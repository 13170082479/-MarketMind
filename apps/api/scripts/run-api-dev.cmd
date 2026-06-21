@echo off
setlocal
set "LOG=%TEMP%\mm-api.log"
echo STARTED > "%LOG%"
cd /d "%~dp0.."
"C:\Python314\python.exe" -m uvicorn marketmind_api.main:app --host 127.0.0.1 --port 8000 --app-dir src < NUL >> "%LOG%" 2>&1
echo EXITED %ERRORLEVEL% >> "%LOG%"
