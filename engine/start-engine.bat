@echo off
cd /d "%~dp0\.."
set HANDSPLIT_SRC=%USERPROFILE%\.gemini\antigravity\scratch\piano-transcriber\src
echo Starting KomuzLab Transcription Engine (HandSplit 6-Model Arena) on http://127.0.0.1:8765 ...
python -m uvicorn engine.server:app --host 127.0.0.1 --port 8765
