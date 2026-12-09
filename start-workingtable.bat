@echo off
setlocal
cd /d "%~dp0"

if not exist "desktop\dist\index.html" (
  echo [WorkingTable] First launch: building desktop assets...
  call npm.cmd run build:shared
  if errorlevel 1 goto :build_failed
  call npm.cmd run build:desktop
  if errorlevel 1 goto :build_failed
)

if not exist "desktop\dist-electron\main.cjs" (
  echo [WorkingTable] Building Electron main process...
  call npm.cmd run build:shared
  if errorlevel 1 goto :build_failed
  call npm.cmd run build:desktop
  if errorlevel 1 goto :build_failed
)

set "ELECTRON_EXE=%~dp0node_modules\electron\dist\electron.exe"
if not exist "%ELECTRON_EXE%" (
  echo [WorkingTable] electron.exe not found. Please run "npm.cmd install" first.
  pause
  exit /b 1
)

set "ELECTRON_RUN_AS_NODE="
start "" "%ELECTRON_EXE%" "%~dp0desktop"
exit /b 0

:build_failed
echo [WorkingTable] Build failed. Please check the errors above.
pause
exit /b 1
