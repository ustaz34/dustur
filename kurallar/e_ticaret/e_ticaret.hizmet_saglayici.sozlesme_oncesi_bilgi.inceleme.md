# İnceleme: e_ticaret.hizmet_saglayici.sozlesme_oncesi_bilgi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 1ea460b2f479b8b5bdbeccfff0eecd434cadb10b02bd8c5e61ee99062e2ff57d

## Kapsam ve tetik

Tetik `elektronik_ticaret: true`. 6563 m.3 "hizmet sağlayıcı"ya (m.2/ç: elektronik ticaret faaliyetinde bulunan gerçek/tüzel kişi) yüklenir; alıcının tüketici olması şart değildir, B2B de kapsanır (m.3/3 yalnız tüketici olmayan taraflara sözleşmesel sapma izni verir). Tetik doğru. İstisnalar eksiksiz ve doğru ayrılmış: m.3/3 (tüketici olmayan taraflar 1. ve 2. fıkrayı değiştirebilir) ve m.3/5 (münhasıran e-posta/benzeri bireysel iletişim araçlarıyla yapılan sözleşmelerde 1. ve 2. fıkra uygulanmaz); kural "dördüncü fıkra (saklama imkânı) bu istisnalara girmez" diyor — tohum metniyle uyumlu (3/3 ve 3/5 yalnız 1. ve 2. fıkrayı anar). m.1/3 (banka, sigorta, ödeme/e-para kuruluşları vb.) yalnız **"elektronik ticaret (aracı) hizmet sağlayıcı"** sıfatını (m.2/f–g, ek maddeler) dışarıda bırakır; m.3 "hizmet sağlayıcı" der, o nedenle bu kurala istisna eklenmesi gerekmez.

## Özet ve parametreler

`yukumluluk` m.3/1 (a–d), m.3/2 ve m.3/4'ün doğru özeti; (c), (ç), (d) bentlerinin lafzı korunmuş. Parametre yok; doğru. `kural-dogrula` DEĞİŞMEDİ. Uyarı: (a) bendindeki **"tanıtıcı bilgiler"in kapsamı Kanunda yok**, Elektronik Ticaret Aracı Hizmet Sağlayıcı ve Elektronik Ticaret Hizmet Sağlayıcılar Hakkında Yönetmelikte (RG 29/12/2022-32058; ikincil kopya) m.5'te sayılır (ticaret unvanı, MERSİS/vergi no, adres, KEP/e-posta vb.); kural bunu söylemiyor ama yanlış da yazmıyor.

## Normlar hiyerarşisi

Kanun m.3 üst norm. Yönetmelik (2022) tanıtıcı bilgileri ve platformda yayımlanma/güncelleme usulünü somutlaştırır (ikincil: m.5, m.6/3); 6502 m.48/2 ve Mesafeli Sözleşmeler Yönetmeliği m.5–6 tüketici sözleşmelerinde **ayrı ve ek** ön bilgilendirme getirir (özel norm; kuralın `ilgili` listesi doğru). Çatışma yok; iki rejim birlikte uygulanır.

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**; m.3'e özgü doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Aracı hizmet sağlayıcı ve m.3 bilgi yükümlülükleri için doğrulanabilir künye bulunamadı; bu kural için doktrin taraması sonuçsuz (bakılmadı sayılır).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6563 m.1, m.2, m.3; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://www.alomaliye.com/2022/12/29/elektronik-ticaret-araci-hizmet-saglayici-ve-elektronik-ticaret-hizmet-saglayicilari/ (Yönetmelik m.2, m.4–6; ikincil)

## Karar: onay

