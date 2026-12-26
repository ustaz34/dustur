# İnceleme: internet.yer_saglayici.trafik_bilgisi_saklama

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 25c60f159342b844ef1df053e23b116861c1bc477d98e6a4ec1e11a6faba1940

## Kapsam ve tetik

Tetik `internet_hizmet_rolleri` ∩ {yer_saglayici}. m.5/3 yalnız yer sağlayıcıya yüklenir (m.2/1-m tanımı: hizmet ve içerikleri barındıran sistemleri sağlayan/işleten). Kanuni istisna yok. Profildeki `log_tutma` alanı tetikte kullanılmıyor: doğru, çünkü yükümlülük "log tutuyorsa" değil, yer sağlayıcı olmaya bağlıdır (kural-dışı: KVKK minimizasyonu ile yasal saklama birlikte okunur). Rolün projeye uyup uymadığı hukuki değerlendirmedir ve kural bunu söylüyor.

## Özet ve parametreler

`yukumluluk` m.5/3'ün ve m.2/1-j (trafik bilgisi tanımı) ile m.2/1-m'nin doğru özeti: IP adresi, kaynak/hedef port, hizmetin başlama/bitiş zamanı, hizmet türü, aktarılan veri miktarı, varsa abone kimlik bilgileri; **bir yıldan az ve iki yıldan fazla olmamak üzere yönetmelikte belirlenecek süre**; doğruluk, bütünlük ve gizlilik. Parametreler `saklama_suresi_alt_siniri: 1 yil`, `saklama_suresi_ust_siniri: 2 yil` metinle aynı; `kural-dogrula` DEĞİŞMEDİ. Kural kesin sürenin Yönetmelikte olduğunu doğru söylüyor.

## Normlar hiyerarşisi

Kanunun alt sınırı (1 yıl) bağlayıcıdır. Elde edilebilen tek Yönetmelik metni (İnternet Ortamında Yapılan Yayınların Düzenlenmesine Dair Usul ve Esaslar Hakkında Yönetmelik, RG 30/11/2007-26716; **ikincil kopya, 6518/2014 öncesi metin**, güncelliği doğrulanamadı) m.7/1-c'de yer sağlayıcı için **altı ay**, m.8/1-b'de erişim sağlayıcı için bir yıl öngörür. Altı ay, Kanunun 2014'ten beri koyduğu bir yıllık alt sınırın altındadır; normlar hiyerarşisinde Kanun üstündür ve yönetmelik süresi Kanun sınırının altında kalamaz. Bu yüzden ajanın güvenli kabulü **en az bir yıl**dır; güncel Yönetmelik metni (kapıdan; `tr://yonetmelik/…`) alınmadan kesin süre yazılamaz. KVKK ile ilişki: yasal saklama "kanunlarda açıkça öngörülme" (6698 m.5/2-a) dayanağıdır; bu veriler başka amaçla (ör. analitik) kullanılamaz ve süre sonunda silinir/anonimleştirilir (`ilgili`ye kvkk kuralı eklenebilir).

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**; doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Bu kural için doğrulanabilir künye bulunamadı (bakılmadı sayılır).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 5651 m.2, m.5; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://www.alomaliye.com/2007/11/30/internet-ortaminda-yapilan-yayinlarin-duzenlenmesine-dair-usul-ve-esaslar-hakkinda-yonetmelik/ (Yönetmelik m.7–8; ikincil, güncelliği belirsiz)

## Karar: onay

