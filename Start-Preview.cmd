@echo off
cd /d "%~dp0"
pwsh -NoProfile -File "%~dp0scripts\Start-Preview.ps1" -Public
pause
