@echo off
setlocal
cd /d "%~dp0"
set "CI_YE_NODE=node.exe"
where node.exe >nul 2>nul
if errorlevel 1 set "CI_YE_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not "%CI_YE_NODE%"=="node.exe" if not exist "%CI_YE_NODE%" (
  echo Node.js 24 or newer is needed for the local preview.
  pause
  exit /b 1
)
"%CI_YE_NODE%" scripts\preview-local.mjs --open
if errorlevel 1 pause
