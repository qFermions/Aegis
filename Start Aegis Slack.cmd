@echo off
rem Start Aegis Slack.cmd: double-click on Windows to try the Slack front door with no Slack and no token. It runs
rem apps\slack\src\launch.js from this folder: the demo company against a fake Slack on this computer, and a review page
rem in your browser where you type as a demo person and approve the drafts. Options are passed on, for example
rem --fake-session. The steps: docs\aegis\slack\owner-setup.md
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 goto oldnode
if not exist "apps\slack\node_modules\@slack\bolt" goto nolibrary
goto run

:nonode
echo Aegis Slack needs Node.js 24 or newer, and this computer has no Node.js.
echo Install it from https://nodejs.org, the LTS version, then double-click Start Aegis Slack again.
pause
exit /b 1

:oldnode
echo Aegis Slack needs Node.js 24 or newer; this computer has an older one.
echo Install a newer one from https://nodejs.org, the LTS version, then double-click Start Aegis Slack again.
pause
exit /b 1

:nolibrary
echo Aegis Slack needs its Slack library, which is not installed in this folder yet.
echo Installing it downloads it from the npm registry: internet needed, about a minute. The command is:
echo   npm ci --ignore-scripts --prefix apps/slack
set "answer="
set /p "answer=Install it now? Type y and press Enter, or just press Enter to stop: "
if /i not "%answer%"=="y" goto declined
call npm ci --ignore-scripts --prefix apps/slack
if errorlevel 1 goto installfailed
goto run

:declined
echo Not installed. Run the command above in this folder, or double-click Start Aegis Slack again and type y.
pause
exit /b 1

:installfailed
echo The install failed, see above.
pause
exit /b 1

:run
node apps\slack\src\launch.js %*
set "code=%errorlevel%"
if not "%code%"=="0" pause
exit /b %code%
