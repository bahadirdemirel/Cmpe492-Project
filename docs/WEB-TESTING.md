# Web test rehberi — doğrudan cüzdan, URL kaydı ve ücretli oylama

Bu rehber `feature/features` dalındaki güncel modeli anlatır. Önceki deposit ve
ücretsiz tek oy modeli kaldırıldı. Mobil sonraya bırakıldı.

## Kesin davranış

| İşlem | Para ve veri akışı |
| --- | --- |
| Bireysel dinleme | 0.001 JUKE, dinleyicinin cüzdanından doğrudan şarkıyı kaydeden cüzdana gider. Yakılmaz. |
| Oy | Her oy 0.001 JUKE. Bir kullanıcı aynı şarkıya veya farklı şarkılara tekrar tekrar oy alabilir. Tek işlemde 1–1000 oy. |
| Oy parası | Yalnızca ilgili tur sonuçlanana kadar kontratta bekler. Genel deposit veya harcanabilir platform hesabı yoktur. |
| Seçilen şarkılar | Bu şarkıların oy bedelleri yükleyicilerine ödenir. Bu, henüz ayrıca belirlenmeyen başarılı oy bedelleri için kullanılan varsayımdır. |
| Seçilmeyenler | Her oy verenin bu şarkıya harcadığı JUKE tutarı eksiksiz kendi cüzdanına döner. ETH gas iade edilmez. |
| URL kaydı | Önceki listedeki ücretli yükleme maddesi korunarak 0.01 JUKE kayıt ücreti cüzdandan yakılır. URL, başlık, sanatçı, süre ve yükleyici zincire kaydedilir. |
| Sunucu | Yeni web ödemesi, oy, iade veya bakiye kaydı tutmaz. Şarkı metadata indeksi, kullanıcılar, favoriler ve kişisel playlistler Django'dadır. Ses dosyası sunucuya indirilmez. |
| Profil | Kullanıcının bağlı cüzdanıyla kaydettiği şarkıları ve kendisine ait playlistleri gösterir. |
| Global yayın | Ücretsizdir. Bireysel dinlemeyle aynı ödeme akışı değildir. |

Herkese açık dış URL'ye uygulama dışından da erişilebilir. Bu sürüm URL'yi gizleyen
bir DRM sistemi kurmaz. Başka servisin URL'sini gizlice özel yapamaz; ücretli
bireysel dinlemeyi uygulama arayüzünde yönetir. Kalıcı, herkese açık ve doğrudan
oynatılabilen HTTPS ses URL'si gerekir; YouTube/Spotify sayfası URL'si uygun değildir.

## 1. Kurulum

Repo kökü: `C:\Users\meted\repos\Cmpe492-Project`.

```powershell
cd C:\Users\meted\repos\Cmpe492-Project\backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe manage.py migrate
cd ..\contracts
npm.cmd ci
npm.cmd run compile
cd ..\frontend
npm.cmd ci
```

**Yeni kontrat deploy etmek zorunlu.** Önceki JukeCoin sürümü yeni registry/oylama/iade
metotlarını içermez. Yeni migration'lar önceki feature sürümünün sunucu tarafındaki
ödeme ve oylama tablolarını kaldırır; eski test turu/işlem kayıtları taşınmaz.
Kullanıcılar, favoriler, playlistler ve önceki medya dosyaları korunur.

### Terminal 1: Hardhat

```powershell
cd C:\Users\meted\repos\Cmpe492-Project\contracts
npm.cmd run node
```

### Terminal 2: deploy (çalışır ve biter)

```powershell
cd C:\Users\meted\repos\Cmpe492-Project\contracts
npm.cmd run deploy:jukecoin:local
```

Bu komut artık `CommunityJukebox` deploy eder. Adresi kopyala. Temiz node'da ilk
deploy genelde `0x5FbDB2315678afecb367f032d93F642f64180aa3` olur.

Backend `.env`:

```dotenv
CHAIN_RPC_URL=http://127.0.0.1:8545
CHAIN_ID=31337
JUKECOIN_ADDRESS=<yeni adres>
WALLET_LOGIN_DOMAIN=localhost:5173
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
CORS_ALLOWED_ORIGINS=http://localhost:5173
```

