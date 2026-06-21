@echo off
setlocal
set "LOG=%TEMP%\mm-web.log"
echo STARTED > "%LOG%"
cd /d "%~dp0.."
"C:\Program Files\nodejs\node.exe" node_modules\next\dist\bin\next start -p 3000 >> "%LOG%" 2>&1
echo EXITED %ERRORLEVEL% >> "%LOG%"
