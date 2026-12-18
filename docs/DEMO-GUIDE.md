# Beş kişilik demo ve toplu kabul testi

## Demo giriş bilgileri

Kurulumun yazdığı `run_path` klasöründeki **OPEN-DEMO.md**, güncel adresleri ve
beş kişinin kullanıcı adı/şifre tablosunu içerir. **DEMO-ACCOUNTS.md** aynı tabloyla
birlikte MetaMask test cüzdanlarını ve JSON import dosyalarını gösterir.
Bu dosyalar Git dışında `qa/web/runtime/` altında tutulur. Şifreler her yeni demo
kurulumunda üretilir; çalışan hesabın şifresi rehber güncellenirken değiştirilmez.

Bu akış ayrı veritabanı ve yerel Hardhat zinciri kullanır. Normal 8000/8545/5173
servislerine dokunmaz. Yerel demo kullanıcıları; ayrı ticari hesap türleri yoktur.

Tekrar bekleme kuralı kaldırıldı: bir şarkı art arda dönemlerde oy alıp çalabilir.
Google Drive ses paylaşım bağlantıları da Audio URL alanında kabul edilir;
[Drive ses rehberi](DRIVE-AUDIO.md) paylaşım, boyut sınırı ve test adımlarını içerir.

## Açılış ve hazır dosyalar

Repo kökünden tek terminalde:

```powershell
.\qa\demo\start-demo.ps1 -KeepAlive
```

Bu komut kontratı derler; ayrı API/zincir/keeper/web ve bakiye panosunu başlatır.
Beş şifreli hesabı API üzerinden oluşturur, cüzdanlarını gerçek imzayla bağlar,
her birine faucet'ten 1000 JUKE verir ve üç URL kaydını gerçek cüzdan işlemleriyle
ekler. Favoriler ve iki playlist hazırlanır. Başlangıçta **dinleme veya oy satın alınmaz**.

Çalışan ortamın adresleri ve şifreleri `run_path/OPEN-DEMO.md` dosyasındadır.
Parametresiz kurulum web 15173, bakiye panosu 18001 ve
RPC 18545 portlarını kullanır; ayrı kurulan yeni demo farklı portlarda çalışabilir.

Terminalin yazdığı `run_path` altında:

- `DEMO-ACCOUNTS.md`: kullanıcı adları, üretilmiş şifreler, cüzdan adresleri ve MetaMask için test özel anahtarları.
- `OPEN-DEMO.md`: bu çalışmanın bağlantıları ve tur kapatma komutu.
- `AYSE-METAMASK.json` ve diğer dört `*-METAMASK.json`: Chrome MetaMask için şifreli cüzdan dosyaları. Dosya şifresi `JukeDemo492!`.
- `demo-public.json`: adresler, şarkılar, başlangıç bakiyeleri, oy planı ve hedefler. Şifre/anahtar içermez.
- `services.json`: yalnızca bu çalışmaya ait servislerin PID ve başlangıç zamanları.

