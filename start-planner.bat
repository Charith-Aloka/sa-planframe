@echo off
rem Starts SA Planframe.
rem  - First run: installs the npm packages.
rem  - With Rust and Microsoft's C++ build tools installed: opens the desktop app (Tauri).
rem  - Without them: opens the planner in a window of its own (Microsoft Edge app mode),
rem    or in your browser at http://localhost:1420 if Edge is missing.
setlocal
title SA Planframe
cd /d "%~dp0app"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org ^(version 20.19 or newer^), then run this file again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing packages. This only happens the first time...
  call npm install
  if errorlevel 1 (
    echo npm install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

where cargo >nul 2>nul
if errorlevel 1 goto browser
rem Rust alone cannot build the desktop app: it also needs the C++ linker of Visual Studio's build tools.
where link >nul 2>nul
if errorlevel 1 goto browser

if not exist "src-tauri\icons\icon.ico" (
  echo Creating the app icons...
  call npm run tauri icon ../app-icon.svg
)
echo Starting the desktop app. The first start compiles Rust and takes a few minutes.
call npm run tauri dev
goto end

:browser
echo The desktop app's build tools are not set up here, so the planner opens in a window of its own.
echo Keep this terminal open while you use it. Closing the planner window stops it.
echo.
call npm run desktop
if not errorlevel 1 goto end
echo.
echo Opening it in your browser instead. Close this terminal to stop the planner.
call npm run dev -- --open

:end
pause
