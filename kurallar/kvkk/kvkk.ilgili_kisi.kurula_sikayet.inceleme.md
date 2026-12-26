# İnceleme: kvkk.ilgili_kisi.kurula_sikayet

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: e24cf66e3b3c17cf586ec96247d7cbad8674ffc47954e0accdaf1415b41baf33

## Kapsam ve tetik

Tetik `kisisel_veri: true`. Kural ilgili kişinin şikâyet yolunu anlatır; yazılım projesi için çıkarımı: başvuru reddi/cevapsızlığı Kurul incelemesine açılır, bu yüzden ret gerekçeli ve kayıtlı olmalıdır. Kuralın "yükümlülük" niteliği dolaylıdır; ajan bunu "ilgili kişiye karşı doğrudan bir ödev" diye okumamalı (yukumluluk metni "ilgili kişi ... şikâyette bulunabilir" diyerek bunu zaten açık yazıyor). m.28/2 istisnası m.11'i etkiler; burada tekrar gerekmez.

## Özet ve parametreler

Seed m.14/1–3 ile karşılaştırıldı: "veri sorumlusunun cevabını öğrendiği tarihten itibaren otuz ve her hâlde başvuru tarihinden itibaren altmış gün" (m.14/1), başvuru yolu tüketilmeden şikâyet yapılamaz (m.14/2), tazminat hakkı saklı (m.14/3). Özet birebir. Parametreler: `sikayet_suresi_cevaptan_itibaren: 30 gun` (olcum_baslangici: cevabin_ogrenildigi_tarih) ve `sikayet_suresi_basvurudan_itibaren_azami: 60 gun` (olcum_baslangici: basvuru_tarihi) metinle aynı; "gün" takvim günü, birim doğru. Doğru okuma: iki süre birlikte işler, ilk dolan sonuncuyu keser; "her hâlde" ifadesi altmış günü azami sınır yapıyor, kural bunu parametre adıyla (`_azami`) yansıtmış.

## Normlar hiyerarşisi

Kanun m.14 (ve ilgili m.15: Kurul inceleme; veri sorumlusunun Kurulun istediği bilgi ve belgeyi 15 gün içinde göndermesi — m.15/3 — bu kuralın kapsamı dışında ve katalogda ayrı kural yok; kapsam boşluğu). Yönetmelik/tebliğ bu konuda süre değiştirmez. 7499 m.14'e dokunmadı; yalnız m.18'de idari para cezalarına karşı yargı yolu idare mahkemesine taşındı (m.18/3), bu kuralın konusu değil.

## İçtihat ve Kurul kararları

tr_uri listesi boş: süre sayımı veya ön başvuru şartı konusunda doğrulanabilir bir karar bu oturumda bulunamadı. Bedesten/kapı: bakılmadı.

## Doktrin

Bu kural için ayrı doktrin künyesi çıkarılmadı (konu ihtilafsız, açık kanun metni). Genel: Evren (2023), https://dergipark.org.tr/tr/pub/kvkd/article/1406457.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.14, m.15, m.18; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2026/06/16/kvkk-cezasinda-anayasa-mahkemesinden-onemli-iptal-karari/ (m.18 bağlamı)
- https://dergipark.org.tr/tr/pub/kvkd/article/1406457

## Karar: onay

Gerekçe: Alıntı ve özet birebir; 30/60 gün parametreleri metinle aynı ve ölçüm başlangıçları doğru; çelişen karar bulunmadı; tetik güvenli yönde geniş.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21
