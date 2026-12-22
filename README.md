# Yılımız — Bir Hediye Oyunu (Yönetici Panelli)

Ekran kaydındaki `yilimiz-demo.vercel.app` oyununun birebir kopyası ve **Yönetici Paneli** eklenmiş sürümüdür.

## Özellikler

- **Açılış Hediye Ekranı:** Yıldızlı gökyüzü, hediye kutusu, kişisel etiket (`Canım Elif'e / Emir'den`), açılan kapak ve altın ışık huzmeleri.
- **Başlık Ekranı:** Canlı karlı piksel harita üzerinde `ELİF ♥ EMİR`, `bizim 2026 yılımızın oyunu`, `► BAŞLA`.
- **4 Mevsim / 12 Bölüm Piksel Dünya:** Kış (Ocak–Şubat) → Bahar (Mart–Mayıs; köprü, lale tarlası, yel değirmeni, piknik) → Yaz (Haziran–Ağustos; gölet, sandal, şemsiye, ayçiçeği, kamp) → Sonbahar ve Yağmur (Eylül–Kasım; bal kabağı, korkuluk, yağmur) → Kış Finali (Aralık; yılbaşı ağacı, `FİNAL` hediye kutusu).
- **Tam Etkileşim:**
  - Haritaya tıklayarak veya ok tuşlarıyla (`←` / `→` / `A` / `D`) yürüme
  - `AYLAR 0/12` ışınlanma menüsü (ışık sütunu efektiyle)
  - `DİKEY` / `YATAY` mod, tam ekran ve müzik aç/kapat
  - Bölüm açılış banner'ı ve beyaz ışık flaşı
  - Asılı **Takvim Modalı** (1. günde çift karakter sprite'ı, `✓ GÖRÜLDÜ` etiketleri, `TAMAMLANDI` damgası)
  - Bantlı **Polaroid Fotoğraf & Video Görüntüleyici** (takvim gününe uçarak küçülme animasyonu, video oynat/durdur/ses)
  - Yolda çıkan **2 Sürpriz Soru (Trivia)** (polaroid banyo efekti + çoktan seçmeli soru)
- **6 Aşamalı Final:** Harita turu → `365 gün · 32 anı · 12 ay · 1 hikâye — bizim` → kalp şeklinde polaroid kolajı → daktilo efektli mektup → kayan jenerik → havai fişekli `2027` → `VİDEOMUZU KAYDET` (`.webm` dışa aktarma) ve `YILI YENİDEN OYNA`.
- **Yönetici Paneli (`⚙` butonu, `Ctrl+Shift+A` veya `#admin`):**
  - **Karakterler:** İsim, saç stili, aksesuar, saç/ten/kıyafet/ayakkabı/yanak renkleri + **canlı önizleme** veya **özel PNG/GIF yükleme**.
  - **Aylar & Anılar:** 12 ayın her birine fotoğraf/video yükleme, değiştirme, silme, yeni anı ekleme, gün/not/sahne ve ay alt başlığı düzenleme.
  - **Hediye & Başlık & Müzik:** Etiket yazıları, yıl, konuşma balonları ve **özel MP3/WAV/OGG müzik** yükleme.
  - **Sürpriz Sorular:** Trivia ekleme/düzenleme/silme ve fotoğraf yükleme.
  - **Mektup & Final:** Mektup, imza, jenerik ve final metinleri.
  - **Yedekle / Sıfırla:** Tüm verileri ve yüklenen fotoğrafları tek `.json` dosyası olarak dışa/içe aktarma.

## Çalıştırma ve Canlıya Alma

1. **`baslat.bat`** dosyasına çift tıklayın (`server.py` otomatik olarak `http://localhost:8080` adresini açar).
   - Yönetici panelinden eklediğiniz tüm fotoğraf, video, şarkı, karakter, sürpriz soru ve konuşma balonları doğrudan **`project-data/`** klasörüne (`config.json`, `media-index.json`, `media/`) kaydedilir; sildiğiniz dosyalar diskten de silinir.
   - Daha önce tarayıcıda (IndexedDB) düzenlediğiniz aktif projeniz varsa, `baslat.bat` ilk çalıştığında otomatik olarak `project-data/` klasörüne aktarılır.
   - **Yedek `.json` yükleme:** `.json` yedeği yüklendiğinde tüm ayarlar ve gömülü medya dosyaları otomatik olarak `project-data/` klasörüne yazılır.
2. **Canlıya Alma (Vercel / Netlify):** `project-data/` klasörü dahil tüm proje klasörünü doğrudan yükleyin; ek kurulum/build gerekmez. Ziyaretçiler tüm anıları, şarkıları ve ayarları doğrudan `project-data/` içinden görür.
3. **Video Dışa Aktarma (`.mp4`):** Güncel Chrome/Edge doğrudan `.mp4` (H.264/AAC) kaydeder. Tarayıcınız yerel `.mp4` desteklemiyorsa, bilgisayarda `ffmpeg` kurulu olduğunda `server.py` otomatik olarak `.mp4` formatına dönüştürür.

> Not: Yönetici paneli simgesi (`⚙`) varsayılan olarak gizlidir; sol üstteki çift isim kutucuğuna **6 kez** tıklayarak görünür yapabilir veya tekrar gizleyebilirsiniz.
