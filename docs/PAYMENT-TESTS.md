# JUKE ödeme ve gelir dağılımı kabul rehberi

Bu rehber, cüzdandan yapılan ödemelerin doğru alıcıya ulaştığını, iadelerin tam
olduğunu ve uygulama ücretlerinin JUKE yakmadığını kontrol etmek içindir.
Kurulum için [README](../README.md), beş hesaplı yerel ortam için
[Demo rehberi](DEMO-GUIDE.md) kullanılır.

## Ücretler ve alıcılar

| İşlem | Ödeyen cüzdan | Alıcı |
| --- | --- | --- |
| Şarkı kaydı | 10 JUKE | Platform treasury cüzdanı |
| Bireysel dinleme | 1 JUKE | Şarkının zincirde kayıtlı yükleyicisi |
| Global normal oy | Oy başına 1 JUKE | Önce escrow; seçilirse yükleyici, seçilmezse ödeyene tam iade |
| Local oda açma | Bir kez 100 JUKE | Platform treasury cüzdanı |
| Local oy | Sahibin belirlediği tam sayı JUKE; 0 ücretsiz | Önce escrow; seçilirse yükleyici, seçilmezse ödeyene tam iade |
| Golden Vote | 10 JUKE | Hemen 1 JUKE yükleyiciye, 9 JUKE platforma |

Global ve local canlı yayını dinlemek ücretsizdir. ERC-20 hassasiyeti 18 ondalık
basamak olarak kalır; uygulama ücretleri ve payları tam JUKE'dir. Native gas
JUKE'den ayrı hesaplanır. Approval yalnızca harcama iznidir, ücret değildir.

## Ön koşullar ve ölçüm

1. Güncel kontratları bir platform cüzdanı belirterek dağıt. Eski dağıtımların
   ücretleri değişmez; yeni model için yeni dağıtım gerekir. API ve web aynı
   zinciri, global/local adresleri ve deployment epoch'unu kullanmalıdır.
2. Demonun başlangıç çıktısından geçerli web/API/RPC adreslerini al. MetaMask'ta
   bu RPC'yi seç; yalnızca chain ID'nin eşleşmesi yeterli değildir.
3. İki ayrı kullanıcı/cüzdan belirle: **A ödeyen**, **B yükleyici**. **T** platform
   treasury cüzdanıdır. Yerel demoda demo1–demo5 kullanılabilir; hangi hesabın
   hangi cüzdana bağlı olduğunu başlangıç çıktısından doğrula.
4. Manuel denemelerde botları duraklat. Otomatik ikinci tur senaryosunun da
   tamamlanmasını bekle; temiz bir hedef tur seç. Golden Vote o tur için boş
   olmalı. Global turda üç şarkı çalar; oylama tur bitmeden 15 saniye önce kapanır.
5. Her senaryodan önce A/B/T bakiyeleri, global ve local escrow bakiyeleri,
   `totalSupply`, tur (local için session da) ve seçilen şarkıları kaydet.
   Senaryo boyunca faucet veya ilgisiz transfer çalıştırma.
6. İşlem hash'lerini, alıcı adreslerini ve sonuçları **Transactions And Income**,
   **Vote History**, admin paneli ve gerekirse RPC kayıtlarıyla karşılaştır.
   Bakiye farklarını diğer eşzamanlı işlemlerden ayır; yalnızca ekrandaki toplamı
   okumak yeterli değildir.

## P01 — Golden Vote dağılımı ve öncelik

1. A ile, içinde bulunulan turda çalmayan ve B'ye ait uygun bir şarkı seç.
2. Golden Vote satın al ve cüzdanda 10 JUKE'lik işlemi onayla.
3. İşlem kesinleşince A **−10**, B **+1**, T **+9 JUKE** olmalı. Global escrow ve
   `totalSupply` değişmemeli. İşlem geçmişi aynı transferleri ikinci kez ücret
   olarak saymamalı; admin platform geliri 9 artmalı.
4. Şarkı altın görünmeli ve sonraki turun ilk sırasında yer almalı. Normal oy
   sayısı Golden Vote nedeniyle artmamalı. Aynı hedef tura ikinci Golden Vote
   gönderilememeli.
5. Tur başladığında seçilen şarkının ilk çaldığını doğrula. Bu şarkıya ayrıca
   normal oy verilmişse, yalnızca o normal oyların geliri sonuçlandırmada ödenir;
   Golden Vote'un 1/9 payları yeniden dağıtılmaz.

Ek deneme: A kendi şarkısını seçerse net cüzdan değişimi **−9 JUKE**, T **+9**
olur. Bu denemeyi ayrı ve uygun bir turda yap.

## P02 — Golden Vote bekleme kuralı ve iptal

1. A'nın hedef N için Golden Vote'u kesinleştikten sonra N+1 hedefinde A ile
   tekrar dene. İşlem engellenmeli ve JUKE kesilmemeli.
2. Başka uygun bir cüzdan N+1 için kullanabilmeli; A, N+2 için yeniden uygun olur.
3. Ayrı bir uygun turda cüzdan onayını reddet. Golden alanı alınmamalı, bakiye
   değişmemeli ve başarılı ödeme geçmişi oluşmamalı. Zincire gönderilmiş hash
   varsa ikinci kez ödemek yerine mevcut işlemi kontrol et.

## P03 — Kayıt ve bireysel dinleme

1. B ile Upload aç. Herkese açık, 15–300 saniyelik bir ses URL'sini kontrol et;
   başlık ve sanatçıyı doldur. Suno kullanılıyorsa globalde çalabilecek gerçek
   ses URL'sini de sağla. Drive için [ses rehberine](DRIVE-AUDIO.md) bak.