Gerekçe: Alıntı ve özet m.3 ile birebir uyumlu; iki kanuni istisna doğru; tetik doğru. Öneri (zorunlu değil): (a) bendine "tanıtıcı bilgilerin kapsamı Yönetmelikte belirlenir (RG 29/12/2022-32058, m.5)" notu; Yönetmelik kapıdan alıntılanabildiğinde ek dayanak.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 3 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 2'den sonra değişen tek söz: "İstisnalar yükümlülüğü kendiliğinden kaldırmaz". Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `a00dd428e325ad1368bd419b329f1a2b1afe061255dd20a7efea33b0c628707b` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Eski söz fazla kesindi, yenisi Kanuna uyuyor.** 6563 m.3/5'e göre birinci ve ikinci fıkra, münhasıran elektronik posta ya da benzeri bireysel araçlarla yapılan sözleşmelere "uygulanmaz"; o sözleşmede bu yükümlülük doğmaz. m.3/3'te ise taraflar aksini kararlaştırmadıkça yükümlülük sürer. Yeni söz ikisini de karşılar.
2. **Yanlış iş riski yok.** Sözün anlamını iki noktadan sonrası belirler: istisnanın Kanunda yazması yetmez, ajan kendi olgusunun ona girip girmediğine bakar. m.3/4 (saklama imkânı) istisnaların dışındadır; metin bunu söyler.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.3; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki önerisinden doğdu; metni yazan başka ajandır.
- Kapsam: surum 3'ten sonra değişen yer: istisnaları anlatan cümleler. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü ayrıca yerel Kanun metniyle karşılaştırıldı.
- İncelenen özet: `e6b3bdb263326aa5900fff889252e15c1544985fd847212d04378e10dca10b93` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İki istisnanın sonucu Kanunun sözüyle ayrıldı.** 6563 m.3/3'te tüketici olmayan taraflar "aksini kararlaştırabilirler": anlaşma yoksa yükümlülük sürer. m.3/5'te ise hüküm, münhasıran elektronik posta ya da benzeri bireysel araçlarla yapılan sözleşmelere "uygulanmaz". Eski ortak cümle bu farkı göstermiyordu.
2. **Sınır doğru.** İki istisna da yalnız birinci ve ikinci fıkrayı anar. Saklama imkânını düzenleyen m.3/4 her iki hâlde de uygulanır; metin bunu söyler.
3. **Kuralın kalanı** m.3/1, 3/2 ve 3/4 ile uyuşur.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): (c) bendindeki "sözleşme metninin kurulmasından sonra" yazım sürçmesidir; Kanun "Sözleşme metninin sözleşmenin kurulmasından sonra" der. "Sözleşme metninin, sözleşme kurulduktan sonra" yazılabilir. Ne istendiği anlaşıldığı için onayı engellemez.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.3; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki bulgu ve önerisinden doğdu; metni yazan başka ajandır.
- Bağımsızlık sınırı: şu söz inceleyenin önerisinden aynen alındı: "sözleşme metninin, sözleşme kurulduktan sonra". Bu sözde öneren ile onaylayan aynıdır.
- Kapsam: surum 4'ten sonra değişen tek söz: (c) bendindeki "sözleşme metninin, sözleşme kurulduktan sonra". Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `e97111f773f5bd36a8122b1ea5188a63ad435d8dd272722fe3e8f77c0d5fbac4` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **(c) bendi Kanunla aynı şeyi söylüyor.** 6563 m.3/1-c: "Sözleşme metninin sözleşmenin kurulmasından sonra, hizmet sağlayıcı tarafından saklanıp saklanmayacağı". Eski yazım metnin kurulmasından söz ediyordu.
2. **Kuralın kalanı** m.3/1–5 ile uyuşur; iki istisnanın farkı (aksini kararlaştırma, uygulanmama) korunuyor.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.3; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 8 metnini yazan ajandan da, Yönetmelikten gelen cümleleri ve kapsam ayrığını öneren iki denetçiden de ayrıdır. Bu kurala daha önce bulgu ya da öneri yazmadı. Önce kural, Yönetmelik ve Kanun, sonra surum 6 ile 7'yi reddeden raporlar okundu. Yazarın raporu karardan sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra (surum 6 ve 7 onaylanmamıştı) yalnız `yukumluluk` değişti (`db8422a` ile alan karşılaştırması). Tanıtıcı bilgilerin yeri ve örnekleri, işlem rehberi, pazar yerinin yükümlülüğü ve Yönetmeliğin uygulanmadığı kuruluşlar eklendi.
- İncelenen özet: `1ea460b2f479b8b5bdbeccfff0eecd434cadb10b02bd8c5e61ee99062e2ff57d` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ayrık m.2/2 ile aynı genişlikte.** Yönetmelik m.2/2, sayılan dokuz kanuna göre "yetkilendirilerek münhasıran yetkilendirildikleri konularda faaliyet gösterenler" ile 5602'ye göre şans ve bahis oyunu alanında çalışanları elektronik ticaret aracı hizmet sağlayıcı ya da elektronik ticaret hizmet sağlayıcı saymaz. "m.2/2'de sayılanlara" sözü bu kapalı listeye gönderiyor. İki örnek de listede (5411, 6493); "yalnız yetkilendirildiği işi yapan" sözü hem yetkilendirilme hem münhasırlık koşulunu taşıyor.
2. **"Kanun uygulanır" sözü doğru.** 6563 m.1/3 bu kuruluşlardan yalnız o iki sıfatı kaldırır; m.3 ise geniş "hizmet sağlayıcı"ya seslenir (m.2/1-ç). Eski yönetmelik de yürürlükten kalkmıştır (39927 m.34). Bu kuruluşlar (a)–(d)'deki bilgileri yine sunar; aranmayan, bilgilerin Yönetmelikteki yeri ve başlığıdır.
3. **İletişim başlığı m.5/1 ile aynı.** Kendi sitesinde satan, bilgileri ana sayfadaki bu başlıkta bulundurur. MERSİS numarası, KEP adresi ve telefon listede var. Esnaf için MERSİS yerine vergi kimlik numarası aranır; kural "ör." deyip maddeye gönderiyor.
4. **İşlem rehberinin içeriği doğru bölünmüş.** m.7/1 teknik adımları, sözleşmenin saklanmasını ve erişimi, hata düzeltme araçlarını ve uyuşmazlık yollarını sayar. Gizlilik kuralları orada yok; "(b)–(ç) ve uyuşmazlık yolları" sözü de onu dışarıda bırakıyor.
5. **Pazar yeri de yükümlü.** İletişim başlığı m.6/1'de, işlem rehberi m.7/1'de pazar yerini açıkça anar.
6. **Kalan metinle çelişmiyor.** Tüketici olmayan tarafların aksini kararlaştırma yetkisi Kanundandır (m.3/3). Yönetmelik bu yetkiyi yinelemiyor, ama susması onu kaldırmaz. Kural bu sessizliği söylemiyor; konu sonraki dalgaya bırakıldı.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "banka, ödeme kuruluşu" yerine "banka ya da ödeme kuruluşu" yazılırsa koşulun iki örneği de nitelediği kesinleşir (+5 B).

Metinde anılan ama dayanaklarda olmayan maddeler: Yönetmelik (39927) m.2, 5, 6, 7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1–4, 9, 11, 12. 2026-12-22'de kapıdan alınan metin: Elektronik Ticaret Aracı Hizmet Sağlayıcı ve Elektronik Ticaret Hizmet Sağlayıcılar Hakkında Yönetmelik (`tr://yonetmelik/39927`, işlenmiş son değişiklik 15/3/2025-32842) m.1–10, 32–36; tazelik taramasında güncel çıktı (ikincil kaynak). Kuralın 7 alıntısının hepsi 6563 m.3'te birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
