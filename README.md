# Nöbetçi Eczane

Türkiye'nin 81 ilinde nöbetçi eczaneleri gösteren statik site. GitHub Pages'te ücretsiz çalışır.

```
teknikzeka API  →  GitHub Actions (3 saatte bir)  →  data/il/<il>.json  →  Site
```

- API ücretsizdir, **anahtar istemez**: https://api.teknikzeka.net/eczane/ (resmi kaynak değildir).
- Site sadece `data/il/` içindeki dosyaları okur. Her eczanenin nöbet başlangıcı ve bitişi kayıtlıdır, nöbeti biten eczane gösterilmez.
- Bir il çekilemezse eski dosyası kalır. Elde süren nöbet yoksa site e-Devlet'in resmi sorgulamasına yönlendirir.
- Elle güncellemek için: **Actions → Nöbet listesini güncelle → Run workflow**.

## Dosyalar

```
index.html                       Sayfa
assets/style.css                 Tasarım (açık ve koyu tema)
assets/app.js                    İl ve ilçe seçimi, yakınımdakiler, arama ve yol tarifi
data/iller.json                  81 il
data/il/<il>.json                Nöbet listeleri (otomatik yazılır)
scripts/fetch.mjs                Veri çekici (Node 20, paket ve anahtar gerekmez)
.github/workflows/guncelle.yml   Zamanlanmış güncelleme
```

## Yerelde deneme

```bash
python3 -m http.server 8000                                # http://localhost:8000
node scripts/fetch.mjs --test istanbul
```

## Uygulama (PWA)

Site aynı zamanda telefona yüklenebilen bir uygulamadır:

- **Android (Chrome):** Sitenin üstünde "Uygulamayı yükle" butonu çıkar. Çıkmazsa menüden "Ana ekrana ekle"yi seç.
- **iPhone (Safari):** Paylaş → "Ana Ekrana Ekle".
- Son açılan nöbet listesi internet yokken de görünür.
- `index.html`, `assets/` veya `icons/` içindeki dosyalarda değişiklik yaptığında `sw.js` içindeki `VERSION` değerini artır (`v1` → `v2`), yüklü uygulamalar yeni sürümü alsın.

Play Store'a koymak istersen aynı kod Capacitor ile Android uygulamasına paketlenebilir.

## Android APK

`.github/workflows/apk.yml` site dosyaları her değiştiğinde APK'yı otomatik derler ve şu adrese koyar:

https://github.com/Enskygr234/nobet-ecza/releases/latest/download/nobetci-eczane.apk

Sitedeki "APK indir" butonu da bu adrese gider. Uygulama nöbet listesini canlı siteden çeker; günlük veri güncellemesi için APK'yı yeniden derlemek gerekmez. İnternet yokken son açılan liste gösterilir.

**İmza anahtarı:** Anahtar tanımlı değilse APK, her derlemede değişen geçici (debug) bir anahtarla imzalanır. Bu durumda yeni sürümü kurmak için eskisini silmek gerekebilir. Kalıcı anahtar için iki secret ekle:
`ANDROID_KEYSTORE_BASE64` (keystore dosyasının base64 hali, alias `nobetci`) ve `ANDROID_KEYSTORE_PASSWORD`.
Play Store'a koymak için de bu kalıcı anahtar gerekir.
