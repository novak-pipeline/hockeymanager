@echo off
rem QA bots nightly entry point (docs/QA-BOTS.md). Run by a Windows scheduled task;
rem the owner registers it himself (see the doc). Builds the app, runs all bots in
rem isolated scratch profiles, writes build\qa\<date>_s<seed>\report.html.
rem Never touches %APPDATA%\hockey-manager (HOCKEY_USER_DATA per bot).
setlocal
cd /d "%~dp0..\..\.."
set "PATH=C:\Program Files\nodejs;%PATH%"
set HOCKEY_MUTE=1
if not exist build\qa mkdir build\qa
echo ==== %DATE% %TIME% qa:bots start >> build\qa\nightly.log
call npm run qa:bots -- %* >> build\qa\nightly.log 2>&1
echo ==== %DATE% %TIME% qa:bots exit %ERRORLEVEL% >> build\qa\nightly.log
endlocal
