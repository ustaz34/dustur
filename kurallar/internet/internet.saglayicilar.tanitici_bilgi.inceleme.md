# İnceleme: internet.saglayicilar.tanitici_bilgi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: a06cb430cb51abde09f39b4c3da230762ee1ddde9af1f7730a2db54eeb25d655

## Kapsam ve tetik

Tetik `internet_hizmet_rolleri` ∩ {icerik_saglayici, yer_saglayici, erisim_saglayici}. m.3/1 üç sağlayıcıyı sayar; Kanun metni "ticari amaç" aramaz. Elde edilen ikincil Yönetmelik metni (RG 30/11/2007-26716, m.5) yükümlülüğü "ticari veya ekonomik amaçlı" sağlayıcılarla sınırlar; Kanunun yetki verdiği "esas ve usûl" ile konu kapsamının daraltılması tartışmalıdır ve metnin güncelliği doğrulanamadı. Kuralın fazla kapsaması (her içerik sağlayıcı) güvenli yöndedir; ticari amaçsız kişisel blog için ajan olgulara göre değerlendirir. Kural rol uyarısını yazıyor.

## Özet ve parametreler

`yukumluluk` m.3/1 ve m.3/3'ün doğru özeti; m.3/3 "bildirim yapılabilir" bir **yetkidir** (kuralın "uygulama notu" etiketi doğru); idari para cezası (m.3/2: 2.000–50.000 TL tohum metni; güncel tutar yeniden değerlemeyle değişir) kuralda yok. Parametre yok; doğru. `kural-dogrula` DEĞİŞMEDİ. Kanunun "yönetmelikle belirlenen esas ve usûller" dediği kapsam kuralda yok; ikincil Yönetmelik m.5'e göre: bilgiler kendi sitesinde "ana sayfadan doğrudan ulaşılabilecek şekilde ve iletişim başlığı altında", gerçek kişide ad-soyad, tüzel kişide unvan ve sorumlu kişiler, vergi/ticaret sicil no, yerleşim yeri/merkez, e-posta ve telefon (güncel metin doğrulanmadı).

## Normlar hiyerarşisi

Kanun m.3 üst norm ve ayrıntıyı Yönetmeliğe bırakır; Yönetmelik içeriği (yukarıdaki liste) Kanunla çelişmez, tamamlar; kapıdan alıntılanana kadar kurala girmemeli. 6563 m.3 (hizmet sağlayıcı tanıtıcı bilgileri) ve Yönetmelik m.5 (2022) ayrı ve ek bir yükümlülüktür (e-ticaret); aynı sitede birlikte uygulanır.

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**; doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Bu kural için doğrulanabilir künye bulunamadı (bakılmadı sayılır).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 5651 m.2, m.3; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://www.alomaliye.com/2007/11/30/internet-ortaminda-yapilan-yayinlarin-duzenlenmesine-dair-usul-ve-esaslar-hakkinda-yonetmelik/ (Yönetmelik m.5; ikincil, güncelliği belirsiz)

## Karar: onay

Gerekçe: Kanun alıntıları birebir; rol uyarısı yerinde; yanlış bilgi yok. Öneri (zorunlu değil): "tanıtıcı bilgilerin kapsamı ve yeri Yönetmelikte (RG 30/11/2007-26716, m.5; güncelliği kapıdan doğrulanmalı) belirlenir" notu; Yönetmelik kapıdan alıntılanabildiğinde ek dayanak.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 2'den sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): ceza ve yurt dışındaki muhataba bildirim cümleleri eklendi; uygulama notu çıktı, rol cümlesi kısaldı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `206d141070a8f03827a669b8ef5adc9c2d4689874c6129ca14d631ec583b19e1` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ceza ve muhatabı doğru.** 5651 m.3/2 içerik, yer ya da erişim sağlayıcısına Siber Güvenlik Başkanınca 2.000–50.000 TL idari para cezası öngörür.
2. **Yurt dışına bildirim doğru.** m.3/5'e göre muhatap yurt dışındaysa bu Kanundaki idari para cezaları m.3/3'teki araçlarla da bildirilebilir ve bildirimi izleyen beşinci günün sonunda tebliğ edilmiş sayılır. Metin bunu bir seçenek olarak yazar ("da", "bildirilebilir").
3. **Silinen not yerinde çıktı.** İletişim kanallarını güncel tutma önerisi Kanunun sözü değildi. Kanunun "güncel olarak" kaydı (m.3/1) metinde durur.

Küçük bulgu (onayı engellemez; uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "Bu bilgileri bulundurmayan sağlayıcıya" sözü m.3/2'den dardır. Kanun "yükümlülüğü yerine getirmeyen" der; bilgiyi güncel ya da ulaşılabilir tutmayan da cezaya girer. "Yükümlülüğe uymayan sağlayıcıya" yazılması yeter (−2 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 5651 m.2; 5326 m.17/7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5651 m.1–3, 11; 5326 m.17. Kuralın 2 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve bu nottaki önceki bölüm okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 3'ten sonra değişen tek söz: "Bu bilgileri bulundurmayan sağlayıcıya" yerine "Yükümlülüğe uymayan sağlayıcıya". Başka alanın değişmediği `010afd2` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü anılan maddelerle bir kez daha karşılaştırıldı.
- İncelenen özet: `a06cb430cb51abde09f39b4c3da230762ee1ddde9af1f7730a2db54eeb25d655` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ceza yükümlülüğün tamamına bağlı.** 5651 m.3/2 "yukarıdaki fıkrada belirtilen yükümlülüğü yerine getirmeyen" der. m.3/1'deki yükümlülük bilgiyi bulundurmakla bitmez; bilgi kullanıcıların ulaşabileceği şekilde ve güncel olmalıdır. Eski söz cezayı yalnız bulundurmamaya bağlıyordu.
2. **Yeni söz belirsizlik doğurmuyor.** Metinde sağlayıcıya yüklenen tek yükümlülük m.3/1'dekidir ve cümle m.3/2'yi anar. m.3/3 ile 3/5 bildirimin yolunu gösterir, sağlayıcıya ödev yüklemez. Kalan metin değişmedi; Kanunla fark yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 5651 m.2; 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5651 m.2, 3; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
