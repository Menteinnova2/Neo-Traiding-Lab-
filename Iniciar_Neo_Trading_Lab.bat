@echo off
setlocal
cd /d "%~dp0" || exit /b 1
title Neo Trading Lab V1.4 - MT5 solo lectura
set "PYTHONHOME="
set "PYTHONPATH="
set "PYTHONUTF8=1"
set "PYTHONIOENCODING="
set "VENV_PY=.venv\Scripts\python.exe"
set "OPTIONS="
if /I "%~1"=="--no-browser" set "OPTIONS=--no-browser"
if exist "%VENV_PY%" (
  "%VENV_PY%" -c "import sys; assert sys.maxsize>2**32 and sys.version_info[:2]==(3,12)" >nul 2>nul
  if not errorlevel 1 goto packages
)
echo Configurando Python de 64 bits para Neo Trading Lab...
set "BASE="
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "BASE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined BASE if exist "%ProgramFiles%\Python312\python.exe" set "BASE=%ProgramFiles%\Python312\python.exe"
if not defined BASE for /f "delims=" %%i in ('py -3.12-64 -c "import sys; print(sys.executable)" 2^>nul') do set "BASE=%%i"
if defined BASE goto create
set "FRAMEWORK="
if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\selected-framework" set /p FRAMEWORK=<"%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\selected-framework"
if defined FRAMEWORK if exist "%FRAMEWORK%\dependencies\python\python.exe" set "BASE=%FRAMEWORK%\dependencies\python\python.exe"
if not defined BASE goto nopython
:create
"%BASE%" -c "import sys; assert sys.maxsize>2**32 and sys.version_info[:2]==(3,12)" || goto nopython
"%BASE%" -m venv .venv || goto error
:packages
"%VENV_PY%" -c "import MetaTrader5 as m,numpy as n; assert m.__version__=='5.0.6231' and n.__version__=='2.3.5'" >nul 2>nul
if not errorlevel 1 goto run
echo Instalando las dependencias verificadas...
"%VENV_PY%" -m pip --disable-pip-version-check install --no-index --find-links=".packages" --require-hashes --only-binary=:all: -r requirements.txt
if errorlevel 1 "%VENV_PY%" -m pip --disable-pip-version-check install --require-hashes --only-binary=:all: -r requirements.txt
if errorlevel 1 goto error
"%VENV_PY%" -c "import MetaTrader5,numpy" || goto error
:run
if /I "%~1"=="--check" (
  "%VENV_PY%" -c "import sys,MetaTrader5 as m,numpy; print(sys.version, 'MT5',m.__version__,'NumPy',numpy.__version__)"
  "%VENV_PY%" -m pip check
  exit /b
)
"%VENV_PY%" -u server.py %OPTIONS%
if errorlevel 1 goto error
exit /b 0
:nopython
echo Se necesita Python 3.12 de 64 bits. Comprueba python.org y vuelve a iniciar.
:error
echo No se pudo iniciar Neo Trading Lab. Revisa el mensaje anterior.
if /I not "%~1"=="--check" pause
exit /b 1
