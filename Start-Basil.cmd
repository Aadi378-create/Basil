@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 LTS first from https://nodejs.org/ & pause & exit /b 1)
if not exist node_modules\qrcode\package.json call npm.cmd install --no-save --ignore-scripts --no-audit --no-fund qrcode@1.5.4
node Basil.cjs
pause