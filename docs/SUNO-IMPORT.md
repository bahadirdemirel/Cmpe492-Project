# Suno bağlantısı ile kayıt

Bu rehber main `180b0a4` ve [Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements) kapsamındaki güncel web akışını anlatır. Kurulum ve sonuç kayıtları için [belge dizinini](README.md) kullan.

Upload ekranında iki seçenek var:

| Seçenek | Gerekli bilgiler | Oynatma |
| --- | --- | --- |
| Audio URL | Herkese açık HTTPS ses dosyası URL'si, başlık, sanatçı | Mevcut bireysel ve senkron global oynatıcı |
| Upload from Suno | Suno şarkı/paylaşım bağlantısı ve aynı kaydın çalınabilir ses URL'si | Suno önizlemesi; bireysel/global yayın için doğrudan ses URL'si |

Suno parçalarının senkron global yayında çalması için ayrıca aynı kaydın
oynatılabilir ses URL'si gerekir. Iframe tek başına global ses kaynağı değildir;
Suno önizlemesine dışarıdan seek veya otomatik sıra kontrolü gönderilmez.

## Kurulum

1. Backend migration'larını uygula; Suno kaynak alanını `0006_song_source_url` ekler:

   ```powershell
   cd backend
   .\.venv\Scripts\python.exe manage.py migrate
   ```

2. Güncel CommunityJukebox kontratını platform treasury adresiyle dağıt.
   Constructor yayın aralığı almaz. `contracts/` içinden yerel dağıtım:

   ```powershell
   npm.cmd run deploy:jukecoin:local -- --parameters ignition/parameters.local.example.json
   ```

   Parametre örneği yerel test treasury'sini seçer; başka dağıtım için hedef
   cüzdanı açıkça belirle. Kontrat `registerSunoSong`, `supportsSunoImport` ve
   `sunoSource` arayüzlerini içerir.
