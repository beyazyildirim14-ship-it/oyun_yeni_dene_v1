@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo [1/3] Python sanal ortami hazirlaniyor...
  py -3 -m venv .venv
  if errorlevel 1 (
    echo Python 3 bulunamadi. Python 3.10+ kurup tekrar dene.
    pause
    exit /b 1
  )
)
echo [2/3] Paketler kontrol ediliyor...
.venv\Scripts\python.exe -m pip install --upgrade pip
.venv\Scripts\python.exe -m pip install -r requirements.txt
if errorlevel 1 (
  echo Paket kurulumu basarisiz. Internet baglantisini ve Python surumunu kontrol et.
  pause
  exit /b 1
)
echo [3/3] NEXORA STREET OPS baslatiliyor...
.venv\Scripts\python.exe -m streamlit run streamlit_app.py
pause
