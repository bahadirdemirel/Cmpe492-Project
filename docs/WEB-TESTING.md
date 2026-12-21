# Web kurulumu ve kabul testleri

Bu rehber güncel web uygulaması içindir. Kurulumun ana kaynağı
[README](../README.md#setup), ücret ve bakiye kontrollerinin ayrıntıları
[PAYMENT-TESTS.md](PAYMENT-TESTS.md) dosyasıdır.

## 1. Ortamı hazırlama

1. İlk kurulum bağımlılıklarını ve backend migration'larını README'ye göre tamamla.
2. Hızlı beş hesaplı ortam için depo kökünde `npm.cmd run demo` çalıştır.
   [Demo rehberi](DEMO-GUIDE.md) hesapları, şifreleri, cüzdan eşlemesini ve
   otomatik açılış senaryosunu açıklar. Başlangıç çıktısındaki adresleri kullan.
3. Ayrı kurulumda global kontratı platform treasury parametresiyle dağıt;
   API, web ve keeper'a aynı kontrat adresini/RPC'yi ver. Local oda testleri için
   local kontratı ve üyelik imzacısını da [LOCAL-JUKEBOX.md](LOCAL-JUKEBOX.md)
   uyarınca yapılandır. Önceki kontrat dağıtımları yeni ücretleri kazanmaz.
4. Manuel finans testinde botları duraklat ve sabit ikinci-tur senaryosunun
   bitmesini bekle. Başlangıç bakiyelerini, hedef turu ve işlem hash'lerini kaydet.

## 2. Güncel kurallar

| İşlem | Ücret ve dağılım |
| --- | --- |
| Şarkı kaydı | 10 JUKE → platform treasury |
| Bireysel dinleme | 1 JUKE → kayıtlı yükleyici |
| Normal global oy | 1 JUKE/oy → escrow → seçilirse yükleyici; seçilmezse tam iade |
| Golden Vote | 10 JUKE → hemen 1 yükleyici + 9 platform |
| Local oda açma | Bir kez 100 JUKE → platform |
| Local oy | Sahibin belirlediği tam sayı JUKE (0 ücretsiz); aynı ödeme/iade ilkesi |

Ücretler JUKE yakmaz. Native gas ayrıdır; canlı yayın ücretsizdir. Sunucuda
kullanıcı depozitosu tutulmaz; oyların bekleme bakiyesi kontrat escrow'undadır.

Global yayın en az altı kayıtlı şarkıyla başlar. Her tur **tam üç şarkı** çalar;
tur süresi bu şarkıların toplam süresidir. Şarkılar 15–300 saniye olmalıdır.
Mevcut tur sırasında sonraki tura oy verilir, oylama bitişten 15 saniye önce
kapanır. Önceki turun şarkıları hemen sonraki turda seçilemez. Eşit normal oyda
ilk oy alan öne geçer; boş yerler rotasyon sırasından doldurulur.
Golden Vote varsa ilk sıra ona ayrılır ve kalan iki sıra normal seçimle doldurulur.

## 3. Giriş, cüzdan ve bakiye

1. Bir kullanıcıyla kaydol/giriş yap. Çıkış ve tekrar girişte oturum davranışını dene.
2. MetaMask'ı bağla ve hesapla eşleştir. Alternatif olarak cüzdan imzasıyla
   giriş akışını dene. Yanlış hesaba geçince ödeme engellenmeli.
3. Doğru chain ID ile yanlış yerel RPC kullanımını dene: deployment uyuşmazlığı
   açıklanmalı. Doğru RPC'ye dönünce bakiye okunmalı.
4. Yerel faucet'ten JUKE talep et; aynı gün tekrar talep bekleme uyarısı vermeli.
   Gas için native test ETH gerekir. Zincir sıfırlanınca eski nonce verisini
   yalnızca test ağı için temizle.
5. Ücret modeli eski ama desteklenen bir kontratta ücretsiz yayın, bakiye ve
   admin okuması çalışmalı; ücretli işlem güncel dağıtım açıklamasıyla kapanmalı.
   Fiyat sabitleri yayın yenilemesi sırasında sürekli sorgulanmamalı.

## 4. Şarkı kaydı ve bireysel dinleme

1. Upload'da public HTTPS ses URL'sini kontrol et; süreyi, başlığı ve sanatçıyı doğrula.
2. Cüzdan onayını reddet: kayıt ücreti ve başarılı kayıt oluşmamalı. Sonra onayla:
   kullanıcı −10, platform +10 JUKE; kayıt Library ve Profile'da görünmeli.
3. Aynı kaydı başka kullanıcı bireysel dinlesin: dinleyici −1, yükleyici +1 JUKE;
   ses açılmalı ve ödeme doğrulaması başarısızsa anlaşılır hata görünmeli.
4. Kendi şarkısını dinleyen yükleyicinin net JUKE değişimi sıfır olmalı; gas ayrıdır.
5. Çok kısa/uzun, ses olmayan veya private kaynağı dene; geçersiz metadata
   ödeme öncesi reddedilmeli. Public dış ses kaynağı erişimi DRM sağlamaz.
6. [Suno import](SUNO-IMPORT.md) ve [Google Drive](DRIVE-AUDIO.md) senaryolarını
   tekrarla. Suno sayfa/preview bağlantısına ek olarak globalde oynatılabilir
   gerçek ses kaynağı gerekir; kayıt ücreti yine yalnızca 10 JUKE'dir.

## 5. Global tur, oy ve iade

1. İki tarayıcı oturumunda **Join the live broadcast** kullan. Aynı şarkının
   yaklaşık aynı anını duymalısın. Sayfa yenilenince yayının güncel konumuna dönmeli.
2. Temiz bir hedef turda dört uygun şarkıya 10/7/5/3 oy ver. Ödemeler
   10/7/5/3 JUKE olarak escrow'a gitmeli. Tahmini sıra, oy çubukları ve aktivite
   güncellenmeli; çalan şarkıya oy verilememeli.
3. Oylama kapanınca geç oy engellenmeli. Keeper sonuçlandırınca ilk üç şarkı
   çalmalı; gelirler yükleyicilere ve son şarkının 3 JUKE'si ödeyene gitmeli.
4. Normal oy eşitliğini ayrı bir turda dene; ilk oy alan kazanmalı. Oy yokken
   rotasyon kullanılmalı. Tur sonuçları ve Vote History doğru hedefi göstermeli.
5. İşlemi cüzdanda reddetme ve yayınlandıktan sonra sayfayı yenileme durumlarını
   dene. Kaydedilmiş işlem hash'ini kontrol etmek ikinci kez ödeme göndermemeli.

Golden Vote testi: başka bir uygun şarkı için 10 JUKE öde; 1 yükleyiciye, 9
platforma hemen gitmeli. Altın şarkı sonraki turda ilk çalmalı ve normal oy sayısı
artmamalı. Aynı hedefte tek Golden Vote vardır; aynı cüzdan bir hedef tur atlayarak
tekrar kullanabilir. Ayrıntılı bakiye ve negatif testler: [P01/P02](PAYMENT-TESTS.md).

## 6. Yayın kesintisine dayanıklılık

Bunu ayrı bir test ortamında yap. Zinciri, API'yi ve web'i açık tutup yalnızca
keeper'ı duraklat; zincir zamanının ilerlediğini doğrula. Birden fazla tur geçsin.

- Oynatıcı aynı rotasyonla devam etmeli; hemen ardışık tekrar oluşmamalı.
- Sonuçlandırma gerideyken yeni oy kapalı kalmalı.
- Aynı yapılandırmayla keeper'ı yeniden başlat. Kaydedilen turlar, izlenen yayın
  çizelgesiyle eşleşmeli; bekleyen ödeme ve iadeler tamamlanmalı.
- Yakalama ve tekrar sonuçlandırma ödeme/iade çoğaltmamalı. Zinciri yeniden
  başlatmak bu senaryoyu test etmez; o işlem tüm demo durumunu siler.

## 7. Kişisel özellikler ve local odalar

- Library'de favori ekle/çıkar; iki favoriden oy taslağı oluştur. 2+3 oyun
  önizlemesi 5 oy / 5 JUKE olmalı. Eski hedef turdaki taslak açık inceleme olmadan
  yeni tura gönderilmemeli.
- Playlist oluştur, sırayı değiştir, yenile ve paylaş. Paylaşılan sıra korunmalı;
  ziyaretçi sahibinin listesini değiştirememeli.
- Profile/Your Musics yalnızca bağlı cüzdanın yüklemelerini göstermeli.
- Delegasyonda limit/son kullanma seç; JUKE sahibinden, gas temsilciden çıkmalı.
  Yetkiyi yenilemek aynı turda harcanan limiti sıfırlamamalı; iade sahibine gitmeli.
- Local oda oluşturma, davet, ücretsiz dinleme, fiyat/kurallar, üyeler,
  pause/restart ve kapatma için [birleşik beş hesaplı testi](COMBINED-FEATURE-TESTS.md)
  ve [local kurallarını](LOCAL-JUKEBOX.md) uygula.

## 8. İşlem geçmişi ve admin

1. **Transactions And Income** içinde kayıt, dinleme, oy, iade, Golden payları
   ve local oda ücretini karşılaştır. Approval ödeme sayılmamalı; aynı işlemdeki
   açıklama olayları ve transferler toplamları ikiye katlamamalı.
2. **Vote History** yalnızca hesabın ilgili oylarını; delegasyon ve local
   session/round ayrımlarını göstermeli. Yüklenen kayıtlarla sınırlı toplamları
   ömür boyu bakiye olarak yorumlama.
3. Yerel demoda admin/admin ile paneli aç. Platform Income kayıt/Golden/oda
   gelirlerini göstermeli. Local hareketler kendi türleri ve oda adıyla görünmeli;
   global tur oy/escrow istatistiklerine eklenmemeli.
4. Normal hesap admin verisine erişememeli. Admin cüzdan bağlamamalı ve
   dinleyici/local sayfalara geçememeli. Bot anahtarı otomatik kullanıcıları
   duraklatıp devam ettirebilmeli.

## 9. Doğrulama kaydı

README'deki backend, kontrat ve frontend kontrollerini çalıştır. Her manuel
senaryo için commit, ortam/deployment, hesaplar, tur/session, hash'ler ve beklenen
ile gerçek sonucu kaydet. Otomatik test sonucu ile manuel MetaMask/ses kabulünü
ayrı kaydet; çalıştırılmamış senaryoyu geçti olarak işaretleme.