3. Backend, frontend ve keeper'ın RPC, chain ID ve yeni kontrat adresini eşleştir;
   servisleri yeniden başlat. Local oda da kullanılacaksa güncel LocalJukebox'ı
   aynı registry ile dağıt. [Ana kurulum](../README.md#setup) ve
   [local kurulum](LOCAL-JUKEBOX.md) ayrıntıları açıklar.

Yeni kontrat eski token bakiyelerini, kayıtları veya turları taşımaz. Web eski
ücret modelinde Audio URL dahil ücretli işlemleri cüzdana göndermeden reddeder;
desteklenen eski dağıtımda ücretsiz dinleme, bakiye okuma ve admin okuma açık kalır.
Suno özelliği olmayan dağıtımda Suno kontrolleri ayrıca kapalıdır. Kökten
`npm run demo` güncel kontratları ve migration'ları hazırlar; her başlatma demo
zincirini/veritabanını yeniler. Adresler için başlangıç çıktısını kullan.

## Kullanıcı akışı

1. Kayıt yapacak demo kullanıcısıyla giriş yap ve onun bağlı MetaMask cüzdanını seç.
2. **Upload → Upload from Suno** seç.
3. Şarkının `https://suno.com/song/<id>` adresini veya `https://suno.com/s/<kod>`
   paylaşım adresini yapıştır. `https://suno.com/embed/<id>` de kabul edilir.
4. **Load Suno song** de. Kısa link mümkünse çözülür; kaynak adresi standart
   `/song/<id>` biçimine çevrilir. Suno sağlıyorsa başlık/sanatçı doldurulur.
   Sayfanın açık metadata'sında doğrudan Suno CDN ses URL'si varsa o da doldurulup
   tarayıcıda kontrol edilir. Sessizlik placeholder'ları ve korumalı akışlar kullanılmaz.
5. Metadata erişimi engelliyse tam şarkı linkiyle başlık/sanatçıyı elle girebilirsin.
   Kısa link çözülemiyorsa **Open on Suno** ile açıp adres çubuğundaki tam `/song/`
   bağlantısını buraya kopyala. Uygulama bununla ilgili açıklamayı gösterir.
6. Suno önizlemesiyle doğru parçayı kontrol et. Suno kendi girişini isteyebilir.
7. **Playable audio URL for this Suno song** alanına aynı kaydın doğrudan, herkese
   açık HTTPS ses adresini gir. Suno sayfa adresi, `blob:`, yerel dosya yolu veya
   erişimi reddedilen MP3 adresi bu alan için uygun değildir.
   Aynı kaydın Google Drive ses dosyası paylaşım bağlantısı da kullanılabilir;
   dosya herkese açık ve 20 MB'dan küçük olmalıdır. [Drive ses rehberi](DRIVE-AUDIO.md).
8. **Check audio URL** ile tarayıcı gerçek süreyi bulur. Kayıt 15–300 saniye
   olmalıdır. Başlığı/sanatçıyı kontrol et.
9. **Register Suno song from wallet** işlemini MetaMask'ta onayla. Toplam kayıt
   bedeli **bir kez 10 JUKE**, doğrudan platform cüzdanına gider; ayrıca kaynak bağlama ücreti yok ve JUKE yakılmaz.
10. Library, Profile ve playlist satırlarında **Suno source** bağlantısı görünür.
    Bireysel dinleme 1 JUKE'yi yükleyiciye aktarır. Üç tam şarkılık global tur,
    15 saniyelik kapanış, önceki turun şarkılarını hemen tekrarlamama, Golden Vote
    önceliği ve normal oyların ödeme/iade kuralları diğer ses URL'leriyle aynıdır.
    Sabit süre bütçesine sığdırma yoktur. Suno önizlemesi ücretli dinleme sayılmaz.

Bu sürüm bilgisayardan MP3 dosyası yükleme veya dosyayı başka yere otomatik aktarma
eklemez. İndirilen MP3 tek başına herkese açık URL oluşturmaz. Henüz kullanılabilir
ses adresi yoksa kayıt düğmesi açılmaz; ücret alınmaz. MP3 sağlandığında yayın için
erişilebilir bir adreste sunulması ayrıca tamamlanmalıdır.

## Kabul senaryoları

- Test için kullanılmasına izin verilen, erişilebilir bir Suno şarkısı ve kısa
  paylaşım bağlantısı seç. Doğru şarkı sayfası ve önizlemesi açılmalı; metadata
  sağlanıyorsa başlık otomatik gelmeli. Dış kaynak erişimi değişebilir.
- Aynı şarkının `/song/` ve `/embed/` adresleri aynı standart kaynak URL'sine dönmeli.
- Sahte `suno.com.evil.test` hostu, kullanıcı/şifre içeren URL, Suno profil veya playlist
  sayfası reddedilmeli. Suno dışına redirect takip edilmemeli.
- Çalınabilir ses alanına Suno sayfası yazınca açıklama çıkmalı, kayıt açılmamalı.
- 403/erişilemeyen ses adresi süre doğrulamasını geçmemeli. Ödeme başlamamalı.
- Doğru ses adresiyle kayıt yapınca kaynak ve ses URL'si zincirde ayrı saklanmalı;
  yalnızca bir kayıt ücreti alınmalı. Normal Audio URL kayıtlarında kaynak boş olmalı.
- Suno modunda doğruladıktan sonra Audio URL'ye geçince eski kaynak, önizleme ve
  süre temizlenmeli. URL değiştirilince süre tekrar doğrulanmalı.
- Sayfa yenilenip pending kayıt kontrol edilirse aynı işlem için yeniden ödeme
  gönderilmemeli. Başka kaynağa/şarkıya ait receipt kabul edilmemeli.
- Temiz bir hedef turda uygun Suno parçasına normal oy ver. Seçim Golden Vote
  önceliği, normal oy sırası ve rotasyona göre yapılmalı; seçilirse normal global
  oynatıcıda tam çalmalı ve oy geliri yükleyiciye gitmeli. Seçilmeyen normal
  oyların JUKE bedeli tam iade edilmeli. Başarısız cüzdan onayı ücret kesmemeli.

API yalnızca allowlist'teki Suno HTML metadata'sını okur. En fazla dört adım,
istek başına dört saniye ve iki MB yanıt sınırı vardır. Ses indirme/proxy, Suno
şifre/cookie saklama veya korumalı akışı çözme işlemi yapılmaz.

## Doğrulama kaydı

Güncel otomatik sonuçlar ve bekleyen manuel kontroller
[Wiki Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
içindedir. Önceki Suno geliştirmesinin kısa ses/sabit tur gözlemleri
[tarihsel QA raporuna](../qa/web/TEST-REPORT.md) aittir; güncel 15–300 saniye
kuralının veya güncel cüzdan akışının kabulü olarak kullanılamaz.

Yeni manuel denemede commit, kaynak ve oynatılabilir ses URL'leri, kontrat/epoch,
hedef tur, işlem hash'leri, 10 JUKE kayıt alıcısı, dinleme/oy/iade sonucu ve ses
oynatımını kaydet. [Ödeme rehberi](PAYMENT-TESTS.md) beklenen bakiye farklarını verir.
