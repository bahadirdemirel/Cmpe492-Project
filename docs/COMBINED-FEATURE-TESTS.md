# Birlikte test: oy taslağı, playlist sırası, local üyeler ve işlemler

Bu rehber güncel web arayüzünü beş hesapla birlikte test eder. Ücret dağılımı ve
bakiye hesabı için [PAYMENT-TESTS.md](PAYMENT-TESTS.md), ayrıntılı local kurallar
için [LOCAL-JUKEBOX.md](LOCAL-JUKEBOX.md) kullanılır.

## Hazırlık

- [Demo rehberine](DEMO-GUIDE.md) göre güncel demoyu başlat. Hesaplar demo1–demo5,
  ortak şifre `demo.user!1`; adres ve RPC için başlangıç çıktısını kullan.
- Otomatik botları duraklat, sabit ikinci-tur senaryosunun bitmesini bekle.
  Manuel test için temiz bir hedef tur seç ve başlangıç bakiyelerini kaydet.
- demo1 ile **Acceptance playlist** oluştur ve 10 demo şarkısını ekle. Başlangıçta
  kişisel playlist, favori veya local oda hazır varsayılmaz. demo2 ile Library'de
  en az dört şarkıyı favorilere ekle; uygun olmayan şarkıyı tur değişince değiştirebilirsin.
- Uygulama kullanıcısı ve seçili MetaMask hesabı eşleşmeli. Tek Chrome profili
  aktif cüzdanı sekmeler arasında paylaşır; sırayla hesap değiştir veya gerçekten
  eşzamanlı göstermek için ayrı tarayıcı profilleri kullan.
- Tüm dinleyici ekranları ortak üst menüyü kullanır. **Local jukebox** sekmesi,
  **+ Create local jukebox**, **Votes per click** ve ortak alt oynatıcıdaki
  **Join the live broadcast** ilgili işlemlerin giriş noktalarıdır.

## 1. Favorilerden toplu oy

1. demo2 ile giriş yap, eşleşen cüzdanı bağla. **Library → Favorites → Favorite
   vote draft** aç. Çalan turda bulunmayan iki uygun favoriye 2 ve 3 oy yaz.
   Önizleme **5 votes / 5 JUKE** olmalı.
2. Sayfayı yenile: taslak ve hedef tur korunmalı. Tur değiştiyse **Review for
   current round** ile açıkça incelemeden yeni tura ödeme gönderilmemeli.
3. **Buy all draft votes** işlemini onayla: tek işlemde iki şarkıya toplam 5 oy,
   toplam **5 JUKE** kesinti olmalı. Başarılı taslak temizlenmeli; gas ayrıdır.
4. **Transactions And Income** içinde aynı hash'in oy satırları toplam 5 JUKE
   olmalı; toplu işlem açıklaması ikinci kez ödeme sayılmamalı.
5. Çalan şarkı, 0 veya 1001 oy dene: gönderim engellenmeli. Cüzdanda reddetme
   JUKE kesmemeli ve taslağı silmemeli. Yayınlanmış hash için ikinci ödeme yerine
   **Check transaction** kullan.

Delegasyon için ayrı temiz bir tur kullan: demo2, demo3'e tur başına 5 oy yetkisi
versin. demo3 temsil edilen cüzdan olarak demo2'yi seçsin. 3+3 toplamı engellenmeli,
3+2 kabul edilmeli; JUKE demo2'den, gas demo3'ten çıkar. Yetki yenileme harcanmış
limiti sıfırlamamalı; seçilmeyen oyların iadesi demo2'ye gider.

## 2. Playlist sırası ve local odaya aktarım

1. demo1 ile **Playlists → Acceptance playlist → View tracks** aç. İlk şarkının
   yukarı, son şarkının aşağı düğmesi kapalı olmalı. Bir şarkıyı iki sıra taşı;
   yenileyince sıra korunmalı.
2. **Share** ile başka oturumdan görüntüle: sıra aynı olmalı, ziyaretçi düzenleyememeli.
3. demo1 **+ Create local jukebox** ile **Acceptance Room** oluştursun. Kendi
   playlistini seç; 10 şarkı kaydettiğin sırayla gelmeli. Üç şarkı/tur, 1 JUKE/oy,
   limit 100, tekrarlar kapalı olsun. Approval gerekiyorsa önce izin, sonra
   oluşturma işlemini onayla: demo1 −100, platform +100 JUKE olmalı.
4. Davet kodunu/linkini kaydet ve odayı başlat. Oy olmayan turda varsayılan
   rotasyon sahibin sırasını izlemeli. Düzenleme için önce **Pause room** kullan.
   Duraklatma ve yeniden başlatma ikinci oluşturma ücreti almamalı.

## 3. Beş kişilik local oylama ve iadeler

1. demo2–demo5 kod/link ile katılsın, **Enable voting for my wallet** işlemini
   onaylasın. Üyelik izni JUKE kesmez. demo1 **Room members → Refresh members**
   ile kendisi dahil beş kişiyi görmeli.
