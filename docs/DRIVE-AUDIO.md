# Google Drive ses bağlantıları

Upload → **Audio URL** alanı `https://drive.google.com/file/d/<id>/view`
paylaşım bağlantılarını kabul eder. Dosya **Bağlantıya sahip olan herkes →
Görüntüleyen** olarak paylaşılmalı; **20 MB'dan küçük**, desteklenen bir ses
dosyası ve kayıt için **15–300 saniye** uzunlukta olmalıdır.

## Yükleme ve dinleme

1. Uygulama hesabıyla giriş yapıp eşleşen cüzdanı bağla.
2. Audio URL alanına dosyanın paylaşım bağlantısını yapıştır.
3. **Check audio URL** ile doğrula. Bağlantı standart Drive ses adresine dönüşmeli
   ve gerçek süre okunmalı. Başlık ve sanatçıyı doldur.
4. **Register URL from wallet** işlemini onayla: **10 JUKE** doğrudan platform
   treasury cüzdanına gider. Kayıt veya gelir dağıtımı JUKE yakmaz.
5. Yeni kayıt Library ve Profile'da görünmeli. Başka bir kullanıcı bireysel
   dinleme aldığında **1 JUKE** kayıtlı yükleyiciye gider. Global canlı yayın
   ücretsizdir; normal global oy **1 JUKE**'dir. Üç şarkılık tur ve art arda
   tekrar yasağı Drive kayıtlarına da uygulanır.

Suno/Drive bağlantılarının herkese açık olması, dosyanın uygulama dışında
alınmasını engellemez. Kaynak dosyayı silmek veya paylaşımı kapatmak oynatımı bozar.

## Sesin sunulması

Drive önizleme sayfası HTML döndürür. Doğrudan indirme bağlantıları tarayıcıda
çapraz kaynak hatası verebildiği için API public dosyayı
`GET/HEAD /api/sources/drive/audio/?id=<file-id>` üzerinden akıtır. MP3 API diskine,
veritabanına veya bir medya kütüphanesine kaydedilmez. Zincirde kalıcı olan adres
Google'ın public ses adresidir; API'nin yerel adresi zincire yazılmaz.

Relay sabit Google hostunu ve geçerli dosya kimliklerini kabul eder. Yönlendirme
takip etmez; Google oturum çerezleri veya kullanıcı kimlik bilgileri göndermez.
İstekler sınırlandırılır; tek byte-range ile ileri/geri konuma gitme desteklenir.
Özel/giriş isteyen dosyalar, ses olmayan yanıtlar ve büyük dosyalar reddedilir.
Bağlantı kapandığında upstream akışı kapanır.

Güncel API'yi ve frontend'in `VITE_API_URL` ayarını kullan. Drive relay'i kendi
başına yeni bir migration veya kontrat gerektirmez; güncel ücret modeline geçiş
ise [README'deki](../README.md#setup) yeni kontrat dağıtımını gerektirir.

## Kabul kontrolleri

- Public bir ses dosyasını doğrula, kaydet, bireysel ve canlı yayında oynat.
  Dinleme ve kayıt ücretlerini [ödeme rehberiyle](PAYMENT-TESTS.md) karşılaştır.
- Tarayıcı ağ panelinde seek isteğinin `206` ve doğru `Content-Range` döndürdüğünü,
  HEAD yanıtının uygun tür/boyut bilgisi içerdiğini kontrol et.
- Geçersiz dosya kimliği, klasör bağlantısı, özel dosya, HTML yanıtı, büyük dosya
  ve çoklu range isteğini dene. Ses doğrulaması başarısızsa kayıt onayına ilerleme.
- Backend testleri relay için public akış, seek, boyut sınırı, HEAD,
  yönlendirme engeli ve bağlantı kapanması durumlarını kapsar. Tekrar çalıştırmak
  için `backend/` sanal ortamında `python manage.py test` kullan.
