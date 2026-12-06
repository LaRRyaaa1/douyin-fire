@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs
node run.mjs >> logs\scheduler.log 2>&1
