# İnceleme: e_ticaret.mesafeli_sozlesme.on_bilgilendirme

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 852895f3efa73b89ea98ce4f06a2a2865135df08e2980521bcec51cb0cd552a9

## Kapsam ve tetik

Tetik `tum: [elektronik_ticaret: true, b2c_satis: true]`; m.48/2 mesafeli sözleşmede satıcı/sağlayıcıya yüklenir. Kuralın içeriği Kanunun iskeletidir: bilgilendirme **zamanı** (teklifi kabul etmeden önce), **konusu** (yönetmelikte belirlenen hususlar + siparişin ödeme yükümlülüğü doğurduğu), **biçimi** (açık ve anlaşılır) ve **ispat yükü** (satıcıda). Kapsam dışı sözleşmeler (m.48/7 → Yönetmelik m.2) ve finansal hizmetler (m.49, ayrı rejim) bu kuralda yoktur; ajan olgularına göre değerlendirir. Tetik doğru.

## Özet ve parametreler

`yukumluluk` m.48/2'nin birebir doğru özeti; "bilgilendirmenin ayrıntılı kapsamı Kanun metninde değil yönetmelikte belirlenir" uyarısı doğru ve dürüst. Parametre yok; doğru. `kural-dogrula` DEĞİŞMEDİ. Dayanak olarak m.48/7 (yönetmeliğe yetki) eklenmesi isabetli.

## Normlar hiyerarşisi