2. Kayıt işlemini onayla. B **−10**, T **+10 JUKE** olmalı; şarkı Library ve
   Profile'da görünmeli. `SongRegistrationPaid` olayı aynı ücreti açıklamalı.
3. A bu şarkıyı bireysel dinlesin. A **−1**, B **+1 JUKE** olmalı; T ve toplam arz
   değişmemeli. Doğrulama tamamlanınca ses açılmalı.
4. B kendi şarkısını dinlesin: net JUKE değişimi sıfırdır; native gas yine vardır.
5. Kayıt/dinleme onayını reddetmeyi dene. Ödeme ve başarı kaydı oluşmamalı.

## P04 — Beş cüzdanla normal oy, ödeme ve iade

1. Aynı hedef turda çalmaya uygun dört farklı şarkı seç: S1, S2, S3, S4. Bu
   turda Golden Vote kullanılmasın. demo1–demo4 sırasıyla **10, 7, 5, 3 oy** versin;
   demo5 sonuçları izlesin. Maliyeti sırasıyla **10, 7, 5, 3 JUKE** olmalı.
2. Oylar escrow'a girerken yükleyiciye veya platforma gelir yazılmamalı.
3. Tur sonuçlanıp keeper ödeme/iade işlerini bitirince S1/S2/S3 çalmalı.
   Yükleyicilerine sırasıyla **10, 7, 5 JUKE** aktarılmalı; S4 için demo4'e
   **3 JUKE tam iade** gelmeli. Platform bu normal oylardan pay almaz.
4. Ödeyen kişi aynı zamanda bir şarkının yükleyicisiyse gelen geliri bakiye
   hesabına ayrıca kat. Delegasyon denemesinde JUKE ve iade yetki veren cüzdana,
   gas işlemi gönderen temsilciye aittir.
5. Sonuçlandırma tekrar çalıştırılınca ödeme/iade tekrarlanmamalı. Turun escrow
   yükümlülükleri kapanmalı. Tüm cüzdanlar ve escrow arasındaki transferler
   toplandığında JUKE korunmalı; `totalSupply` başlangıçla aynı kalmalı.

## P05 — Local oda ücreti ve tam sayı oy fiyatı

1. A yeni oda oluştursun. Approval gerekiyorsa önce onu, sonra oda işlemini
   onayla. Oluşturma A **−100**, T **+100 JUKE** olmalı; arz değişmemeli.
2. Odayı duraklatıp tekrar başlat: yeniden oluşturma ücreti alınmamalı.
3. Oy fiyatını **2 JUKE**, turu üç şarkı, tekrarları kapalı yap. En az 10 farklı
   şarkı ekle; dört uygun adayla 10/7/5/3 oy senaryosunu tekrarla. Kesintiler
   **20/14/10/6 JUKE**, seçilmeyen adayın iadesi **6 JUKE** olmalı.
4. Bekleyen oylar varken odayı duraklat: sonuçlanmamış oyların iadeleri ödendikleri
   fiyat üzerinden yapılmalı. Sonraki session için fiyatı **5 JUKE** yapıp
   başlat; yeni oylar yeni fiyatı kullanmalı.
5. **1.5 JUKE** fiyatını dene: form ve kontrat reddetmeli. **0 JUKE** fiyatında
   oy sayısı/limitler çalışmalı ve JUKE bakiyeleri değişmemeli; işlemin native
   gas maliyeti olabilir.

Üyelik, playlist sırası ve erişim testleri için
[birleşik özellik senaryolarını](COMBINED-FEATURE-TESTS.md) kullan.

## P06 — Eski dağıtımda yalnızca ödeme engeli

Bu kontrolü ayrı bir geliştirme ortamında, aynı API/arayüzün desteklediği önceki
ücret modeline sahip bir dağıtımla yap. Yeni demoyu eski adreslerle karıştırma.

1. Ücretsiz global yayını, bakiye okumayı ve admin panelini aç: yalnızca ücret
   modelinin eski olması bunları kapatmamalı.
2. Ücretli kayıt/dinleme/oy işlemini dene: cüzdana ödeme gönderilmeden güncel
   kontratların dağıtılması gerektiği açıklanmalı.
3. RPC kayıtlarında fiyat sabitleri her yayın yenilemesinde okunmamalı. İlk
   ödeme öncesi kontrolün sonucu aynı RPC/kontrat/epoch için tekrar kullanılmalı.
   Geçici RPC hatası sonraki denemede yeniden kontrol edilebilmeli.
4. Güncel dağıtıma geçip yapılandırmayı yenile: yeni dağıtım yeniden kontrol
   edilmeli ve uygun ödeme yapılabilmeli. Yanlış chain/RPC/epoch koruması sürer.

## Otomatik kontroller ve sonuç kaydı

Bağımlılıklar kurulduktan sonra ilgili klasörlerde:

- `contracts/`: `npm test`
- `backend/`: sanal ortamda `python manage.py test` ve
  `python manage.py makemigrations --check --dry-run`
- `frontend/`: `npm run lint`, `npm test`, `npm run build`
- Mobile akışı deneniyorsa [mobile kontrolleri](../mobile/README.md#checks).

Her manuel kontrol için commit, chain ID, kontrat/epoch, hesap rolleri, hedef
tur/session, önce/sonra bakiyeleri, işlem hash'leri ve beklenen/gerçek sonucu
kaydet. Otomatik testlerin geçmesi MetaMask onayı ve gerçek ses oynatımının
manuel kabulü yerine geçmez.
