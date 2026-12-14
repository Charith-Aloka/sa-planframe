@echo off
rem Builds the Windows installer (SA Planframe_<version>_x64-setup.exe) with Tauri.
rem It needs Rust and Microsoft's C++ compiler. Without a Visual Studio install, it uses the portable compiler in
rem %USERPROFILE%\BuildTools\msvc (made by portable-msvc.py) and Rust in %USERPROFILE%\.cargo. No admin rights needed.
rem Run from anywhere: npm run installer (in the app folder), or double-click this file.
setlocal

where cargo >nul 2>nul || set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
where cl >nul 2>nul || if exist "%USERPROFILE%\BuildTools\msvc\setup_x64.bat" call "%USERPROFILE%\BuildTools\msvc\setup_x64.bat"

where cargo >nul 2>nul || (echo Rust was not found. Install it from https://rustup.rs and run this again. & exit /b 1)
where link >nul 2>nul || (echo Microsoft's C++ linker was not found. Install Visual Studio Build Tools, or the portable compiler in %USERPROFILE%\BuildTools\msvc. & exit /b 1)

cd /d "%~dp0.."
call npm run tauri build || exit /b 1

echo.
echo The installer is in:
echo   %~dp0..\..\target\release\bundle\nsis
endlocal
