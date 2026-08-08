@echo off
cd /d "%~dp0"
set URL=http://localhost:5173
echo Starting studio server and opening browser...
start "" "%URL%"
npm run studio
pause