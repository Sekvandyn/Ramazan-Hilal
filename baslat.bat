@echo off
chcp 65001 >nul
echo Yilimiz dosya-tabanli sunucusu baslatiliyor...
echo Tum fotograf, video, sarki ve ayarlar "project-data" klasorune kaydedilir.
python server.py
if errorlevel 1 (
  echo.
  echo Python sunucusu baslatilamadi. Lutfen Python kurulu oldugundan emin olun.
  pause
)
