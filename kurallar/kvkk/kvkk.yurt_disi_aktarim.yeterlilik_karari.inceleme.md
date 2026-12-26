# İnceleme: kvkk.yurt_disi_aktarim.yeterlilik_karari

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: f6bc9a21a9e87757dbecae20d373035d28ca261f0f53c629faa88b9bd1fc0c33

## Kapsam ve tetik

Tetik: `kisisel_veri`, `yurt_disi_aktarim` ve `aktarim_dayanagi: yeterlilik_karari`. Doğru; m.9/1 ve /2'nin konusu. Rol: veri sorumlusu ve veri işleyen (m.9/1 "veri sorumluları ve veri işleyenler"); evrensel. m.28 giriş kurallarında. Yükümlülüğün önkoşulu "yeterlilik kararı bulunması"dır; kural bunu ilk cümlede açıkça yazıyor.

Olgusal not (kuralda yazılmamalı, çünkü değişebilir): ikincil kaynaklara göre 6/12/2026 itibarıyla Kurul hiçbir ülke, ülke içi sektör veya uluslararası kuruluş için yeterlilik kararı yayımlamadı. Bu durumda `aktarim_dayanagi: yeterlilik_karari` beyan eden ajanın önce kararın Resmî Gazete'de ve Kurum duyurularında yayımlanmış olduğunu doğrulaması gerekir; kuralın metni ("karar bulunması gerekir") bunu zaten şart koşuyor, ek düzeltme gerekmez.

## Özet ve parametreler

Seed m.9/1 ve m.9/2 ile karşılaştırıldı: 5–6. madde şartı + yeterlilik kararı; kararı Kurul verir ve Resmî Gazete'de yayımlanır; "en geç dört yılda bir değerlendirilir"; Kurul "ileriye etkili olmak üzere değiştirebilir, askıya alabilir veya kaldırabilir." Özet birebir. Parametre `yeterlilik_karari_azami_degerlendirme_suresi: 4 yil` ("en geç dört yılda bir") doğru; `birim: yil` doğru; `olcum_baslangici: null` kabul edilebilir (başlangıç kararın yayımı/son değerlendirme; kanun metni belirtmiyor). Yönetmelik m.9 (en geç dört yılda bir yeniden değerlendirme) ile uyumlu. m.9/3 yeterlilik ölçütleri (karşılıklılık, mevzuat ve uygulama, bağımsız veri koruma kurumu, sözleşmelere taraflık vb.) Kurul'un karar verirken dikkate aldığı hususlardır; proje yükümlülüğü değildir ve kuralda yer almaması doğru.

## Normlar hiyerarşisi

Kanun m.9/1–3; Yönetmelik m.8–9 yayım (Resmî Gazete ve Kurum internet sitesi) ve dört yıllık değerlendirmeyi tekrarlar; kanunla çelişmez. Karar yeterlilik kapsamındaki aktarımda bile 5–6. madde şartını ortadan kaldırmaz (Yönetmelik m.6/1).

## İçtihat ve Kurul kararları

tr_uri listesi boş: bu oturumda yayımlanmış bir yeterlilik kararı bulunamadı (ikincil kaynaklarda "yok" bilgisi). Bedesten/kapı: bakılmadı.

## Doktrin

- Ulu, A. B., "Kişisel Verilerin Yurt Dışına Aktarımı", İstanbul Hukuk Mecmuası, 2026, 84(1), 1–25. https://dergipark.org.tr/en/pub/ihm/article/1972237 — yeterlilik kararı ölçütleri (AB karşılaştırması).

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.9/1–3; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.alomaliye.com/2024/07/10/kisisel-verilerin-yurt-disina-aktarilmasi/ (Yönetmelik m.8–9)
- https://ozalp.av.tr/en/news/kvkk-cross-border-data-transfer-law-7499 (yeterlilik kararı yok)
- https://dergipark.org.tr/en/pub/ihm/article/1972237
- Arama sonucu özeti (açılmadı): https://halilbakirci.av.tr/kvkk-yeterlilik-karari-yurt-disina-veri-aktarimi-madde-9-2026/ , https://dijilegal.com/blog/yurtdisi-veri-aktarimi-2026

## Karar: onay

Gerekçe: Alıntılar ve özet m.9/1–2 ile birebir; dört yıl parametresi doğru; tetik doğru. Yeterlilik kararının fiilen yokluğu kuralın metnini yanlışlamaz, çünkü kural "karar bulunması" önkoşuluna bağlı. Öneri (şart değil): `celiski_notu`/uyarıya "karar varlığı Resmî Gazete'den doğrulanmalı" işaretçisi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 2'den sonra değişen yerler: Kurulun kararı değiştirme, askıya alma ve kaldırma yetkisine ilişkin cümle. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `7f18e6e0afbbd5269461aee2fb57db35f8a8ebcbd5d6004ae059e76a29d0bd0a` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yetkinin koşulu yazılı.** m.9/2 bu yetkiyi "değerlendirme sonucunda veya gerekli gördüğü diğer hallerde" tanır. surum 2 yalnız yetkiyi söylüyor, ne zaman kullanılacağını yazmıyordu. Yeni cümle, Kurulun dört yılı beklemeden de karar alabileceğini gösterir. "İleriye etkili olmak üzere" sözü korunmuş.
2. **Yol ve süre.** İlk cümle m.9/1 ile, "en geç dört yılda bir" sözü ve dört yıllık parametre m.9/2 ile aynıdır. Kanun bu sürenin başlangıcını yazmaz; parametrede boş bırakılması doğrudur.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "Yeterlilik kararını Kurul verir ve Resmî Gazete'de yayımlanır" cümlesinde iki yüklemin öznesi ayrıdır. "Yeterlilik kararı Kurulca verilir ve Resmî Gazete'de yayımlanır" bunu düzeltir (+1 B). Söz surum 2'den kalmadır; anlam değişmez.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.5, 6, 9; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, bu öneriyi yazan denetçiden de ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 3'ten sonra değişen tek yer: "Yeterlilik kararını Kurul verir" yerine "Yeterlilik kararı Kurulca verilir". Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü de yerel Kanun metniyle yeniden okundu.
- İncelenen özet: `f6bc9a21a9e87757dbecae20d373035d28ca261f0f53c629faa88b9bd1fc0c33` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yeni yazım Kanunun cümlesini izler.** m.9/2: "Yeterlilik kararı, Kurul tarafından verilir ve Resmî Gazete'de yayımlanır." Eski yazımda "yayımlanır" yükleminin öznesi eksikti; anlam değişmedi.
2. **Kalan metin** m.9/1 ile (5 inci ve 6 ncı maddelerdeki şartlardan biri ve yeterlilik kararı birlikte) ve m.9/2'nin son iki cümlesiyle (en geç dört yılda bir değerlendirme; ileriye etkili değiştirme, askıya alma, kaldırma) uyuşur. Dört yıllık parametre doğrudur.

Yeni öneri yok; surum 3 bölümündeki bloklamayan öneri bununla kapandı.

Metinde anılan ama dayanaklarda olmayan maddeler: m.5 ve 6. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.5, 6, 9. Kuralın 3 alıntısının hepsi m.9'da birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
