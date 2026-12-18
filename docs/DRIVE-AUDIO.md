# Google Drive ses bağlantıları

Upload → Audio URL alanına `https://drive.google.com/file/d/<id>/view` paylaşım
bağlantısını doğrudan yapıştırabilirsin. Dosya **Bağlantıya sahip olan herkes →
Görüntüleyen** olarak paylaşılmalı ve **20 MB'dan küçük** bir ses dosyası olmalı.

1. Demo hesabıyla giriş yapıp ilgili MetaMask cüzdanını seç.
2. Upload → Audio URL alanına Drive bağlantısını yapıştır.
3. Check audio URL de. Bağlantı otomatik olarak standart Drive ses adresine dönüşür.
4. Gerçek süre görünmeli. Kullanıcının paylaştığı Sencer MP3'ünde **248.04 saniye**
   doğrulandı. Başlığı ve sanatçıyı gir.
5. Register URL from wallet işlemini MetaMask'ta onayla. Kayıt bedeli 0.01 JUKE'dir.
6. Yeni kayıt Library ve Profile'da görünür. Bireysel dinleme, doğrudan/delege oyu
   ve art arda global yayın diğer kayıtlarla aynı kurallara tabidir.

## Sesin sunulması

Drive'ın önizleme sayfası HTML döndürür. Doğrudan indirme bağlantıları da tarayıcıda
çapraz kaynak hatası verebilir. Bu nedenle uygulama, public dosyayı
`GET/HEAD /api/sources/drive/audio/?id=<file-id>` üzerinden akıtır. MP3 API diskine,
veritabanına veya bir medya kütüphanesine kaydedilmez. Zincirde kalıcı olan adres,
Google'ın public ses adresidir; yerel API portu zincire yazılmaz.

Relay yalnızca sabit Google hostunu ve geçerli dosya kimliklerini kabul eder.
Yönlendirme takip etmez, Google oturum çerezleri veya kullanıcı kimlik bilgileri
göndermez. İstekler sınırlandırılır; tek byte-range ile ileri/geri konuma gitme
desteklenir. Özel/giriş isteyen dosyalar, ses olmayan yanıtlar ve büyük dosyalar
reddedilir. Bağlantı kapandığında upstream akışı kapanır.

Yeni kurulumda güncel Django API'yi başlatmak yeterlidir; yeni migration veya
kontrat deploy'u gerekmez. Üretim frontend'i normal `VITE_API_URL` adresindeki
relay'i kullanır.

## Çalışan demoya uygulama

15183 demosunun eski API'si `--noreload` çalıştığından, zinciri ve oturumları
koruyarak güncel API'nin ek bir örneği 18012 portunda açıldı. Yalnızca Drive sesleri
için kullanılan geliştirme ayarı `VITE_DEV_DRIVE_AUDIO_API_URL` üretim build'inde
kullanılmaz. MetaMask RPC'si **18555** olarak kalır.

Ek servis aynı çalışma klasörünün `services.json` dosyasına kaydedilmiştir.
`stop-isolated.ps1` onu da kapatır ve ilgili geçici frontend ayarını temizler.
Yeni demo kurulumları Drive sesini kendi güncel API'leri üzerinden sunar.

## Doğrulama

- Kullanıcının gerçek bağlantısı tarayıcıda kontrol edildi: 248.04 saniye,
  `readyState=4`; ilk ve son 1024 byte için 206/Content-Range doğrulandı.
- Public akış, seek, geçersiz kimlik, çoklu range, özel/HTML yanıtı, boyut sınırı,
  yönlendirme engeli, HEAD ve bağlantı kapanması backend testlerinde yer alır.
- Bu kontrol kayıt veya dinleme ödemesi göndermedi. MetaMask onayı kullanıcıya aittir.