Asıl uygulama yükü Yönetmelikte: Mesafeli Sözleşmeler Yönetmeliği (RG 27/11/2014-29188; 23/8/2022-31932 değişikliğiyle; ikincil konsolide metin) **m.5** (ön bilgi listesi: temel nitelikler, tüm vergiler dâhil toplam fiyat, ödeme ve teslimat şartları, cayma hakkının koşulları/süresi/usulü ve cayma bildirimi adresi (m.5/1-ğ) vb.; 2022'de aracı hizmet sağlayıcıyı da adlandıracak şekilde yeniden yazıldı), **m.6** (bilginin tüketicinin ödeme yükümlülüğü altına girmesinden hemen önce açıkça ayrıca gösterilmesi; kalıcı veri saklayıcısı), **m.7** (teyit: "aksi hâlde sözleşme kurulmamış sayılır"), **m.8** (siparişin ödeme yükümlülüğü anlamına geldiğinin bildirilmesi). Bunlar Kanunla uyumlu ve onu somutlaştırır; yalnız Yönetmelikte olduğu için kuralda **yok** (kapsam boşluğu; `tr://yonetmelik/…` çözücüsü ve kapı doğrulaması gerekli). 6563 m.3–4 ayrıca birlikte uygulanır (ilgili kurallar bağlı). Hareketli metin: 5/1-(g) vb. bazı hükümler Geçici m.1 ile 1/1/2026'ya ertelenmiş (ikincil).

## İçtihat ve Kurul kararları

- Bedesten/kapı ve Tüketici Hakem Heyeti taraması **bakılmadı**; doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Bu kural için doğrulanabilir künye bulunamadı (bakılmadı sayılır).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6502 m.48; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://alomaliye.com/2014/11/27/mesafeli-sozlesmeler-yonetmeligi/ (MSY m.5–8; ikincil)
- https://www.alomaliye.com/2022/08/23/mesafeli-sozlesmeler-yonetmeliginde-degisiklik-23-08-2022/ (2022 değişikliği; ikincil)

## Karar: onay

Gerekçe: Kanun iskeleti doğru ve eksiksiz aktarılmış; Yönetmelik yükünün kuralda olmadığı açıkça belirtilmiş (yanlış bilgi yok); tetik doğru. Kapsam boşluğu (Yönetmelik m.5–8) ayrı yazımla kapatılmalıdır (özet dosyasında).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 3 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 2'den sonra değişen yerler: tetik; yönetmelik, mesafeli sözleşmenin tanımı, finansal hizmetler, aracı ve ceza cümleleri. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `6be5166eb5bffef448836b55bfa21cdf4bba4cafa8ba48dcef6b995a01a3f476` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Çekirdek doğru.** Değişmeyen iki cümle m.48/2 ile aynıdır: teklif kabul edilmeden önce, açık ve anlaşılır, ödeme yükümlülüğünü de söyleyen bilgilendirme; ispat yükü satıcı veya sağlayıcıda.
2. **Aracının sorumluluğu.** m.48/6-a aracıyı ön bilgilendirmenin yapılmasından, teyidinden ve ispatından müteselsilen sorumlu tutar ve bu bentte ayrık yoktur; metin de ayrık yazmaz. Veri girişine ilişkin ayrık (b) bendindedir ve kardeş kuraldadır.
3. **Finansal hizmetler.** Bilgilendirme m.49/2'de, şartların tüketiciye iletilmesi m.49/3'tedir; gönderme doğrudur.
4. **Yönetmeliğe bırakılanlar.** m.48/2 bilgilendirmenin ayrıntısını, m.48/7 kapsam dışı sözleşmeleri yönetmeliğe bırakır. Metin ikisini de söyler ve yönetmeliğin doğrulanmadığını yazar.
5. **Tetik.** m.48/1 tüketici ister, m.48/6 aracıyı da yükümlü tutar. Yeni tetik satıcının kendi mağazasında ve tüketiciye satış yapılan pazaryerinde döner; `b2c_satis: false` olan işletmeler arası satışta dönmez.
6. **Ceza.** m.77/1-a 48 inci maddenin ikinci ve altıncı fıkraları ile 49 uncu maddeyi sayar ve "aykırılığı tespit edilen her bir işlem veya sözleşme için" 2.200 TL öngörür. Tutar nispi değildir, bu yüzden 5326 m.17/7 ile her yıl artar. Yıllık toplamın sınırı için m.77/19'a gönderme doğrudur.

Metinde anılan ama dayanaklarda olmayan maddeler: m.49, 77 ve 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.3, 48, 49, 77; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 3) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 3'ten sonra (ara surum 4 onaylanmamıştı) değişen yerler: kapsam dışı sözleşmeler ve adresteki metnin tarihi, bilgi listesinin ve öbür ödevlerin yeri, yolcu taşıma, finansal hizmetlerin yönetmeliği. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `89b6aee59fa5009263f2509187b17a0349e93eb5b8e3f363bb7f6ba1b8cd5908` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek de Yönetmelik m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Cümle listenin tamamına gönderir, örnekleri tam liste gibi sunmaz. Adresteki metnin 10/8/2024 tarihli olduğunu ve 1/1/2026'da yürürlüğe giren değişikliğin orada olmadığını söyler; değişikliğin kaynağının ikincil olduğunu da yazar. Cümle dört mesafeli sözleşme kuralında bire bir aynıdır.
2. **Yolcu taşıma.** m.2/2-h, m.5/1-a, b ve d'deki bilgi verme yükümlülüğü ile m.18 ve 19'u saklı tutar. Metin bilgi bentlerini adıyla yazar; m.18–19 için "bazı yükümlülükler sürer" deyip listeye gönderir. Yanlış söz yok.
3. **Listenin ve ödevlerin yeri.** Bilgilendirilecek hususlar m.5/1'de, yöntem m.6'da, teyit m.7'de, ödeme yükümlülüğü uyarısı ile telefonla satışın ödevi m.8'dedir. Metin (g) ve (k) bentlerinin sonradan değiştiğini söyler.
4. **Finansal hizmetler.** Bilgilendirme 6502 m.49/2–3'te, yönetmeliğe yetki m.49/7'dedir; `tr://yonetmelik/20495` doğru düzenlemedir.
5. **Ceza.** 6502 m.77/1-a, 48 inci maddenin ikinci, altıncı ve yedinci fıkraları ile 49 uncu maddeyi sayar. Yedinci fıkra yönetmeliğe yetki veren fıkradır; bu yüzden "Aykırılıkta" sözünün Yönetmelikteki ayrıntıyı da kapsaması doğrudur.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği m.2, 5–8. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.3, 48, 49, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 10/8/2024-32628; tamamı okundu; 24/5/2025-32909 değişikliği bu metinde yok, ne getirdiği ikincil kaynaktan biliniyor); Finansal Hizmetlere İlişkin Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20495`; aynı gün alınan metin, işlenmiş son değişiklik 31/12/2024-32769; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-28); surum 7 metnini yazan ajandan ayrıdır. Surum 6'daki bulguyu ve düzeltme önerisini bu inceleyen yazdı, metni başka ajan yazdı. Yazarın raporu okunmadı; bu nota bıraktığı bekleme bölümü okundu, yerini bu bölüm aldı.
- Kapsam: surum 5'ten sonra (surum 6 onaylanmadı) yalnız `yukumluluk` değişti: kapsam cümlesi, m.5/1-g ve k'nin içeriği, iade masrafı. Başka alanın değişmediği `e905b8b6` ile alan karşılaştırmasıyla görüldü. Yönetmelik hakkındaki her cümle, anılan madde metinde açılarak denetlendi.
- İncelenen özet: `26a257a281af920ab351274d557b35190fa99cf53f69c1cc473160d4f4808c98` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Adresteki metnin eski olduğu sözü kalktı: resmî birleştirilmiş metinde 1/1/2026 değişikliği vardır, m.2/2 ise önceki metinle aynıdır.
2. **Değişen iki bent.** (g) ve (k) 24/5/2025-32909 ile değişti, 1/1/2026'da yürürlüğe girdi (dipnot 4). (g)'nin dört ögesi (şartlar, süre, usul, taşıyıcı bilgisi) ve «cayma hakkı varsa» kaydı metindeki gibidir. (k) hakem heyetini ve arabuluculuk şartıyla tüketici mahkemesini söyler; 6502 m.73/A göndermesi bendin kendisindedir.
3. **İade masrafı.** Surum 6 yalnız «taşıyıcı belirtilmemişse istenemez» diyordu; tersinden, belirtilince istenebileceği okunuyordu ve bu, kalkan düzenin ta kendisiydi. Surum 7 m.12/5'in iki durumunu birden söylüyor.
4. **Öbür ödevlerin yeri.** Yöntem m.6'da, teyit m.7'de, ödeme yükümlülüğü uyarısı ile telefonla satışın ödevi m.8'dedir. Yolcu taşımada m.5/1-a, b ve d'nin sürdüğü m.2/2-h'dedir.

Açık kalan: tüketici mahkemesinden önce arabulucuya başvurma şartının ayrıkları Kanundadır; kuralda yazılı değildir ve bu turda bakılmadı.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 73/A, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği m.2, 5–8, 12. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`), mevzuat.gov.tr'nin birleştirilmiş metni, 2026-12-28'de alındı; işlenmiş son değişiklik 24/5/2025-32909 (dipnot 4: yürürlük 1/1/2026); tamamı okundu. 10/8/2024-32628'e kadar işlenmiş önceki metin (2026-12-22'de kapıdan alındı) ile satır satır karşılaştırıldı: değişen yerler m.5/1-g ve k, m.12/4–5, m.13/3, m.15/1-ı, i, j ve k, dipnot 4 ve değişiklik tablosudur. Kanuna dayanan cümleler ve alıntılar değişmediği için 6502 bu turda yeniden okunmadı; `kural-dogrula` koşulmadı. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-28

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-28); surum 8 metnini yazan ajandan ayrıdır. Yazarın raporu okunmadı.
- Kapsam: surum 7'den sonra yalnız `yukumluluk` değişti: satıcının üç yıllık kaydı ve on yıllık süreye gönderme eklendi. Başka alanın değişmediği `5b7c1bd5` ile farkta görüldü. Kuralın bütünü de Kanunun ve Yönetmeliğin metniyle karşılaştırıldı.
- İncelenen özet: `adde5a9fbf71cb068ea118f4bc0964ef44573e15478bf68daa31db3602cec58b` (`kurallar.mjs --ozet` çıktısı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Üç yıl satıcıyı bağlar.** Mesafeli Sözleşmeler Yönetmeliği m.20/1 satıcı veya sağlayıcıya seslenir; cayma hakkı, bilgilendirme, teslimat ve öbür yükümlülüklere dair her işlemin bilgi ve belgesini sayar. Cümle muhatabı, konuyu ve süreyi aynen taşıyor. Aracının üç yılı (m.12/A-5, 20/2) kardeş kuraldadır; iki muhatap karışmıyor.
2. **On yıl ayrıca işler.** 6563 m.11/3 hizmet sağlayıcıyı on yılla bağlar; anılan kural `elektronik_ticaret` ya da `aracilik_hizmeti` doğruyken bu kuralla birlikte döner.
3. **Kapsam dışı sözleşmede üç yıl da uygulanmaz.** m.2/2 Yönetmeliğin bütününü dışarıda bırakır. Kural listeye bakılmasını baştan ister; banka ve cüzdan profilinde de döner, metni finansal hizmeti m.49'a gönderir.
4. **Kalan cümleler** m.5/1-g ve k, m.6–8, m.12/5 ve 6502 m.48, 49, 73/A, 77 ile yeniden karşılaştırıldı; fark yok.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): «on yıllık süre ayrıca işler» yerine «iki süre de dolmadan silinmez» daha açıktır.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 73/A, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği m.2, 5–8, 12, 20. Bunlar değişirse kuralın parmak izi bunu göstermez.

