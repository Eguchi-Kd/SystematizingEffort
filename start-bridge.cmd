@echo off
rem Doryoku no Shikumika: start the bridge (Ollama, build, bridge, browser)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-bridge.ps1" %*
