@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0ClassroomLive.exe" (
 start "" "%~dp0ClassroomLive.exe" %*
 exit /b 0
)
powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0scripts\start-classroom.ps1" %*
if errorlevel 1 pause
