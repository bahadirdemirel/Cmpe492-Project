# Suno bağlantısı ile kayıt

Upload ekranında iki seçenek var:

| Seçenek | Gerekli bilgiler | Oynatma |
| --- | --- | --- |
| Audio URL | Herkese açık HTTPS ses dosyası URL'si, başlık, sanatçı | Mevcut bireysel ve senkron global oynatıcı |
| Upload from Suno | Suno şarkı/paylaşım bağlantısı ve aynı kaydın çalınabilir ses URL'si | Suno önizlemesi; bireysel/global yayın için doğrudan ses URL'si |

Kullanıcının kararı: Suno parçaları da senkron global yayına girecek; gerekli
olduğunda doğrudan ses URL'si veya MP3 sağlanacak. Bu nedenle yalnızca iframe
açan bir parçayı oynatılabilir global kayıt gibi kabul etmiyoruz. Suno'nun
oynatıcısına dışarıdan seek veya otomatik sıra kontrolü gönderilmiyor.

## Kurulum

1. Backend veritabanında yeni metadata alanını ekle:

   ```powershell
   cd backend
   .\.venv\Scripts\python.exe manage.py migrate
   ```

2. Güncel CommunityJukebox kontratını deploy et. Constructor yalnızca yayın aralığını (`windowSeconds`) alır;
   `registerSunoSong`, `supportsSunoImport` ve `sunoSource` fonksiyonları yeni.
3. Backend, frontend ve keeper'ın aynı yeni kontrat adresini kullandığını kontrol et,
   sonra servisleri yeniden başlat.

Yeni kontrat eski kontrattaki tokenları, kayıtları veya turları taşımaz. Eski
deployment seçiliyken Audio URL çalışmaya devam eder; Suno kayıt düğmesi açık
bir açıklamayla kapalı kalır. API'de 0006 migration gerekir. Demo kurulum script'i
yeni çalışmada migration ve güncel kontratı kendisi hazırlar. Devam eden eski
demo testinin zincirini sıfırlamak gerekmez; yeni demo ayrı portlarda kurulabilir.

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
8. **Check audio URL** ile tarayıcı gerçek süreyi bulur. Başlığı/sanatçıyı kontrol et.
9. **Register Suno song from wallet** işlemini MetaMask'ta onayla. Toplam kayıt
   bedeli **bir kez 10 JUKE**, doğrudan platform cüzdanına gider; ayrıca kaynak bağlama ücreti yok ve JUKE yakılmaz.
10. Library, Profile ve playlist satırlarında **Suno source** bağlantısı görünür.
    Listen ödemesi yükleyiciye gider. Oy, süre bütçesi, art arda yayın ve iade kuralları
    diğer ses URL'leriyle aynıdır. Suno önizlemesi ücretli dinleme sayılmaz.

Bu sürüm bilgisayardan MP3 dosyası yükleme veya dosyayı başka yere otomatik aktarma
eklemez. İndirilen MP3 tek başına herkese açık URL oluşturmaz. Henüz kullanılabilir
ses adresi yoksa kayıt düğmesi açılmaz; ücret alınmaz. MP3 sağlandığında yayın için
erişilebilir bir adreste sunulması ayrıca tamamlanmalıdır.

## Kabul senaryoları

- Kullanıcının kısa linki `https://suno.com/s/ENNq4omguiJ3QSGb` ile **Yarım Kalmasın
  Baharım** şarkı sayfası ve önizlemesi açılmalı. Metadata sağlanıyorsa başlık otomatik gelir.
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
- Kayıtlı Suno parçasına ücretli oy ver, turu kapat: sığıyorsa seçilmeli ve normal
  global oynatıcıda zamanına göre çalmalı; sığmıyorsa oylar tam iade edilmeli.

API yalnızca allowlist'teki Suno HTML metadata'sını okur. En fazla dört adım,
istek başına dört saniye ve iki MB yanıt sınırı vardır. Ses indirme/proxy, Suno
şifre/cookie saklama veya korumalı akışı çözme işlemi yapılmaz.

## Bu değişikliğin doğrulaması

- Backend: 42 test, migration kontrolü başarılı.
- Kontrat: 30 test; Suno kaydı, tek kayıt ücreti, dinleme geliri ve global seçim dahil.
- Frontend: 13 test; URL normalizasyonu, güvenilir iframe adresi ve işlem türleri dahil.
- Ayrı gerçek zincirde 11 kontrol geçti. Suno kaynaklı QA kaydı açık Samplelib test
  sesiyle dinlendi, oylanıp global seçime ve ödemeye girdi; bu test kullanıcının
  gerçek Suno sesini içe aktardığı anlamına gelmez.
- Tarayıcıda gerçek kısa link çözüldü, başlık ve Suno önizlemesi görüldü. Her iki
  modda açık test sesi 3.20 saniye olarak algılandı; mod değişince doğrulama temizlendi.
  Konsolda hata yoktu. MetaMask uzantı onayları manuel kabul testidir.
