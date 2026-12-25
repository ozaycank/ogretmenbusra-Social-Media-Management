@echo off
chcp 65001 >nul
setlocal EnableExtensions

title OgretmenBusra Sosyal Medya Merkezi
cd /d "%~dp0"

echo ============================================================
echo   OgretmenBusra Sosyal Medya Merkezi - Yerel Baslatici
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi.
  echo Lutfen https://nodejs.org adresinden Node.js LTS (v20 veya v22) kurun
  echo ve bu dosyayi yeniden calistirin.
  echo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Node.js bulundu: %NODE_VER%

if not exist ".env.local" (
  echo.
  echo [BILGI] ".env.local" dosyasi bulunamadi.
  if exist ".env.example" (
    copy /Y ".env.example" ".env.local" >nul
    echo ".env.example" temel alinarak ".env.local" olusturuldu.
  )
  echo Lutfen ".env.local" dosyasini acip asagidaki gizli degerleri doldurun:
  echo   - SITE_FEED_URL
  echo   - SOCIAL_FEED_SECRET
  echo   - TELEGRAM_BOT_TOKEN
  echo   - TELEGRAM_CHANNEL_ID
  echo.
  echo Degerleri kaydettikten sonra bu pencereyi kapatip START-WINDOWS.bat dosyasini yeniden calistirin.
  echo.
  pause
  exit /b 0
)

if not exist "node_modules" (
  echo.
  echo [KURULUM] Bagimliliklar ilk kez yukleniyor ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo.
    echo [HATA] Bagimlilik yuklemesi basarisiz oldu. Internet baglantinizi kontrol edin.
    pause
    exit /b 1
  )
)

set HOST=127.0.0.1
set PORT=3000

echo.
echo [BASLATILIYOR] Yerel sunucu http://127.0.0.1:3000 adresinde aciliyor...
echo Uygulamayi kapatmak icin bu pencereyi kapatin veya Ctrl+C tuslarina basin.
echo.

REM Tarayiciyi sunucu ayaga kalktiktan kisa sure sonra ac
start "" /b cmd /c "timeout /t 3 /nobreak >nul && start http://127.0.0.1:3000"

call npm run dev
if errorlevel 1 (
  echo.
  echo [HATA] Sunucu beklenmedik sekilde durdu. Yukaridaki hata mesajini inceleyin.
  pause
  exit /b 1
)

endlocal