Frontend `.env.local`:

```dotenv
VITE_API_URL=http://localhost:8000/api
VITE_CHAIN_ID=31337
VITE_CHAIN_NAME=Hardhat Local
VITE_CHAIN_RPC_URL=http://127.0.0.1:8545
VITE_JUKECOIN_ADDRESS=<aynı yeni adres>
```

### Terminal 3: API

```powershell
cd C:\Users\meted\repos\Cmpe492-Project\backend
.\.venv\Scripts\python.exe manage.py runserver
```

### Terminal 4: otomatik seçim, ödeme ve iade

```powershell
cd C:\Users\meted\repos\Cmpe492-Project\contracts
$env:JUKECOIN_ADDRESS = '<aynı yeni adres>'
$env:CHAIN_RPC_URL = 'http://127.0.0.1:8545'
npm.cmd run keeper:local
```

Kontratlar zaman dolunca kendiliğinden işlem gönderemez. Bu yerel yardımcı, Hardhat
19. hesabının test ETH'siyle tur kapatma ve ödeme/iade işlemlerini gönderir. Kullanıcı
bakiyesi veya özel anahtar saklamaz. Sonucu değiştirme yetkisi yoktur; sıralama ve
iade kurallarını kontrat uygular. Yalnızca loopback RPC ve chain 31337 kabul edilir.
Herhangi bir katılımcı da arayüzden `Finalize ended round` / `Process payments/refunds`
düğmelerini kullanabilir. Keeper kapalıysa iadeler bu işlemler gönderilene kadar bekler.

### Terminal 5: web

```powershell
cd C:\Users\meted\repos\Cmpe492-Project\frontend
npm.cmd run dev
```

