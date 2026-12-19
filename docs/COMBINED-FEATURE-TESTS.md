# Birlikte test: oy taslağı, playlist sırası, local üyeler ve işlemler

Bu kılavuz `feature/local-jukebox` dalı içindir. Çalışan yerel demonun güncel davet linki ve hesap adresleri `demo/.runtime/OPEN-LOCAL-DEMO.md` dosyasındadır. Bu dosya her demo yenilemesinde değişir.

## Hazırlık

- Özellik demosu: http://localhost:15184/dashboard
- RPC: http://127.0.0.1:18556 — chain ID `31337`.
- Hesaplar: `demo1`, `demo2`, `demo3`, `demo4`, `demo5`. Hepsinin şifresi: `demo.user!1`.
- Her hesapta 10 favori ve 6 şarkılı `Demo test playlist` hazırdır. `Mete Local Demo` odasının sahibi demo1'dir. Diğer hesapları davetle katabilirsin.
- Tüm ekranlarda aynı üst menü ve sağ üst kullanıcı/cüzdan menüsü bulunur. **Local jukebox** ortak menüdeki bir sekmedir. Yeni oda formunu **+ Create local jukebox** ile aç. Local oylama miktarı **Votes per click** alanındadır; canlı ses alt oynatıcıdaki **Join the live broadcast** düğmesiyle açılır.
- Uygulamada giriş yaptığın kullanıcıyla MetaMask'ta seçtiğin cüzdan eşleşmeli. Tek Chrome profili tüm sekmelerde MetaMask'ın aktif hesabını paylaşır. Sırayla kullanıcı/cüzdan değiştirmek yeterli; gerçekten aynı anda beş ayrı aktif hesap için ayrı Chrome profilleri kullan.
- Zincir yenilendiyse MetaMask'ta bu demo ağına ait eski etkinlik/nonce verilerini temizle. JUKE bakiyesi sayı olmalı; `—` veya RPC hatası varsa ödeme denemesinden önce ağı düzelt.

## 1. Favorilerden toplu oy

1. demo2 ile giriş yap, eşleşen cüzdanı bağla. **Library → Favorites → Favorite vote draft** bölümünü aç.
2. İçinde bulunulan turda çalmayan iki uygun favoriyi seç. Birine 2, diğerine 3 oy yaz. Önizlemede **5 votes / 0.005 JUKE** görünmeli.
3. Sayfayı yenile. Taslak ve hedef tur korunmalı. Tur değiştiyse kendiliğinden yeni tura ödeme yapmamalı; **Review for current round** ile yeni turu açıkça seç.
4. **Buy all draft votes** ile cüzdan işlemini onayla. Tek oy işlemiyle iki şarkı da kaydedilmeli; bakiye toplam 0.005 JUKE azalmalı. Native gas ayrıdır. Başarılı taslak temizlenmeli.
5. Sağ üstte kullanıcı menüsünden **Transactions** aç. Aynı işlem hash'i altında iki şarkının oy ödemesini gör. Toplam kesinti 0.005 olmalı; toplu işlem özeti ikinci kez ödeme olarak sayılmamalı.
6. Yeni taslakta halen çalan bir şarkı, 0 oy veya 1001 oy dene. Açıklayıcı uyarıyla gönderim kapanmalı. Cüzdanda reddedilen bir işlem JUKE kesmemeli ve taslak kaybolmamalı. Yayına gönderilmiş bir işlemi yeniden ödemek yerine **Check transaction** kullan.

İsteğe bağlı delegasyon testi: demo2, profilinden demo3'e tur başına 5 oy yetkisi versin. demo3 temsil edilen cüzdan olarak demo2'yi seçsin. 3+3 oy toplam limiti aşmalı; 3+2 kabul edilmeli. JUKE demo2'den, gas demo3'ten çıkar. Yeniden yetki vermek aynı turun harcanmış limitini sıfırlamamalı.

## 2. Playlist sırası ve local odaya aktarım

