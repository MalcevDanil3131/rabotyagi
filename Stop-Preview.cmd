@echo off
cd /d "%~dp0"
pwsh -NoProfile -File "%~dp0scripts\Stop-Preview.ps1"
pause
