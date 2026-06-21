@echo off
setlocal
set "ROOT=%~dp0"
set "WEB=%ROOT%apps\web"
set "API=%ROOT%apps\api"

for %%P in (3000 8000) do (
  for /f "tokens=5" %%A in ('netstat -ano ^| findstr /R /C:":%%P .*LISTENING"') do (
    taskkill /F /PID %%A >nul 2>&1
  )
)

if not exist "%WEB%\.next\BUILD_ID" (
  pushd "%WEB%"
  call "C:\Program Files\nodejs\npm.cmd" run build
  popd
)

start "" /b "%API%\scripts\run-api-prod.cmd"
start "" /b "%WEB%\scripts\run-web-prod.cmd"

:WAIT
for /l %%I in (1,1,20) do (
  netstat -ano | findstr /R /C:":3000 .*LISTENING" /C:":8000 .*LISTENING" >nul && goto OPEN
  timeout /t 1 >nul
)
:OPEN
start "" http://localhost:3000/
