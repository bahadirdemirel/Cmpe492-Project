# Beş hesaplı yerel demo rehberi

Bu rehber kök klasördeki güncel `npm run demo` akışını kullanır. Global yayın
sabit dakikalık dilimler yerine **üç tam şarkılık turlardan** oluşur. Ücretlerin
ayrıntılı kabul testleri [PAYMENT-TESTS.md](PAYMENT-TESTS.md) dosyasındadır.

## Başlatma

1. [README kurulumunu](../README.md#setup) tamamla; kontrat, API ve web bağımlılıkları kurulu olmalı.
2. Depo kökünde `npm.cmd run demo` çalıştır (PowerShell dışındaki ortamlarda `npm run demo`).
3. Başlangıç çıktısından web/API/RPC adreslerini ve yeni kontrat adreslerini al.
   Varsayılanlar web `http://localhost:5173`, API `http://localhost:8000/api`,
   RPC `http://127.0.0.1:8545`, chain ID `31337`'dir. `DEMO_WEB_URL`,
   `DEMO_API_URL`, `DEMO_RPC_URL` ayarlanmışsa çıktıda gösterilen değerleri kullan.

Başlatıcı yeni bir yerel zincir açar, güncel global/local kontratları dağıtır,
`backend/demo.sqlite3` demo veritabanını sıfırlar, 10 örnek şarkıyı kaydeder ve
API, web, keeper ile demo botlarını başlatır. Normal `backend/db.sqlite3`
değiştirilmez. Üretilen WAV dosyaları yerel API'den sunulur; örnek sesler için
harici barındırma servisi gerekmez.

## Hesaplar ve MetaMask

| Uygulama hesabı | Şifre | Hardhat hesap indeksi | Yüklediği şarkılar |
| --- | --- | --- | --- |
| demo1 | demo.user!1 | 1 | JukeBoxDemo1, JukeBoxDemo6 |
| demo2 | demo.user!1 | 2 | JukeBoxDemo2, JukeBoxDemo7 |
| demo3 | demo.user!1 | 3 | JukeBoxDemo3, JukeBoxDemo8 |
| demo4 | demo.user!1 | 4 | JukeBoxDemo4, JukeBoxDemo9 |
| demo5 | demo.user!1 | 5 | JukeBoxDemo5, JukeBoxDemo10 |
| admin | admin | Cüzdan bağlamaz | Admin paneli |

1. MetaMask'a başlangıç çıktısındaki RPC ve chain ID ile yerel demo ağını ekle.
2. Gerekli test cüzdanını Hardhat'ın başlangıç çıktısındaki private key ile içe
   aktar. Hesap indeksi ile adresi karşılaştır; uygulama hesabının şifresi,
   cüzdan adresi veya recovery phrase private key yerine kullanılamaz. Hesap
   zaten ekliyse yeniden import yerine mevcut hesabı seç.
3. Uygulamada demoN ile giriş yap, MetaMask'ta aynı hesabı seç ve bağlan.
   Wallet JUKE alanı sayı göstermeli. Yanlış RPC uyarısında yalnızca ağ adını
   değil, seçili ağın RPC adresini düzelt.
4. Tek Chrome profilindeki sekmeler MetaMask'ın seçili hesabını paylaşır.
   Sırayla beş hesapla işlem yapmak yeterlidir. Aynı anda farklı aktif cüzdanlar
   göstermek için beş ayrı tarayıcı profili ve her profilde ilgili demo oturumu kullan.
5. Yeniden başlatılan yerel zincirde eski nonce hatası olursa yalnızca bu test
   ağı için MetaMask **Clear activity tab data** seçeneğini kullan.

Her demo cüzdanı başlangıçta 1000 JUKE alır ve iki şarkı kaydına toplam 20 JUKE
öder. Oylamadan önce net başlangıcı **980 JUKE**'dir. Platform treasury'si Hardhat
hesap 17, üyelik imzacısı 18, keeper 19'dur. On şarkının kayıt geliri platforma
**100 JUKE** getirir; başlangıç toplam arzı **5000 JUKE**'dir. Ek faucet talepleri
arzı artırır; ücretler ve gelir dağıtımı artırmaz veya yakmaz.

Bunlar herkese açık Hardhat test hesapları ve yalnızca yerel demo şifreleridir.
Bu cüzdanlarda gerçek varlık tutma. Native test ETH gas içindir; JUKE bakiyesinden
ayrıdır. Admin hesabı dinleyici sayfalarını kullanmaz ve cüzdan bağlamaz.

## Otomatik açılış senaryosu

| Şarkı | Süre | Yükleyici |
| --- | --- | --- |
| Demo1 / Demo6 | 40 / 25 saniye | demo1 |
| Demo2 / Demo7 | 45 / 55 saniye | demo2 |
| Demo3 / Demo8 | 35 / 20 saniye | demo3 |
| Demo4 / Demo9 | 30 / 60 saniye | demo4 |
| Demo5 / Demo10 | 50 / 40 saniye | demo5 |

- Tur 1, **Demo1 → Demo2 → Demo3** çalar; toplam 120 saniyedir.
- Bu tur sırasında birer oy gelir: demo1 → Demo7, demo3 → Demo9,
  demo5 → Demo7, demo2 → Demo8, demo4 → Demo10. Her oy **1 JUKE**'dir.
- Tur 2, **Demo7 → Demo9 → Demo8** çalar. Demo7 iki oyla öndedir;
  eşit oylarda önce oy alan şarkı kazanır. Demo10 dördüncü kalır ve demo4'e
  **1 JUKE** iade edilir. Seçilenlerin yükleyicilerine **2 / 1 / 1 JUKE** gider.
- Yalnızca bu işlemler varsa, sonuçlandırma tamamlanınca demo1–demo5 bakiyeleri
  sırasıyla **979 / 981 / 980 / 981 / 979 JUKE** olur. Platform 100, arz 5000
  kalır. Başka tur ödemeleri veya faucet varsa bu sabit bakiyeleri kullanma.
- Üçüncü turdan itibaren botlar oy verebilir, dinleyebilir ve Golden Vote alabilir.

Keeper tur geçişlerini ve ödeme/iade gruplarını otomatik tamamlar. Sonuçlandırma
bekliyorsa admin panelindeki sistem durumuna ve keeper çıktısına bak.

## Manuel test için kontrolü alma

1. Admin panelindeki **Demo Users** anahtarını kapat veya başka terminalde
   `npm.cmd run demo:bots:pause` çalıştır. Durum için `demo:bots:status`, yeniden
   başlatmak için `demo:bots:resume` kullan.
2. Duraklatma ilk turdaki sabit ikinci-tur senaryosunu iptal etmez. Onun bitmesini
   bekle; manuel oy ve Golden Vote testini üçüncü veya daha sonraki temiz turda yap.
   Daha önce gönderilmiş bot işlemleri de kesinleşebilir.
3. Test edeceğin hedef turu, başlangıç bakiyelerini ve uygun şarkıları kaydet.
   Çalan üç şarkı sonraki turda tekrar seçilemez; oylama bitişten 15 saniye önce kapanır.
4. [Ödeme senaryolarını](PAYMENT-TESTS.md) kullan: kayıt 10, dinleme 1,
   normal oy 1, local oda 100, Golden Vote 10 JUKE (1 yükleyici + 9 platform).
5. [Birleşik özellik testleriyle](COMBINED-FEATURE-TESTS.md) favori taslağı,
   playlist sırası, local üyeler, işlem geçmişi ve admin ayrımını dene.

Başlatıcı favori listeleri, kişisel playlistler veya önceden açılmış local oda
hazırlamaz; ilgili senaryoda bunları kullanıcı arayüzünden oluştur.

## Kapatma ve yeniden başlatma

Demoyu başlattığın terminalde Ctrl+C kullan. Tekrar `npm run demo` çalıştırmak
zinciri ve demo verilerini yeniler; eski oda kodları, kontrat adresleri ve işlem
hash'leri yeni dağıtımda geçerli değildir. Yeni adresleri kullan ve gerektiğinde
MetaMask'ın yerel ağ etkinlik verilerini temizle. Genel web kontrolleri için
[WEB-TESTING.md](WEB-TESTING.md), local kurallar için [LOCAL-JUKEBOX.md](LOCAL-JUKEBOX.md).