Bu dosyalar Git dışında `qa/web/runtime/` altında kalır. Cüzdanlar herkese açık
Hardhat test hesaplarıdır; gerçek varlıklar için kullanma. Ses örnekleri
[SoundHelix](https://www.soundhelix.com/audio-examples) ve
[Samplelib](https://samplelib.com/sample-mp3.html) üzerindedir. Bunlar demo/test
örnekleridir; kişilerin gerçek besteleri gibi sunulmaz. Hazırlık istemcisi gerçek
sürelerini bellekte ölçer, API sunucusuna ses dosyası yazılmaz.

## Beş kişi ve başlangıç koşulları

| Kişi | Kullanıcı adı | Rol | Hazır JUKE |
| --- | --- | --- | --- |
| Ayşe | `demo_ayse` | A'nın yükleyicisi, kendi şarkısına oy verir ve gelir alır | 999.990 |
| Bora | `demo_bora` | B'nin yükleyicisi, süre dışı kalan oyların iadesini gösterir | 999.990 |
| Cem | `demo_cem` | C'nin yükleyicisi; dinleme, birden çok şarkıya oy ve gelir | 999.990 |
| Deniz | `demo_deniz` | Kendi oylarını verir; Elif adına delege olur | 1000.000 |
| Elif | `demo_elif` | Dinler, Deniz'i yetkilendirir; daha sonra yeni URL ekler | 1000.000 |

İlk üç hesap birer URL kaydettiği için 0.010 JUKE kayıt bedeli ödemiştir. Başka ödeme
yapılmadı. Her test cüzdanında gas için Hardhat ETH'si de bulunur.

- A: **Gece Yolculuğu**, Ayşe'nin kaydı, SoundHelix 1 (~6:12.716).
- B: **Uzun Yol**, Bora'nın kaydı, SoundHelix 2 (~7:05.953).
- C: **Kısa Bir Mola**, Cem'in kaydı, Samplelib (~0:30.015).
- Ayşe'nin **Demo · Topluluk Seçkisi** paylaşılmıştır; A/B/C içerir.
- Elif'in **Elif · Özel Liste** playlisti gizlidir; C/A içerir.
- Herkesin senaryoda kullanacağı parçalar favorilerine eklenmiştir.
- D henüz kaydedilmedi. Son aşamada Elif tarafından eklenecek URL, başlık ve gerçek
  süre `demo-public.json` içindeki `extraUpload` alanında hazırdır.

Süreler dış host değişirse hazırlık sırasında yeniden ölçülür. Script A+C'nin
600 saniyeye sığdığını, A+B'nin sığmadığını doğrulamadan devam etmez.

## Ekran ve cüzdan düzeni

Sunumda uygulamayı solda, **bakiye panosunu sağda** açık tut. Pano MetaMask istemez;
beş kişinin JUKE'sini, ETH'sini ve başlangıca göre JUKE farkını **aynı bloktan**
okur. Bekleyen oy tutarı ayrı görünür; bu genel bir platform depozitosu değildir.
Pano her 2,5 saniyede yenilenir ve hiçbir işlem göndermez. Şifre/anahtar dosyalarını
HTTP üzerinden sunmaz. Ürün arayüzüne eklenmiş bir yönetici hesabı değildir.

Tek kişi test ederken aynı MetaMask'a beş test hesabını içe aktar ve adlarını
Ayşe/Bora/Cem/Deniz/Elif yap. Her girişte aynı kişinin cüzdanını seç. Uygulamadan
çıkış yapıp diğer hesabın kullanıcı adı/şifresiyle gir; ardından MetaMask hesabını
eşleştir. Aynı tarayıcı profilindeki normal sekmeler oturumu paylaşır; beş ayrı
oturum gibi kullanma. Gerçekten paralel test için ayrı tarayıcı profilleri ve
her birinde ilgili MetaMask hesabı kullanılabilir. Varsayılan kurulum aynı
bilgisayardadır; bu loopback adresleri başka bilgisayarlardan erişilmez.

MetaMask ağı: `OPEN-DEMO.md` içindeki **güncel RPC adresi**, chain ID **31337**, sembol **ETH**.

Yerel ağlar aynı `31337` kimliğini kullanabilir. MetaMask'taki seçili ağın **Default
RPC URL** alanını güncel RPC adresiyle eşleştir; eski `8545` adresi farklı bir zincire
bağlanabilir. JUKE bakiyesi `—` görünüyorsa ödeme/oy butonları bakiye doğrulanana
kadar kapalıdır. Arayüz yanlış sözleşme dağıtımını kontrol eder ve gerekli RPC'yi
gösterir; işlem gönderilmeden önce aynı kontrol yeniden yapılır.

Demo hazırlığı her hesaba zaten 1000 JUKE vermiştir. Faucet aynı cüzdan için 24
saatte bir kullanılabilir. Bekleme süresinde **Faucet on cooldown** ve sonraki claim
zamanı görünür; mevcut JUKE ile dinleme, oy ve URL kaydı yapılabilir.
Mevcut Hardhat ağın 8545 kullanıyorsa demo ortamının RPC adresine geçtiğini kontrol et.

ChatGPT/Codex içindeki tarayıcı, Chrome veya Edge'e kurulu MetaMask uzantısını
kullanamaz. Bu tarayıcıda Join live çalışır; ücretli Listen, Vote, kayıt ve delegasyon
düğmeleri cüzdan bağlanana kadar kapalıdır. Tam demo için güncel uygulama adresini
MetaMask'ın kurulu olduğu Chrome/Edge'de aç, aynı kullanıcıyla giriş yap, onun cüzdanını
seç ve Connect wallet kullan. Library/Profile gibi sekmeler ve favoriler cüzdan istemez.
`+ Playlist` için önce Target playlist listesinden bir hedef seçilmelidir.
Token sözleşmesi `DEMO-ACCOUNTS.md` içinde; sembol **JUKE**, decimals **18**.
Faucet önceden kullanıldı; yeniden Claim yapman gerekmiyor.

MetaMask “invalid key” derse hesap dosyasında ilgili kişinin altındaki **düz metin
anahtar — 64 karakter** bağlantısını açıp içeriğin tamamını kopyala. Bu `.txt`
dosyasında sadece import edilecek hex anahtar bulunur; Markdown işaretleri, `0x`
öneki veya satır sonu yoktur. Kullanıcı şifresi ve cüzdan adresi ayrı alanlardır.

Chrome uzantısında anahtarı yapıştırmak hata vermeye devam ederse **hesap seçici →
Add wallet → Import an account → Select Type: JSON File** yolunu kullan. İlgili
kişinin `*-METAMASK.json` dosyasını seçip dosya şifresi olarak `JukeDemo492!` gir.
Bu şifre web girişinden ve MetaMask kilit şifresinden ayrıdır. Dosyalar aynı mevcut
cüzdanları açar; hazırlık sırasında şifreleri çözülerek adresleri doğrulanır.
[MetaMask'ın resmi JSON import adımları](https://support.metamask.com/start/use-an-existing-wallet).

## Ana test: bir turda tüm ödeme/oy sonuçları

1. Beş hesabın girişini, MetaMask adreslerini, profil yüklemelerini ve favorilerini kontrol et.
   Pano başlangıç bakiyelerini yukarıdaki tabloyla eşleştir.
2. Tam 10 dakikalık test penceresi için repo kökünde aşağıdaki komutla mevcut boş
   turu bitir. Keeper boş turu kapatır ve yeni 10 dakikalık tur başlar:

   ```powershell
   $demoRun = (Get-Content .\qa\web\runtime\latest-demo.json -Raw | ConvertFrom-Json).run_path
   node qa/demo/control.mjs settle $demoRun
   ```

3. **Cem**, A'da `Listen · 0.001 JUKE` yapar. Cem'den 0.001 çıkar, Ayşe'ye 0.001 gelir.
   Ödeme onayı sonrası bireysel oynatıcı açılmalı.
4. **Elif**, C'de aynı işlemi yapar. Elif'ten 0.001 çıkar, Cem'e 0.001 gelir.
5. Elif Profile → Voting delegation'da Deniz'in adresini girer; **Votes per round = 3**,
   **Active rounds = 2** seçip onaylar. Yetki verirken JUKE değişmemeli.
6. Aşağıdaki oy planını tamamla. Favori, Library veya paylaşılmış playlistten oy alınabilir;
   hepsi aynı açık global tura gider. Her işlemden sonra onayı bekle, panoyu gözlemle.

| İşlemi yapan | JUKE'si kullanılan | Parça | Oy |
| --- | --- | --- | --- |
| Ayşe | Ayşe | A | 3 |
| Bora | Bora | B | 4 |
| Cem | Cem | A | 2 |
| Cem | Cem | C | 2 |
| Deniz | Deniz | B | 2 |
| Deniz | Deniz | C | 1 |
| Deniz, delege modunda | Elif | A | 3 |
| Elif | Elif | B | 1 |

Delege işlemi için Deniz Profile → Cast votes as a delegate'de Elif'in adresini
girip `Use delegated voting` seçer, sonra A için +3 oy alır. Ekranda oyların Elif'ten
ödendiği görünmeli. Gas Deniz'den, 0.003 JUKE Elif'ten gider. Normal Deniz oylarını
delege moduna geçmeden önce ver veya `Use my wallet` ile geri dön.

7. Tur kapanmadan sonuç **A=8, B=7, C=3**, kontrattaki bekleyen oy bedeli **0.018 JUKE**
   olmalı. Elif'in kalan delege hakkı **0**. Deniz bir oy daha alamamalı. Bu sınır testi
   için miktar artırıldığında düğmenin kapanması yeterli; kontrat da aynı sınırı uygular.
8. Süreyi doğal olarak bekle veya yukarıdaki `control.mjs settle` komutunu tekrar çalıştır.
   Bu yardımcı yalnızca yerel Hardhat saatini ileri alır; seçimi değiştirmez. Seçim ve
   ödemeleri keeper normal kontrat fonksiyonlarıyla yapar. Turu bir kez kapat.
9. **A ve C seçilmeli**, toplam süre yaklaşık **402.731 saniye**. B, A'dan sonra kalan
   süreye sığmadığı için atlanmalı. B'nin 7 oyu iade edilmeli:
   Bora **0.004**, Deniz **0.002**, Elif **0.001 JUKE**.
10. A'nın oy bedeli **0.008 JUKE Ayşe'ye**, C'nin **0.003 JUKE Cem'e** gitmeli.
    Bekleyen tutar **0** olmalı. Yeni tur önceki seçilen parçalar çalarken açık kalmalı.

Tam bu plan ve yalnızca bu iki dinleme yapıldıysa:

| Kişi | Hazırlık sonrası | İki dinleme + 18 oy, tur kapanmadan | İade ve ödemeler tamamlanınca |
| --- | --- | --- | --- |
| Ayşe | 999.990 | 999.988 | **999.996** |
| Bora | 999.990 | 999.986 | **999.990** |
| Cem | 999.990 | 999.986 | **999.989** |
| Deniz | 1000.000 | 999.997 | **999.999** |
| Elif | 1000.000 | 999.995 | **999.996** |

Fazladan dinleme/oy veya yeni URL kaydı yaptıysan bu tabloya göre fark oluşur. Gas
JUKE'den kesilmez; ETH ayrı kolondadır. Bakiye toplamındaki 0.030 JUKE eksik,
hazırlıktaki üç kayıt bedelidir; seçilen oyların ödemesi ve iadeler token yakmaz.

## Sonuçlar, delegasyon ve kesintisiz yayın

- **History:** Yukarıdaki oyları verdiğin turu seç. Şarkı sıralaması A/B/C, delege alt
  toplamı A için **3**, toplam oy **8** olmalı; 11 sayılmamalı. A ve C'de birer paid listen
  görünür. Uploader chart Ayşe/Bora/Cem'i gösterir. `Your vote results`, cüzdanı oyları
  finanse eden kullanıcınındır; Deniz, Elif'in oylarını kendi finanse etmiş gibi görmemeli.
- **Art arda yayın:** Hemen sonraki açık turda A ve C'ye tekrar doğrudan veya delege
  oyu verilebilir. Yeterli oy alıp süreye sığarlarsa sonraki dönemde de çalmalı;
  yükleyici her turun oy bedelini ayrı almalı. Bu ek oylar bakiye tablosunu değiştirir.
- **Yetki iptali:** Elif `Revoke delegation` yapar, Deniz'in yetkisi kapanır. İptali
  önceki oyların geri alınmasıyla karıştırma. Aynı turda yenileme, harcanmış limitin
  sıfırlanması anlamına gelmez. Ayrıntılı negatif testler WEB-TESTING.md 10–12'dedir.
- **Global oynatıcı:** İki ayrı oturumda `Join live` de; aynı parça yaklaşık aynı
  konumda olmalı. Birinde `Stop listening` diğerini durdurmamalı. Yenileyip katılınca
  güncel konuma dönmeli. Bireysel dinleme yalnızca o kullanıcının oynatıcısını değiştirir.
- **İşlem kurtarma:** Bir oy gönderilip hash göründükten sonra sayfayı yenile; varsa
  `Check transaction` sonucu okuyup yeni ödeme almamalı. Cüzdanda imzalanmamış bir isteği
  reddetmek JUKE harcamamalı. Sonuç ekranlarını tamamlamadan yeni ekstra ücretli işlemler
  yaparsan yukarıdaki beklenen bakiyeler değişir.

## Playlist, profil ve yeni URL

1. Paylaşılan seçki bağlantısını gizli pencerede aç: misafir listeyi görür. Giriş
   yaptıktan sonra aynı bağlantıya dönüp dinleme ve global oy düğmelerini görür.
2. Elif'in özel listesinin paylaşım bağlantısı başka kullanıcıda/misafirde 404 olmalı.
   Başka kullanıcı listeyi düzenleyememeli. Ayşe kendi listesini Make private yaparsa
   paylaşım bağlantısı kapanmalı; tekrar paylaşınca açılmalı.
3. Yeni playlist oluştur, favori ekle/çıkar, kendi playlistine ekle/çıkar. Profile bu
   kullanıcıya ait yüklemeleri ve playlistleri göstermeli. Başkasının yüklemesi kaybolmamalı.
4. Ana bakiye tablosunu kontrol ettikten **sonra**, Elif yeni D'yi yüklesin:
   URL `https://samplelib.com/lib/preview/mp3/sample-6s.mp3`, başlık `D · Elif’in Yeni Kaydı`.
   `Check audio URL` gerçek süreyi bulmalı. Register URL için 0.010 JUKE kesilmeli,
   Elif'in Profile yükleme sayısı 0 → 1 olmalı. Ana senaryo sonrası bakiyesi **999.986** olur.
5. Giriş ekranında şifre yerine MetaMask ile giriş denersen aynı bağlı kullanıcıya
   gelmelisin; ikinci bir `wallet_...` hesabı oluşmamalı.

## Yeniden kurma, kapatma ve otomatik prova

Hardhat test zinciri bellekte çalışır. Bilgisayar veya node kapandığında zincirdeki
oy, ödeme ve test token durumu kalıcı olarak saklanmaz. Yerel SQLite, hesap dosyaları
ve URL metadata'sı ayrı dosyalarda kalır; bunlar tam bir blockchain yedeği değildir.

Tam temiz tekrar için önce yalnızca bu demo servislerini kapat, ardından start-demo'yu
yeniden çalıştır. Yeni şifreler ve yeni ayrı DB oluşur. Mevcut test cüzdanlarının eski
MetaMask işlem/nonce geçmişi yeni zincirde çakışırsa yalnızca yerel test hesabının
activity/nonce verisini temizlemek gerekebilir.

**Nonce too high:** Önce MetaMask'taki onaylanmamış demo isteğini reddet. Ayşe gibi
ilgili demo hesabı ve güncel RPC ağı seçiliyken **☰ → Settings → Developer tools →
Delete activity and nonce data** adımını kullan. Eski uzantı sürümlerinde seçenek
**Settings → Advanced → Clear activity and nonce data** altında olabilir. Bu işlem
seçili ağın MetaMask içindeki işlem geçmişini temizler; zincirdeki bakiyeyi silmez.
Uygulamada hash içermeyen Pending kaydı varsa **Clear unsigned action** ile kaldır,
sayfayı yenile ve yeni turun oy işlemini başlat. Cüzdanı kaldırmak veya yeniden
import etmek gerekmez. [MetaMask resmi adımları](https://support.metamask.com/configure/accounts/how-to-clear-your-account-activity-reset-account).

```powershell
$demoRun = (Get-Content .\qa\web\runtime\latest-demo.json -Raw | ConvertFrom-Json).run_path
.\qa\web\stop-isolated.ps1 -ServicesFile (Join-Path $demoRun 'services.json')
.\qa\demo\start-demo.ps1 -KeepAlive
```

`start-demo.ps1` terminalini açık bırak. Güncel çalışma klasörü `latest-demo.json`
ile bulunabilir. Dosyayı veya ana veritabanını silmek gerekmez. Durdurma script'i
yalnızca kayıtlı PID ve başlangıç zamanı eşleşen servisleri kapatır.

Hazırlıktan hemen sonra **otomatik prova** istersen aşağıdaki komut dinlemeleri,
18 oyu, delege limiti/iptalini, seçim/iadeyi, geçmişi ve Elif'in ek yüklemesini gerçek
işlemlerle yapar. Bu komut temiz kullanıcı testinin yerine işlem yapar; ardından manuel
test için tekrar temiz demo kur. Prova komutunu başlamış manuel senaryoda çalıştırma.

```powershell
node qa/demo/rehearse.mjs $demoRun
```