Bakılan kaynaklar: yerel CC0 tohum (commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.48, 49, 73/A, 77; 6563 m.11; 5326 m.17. 6502'nin 2026-12-28'de alınan güncel metni (bu maddeler tohumla satır satır aynı). Mesafeli Sözleşmeler Yönetmeliği'nin aynı gün alınan resmî birleştirilmiş metni, son değişiklik 24/5/2025-32909; tamamı okundu. `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. İçtihat taranmadı, `kismi` sürüyor. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-28

## Bağımsız yeniden inceleme (surum 9, ikinci tur)

- İnceleyen: claude-sonnet-5-6 (2026-12-28); metni yazan ajandan ayrıdır. Yazarın raporu okunmadı.
- İncelenen özet: `852895f3efa73b89ea98ce4f06a2a2865135df08e2980521bcec51cb0cd552a9` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Surum 8'den bu yana tek değişiklik «kayıt iki süre de dolmadan silinmez» (bu nottaki önceki öneri). Kuralın bütünü ayrıca m.48/1–2, 48/6-a, 48/7, 49, 73/A, 77 ve Yönetmelik m.2, 5–8, 12, 20 ile yeniden karşılaştırıldı; fark yok.

Tetik (`b2c_satis` ile `elektronik_ticaret` ya da `aracilik_hizmeti`, ifade elle yürütüldü): tüketiciye satan mağaza, yazılım aboneliği firması ve pazaryeri döner; yalnız işletmelere satan platform dönmez; yalnız ilan sitesi döner (yükümlü olarak satıcı veya sağlayıcıyı anlatır); banka ve cüzdan döner, metin finansal hizmeti m.49'a gönderir.

Bakılan kaynaklar: 6502'nin 2026-12-28'de alınan resmî metni; Mesafeli Sözleşmeler Yönetmeliği'nin resmî birleştirilmiş metni (tamamı). İçtihat ve Kurul kararı taranmadı; `celiski_taramasi: kismi` yalnız eldeki mevzuat metinleriyle yapılan karşılaştırmadır. Hiçbir siteye gidilmedi.
