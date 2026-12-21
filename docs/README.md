# Belge dizini

**Uygulama temeli:** main `180b0a4` / PR #11, 21 Aralık 2026. Güncel ürün
kuralları [Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements)
ile, tasarım ve test eşlemesi [Traceability](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements-Traceability)
ile açıklanır. Geçmiş sürüm sonuçları güncel kabul kanıtı değildir.

## Güncel kurulum ve kullanım

| Belge | Amaç |
| --- | --- |
| [Ana README](../README.md) | Genel davranış, bağımlılıklar, dağıtım, demo ve kontroller |
| [Frontend README](../frontend/README.md) | Web yapılandırması, ekranlar, kaynak yapısı ve build/test komutları |
| [Gereksinim durumu](REQUIREMENTS-STATUS.md) | Uygulanan web kapsamı, ücretler ve açık kabul işleri |
| [Demo rehberi](DEMO-GUIDE.md) | Beş hesap, cüzdan eşlemesi, otomatik tur ve manuel teste hazırlık |
| [Web testleri](WEB-TESTING.md) | Genel web kabul adımları |
| [Ödeme testleri](PAYMENT-TESTS.md) | Ücret/alıcı farkları, Golden Vote, iadeler ve eski dağıtım kontrolü |
| [Birleşik özellik testleri](COMBINED-FEATURE-TESTS.md) | Favori taslağı, playlist sırası, local üyeler, geçmiş ve staff ayrımı |
| [Local jukebox](LOCAL-JUKEBOX.md) | Oda kuralları, davet, admission ve session/üyelik davranışı |
| [Suno import](SUNO-IMPORT.md) | Kaynak bağlantısı ve ayrıca oynatılabilir ses URL'siyle kayıt |
| [Drive sesleri](DRIVE-AUDIO.md) | Public dosya, relay ve range kontrolleri |
| [Mobile README](../mobile/README.md) | Önceki bireysel dinleme prototipinin kurulumu; güncel web özelliklerinin mobil teslimi değildir |

Global tur üç tam şarkıdan oluşur; süre bütçesine sığdırma kullanılmaz. Kayıt
10, bireysel dinleme 1, global normal oy 1, oda açma 100 JUKE'dir. Golden Vote
10 JUKE'yi 1 yükleyici + 9 platform olarak dağıtır. Local oy fiyatı sahibin
seçtiği tam sayıdır (0 ücretsiz). Ücretler yakılmaz; native gas ayrıdır.

## Tasarım ve doğrulama kanıtı

[Wiki ana sayfası](https://github.com/bahadirdemirel/Cmpe492-Project/wiki)
UML, mimari, ERD, roller, API/kontrat referansı ve operasyon sınırlarına erişim verir.
[Test Plan](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Plan)
ve [Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
planlanan kontrolleri kaydedilmiş sonuçlardan ayırır. En yeni dağıtımda tam
MetaMask/ses kabulü ve gerçek ortam/üretim kontrolleri hâlâ açık işlerdir.

## Tarihsel kayıtlar

| Kayıt | Ait olduğu sürüm ve sınır |
| --- | --- |
| [qa/web raporu](../qa/web/TEST-REPORT.md) | 14 Aralık 2026, önceki sabit süreli yayın/ücret modeli; güncel test çalıştırıcısı değildir |
| [PR #2 raporu](../qa/pr2/TEST-REPORT.md) | 21 Ekim 2026, dosya dinleme/yakım prototipi; eski başarısız kontrol de korunur |
| [Mobile doğrulaması](../mobile/VALIDATION.md) | Kasım 2026 prototip çalışması; eski build/cihaz ortamı gözlemleri, güncel web veya cihaz kabulü değildir |

Eski raporlardaki sayılar, fiyatlar ve ortam gözlemleri yalnızca belirtilen
geçmiş sürümü anlatır. `qa/demo`, `qa/web` ve `qa/pr2` araçları güncel model için
uyarlanmış değildir. Mevcut demo için kökten `npm run demo`, manuel testler için
yukarıdaki güncel rehberler kullanılmalıdır.