1. **Playlists → Demo test playlist → View tracks** aç. İlk şarkının yukarı, son şarkının aşağı düğmesi kapalı olmalı.
2. Bir şarkıyı iki kez yukarı taşı. Sayfayı yenile ve sıranın korunduğunu doğrula.
3. **Share** açıp paylaşılan listeyi görüntüle. Şarkı sırası aynı olmalı; başka kullanıcı düzenleyememeli.
4. demo1 ile local odayı açıp **Pause room** yap. Oda düzenleyicisinde kendi playlistini seçip aktar. Kişisel listede kaydettiğin sırayla gelmeli. Gerekirse oda içindeki oklarla ayrıca düzenle, kuralları kaydet ve yayını başlat. Oy verilmediğinde varsayılan rotasyon bu sırayı kullanmalı.

## 3. Beş kişilik local oylama ve iadeler

1. demo1 oda sahibi olsun. Üç şarkı/tur, 0.001 JUKE/oy, limit 100 ve tekrar kapalı ayarını kullan; en az 8 şarkı bırak. Güncel davet kodunu kaydet.
2. demo2–demo5 sırayla kod/link ile katılsın, **Enable voting for my wallet** işlemini onaylasın. Bu üyelik işlemi JUKE kesmez. Sahip **Room members → Refresh members** ile beş kişiyi görmeli.
3. Yeni bir tur başladığında önceki turda çalmayan dört şarkı belirle: A, B, C, D. Her turda uygunluk değiştiği için ekrandaki uyarılara bak.
4. demo2 A'ya **10**, demo3 B'ye **7**, demo4 C'ye **5**, demo5 D'ye **3** oy versin. Oy öncesi bakiyeleri ve session/round numarasını not et. Gerekirse önce JUKE approval, sonra oy için iki ayrı onay istenir; approval ödeme değildir.
5. Oylama kapanınca **Room results** ile not ettiğin session/round'u oku. A/B/C seçilmeli. D'ye verilen 0.003 JUKE demo5'e dönmeli. İşlemler tamamlanana kadar birkaç saniye bekle.
6. Demo5'in **Transactions → Refunds** filtresinde iadeyi gör. Seçilen şarkıların kayıtlı yükleyicileri kendi hesaplarında gelir görmeli. Oda sahibi olmak, başka kişilerin şarkılarının gelirini almak anlamına gelmez.

## 4. Üye çıkarma, yeniden izin ve ayrılma

1. demo2 uygun bir şarkıya oy versin; sonucunu beklemeden demo1 **Room members** içinden demo2'yi çıkarsın. İşlemi oda sahibinin cüzdanıyla onayla.
2. demo2'nin oda ekranı sonraki yenilemede erişimi kaybetmeli, ses durmalı. Eski davet koduyla tekrar girememeli. Önceden verilmiş oy silinmemeli.
3. demo1 **Allow rejoin** yapsın. demo2 güncel davetle tekrar katılsın ve oy yetkisini yeniden açsın. Aynı turda önceki oyları toplam limite dahil kalmalı.
4. demo2 **Leave room** ile ayrılsın. Oy yetkisi zincirde açıksa bir ayrılma işlemi ister; daha sonra oda kendi listesinde görünmemeli. Güncel davet koduyla yeniden katılabilmeli.
5. İade hakkını ayrıca görmek için bekleyen oylardan sonra demo1 **Pause room** yapsın. Ayrılan/çıkarılan kişilerin henüz seçilmemiş oyları da eski fiyat üzerinden iade edilmeli. Tamamlanmış turdaki seçilmiş oylar yükleyiciye ödenir.

## 5. İşlem ve gelir geçmişi

1. Globalde kullanıcı menüsündeki **Transactions**, local sayfada **Transactions** bağlantısını kullan. Ek cüzdan imzası istemeden, uygulama hesabına bağlı cüzdanın geçmişini okumalı.
2. JUKE gönderme/alma, bireysel dinleme, oy, iade, yükleyici geliri ve 10 JUKE oda açma ücretini filtrele. Hash ve blok bilgileri görünmeli. Approval satırındaki ödeme tutarı sıfır olmalı.
3. Çok kayıt varsa **Load older activity** kullan. **Refresh activity** sonrası satırlar çiftlenmemeli. Toplamlar yalnızca yüklenen ve filtreye uyan kayıtları kapsar; ömür boyu toplam değildir. Aynı işlemde birden fazla satır olsa da gas bir kez sayılır.
4. Ayrı bir denemede bireysel dinleme satın al: dinleyiciden 0.001 JUKE düşmeli, kayıtlı yükleyiciye aynı tutar gitmeli. Kendi şarkını dinlersen net JUKE değişimi sıfır, native gas gideri vardır.

