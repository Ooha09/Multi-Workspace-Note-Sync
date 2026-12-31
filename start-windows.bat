@echo off
setlocal
title Note Sync
cd /d "%~dp0"
echo.
echo  Note Sync
echo  ---------

rem 1. Is everything installed?
set "SDK="
for /f "delims=." %%v in ('dotnet --list-sdks 2^>nul') do if %%v geq 8 set "SDK=%%v"
if not defined SDK (
  echo  The .NET SDK is missing. You need version 8 or newer. Get it here, then start again:
  echo  https://dotnet.microsoft.com/download
  goto :stop
)
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is missing. Get the LTS version here, then start again:
  echo  https://nodejs.org
  goto :stop
)

rem Is Note Sync already running? A second copy cannot use the same addresses and files.
curl -s -m 2 -o nul http://localhost:5080/
if not errorlevel 1 goto :running
curl -s -m 2 -o nul http://localhost:4200/
if not errorlevel 1 goto :running

rem 2. The database password
if not defined DB_PORT set "DB_PORT=3306"
set "DB_PASSWORD="
set /p "DB_PASSWORD= Your MySQL root password (press Enter if it has none): "
set "ConnectionStrings__Default=Server=127.0.0.1;Port=%DB_PORT%;Database=notesync;User=root;Password='%DB_PASSWORD%';"
set "DB_PASSWORD="

rem 3. Screen files, the first time only
if not exist "frontend\node_modules\.package-lock.json" (
  echo.
  echo  First start: downloading the screen files. This takes a few minutes.
  pushd frontend
  call npm ci --no-audit --no-fund
  popd
)
rem npm writes this file only when the download is complete. Its error codes are negative, so "if errorlevel 1" misses them.
if not exist "frontend\node_modules\.package-lock.json" (
  echo  The download failed. The reason is in the npm error lines above.
  echo  EPERM: another Note Sync window is still open. Close it. Otherwise check your internet connection.
  echo  Then start again.
  goto :stop
)

rem 4. The server, then the screens
echo.
echo  Starting the server. The first time this takes a minute or two.
echo  If the server window shows an error, read it: usually MySQL is not running or the password is wrong.
start "Note Sync server - close to stop" /d "%~dp0backend\NoteSync.Api" cmd /k dotnet run
set /a TRIES=0
:wait
set /a TRIES+=1
if %TRIES% gtr 45 (
  echo  The server did not start. Look at the server window for the reason.
  echo  Usually MySQL is not running, or the password is wrong.
  goto :stop
)
ping -n 3 127.0.0.1 >nul
curl -s -f -m 2 -o nul http://localhost:5080/swagger/index.html
if errorlevel 1 goto :wait

echo  Starting the screens. Open http://localhost:4200 in your browser when ready.
start "Note Sync screens - close to stop" /d "%~dp0frontend" cmd /k npm start
echo.
echo  Address:   http://localhost:4200
echo  Sample passwords for new databases: "%LOCALAPPDATA%\NoteSync\development.json"
echo  To stop:   close the server window and the screens window.
echo.
goto :stop


rem Reached only when another copy is open
:running
echo.
echo  Note Sync is already running, or another program uses port 5080 or 4200.
echo  Try http://localhost:4200 in your browser.
echo  To restart it, close the server window and the screens window first.
echo.
:stop
if not defined NO_PAUSE pause
