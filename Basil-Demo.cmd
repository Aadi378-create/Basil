@echo off
cd /d "%~dp0"
title Basil Demo
node --version
if not exist node_modules\qrcode\package.json call npm.cmd install --no-save --ignore-scripts --no-audit --no-fund qrcode@1.5.4
node Basil.cjs --demo
pause