## 6. Admin paneli ve local erişim ayrımı

1. Güncel kodla yeni başlatılmış açık bir yerel demoda `admin` / `admin` ile giriş yap. Bu hesap yalnızca `DEBUG=True`, chain ID `31337` ve demo bot dosyası ayarı birlikte varsa ilk göç sırasında oluşturulur; normal kurulumda bilinen şifreli hesap oluşturulmaz. Var olan çalışan demo, sunucu yeniden başlatılmadan bu paneli kazanmaz.
2. Kullanıcı ve playlist sayıları, global yayın, global oylar, iadeler ve tur ayrıntıları görünmeli. Paneldeki normal JUKE transferleri ve local oda ödemeleri **Token transfer** olarak listelenir. Local tur istatistikleri global oy/escrow toplamlarına dahil değildir. Arz, bütün cüzdan ve sözleşmelerdeki JUKE miktarıdır.
3. Admin ile `/local`, `/local/rooms/<oda-id>` veya `/transactions` açınca admin paneline dönmeli. Admin hesabı cüzdan bağlayamamalı; önceden cüzdan bağlanmış bir kullanıcı sonradan staff yapılsa bile local API üzerinden üyelik/oy izni alamamalı.
4. demo1 ile `/admin-panel` açınca dinleyici ekranına dönmeli. Globalden locale geçişte ortak üst menü ve cüzdan menüsü korunmalı. İşlem geçmişinde local ücret/gelir/iade açıklamaları çalışmaya devam etmeli.
5. Yeni başlatılmış tam demoda admin panelinden **Demo Users** kapat/aç işlemi botların duraklama dosyasını kontrol eder; yeni otomatik işlemler durmalı/yeniden başlamalı. Kapanmadan önce zincire gönderilmiş işlemler tamamlanabilir. Manuel oylamayı denemek için botları duraklat.

## Geliştirici doğrulaması ve dağıtım

Bu sürüm yeni global `voteBatch` / `voteBatchFor` işlemleri ve local üye yönetimi için yeni sözleşmeler gerektirir. Var olan değişmez dağıtımlar bu yöntemleri kazanmaz. Eski global dağıtımda taslak gönderimi açıklamayla kapanır. Üye durumu için `0008_local_membership_status` göçü çalıştırılmalıdır. Yenilenen demo bunları uygular.

İşlem geçmişi sunucuya finansal kayıt eklemez. JUKE Transfer/Approval logları ve aynı işlemdeki uygulama olayları RPC üzerinden okunur; 2000 blokluk aralıklar ve sayfa başına en çok 25 işlem kullanılır. Daha eski kayıtlar ayrı yüklenir. Başarısız veya JUKE hareketi/approval üretmeyen idari işlemler bu finansal görünümde listelenmez.

Doğrulama: Admin PR #7 birleşimi ve local erişim uyarlamasından sonra 59 sözleşme, 88 sunucu ve 50 web testi geçti. Göç kontrolü, lint ve üretim derlemesi başarılı. Ayrı veri kopyasıyla tarayıcıda admin girişi, kullanıcı/admin yönlendirmeleri, local oda, ortak menü ve gerçek zincirden işlem geçmişi doğrulandı; çalışan demonun zinciri ve veritabanı sıfırlanmadı. Admin işlem satırlarının transfer sayısı ve hesaplanan arzı gerçek zincir verileriyle eşleşti, tekrar okumalarda kayıtlar çiftlenmedi. Önceki gerçek zincir/API kontrolünde atomik oy, tam işlem doğrulaması, playlist sırası, üye çıkarma/yeniden katılma, limitin korunması ve ayrıldıktan sonra iade doğrulandı. İki cüzdan için geçmişin net toplamı gerçek JUKE bakiyesiyle eşleşti. MetaMask imza/onay ekranları kullanıcı tarafından ayrıca denenmelidir.
