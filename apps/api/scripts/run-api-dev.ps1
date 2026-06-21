Set-Location (Join-Path $PSScriptRoot "..")
& "C:\Python314\python.exe" -m uvicorn marketmind_api.main:app --host 127.0.0.1 --port 8000 --app-dir src
