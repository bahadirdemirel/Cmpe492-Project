# Tam sayı JUKE ücretleri: manuel kabul testi

Bu rehber `feature/juke-revenue-distribution` branch'indeki yeni ödeme modelini test eder. Eski kılavuzlardaki ondalık ücretlerin yerine aşağıdaki tutarlar geçerlidir. MetaMask satın alımları kullanıcı tarafından tamamlanana kadar bu senaryolar manuel olarak geçmiş sayılmaz.

## Ücretler ve alıcılar

| İşlem | JUKE | Alıcı |
| --- | ---: | --- |
| URL/Suno şarkı kaydı | 10 | Platform cüzdanı |
| Bireysel dinleme | 1 | Şarkının kayıtlı yükleyicisi |
| Global normal oy | Her oy 1 | Seçilen şarkının yükleyicisi; seçilmeyen için tam iade |
| Local normal oy | Oda sahibinin seçtiği tam sayı | Aynı yükleyici/iade kuralı |
| Local oda oluşturma | 100 | Platform cüzdanı |
| Golden Vote | 10 | Hemen 1 yükleyiciye, 9 platforma |

Local fiyat 0 ise oylama ücretsizdir. Local ücretler formda ve sözleşmede tam sayı olarak doğrulanır. Ücretler, Golden payları ve iadeler JUKE yakmaz; gas ayrı olarak native ETH ile ödenir. ERC-20'nin teknik hassasiyeti 18 ondalık kalır; uygulamanın ücret/pay hesapları tam JUKE kullanır.

## Bu çalışma için hazır ortam

- Web: `http://localhost:15184`
- API: `http://localhost:18013/api`
- MetaMask RPC: **`http://127.0.0.1:18556`**, chain ID **31337**, gas birimi ETH.
- Global/JUKE sözleşmesi: `0x5FbDB2315678afecb367f032d93F642f64180aa3`.
- Local sözleşmesi: `0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512`.
- Platform: Hardhat test hesabı 17, `0xbda5747bfd65f08deb54cb465eb87d40e51b197e`.
- Üyeler: `demo1`–`demo5`, ortak şifre **`demo.user!1`**. Admin: **`admin` / `admin`**.
- On hazır şarkı, beş fonlanmış cüzdan, duraklatılmış botlar ve çalışan keeper.

