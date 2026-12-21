# Web gereksinim durumu

**Uygulama temeli:** [main `180b0a4`](https://github.com/bahadirdemirel/Cmpe492-Project/commit/180b0a4df36add7c86630008b1a6ee354a3e157b),
PR #11 sonrası, 21 Aralık 2026. Bu dosya uygulanan kapsamın kısa özetidir.
Numaralı gereksinimler ve tasarım/test eşlemesi için
[Wiki Requirements 2.1](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements)
ve [Traceability](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Requirements-Traceability)
esas alınır. Uygulanmış özellik ile manuel kabulü tamamlanmış özellik aynı değildir.

## Uygulanan web kapsamı

| İhtiyaç | Mevcut davranış | Gereksinim grubu |
| --- | --- | --- |
| Hesap ve cüzdan | Şifre veya sahiplik imzasıyla giriş, cüzdan bağlama ve doğrudan cüzdandan ödeme. Sunucuda kullanıcı harcama bakiyesi/depozito yok. | 1.1.2–1.1.3 |
| URL ile şarkı kaydı | Public ses URL'si ve 15–300 saniye süre; Suno kaynak bağlantısı ayrı tutulur, Drive sesleri sınırlı relay ile oynatılır. Yeni web ses dosyaları sunucuda saklanmaz. | 1.1.4, 1.2.5 |
| Bireysel dinleme | Onaylanan 1 JUKE doğrudan kayıtlı yükleyiciye gider; global/local zaman çizelgesini değiştirmez. | 1.1.5 |
| Favoriler ve playlistler | Favoriler, sırası saklanan özel/paylaşılabilir playlistler ve giriş sonrası paylaşılan listeye dönüş var. | 1.1.6 |
| Favorilerden oy taslağı | Miktar, ödeyen cüzdan ve hedef tur saklanır; toplu satın alma atomiktir. Eski tur taslağı yeni hedef için açık inceleme ister. | 1.1.6.9–1.1.6.11 |
| Global normal oy | Bir cüzdan birden fazla oy/şarkı satın alabilir. Oy başına 1 JUKE escrow'a gider; seçilenlerin geliri yükleyiciye, seçilmeyenlerin tamamı ödeyene döner. | 1.1.7, 1.2.4 |
| Delegasyon | İptal edilebilir, tur başına kümülatif limitli ve son kullanma turlu normal oy yetkisi. JUKE sahibinden, gas temsilciden çıkar; iade sahibine gider. | 1.1.8 |
| Global yayın | Her tur tam üç şarkıdır; süreleri toplanır. Sonraki tur mevcut tur sırasında oylanır; kapanış bitişten 15 saniye öncedir. Başlangıç için en az altı şarkı gerekir. | 1.1.9, 1.2.3 |
| Tekrar ve seçim | Önceki turun şarkıları hemen sonraki turda seçilemez. Golden varsa ilk sıradadır; kalan yerler normal oy ve ardından rotasyonla dolar. Normal oy eşitliğinde ilk oy alan kazanır. | 1.1.7.6, 1.2.3 |
| Golden Vote | Hedef tur başına bir tane; 10 JUKE'nin 1'i yükleyiciye, 9'u platforma hemen gider. Normal oy eklemez, delege edilemez; aynı cüzdan bir hedef tur atlar. | 1.1.11 |
| Profil ve geçmiş | Yüklemeler/playlistler, kişisel global/local Vote History ve gerçek cüzdan hareketleri var. Delege eden/ödeyen ayrılır; olay açıklamaları transferleri çoğaltmaz. | 1.1.10 |
| Local jukebox | Bir kez 100 JUKE ile açılır, kod/linkle katılım ve ücretsiz canlı dinleme vardır. Sahip playlisti, 1–5 şarkılık turları, tam sayı oy fiyatını (0 ücretsiz), limitleri ve tekrarları belirler. | 1.1.12 |
| Local üye ve session yönetimi | Üye çıkarma, yeniden izin, ayrılma, pause/restart/kalıcı kapatma var. Bekleyen oylar eski session fiyatından iade edilir; eski oy ve limit kullanımı korunur. | 1.1.12.10–1.1.12.16 |
| Staff paneli | Ayrı erişim, yayın/işlem/gelir izleme, global/local ayrımı ve açıkça etkinleştirilmiş yerel demo bot kontrolü var. Staff uygulama üzerinden cüzdan bağlamaz veya local odaya katılmaz. | 1.1.13 |
| Yayın devamlılığı | Zincir takvimi ve geciken keeper için aynı rotasyonu kullanan okuma akışı var. Ödeme/iade ve yeni oyların açılması yine zincir işlemleriyle sonuçlandırmaya bağlıdır. | 1.1.9.8, 2.7 |

## Ücretler ve sorumluluklar

| İşlem | JUKE | Alıcı |
| --- | --- | --- |
| Kayıt | 10 | Platform treasury |
| Bireysel dinleme | 1 | Kayıtlı yükleyici |
| Global normal oy | 1 / oy | Escrow sonrası yükleyici veya ödeyene tam iade |
| Golden Vote | 10 | Hemen 1 yükleyici + 9 treasury |
| Local oda açma | Bir kez 100 | Platform treasury |
| Local oy | Sahibin seçtiği tam sayı; 0 ücretsiz | Escrow sonrası yükleyici veya ödeyene tam iade |

Uygulama ücretleri JUKE yakmaz; ERC-20 hassasiyeti 18 ondalık olarak kalır.
Native gas ayrıdır. Ödeme öncesi mevcut ücret modeli kontrol edilir ve dağıtım
bazında sonuç saklanır; eski ücret modeli ücretsiz yayını/bakiye okumayı/admin
okumasını kapatmaz. Eski kontratlar güncellenmez; yeni model için global/local
kontratlar birlikte yeniden dağıtılır ve API/web/keeper adresleri eşleştirilir.

## Sıralama ve resmî tanımın sınırı

Üye tarafında kişisel **Vote History** vardır; önceki **Round History And Charts**
ekranı PR #10 ile değiştirilmiştir. Staff panelinde şarkılar toplam normal oy,
sonra ücretli dinleme, son eşitlikte artan şarkı ID'siyle; yükleyiciler aldıkları
JUKE geliriyle sıralanır. Delege oylar normal oy toplamına bir kez dahil edilir.
Kontratta tur bazlı oy, delege oy, dinleme ve kayıt zamanı okunabilir.

Bu, [resmî proje tanımındaki](https://github.com/bouncmpe/capstone/issues/38)
güncellik/etkileşim temelli genel şarkı-sahip sıralaması ve üye dönemsel chart
beklentisinin bütünüyle uygulandığı iddiası değildir. Güncel kapsam ve önceki
kararların değişimi wiki gereksinimlerinin **Version Changes** bölümündedir.
Ek ödül havuzu veya yeni sıralama formülü uygulanmış gibi gösterilmez.

## Doğrulama ve açık işler

Main `180b0a4` için [CI çalışması](https://github.com/bahadirdemirel/Cmpe492-Project/actions/runs/50885377777)
94 backend, 65 kontrat ve 65 frontend testini, frontend lint/build ve migration
tutarlılığını doğrular. **224 test, kapsam yüzdesi veya tam tarayıcı kabulü değildir.**
Bu belgeleri düzenlemek yeni bir uygulama test sonucu üretmez.

Yeni dağıtımda tam SC-01–SC-10, yeni ücretler ve Golden Vote'un MetaMask/ses
kabulü; gerçek 24 saat çalışma; büyük geçmiş sorguları ve tarayıcı matrisi;
üretim ağı/hosting/keeper/yedekleme ve operasyonel güvenlik kabulü açık işlerdir.
Durum için [Wiki Test Report](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Test-Report)
ve [Roadmap](https://github.com/bahadirdemirel/Cmpe492-Project/wiki/Milestones-Roadmap) kullanılır.

Mobil güncel web kapsamına taşınmamış önceki prototiptir. Ham MP3 yükleme, QR
davet, ayrı ticari hesaplar, ek ödül havuzu ve ayrı promosyon ürünü mevcut web
kapsamında değildir. Local odalar ve Golden Vote uygulanmıştır.

Güncel kullanım/test bağlantıları [belge dizinindedir](README.md). Sabit 10/60
dakikalık, süreye sığdırmalı seçim eski sürüme aittir; geçerli bir deploy ayarı
değildir. Eski QA kayıtları güncel kabul sonuçları yerine kullanılmamalıdır.