Gerekçe: Alıntı, tanımlar ve alt/üst sınır Kanun metniyle birebir; tetik doğru; kural kesin sürenin yönetmelikte olduğunu dürüstçe belirtiyor. Öneri (zorunlu değil): `yukumluluk`a "yönetmelik süresi Kanunun bir yıllık alt sınırının altına inemez; güncel yönetmelik teyit edilene kadar en az bir yıl esas alınır" cümlesi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 2'den sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): bildirim, ceza ve sınıflandırma cümleleri eklendi, yönetmeliğin metninin doğrulanmadığı yazıldı; süre ve rol cümleleri kısaldı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `a9af432126e43403174b8da27ef4027f9f49f96e1b51354572c522ab3ef10513` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ceza doğru hükme ve muhataba bağlı.** 5651 m.5/6 iki hâli birlikte sayar: yer sağlayıcılık bildiriminde bulunmamak ve Kanundaki yükümlülükleri yerine getirmemek. Metin ikisini de yazar. Cezayı Siber Güvenlik Başkanı verir (m.2/1-c), tutar 100.000–1.000.000 TL'dir, yıllık artış 5326 m.17/7'dedir.
2. **"Bildirimin usulü Kanunda yazmaz" sözü doğru.** Kanun bildirimi yalnız ceza hükmünde anar, yer sağlayıcıların yükümlülüklerine ilişkin esas ve usulleri yönetmeliğe bırakır (m.11/2). m.5/4 sınıflandırmayı bir yetki olarak verir; metin de "farklılaştırabilir" der.
3. **Silinen söz eksik bırakmadı.** "Kanun yalnız alt ve üst sınırı koyar" cümlesi, metinde duran "yönetmelikte belirlenecek süre kadar" kaydını yineliyordu. Tanımlar m.2/1-j ve 2/1-m ile, parametreler (1 yıl, 2 yıl) alıntıyla aynıdır.

Metinde anılan ama dayanaklarda olmayan madde: 5326 m.17/7. Bu madde değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmesi gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5651 m.1–3, 5, 8, 8/A, 11; 5326 m.17. Kuralın 3 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Bu inceleyen kuralı önceki turlarda incelememişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 3'ten sonra değişen yerler: "Yönetmeliğin metni bu katalogda doğrulanmadı" sözünün yerine kayıtların bütünlüğünü ve Yönetmeliğin eskiyen süresini anlatan cümle geldi. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `25c60f159342b844ef1df053e23b116861c1bc477d98e6a4ec1e11a6faba1940` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Bütünlük.** Yönetmelik m.7/1-c "dosya bütünlük değerlerini zaman damgası ile birlikte" saklatır; metin aynı şeyi söyler. Danıştayın kesinleşen iptalleri m.7/1-a'dadır, (c) bendi duruyor.
2. **Süre Kanundan alınıyor.** Yönetmelik altı ay der; 5651 m.5/3 bir yıldan az olamayacağını söyler. Metin çelişkiyi adresin hemen yanında yazar, ajan altı ayı almaz. Parametreler (1 yıl, 2 yıl) değişmedi.
3. **Özne aynı.** Yönetmeliğin yer sağlayıcı tanımı (m.3/1-s) 5651 m.2/1-m'deki tanımla örtüşür.
4. **Ceza.** m.5/6 Kanundaki yükümlülüklere aykırılığı cezalandırır; metin "5651'deki yükümlülüklerini" der ve cezayı Yönetmeliğe yaymaz.

7590 sayılı Kanun yetkileri Siber Güvenlik Başkanlığına geçirdiği için Yönetmeliğin yenilenmesi beklenir; yenilenince adres ve "altı ay" sözü yeniden okunmalıdır.

Metinde anılan ama dayanaklarda olmayan maddeler: 5326 m.17; Yönetmelik m.7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5651 m.2, 3, 5, 10, 11; 5326 m.17; İnternet Ortamında Yapılan Yayınların Düzenlenmesine Dair Usul ve Esaslar Hakkında Yönetmelik (`tr://yonetmelik/11746`; 2026-12-22'de kapıdan alınan metin, Danıştay iptalleri işlenmiş; tamamı okundu); erişim ve yer sağlayıcılara faaliyet belgesi verilmesine ilişkin Yönetmelik (`tr://yonetmelik/11679`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 1/3/2008-26803; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22