| Üye | MetaMask adresi | Yüklediği hazır şarkılar |
| --- | --- | --- |
| demo1 | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` | JukeBoxDemo1 ve 6 |
| demo2 | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` | JukeBoxDemo2 ve 7 |
| demo3 | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` | JukeBoxDemo3 ve 8 |
| demo4 | `0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65` | JukeBoxDemo4 ve 9 |
| demo5 | `0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc` | JukeBoxDemo5 ve 10 |

Her üye 1000 JUKE alıp iki kayıt için 20 JUKE öder. Açılışın ikinci turu için beş örnek oy vardır; bunların settlement'ı tamamlandığında bakiyeler sırasıyla 979, 981, 980, 981, 979 olur. Platformda kayıt ücretlerinden 100 JUKE vardır. Toplam arz 5000'dir. Sonraki manuel işlemlerle bakiyeler değişeceği için her testte işlemden hemen önceki tutarı kaydet.

Bu adresleri Chrome/Edge ve MetaMask ile kullan. Sohbet içindeki tarayıcıda MetaMask uzantısı yoktur. Aynı Chrome profilinin normal sekmeleri bağımsız oturum/cüzdan değildir: seri testte uygulama girişini ve MetaMask seçimini birlikte değiştir; paralel testte ayrı profiller kullan. Admin'i ayrı profilde izlemek uygundur.

Zincir yeniden kurulduğu için eski yerel nonce hatası görülebilir. `nonce too high` durumunda yalnızca bu test ağı/test hesabı seçiliyken MetaMask Settings > Developer tools > Delete activity and nonce data kullanılabilir; eski uzantılarda Advanced altında Clear activity and nonce data olarak geçer. Yeni anahtar/seed oluşturmak gerekmez.

## P01 — Golden Vote: 10 = 1 + 9

1. demo1 ile gir ve kendi cüzdanını bağla. Bakiye sayı olarak görünmeli. Yeni bir oy penceresinin başında başla; son 15 saniyede oylama kapanır.
2. Yükleyicisi başka biri olan uygun bir şarkı seç. Örneğin JukeBoxDemo2 uygun olduğunda yükleyicisi demo2'dir. O anki üçlüdeyse başka uygun bir şarkı seç. Seçilen şarkıya G, hedef tura N diyelim.
3. **★ Golden Vote** seç ve MetaMask'ta onayla. demo1'in JUKE'si 10 azalmalı. G yükleyicisine hemen 1, platforma hemen 9 gitmeli. Normal oy sayısı artmamalı.
4. Aynı hedef turun Golden düğmeleri **Golden Vote Used** olmalı. Next Round'da G ilk sırada görünmeli.
5. Hesap menüsü > **Vote History**: tek Golden kaydı, 10 JUKE harcama ve 1/9 açıklaması. **Transactions And Income**: iki gerçek hareketin toplamı 10; bunlar iki ayrı Golden satın alımı sayılmamalı.
6. Admin'de **Platform Income** önceki tutardan 9 fazla olmalı. İlk Golden ise ve başka platform ücreti ödenmediyse 100 → 109. **JUKE In Circulation** yeni faucet claim'i yapılmadıysa 5000 kalmalı.
7. N turu başlayınca G ilk çalmalı. Yayına geç katılan kişi mevcut saniyeye bağlanır.

## P02 — Tek Golden ve bir tur bekleme

1. P01'in hedef penceresi bitmeden demo2'ye ve onun cüzdanına geç. İkinci Golden kapalı olmalı; ikinci ödeme isteği çıkmamalı. Tur değiştiyse yeni turdaki boş Golden alanı farklı bir durumdur.
2. demo1, N turu çalarken N+1 için Golden alamamalı. Açıklama N+2'den itibaren kullanılabileceğini söylemeli.
3. N+1 çalarken N+2 oylaması açıldığında demo1 için uygun şarkıda Golden tekrar kullanılabilir olmalı. Şarkı uygunluğu, son 15 saniye ve turun Golden alanının boş olması ayrıca kontrol edilir.
4. Kendi şarkısına Golden verilirse cüzdandan brüt 10 çıkar, 1 kendisine gelir: net maliyet 9; platform +9. Diğer cüzdanın şarkısıyla P01 testi tam 10 çıkışı daha açık gösterir.

## P03 — Kayıt ve bireysel dinleme

1. demo3 ile Upload bölümünde örneğin `http://localhost:18013/api/demo-songs/JukeBoxDemo2.wav` kullan. Audio URL kontrolünü tamamla, farklı bir başlıkla kaydet. Yerel demo HTTP ses bağlantılarını kabul eder.
2. Kayıt sonrası demo3 -10, platform +10; arz değişmez. Your Musics'te yeni kayıt demo3'e ait görünür. Suno modu da aynı 10 JUKE kayıt ücretini kullanır.
3. demo4 yeni kaydı bireysel dinlesin: demo4 -1, demo3 +1; platforma dinleme payı gitmez, arz değişmez. Ses ödeme onayından sonra başlar.
4. Kendi kaydını dinlemek net JUKE değişimi oluşturmaz; gas harcanır.

## P04 — Normal oy, Golden önceliği ve iade

Golden'ı boş olan, demo1'in bekleme süresinin bittiği yeni bir pencerede dört farklı uygun şarkı G/A/B/C seç. Başka oy bulunmasın. Tüm işlemler aynı hedef turda bitmeli; turlar kısa olduğundan profilleri önceden hazırlayın.

| Üye | İşlem | JUKE |
| --- | --- | ---: |
| demo1 | G'ye Golden | 10 |
| demo2 | A'ya 10 normal oy | 10 |
| demo3 | B'ye 7 normal oy | 7 |
| demo4 | C'ye 3 normal oy | 3 |
| demo5 | G'ye 2 normal oy | 2 |

