# Web gereksinim durumu — 14 Aralık 2026

Kapsam: [resmî proje tanımı](https://github.com/bouncmpe/capstone/issues/38),
“Blockchain Projesi Bilgisi” konuşmasındaki ana gereksinimler ve bu geliştirme
konuşmasında sonradan verilen kararlar. Aday özellikler uygulama kapsamına alınmadı.

| Ana ihtiyaç | Güncel durum |
| --- | --- |
| Token, cüzdan girişi, doğrudan cüzdandan ödeme | Var. Genel depozito/platform bakiyesi kullanıcının kararıyla kaldırıldı. |
| Ücretli URL kaydı ve bireysel dinleme | Var. Dinleme geliri doğrudan yükleyiciye gider; yeni ses dosyası sunucuda tutulmaz. |
| Favoriler, paylaşılabilir playlist, profil | Var. Paylaşım sayfasından giriş sonrası bireysel dinleme ve global tura ücretli oy var. |
| Sonraki dilime çoklu ücretli oy, süreye sığan seçim, tam iade | Var. Varsayılan 10 dakika; 1 saat deploy parametresiyle seçilebilir. |
| Güvenilen kullanıcıya oy delegasyonu | Eklendi. Sahip tarafından belirlenen tur başına limit ve son tur; iptal edilebilir. Yalnızca oy satın alma yetkisi verir. |
| Yakın zamanda seçilen şarkının tekrarlanmasını önleme | Eklendi. Deploy sırasında 0–24 tur ayarı, varsayılan 1. Gecikmiş seçim nedeniyle elenenlerin oyları iade edilir. Dolgu yayını için küçük kütüphanede devamlılık istisnası vardır. |
| Epoch/tur geçmişi, şarkı ve sahip sıralamaları | Eklendi. Toplam oy, delege oy alt toplamı, ücretli dinleme ve kayıt zamanı zincirden okunur. Chart eşitlikleri dinleme ve yenilikle çözülür; yayın sırası oy sayısına göre kalır. |
| Şeffaf ödül/gelir dağıtımı | Bireysel dinleme ve seçilen şarkıların oy bedelleri yükleyiciye gider. Ek ödül havuzu/formülü kararlaştırılmadığı için eklenmedi. |
| Favorilerden gelecek turun adaylarını hazırlama | Favorilerden tekil oyla aday ekleme var. Ayrı bir toplu taslak oy listesi arayüzü yok. |
| Kesintisiz global yayın | Zincir takvimi, senkron oynatıcı ve yerel keeper var. Gerçek ortamda 24 saat çalışma doğrulaması ve üretim keeper'ı henüz tamamlanmadı. |
| Son sunucu kurulumu ve güvenlik | Yerel testler/CI mevcut. Hedef sunucuya dağıtım, kalıcı keeper işletimi ve üretim güvenlik incelemesi açık. |

Ana kapsam dışı: kiralık sunucular, yerel jukebox odaları, odaya katılım/QR, ayrı
ticari hesaplar ve ayrı promosyon sistemi. Mobil kullanıcı kararıyla ertelendi.
Ham MP3 yükleme de bu aşamada uygulanmadı.

Delegasyon ve sıralama için seçilen kurallar [test rehberindeki](WEB-TESTING.md)
10–13. senaryolardan denenebilir. Kontrat değiştiği için yeni deployment gerekir;
eski zincir verisi yeni kontrata kendiliğinden aktarılmaz.
