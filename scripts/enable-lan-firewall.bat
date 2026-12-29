@echo off
chcp 65001 >nul
title DSH Model Gateway - enable LAN access
echo ============================================
echo   DSH Model Gateway - enable LAN access
echo ============================================
echo.

net session >nul 2>&1
if %errorLevel% neq 0 (
  echo Requesting administrator rights... UAC prompt will appear, please click YES.
  powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

echo Current network profile:
powershell -Command "(Get-NetConnectionProfile).NetworkCategory"
echo.

echo Adding firewall rule for port 8787 (all network profiles) ...
netsh advfirewall firewall delete rule name="DSH Model Gateway 8787" >nul 2>&1
netsh advfirewall firewall add rule name="DSH Model Gateway 8787" dir=in action=allow protocol=TCP localport=8787

echo.
echo Verifying rule:
netsh advfirewall firewall show rule name="DSH Model Gateway 8787" | findstr /i "LocalPort Action Enabled"
echo.
echo DONE. Devices on the same network can connect at:
echo   http://<this-machine-LAN-IP>:8787/v1
echo.
echo If it still fails, open this on the OTHER device:
echo   http://<this-machine-LAN-IP>:8787/health
echo   (should show {"status":"ok"})
echo.
pause