2. Aynı hedef session/round için önceki turda çalmayan dört uygun şarkı seç:
   A, B, C, D. Tüm ödemeleri oylama kapanmadan tamamla.
3. demo2 A'ya 10, demo3 B'ye 7, demo4 C'ye 5, demo5 D'ye 3 oy versin.
   Kesintiler **10 / 7 / 5 / 3 JUKE** olmalı. Approval gerekiyorsa izin işlemi
   ücret olarak sayılmamalı; asıl oy ayrıca onaylanır.
4. **Room results** içinde kaydettiğin session/round'u oku: A/B/C seçilmeli.
   Sonuçlandırma tamamlanınca onların yükleyicilerine **10 / 7 / 5 JUKE**,
   D için demo5'e **3 JUKE tam iade** gelmeli. Oda sahibi başka yükleyicilerin
   gelirini almaz; normal oylar platforma pay vermez.
5. demo5'in **Transactions And Income → Refunds** filtresini ve **Vote History**
   sonucunu kontrol et. Tekrar okuma veya sonuçlandırma iadeyi çoğaltmamalı.

## 4. Üye çıkarma, yeniden izin ve ayrılma

1. Yeni bir hedef turda demo2 oy versin; sonuçlanmadan demo1 **Room members**
   içinden demo2'yi çıkarsın. Onay oda sahibinin cüzdanından gelmeli.
2. demo2 sonraki yenilemede oda erişimini ve sesi kaybetmeli; eski davetle tekrar
   girememeli. Önceden verilmiş oy ve iade hakkı silinmemeli.
3. demo1 **Allow rejoin** yapsın. demo2 güncel davetle katılıp oy yetkisini
   yeniden açsın. Aynı turdaki eski oylar toplam limite dahil kalmalı.
4. demo2 **Leave room** ile ayrılsın. Zincir oy yetkisi açıksa ayrılma işlemini
   onaylasın. Oda kendi listesinden kalkmalı; güncel davetle tekrar katılabilmeli.
5. Bekleyen oylar varken demo1 **Pause room** yapsın: sonuçlanmamış oylar ayrılan
   veya çıkarılan üyelere de eski fiyat üzerinden iade edilmeli. Önceden kesinleşen
   turun seçilmiş oyları yükleyiciye ödenir. Fiyat değişimini ayrı session'da dene.

## 5. İşlem ve gelir geçmişi

1. **Transactions And Income** ve local işlem bağlantısını aç. Geçmiş okuma
   cüzdan imzası istememeli; hesaba bağlı cüzdanın hareketleri görünmeli.
2. Kayıt 10, bireysel dinleme 1, local oluşturma 100 JUKE ile oy/gelir/iade
   satırlarını filtrele. Hash/blok doğru olmalı, approval ödeme tutarı sıfır olmalı.
3. **Load older activity** ve **Refresh activity** ile kayıtlar çiftlenmemeli.
   Toplamlar yüklenen/filtrelenen kayıtlar içindir; gas aynı hash için bir kez sayılır.
4. Başka kişinin şarkısını bireysel dinle: dinleyici −1, kayıtlı yükleyici +1 JUKE.
   Kendi şarkısında net JUKE değişimi sıfır, native gas maliyeti vardır.
5. Golden Vote için ayrı temiz turda [ödeme rehberindeki P01/P02'yi](PAYMENT-TESTS.md)
   uygula: 10 JUKE'nin 1/9 payı ve normal oy geçmişinden ayrımı görünmeli.

## 6. Admin paneli ve local erişim ayrımı

1. Yerel demoda admin/admin ile giriş yap. Kullanıcı/playlist sayıları, global
   yayın, oylar, iadeler ve tur ayrıntıları görünmeli. **Platform Income** kayıt,
   Golden ve oda ücretlerini içermeli; arz bu ücretlerle düşmemeli.
2. Local ödemeler **Room fee / Room vote / Room payout / Room refund** türleri
   ve oda adıyla görünmeli. Local tur oy/escrow toplamları global istatistiklere
   dahil olmamalı; sıradan JUKE transferleri kendi transfer türünü korumalı.
3. Admin `/local`, bir local oda veya `/transactions` açınca admin paneline
   dönmeli ve cüzdan bağlayamamalı. Normal kullanıcı `/admin-panel` verisine erişememeli.
4. Global, local ve işlemler arasında ortak menü/cüzdan görünümü korunmalı.
5. **Demo Users** kapat/aç botları duraklatıp devam ettirmeli. Önceden zincire
   gönderilen işlemlerin tamamlanabileceğini hesaba kat.

## Sonuç kaydı

[README kontrollerini](../README.md#checks) çalıştır. Manuel sonuçlara commit,
chain/kontrat/epoch, hesaplar, session/round, bakiyeler ve hash'leri ekle.
Yeni ücret modeli güncel global/local kontratların birlikte dağıtılmasını
gerektirir; demo bunu otomatik yapar. İşlem geçmişi zincir olaylarını okur,
sunucuda ayrı bir kullanıcı finans defteri oluşturmaz.