Adres: [http://localhost:5173](http://localhost:5173).

## 2. 10 dakika ve 1 saat ayarı

Varsayılan dilim **600 saniyedir**. Deploy parametresiyle **3600** yapılabilir.
Aralık mevcut deployment içinde değiştirilemez; yeni parametre yeni deployment gerektirir.
Yeni test kontratına geçmek, eski test token bakiyelerini yeni kontrata taşımaz.

Örneğin `contracts/parameters.hour.json` dosyası:

```json
{"JukeCoinModule":{"windowSeconds":3600}}
```

```powershell
npx.cmd hardhat ignition deploy ignition/modules/JukeCoin.ts --network localhost --parameters parameters.hour.json --reset
```

Manuel testi hızlandırmak için aynı dosyada `windowSeconds: 30` kullanılabilir.
API/web/keeper adreslerini yeni deploy adresiyle eşitle. Sayfayı yenile.

## 3. Senaryo: yükleyici URL ekliyor ve profilinde görüyor

1. MetaMask'a yerel ağı ekle: RPC `http://127.0.0.1:8545`, chain 31337, ETH.
2. Hardhat'ın test hesaplarından birini aktar. Gerçek varlık kullanma.
3. **Sign in with MetaMask** ile giriş yap. Mevcut şifreli hesapta **Link wallet to account** kullanabilirsin.
4. **Claim 1000 JUKE** ile cüzdanı fonla. Deposit düğmesi olmamalı.
5. Upload'da kalıcı bir HTTPS ses URL'si gir ve **Check audio URL** de.
6. Tarayıcı ses metadata'sını okur; süre görünmeli. API'ye MP3 dosyası gönderilmez.
7. Başlık/sanatçı gir; **Register URL from wallet** işlemini MetaMask'ta onayla.
8. Beklenen: cüzdan 1000 → **999.99 JUKE**, şarkı Library ve **Profile → Your uploaded songs** içinde görünür.
9. Başka kullanıcı profilinde bu şarkı onun kendi yüklemesi olarak görünmemeli.
10. Oynatılamayan URL, kullanıcı adı/şifre isteyen URL veya web sayfası girersen metadata kontrolü başarısız olmalı, kayıt düğmesi açılmamalı.

URL'nin erişilebilir kalması yükleyici/harici host'a bağlıdır. Host içeriği veya
süresini sonradan değiştirirse zincirdeki kayıt kendi kendine değişmez.

## 4. Senaryo: Mehmet bireysel dinliyor, Ayşe kazanıyor

İki ayrı profil veya normal/gizli pencere kullan. İki normal sekme aynı oturumu paylaşabilir.

1. Ayşe şarkıyı yukarıdaki gibi kaydeder. Bakiyesini not et.
2. Mehmet farklı cüzdanıyla giriş yapar ve 1000 JUKE alır.
3. Mehmet şarkının **Listen · 0.001 JUKE** düğmesine basar, MetaMask'ta işlemi onaylar.
4. Beklenen: Mehmet **999.999**, Ayşe önceki bakiyesinden **0.001 fazla** JUKE görür.
5. Bireysel oynatıcı açılır. Autoplay engellenirse **Start playback** kullan.
6. Bireysel oynatma global yayını veya diğer kullanıcıları durdurmaz. Sadece Mehmet'in arayüzü bireysel oynatıcıya geçer.
7. Şarkı bittiğinde aynı şarkıyı yeniden Listen ile başlatmak yeni bir ödeme oluşturur.
8. MetaMask'ta reddet: iki cüzdanda da JUKE değişmemeli; Continue wallet action ile tekrar denenebilir.

## 5. Senaryo: çoklu ücretli oy ve tam iade

10 dakikalık örnek:

| Şarkı | Süre | Toplam oy |
| --- | --- | --- |
| A | 4 dakika | 5 |
| B | 7 dakika | 4 |
| C | 5 dakika | 2 |

1. Mevcut dilim çalarken Library/Favorites/Voting üzerinden sonraki dilime oy ver.
2. **Votes per transaction** alanına 3 yazarsan tek işlemin bedeli **0.003 JUKE** olur.
3. Aynı kullanıcı tekrar oy verebilir; farklı şarkılara da oy alabilir. Favoriye eklemek oy satın almak değildir.
4. İlk ücretli oy, şarkıyı o tur için aday yapar. Ayrı adaylık ücreti yoktur.
5. Tur bitince kontrat oyları azalan sırayla değerlendirir. A seçilir (4 dk); B kalan 6 dk'ya sığmadığı için atlanır; C seçilir (toplam 9 dk).
6. B'ye oy veren **her cüzdan**, B için ödediği JUKE'nin tamamını geri alır. İade platform bakiyesine değil kendi cüzdanına gelir.
7. A ve C'ye harcanan oy bedelleri bu parçaların yükleyicilerine gider.
8. `Previous round` seçilen süreyi ve iade/ödeme durumunu göstermeli. Keeper birkaç işlem içinde iadeleri tamamlar.

Eşit oyda ilk ücretli oy sırası kullanılır. Hiç oy almayan şarkı seçilen listeye girmez.
10 dakikadan uzun bir şarkıya o dilim için oy alınamaz; bireysel dinlenebilir.
Geliştirme sınırları: tur başına 24 aday, şarkı başına 64 farklı oy veren cüzdan.
İade işlemleri gas sınırını aşmamak için küçük partiler hâlinde yapılır.

## 6. Senaryo: sürekli global yayın

1. İki kullanıcı **Join live** der. Aynı parça yaklaşık aynı konumda çalmalı.
2. Mevcut dilim çalarken sonraki dilimin oy sayacı ilerlemeli.
3. Seçilen parçalar oy sırasıyla, bütün olarak ve süre bütçesini aşmadan çalmalı.
4. Dilimde artan süreyi kütüphane rotasyonu doldurur. Yalnızca bu dolgu parçaları kesin dilim sınırında kesilebilir; seçilmiş parçalar bütçeye sığdığı için bölünmez.
5. Sayfayı yenileyip Join live de: güncel konuma dönmeli.
6. **Stop listening** yalnızca o kullanıcıyı susturmalı. Diğerleri ve zincirdeki dilim takvimi devam etmeli.
7. Tüm sayfaları kapatıp keeper'ı açık bırak. Sonra geri gel; dilim ve oylama başa dönmemeli.
8. Keeper'ı durdur: tur kapanışı/iade bekleyebilir. Tekrar başlat veya Voting'deki işlem düğmelerini kullan. Aynı tur iki kez ödeme/iade yapmamalı.

Bu HTTP/RPC tabanlı yaklaşık senkrondur; frame seviyesinde senkron veya garantili
gapless yayın iddiası yoktur. Hardhat boşta kendi kendine blok üretmediğinden yerel
keeper ayrıca test blokları üretir.

## 7. Senaryo: profil, favoriler ve playlist

1. İki şarkıyı favoriye ekle; sadece kendi Favorites sekmende görünmeli.
2. Playlists'te liste oluştur; Library'den hedef listeyi seçip **+ Playlist** kullan.
3. Profile'da hem kendi URL kayıtların hem oluşturduğun playlistler görünmeli.
4. **Enable sharing** ile bağlantıyı başka oturumda aç. Liste görülebilmeli, düzenlenememeli.
5. **Make private** sonrası aynı bağlantı erişilemez olmalı.
6. Playlistten şarkı çıkarmak zincirdeki şarkı kaydını veya diğer kullanıcıların listesini silmemeli.
7. Playlist sırası kişiseldir; global sıra ücretli oylama sonucundan gelir.

## 8. İşlem kurtarma

- İşlem gönderildiğinde hash yerel tarayıcı depolamasına yazılır. Sayfayı yenilersen Pending kutusu geri gelir.
- **Check transaction** sadece zincirdeki makbuzu okur; tekrar ödeme göndermez.
- MetaMask speed-up ile hash değişirse yeni hash kaydedilir. Gerekirse **Recover transaction** alanına doğru hash girilebilir.
- Başka cüzdanın veya başka şarkı/oy işleminin hash'i kabul edilmemeli.
- Oy işlemi cüzdanda beklerken tur kapanırsa eski tura gönderilen işlem geri döner; JUKE oy bedeli alınmaz, olası ağ gas maliyeti kalır. Yeniden açık tura oy verilmelidir.
- Zinciri yeniden başlatmak eski test zinciri bakiyelerini ve kayıtlarını siler. Yeni deploy ve MetaMask activity/nonce temizliği gerekebilir.

## 9. Otomatik kontroller ve izole test

```powershell
cd C:\Users\meted\repos\Cmpe492-Project\backend
.\.venv\Scripts\python.exe manage.py test
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
cd ..\contracts
npm.cmd test
cd ..\frontend
npm.cmd test
npm.cmd run lint
npm.cmd run build
cd ..
git diff --check
```

Gerçek yerel zincir, ayrı veritabanı ve 30 saniyelik demo:

```powershell
# Terminal A, repo kökünde:
.\qa\web\start-isolated.ps1 -KeepAlive
# Terminal B:
node qa/web/smoke.mjs
```

API/chain/web: 18000/18545/15173. Ana 8000/8545/5173 servisleri ve veritabanı kullanılmaz.
Test script'i herkese açık [Samplelib WAV örneklerini](https://samplelib.com/sample-wav.html)
yalnızca test istemcisinin belleğinde okuyup gerçek süreleri bulur; uygulama sunucusuna
ses kaydetmez. Ardından gerçek JUKE işlemleriyle dinleme ödemesi, çoklu oy, seçim ve
otomatik cüzdan iadelerini kontrol eder. Temiz izole ortamda bir kez çalıştır.

Kapatmak için Terminal A'nın yazdırdığı `run_path` değerini kullan:

```powershell
.\qa\web\stop-isolated.ps1 -ServicesFile '<run_path>\services.json'
```

Test sonuçları ve loglar `qa/web/runtime/` altında, Git dışında tutulur. Hosted CI
ancak sen push yaptıktan sonra çalışır. Test geri bildiriminde adımı, beklenen/olan
davranışı ve varsa transaction hash'ini gönderebilirsin; özel anahtar veya auth token gerekmez.
