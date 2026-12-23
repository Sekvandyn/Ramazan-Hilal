@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Yilimiz dosya-tabanli sunucusu baslatiliyor...
echo Tum fotograf, video, sarki ve ayarlar "project-data" klasorune kaydedilir.
echo Adres: http://localhost:8080
python server.py
if errorlevel 1 (
  echo.
  echo Python sunucusu baslatilamadi. Lutfen Python kurulu oldugundan emin olun.
  pause
)