Beklenen liste **G → A → B**. demo4'ün 3 JUKE'si iade olur. G yükleyicisi Golden anında 1, normal settlement'ta ayrıca 2 alır; A yükleyicisi 10, B yükleyicisi 7 alır. Platform yalnızca Golden'dan 9 alır. Golden normal oy toplamına eklenmez. Tekrar settlement ikinci ödeme/iade oluşturmamalı; arz değişmez.

## P05 — Local ücret ve tam sayı fiyat

1. demo1, Local Jukebox'ta oda oluştursun. Ücret **100 JUKE** görünmeli. Gerekirse önce tam 100 JUKE allowance onayı, sonra gerçek create işlemi gelir. Approval para transferi değildir.
2. Gerçek create sonrası demo1 -100, platform +100. Yenileme/creation recovery ikinci kez ücret almamalı. Odayı başlatma veya yeniden başlatma da açılış ücretini tekrar almaz.
3. Kural fiyatını **2 JUKE**, üç şarkı/tur ve cap 100 yap. En az altı farklı şarkı seç; dört adayla karşılaştırma için on şarkıyı ekle.
4. demo2 davetle katılıp cüzdan üyeliğini etkinleştirsin. Katılım JUKE ücreti yoktur; gas ayrıdır.
5. demo2 uygun bir şarkıya 3 oy versin: toplam 6 JUKE. Şarkı seçilirse yükleyiciye 6; seçilmezse demo2'ye 6 iade.
6. Yeni bekleyen oylar varken oda sahibi pause yapıp fiyatı 5 olarak değiştirsin. Eski session'ın iptal edilen oyları **eski fiyatından** iade edilmeli; yeni fiyatla yeniden hesaplanmamalı.
7. Fiyat **1.5** girildiğinde kayıt/ödeme isteğinden önce form hata vermeli. Doğrudan sözleşme de kesirli fiyatı reddeder. Fiyat **0** ücretsiz oyu korur.

## Doğrulama durumu

21 Aralık 2026'da backend **94**, frontend **61**, sözleşme **65** test geçti: web/backend/sözleşme toplamı **220**. Mobil prototipin mevcut istemci testleri de **19/19** geçti; bu yeni mobil arayüz kabulü değildir. Backend makbuz testleri daha güçlü kimlik eşlemeleriyle ayrıca tekrar geçti. Frontend lint/build ve migration kontrolü başarılıdır; mevcut büyük bundle uyarısı sürer.

Windows Hardhat yerel modülü bu bilgisayarın Application Control politikası tarafından engellendiği için sözleşme testleri ve demo zinciri mevcut Ubuntu ortamında aynı kilit dosyasıyla çalıştırıldı. Windows güvenlik ayarı değiştirilmedi. Demo API/web/keeper Windows'ta çalışır. Bu çalışma için başlatma/durdurma bilgisi Git dışındaki `demo/.runtime/services.json` ve `qa/web/runtime/revenue-linux/` altında tutulur.

Canlı başlangıç kontrolü: beş üye/admin girişi, library/local config/admin API, ses range yanıtı, gerçek eventlerden on adet kayıt ücreti, platform bakiyesi 100, arz 5000, sıfır yakım transferi ve bütün bakiye/escrow toplamlarının arza eşitliği doğrulandı. Arayüzde 1 JUKE dinleme/oy, 10 JUKE kayıt, 100 JUKE oda ve Platform Income 100 görüldü. Golden Vote kullanıcı kabulü için satın alınmadı.

Her manuel testte hesap, şarkı, hedef tur/session, işlem hash'i, önce/sonra tutar ve gözlenen sonucu kaydet. Ücret, iade ve gas tutarlarını ayrı değerlendir. Yukarıdaki testler beklentidir; manuel MetaMask onayları ve ses sonuçları kullanıcı tarafından doğrulanacaktır.
