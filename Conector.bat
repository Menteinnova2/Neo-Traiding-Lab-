@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PYTHONHOME="
set "PYTHONPATH="
set "PYTHONUTF8=1"
if not exist ".venv\Scripts\python.exe" (
  echo Ejecuta primero Iniciar_Neo_Trading_Lab.bat --check
  exit /b 1
)
if /i "%~1"=="pair" goto run
if /i "%~1"=="once" goto run
if /i "%~1"=="watch" goto run
echo Conector.bat pair  - vincular una cuenta de solo lectura
echo Conector.bat once  - sincronizar las cuentas una vez
echo Conector.bat watch - revisar solicitudes cada minuto y sincronizar cada 30 minutos
exit /b 1
:run
".venv\Scripts\python.exe" connector.py "%~1"
exit /b %errorlevel%
