# İnceleme: e_ticaret.mesafeli_sozlesme.cayma_hakki

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 603862d46228a7f97a4f54e1c600bb5576327c5509b4e9f0e3272d4a151deac2

## Kapsam ve tetik

Tetik `tum: [elektronik_ticaret: true, b2c_satis: true]`. m.48/4 her **mesafeli sözleşme**ye (tüketici × satıcı/sağlayıcı) uygulanır; telefon/katalog gibi çevrim içi olmayan mesafeli satışlar `elektronik_ticaret` alanına girmez (yazılım projesi için kabul edilebilir dar kapsam). B2B satışta tüketici yoktur: tetik doğru dışlıyor. Satıcı sıfatı ticari/mesleki amaçla hareket etmeyi ister (m.3/1-i, ı); bireysel ikinci el satış kapsam dışıdır — ajan olgulara göre değerlendirir.

**Kapsam dışı/istisna sözleşmeler Kanunda değil Yönetmelikte** (m.48/7): Mesafeli Sözleşmeler Yönetmeliği m.15/1 (ikincil konsolide metin): özellikle dijital proje için **(ğ) "elektronik ortamda anında ifa edilen hizmetler veya tüketiciye anında teslim edilen gayrimaddi mallar"** ve **(h) "cayma hakkı süresi sona ermeden önce, tüketicinin onayı ile ifasına başlanan hizmetler"**; (e) ambalajı açılmış dijital içerik/yazılım/ses-görüntü kayıtları; 2022 değişikliğiyle eklenen (ı)–(k) bentleri Geçici m.1 ile 1/1/2026'ya ertelenmiştir (ikincil: bugün yürürlükte olduğu varsayılır, kapıdan doğrulanmalı). Kural bu istisnaları sayısal olarak yazmıyor ama dijital içerik için "yönetmeliğe ayrıca bakılmalı" uyarısı veriyor; yanlış değil.

## Özet ve parametreler

`yukumluluk` m.48/4'ün doğru özeti: 14 gün gerekçesiz ve cezai şartsız cayma; bildirimin süre içinde yöneltilmesi yeterli; bilgilendirmenin ispatı satıcıda; yeterli bilgilendirme yoksa 14 günlük süreyle bağlı olmama ve "cayma süresinin bittiği tarihten itibaren bir yıl" mutlak sınırı; mutat kullanım nedeniyle sorumsuzluk. Parametreler: `cayma_suresi: 14 gun` ve `bilgilendirme_eksikliginde_mutlak_sure: 1 yil` (başlangıç: cayma süresinin bittiği tarih) metinle aynı; `kural-dogrula` DEĞİŞMEDİ. Cayma süresinin başlangıcı Kanunda yok: Yönetmelik m.9 (hizmette sözleşmenin kurulduğu gün; malda tüketicinin/belirlediği üçüncü kişinin teslim aldığı gün; ikincil). İade: Yönetmelik m.12, tahsil edilen tüm ödemeler 14 gün içinde (ikincil). Hizmetin ifasına başlandıktan sonra caymada orantılı bedel hükmü de Yönetmeliktedir (ikincil, kuralda yok).

`dijital_icerik` notu: 6502 m.3/1-h "elektronik ortamda kullanılmak üzere hazırlanan yazılım, ses, görüntü ve benzeri her türlü gayri maddi malları" **mal** sayar (tohum metni); dolayısıyla bunların satışında m.48/4 ve Yönetmelik m.15/1-(ğ) birlikte okunur.

## Normlar hiyerarşisi

Kanun m.48/4 üst norm; Yönetmelik süre başlangıcı, iade, istisnalar ve bildirim şeklini düzenler ve m.48/7 ile yetkilidir. Kanunun 14 günlük süresini Yönetmelik değiştiremez; istisnaların (ğ, h) kanuni dayanağı m.48/7'dir (yetki). Yönetmelik hükümleri hâlen hareketli (2022 değişikliği, Geçici m.1, 2025 değişikliği ve 1/1/2026 yürürlüğü — ikincil kaynak): kuralın metne gömmeyip "yönetmeliğe bak" demesi bu yüzden isabetli.

## İçtihat ve Kurul kararları

- Bedesten/kapı ve Tüketici Hakem Heyeti taraması **bakılmadı**. Açık aramada (ikincil, doğrulanamadı) Yargıtay'ın cep telefonunun paketi açılmış olsa da (e) bendi kapsamında olmadığı ve 14 günlük caymanın uygulanabileceği yönünde karar verdiği haberi çıktı: https://www.ntv.com.tr/turkiye/yargitaydan-paketi-acilarak-kullanilan-cep-telefonunun-iadesine-iliskin-karar,ac9fSrazNUO-ffWMFFq06g (künye ve karar numarası doğrulanmadı).
- Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Mesafeli satış ve cayma üzerine doğrulanabilir tek künye bulunamadı; DergiPark sonuçları (ör. https://dergipark.org.tr/en/download/article-file/3449679) açılmadı. Bakılmadı sayılır.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6502 m.3, m.48; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://alomaliye.com/2014/11/27/mesafeli-sozlesmeler-yonetmeligi/ (MSY m.9, m.11–12, m.15; 23/8/2022 değişiklikleriyle; ikincil)
- https://www.alomaliye.com/2022/08/23/mesafeli-sozlesmeler-yonetmeliginde-degisiklik-23-08-2022/ (2022 değişiklikleri; ikincil)
- https://bilalalyar.av.tr/mesafeli-satis-sozlesmesi/ (2026 rehberi: m.15 içermiyor, yararsız çıktı)

## Karar: onay

Gerekçe: Kanun çerçevesi, 14 gün ve 1 yıl parametreleri birebir; tetik B2B'yi doğru dışlıyor; dijital içerik uyarısı yerinde. Öneri (zorunlu değil; uygulanırsa Kural-ozeti değişir): `yukumluluk`taki dijital içerik cümlesine "Yönetmelik m.15/1-(ğ) ve (h) (ikincil kaynak; kapıdan doğrulanmadı)" ve "6502 m.3/1-h uyarınca yazılım/ses/görüntü gibi gayrimaddi mallar 'mal'dır" eklenmesi; kapıdan alınabildiğinde Yönetmelik m.9 (süre başlangıcı) ve m.15 dayanak olarak eklenmesi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 3 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 2'den sonra değişen tek yer: dijital içerik cümlesinin parantezi ("metni bu katalogda doğrulanmadı"). Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `ecc482c18e6ae4d27a58ff3bcacf3e1ceada8772c77e4fbf818318e22d3693c8` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Söz doğru.** 6502 m.48/7 kapsam dışı sözleşmeleri ve cayma hakkının uygulama esaslarını yönetmeliğe bırakır; katalogda bu yönetmeliğe dayanan doğrulanmış alıntı yoktur.
2. **Yanlış iş riski yok.** Cümle dijital içerikte cayma hakkının bulunmadığını söylemez, ajanı yönetmeliğe yollar. m.48/4'ün on dört günlük süresi ve bir yıllık sınırı değişmedi.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.48/4, 48/7; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 3'ten sonra değişen yerler: tetik; yönetmeliğe bırakılan konular, mesafeli sözleşmenin tanımı, finansal hizmetler, yükümlü ve aracı, dijital içerik ve ceza cümleleri. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `8056d0e5d0d35f743be8a58c7f275fab4d74fe1d60787da31c53ce3b4491f30a` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Çekirdek değişmedi ve doğru.** m.48/4'ün altı cümlesi de metindedir: on dört gün, gerekçesiz ve cezai şartsız; bildirimin süresinde yöneltilmesinin yeterliliği; ispat yükü; bilgilendirme eksikse süreyle bağlı olmama; bir yıllık son sınır; mutat kullanım. İki parametre de aynıdır.
2. **Kapsam dışı sözleşme ile cayma istisnası ayrıldı.** m.48/7 "kapsam dışı sözleşmeler" ile "cayma hakkı"nı ayrı ayrı yönetmeliğe bırakır; surum 3 ikisini parantezle bir tutuyordu.
3. **Finansal hizmetler.** Sayılan altı tür m.49/1'dedir. m.49/5 cayma süresini on dört gün diye belirler; sigorta ve bireysel emeklilikte cayma süresi için diğer mevzuatın tüketici lehine hükümlerini uygular. Metin ikisini de yazar.
4. **Aracının sorumluluğu.** m.48/6-d bedel tahsil eden aracıyı cayma hakkına ilişkin yükümlülüklerden de müteselsilen sorumlu tutar; bedelin teslim veya ifadan sonra aktarılması ayrığı yazılıdır. m.11 ve 15 ayrığı ayıplı mal ve hizmete ilişkindir, kardeş kuraldadır.
5. **Tetik.** m.48/1 tüketici ister, m.48/6 aracıyı da yükümlü tutar. Yeni tetik satıcının kendi mağazasında ve tüketiciye satış yapılan pazaryerinde döner; `b2c_satis: false` olan işletmeler arası satışta dönmez.
6. **Ceza.** m.77/1-a 48 inci maddenin dördüncü ve altıncı fıkraları ile 49 uncu maddeyi sayar ve "aykırılığı tespit edilen her bir işlem veya sözleşme için" 2.200 TL öngörür. Tutar nispi değildir, bu yüzden 5326 m.17/7 ile her yıl artar. Yıllık toplamın sınırı için m.77/19'a gönderme doğrudur.

Metinde anılan ama dayanaklarda olmayan maddeler: m.49, 77 ve 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.3, 11, 15, 48, 49, 77; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Anayasa Mahkemesi kararı okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 4) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 4'ten sonra (ara surum 5 onaylanmamıştı) değişen yerler: kapsam dışı sözleşmeler ve adresteki metnin tarihi, cayma hakkının kullanılamadığı sözleşmeler, kalkan telefon ve bilgisayar istisnası, ayrıntıların yeri, finansal hizmetlerde cayılamayan sözleşmeler. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `933dad187731779fc57dd442113fbaf331253ed7d59f7611637e58748a9f5127` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek de Yönetmelik m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Cümle listenin tamamına gönderir, örnekleri tam liste gibi sunmaz. Adresteki metnin 10/8/2024 tarihli olduğunu ve 1/1/2026'da yürürlüğe giren değişikliğin orada olmadığını söyler; değişikliğin kaynağının ikincil olduğunu da yazar. Cümle dört mesafeli sözleşme kuralında bire bir aynıdır.
2. **Cayma istisnaları.** Yönetmelik m.15/1 "Taraflarca aksi kararlaştırılmadıkça" diye başlar; metin bu kaydı korur. (ğ) ve (h) bentlerinin sözü aynıdır, dijital içerik ve hizmet satan projeye en yakın iki bent bunlardır. Metin "ör." der ve listenin tamamını adresler.
3. **Kalkan istisna.** Cep telefonu, akıllı saat, tablet ve bilgisayar istisnası (m.15/1-i) adresteki metinde hâlâ görünür. Kural, değişikliğin onu kaldırdığını ve bunun ikincil kaynaktan bilindiğini yazar; ajan eski bende dayanmaz.
4. **Ayrıntıların yeri.** Sürenin başlangıcı m.9'da, bildirim m.11'de, iade m.12'de, malın geri gönderilmesi m.13'tedir. Sonradan değişen m.12/4–5 ile kalkan m.13/3 ayrıca belirtilmiştir.
5. **Finansal hizmetler.** On dört gün ile sigorta ve bireysel emeklilik ayrığı 6502 m.49/5'te, finansal hizmetler yönetmeliğinde (`tr://yonetmelik/20495`) m.8/1'dedir. Cayılamayan sözleşme örnekleri aynı yönetmeliğin m.13/1'indedir: döviz (a-1), devredilebilir menkul kıymetler (a-3), konut finansmanı (ç).
6. **Ceza.** 6502 m.77/1-a, 48 inci maddenin dördüncü, altıncı ve yedinci fıkraları ile 49 uncu maddeyi sayar. Yedinci fıkra yönetmeliğe yetki veren fıkradır; "Aykırılıkta" sözü bu yüzden doğrudur.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği m.2, 9, 11–13, 15; Finansal Hizmetlere İlişkin Mesafeli Sözleşmeler Yönetmeliği m.13. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.3, 48, 49, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 10/8/2024-32628; tamamı okundu; 24/5/2025-32909 değişikliği bu metinde yok, ne getirdiği ikincil kaynaktan biliniyor); Finansal Hizmetlere İlişkin Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20495`; aynı gün alınan metin, işlenmiş son değişiklik 31/12/2024-32769; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ve değişikliği öneren ajandan ayrıdır. Bu kurala daha önce bulgu ya da öneri yazmadı. Bu bölüm yalnız surum 7'nin farkını onaylar; kuralın kalanını surum 6 bölümünde başka bir denetçi onayladı. Önce kural ile düzenlemenin tamamı, karardan sonra yazarın raporu okundu; karar değişmedi.
- Kapsam: surum 6'dan sonra yalnız `yukumluluk` değişti (`b39e44f` ile alan karşılaştırması). Finansal hizmetlerde cayılamayan sözleşmeler "gibi" ile değil, "m.13'te saydığı sözleşmelerde (ör. döviz, menkul kıymet, konut finansmanı)" diye yazılıyor.
- İncelenen özet: `4f371ec22dd3dd41c17f4e40dc4969e6df1770f5ef0a78801d76bf7c132f6853` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Liste artık maddeye bağlı.** "Gibi", m.13'te olmayan bir sözleşmeyi de (ör. taşıt kredisi) cayılamaz gösterebilirdi. Yeni söz yalnız Yönetmeliğin (`tr://yonetmelik/20495`) m.13'te saydıklarını kapsıyor.
2. **Üç örnek de m.13/1'de:** döviz işlemleri (a-1), devredilebilir menkul kıymetler (a-3), konut finansmanı sözleşmeleri (ç).
3. **6502 m.49/5'in sınırı yerinde.** Süre on dört gündür; sigorta ve bireysel emeklilikte yalnız cayma süresi için diğer mevzuatın tüketici lehine hükümleri uygulanır. Cayılamayan sözleşmeler Kanunda değil, m.49/7'nin yetki verdiği Yönetmeliktedir; kural da oraya bağlıyor.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): döviz ve menkul kıymet örnekleri, m.13/1-a'nın ölçütünü taşımıyor: "bedeli finansal piyasadaki dalgalanmalara bağlı olarak sağlayıcının kontrolü dışında değişen" hizmet. Ajan, yatırım ya da döviz hesabı açma sözleşmesini de cayılamaz sanabilir; oysa ardışık işlemlerde Yönetmelik yalnız ilk anlaşmaya uygulanır (m.2/2). Cümlenin kapsamını m.13 çizdiği için engel değil.

Metinde anılan ama dayanaklarda olmayan maddeler surum 6 bölümündekilerle aynıdır; bu fark için Finansal Hizmetlere İlişkin Mesafeli Sözleşmeler Yönetmeliği m.13'ün izlenmesi yeter.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.48, 49. 2026-12-22'de kapıdan alınan metin: Finansal Hizmetlere İlişkin Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20495`, işlenmiş son değişiklik 31/12/2024-32769), tamamı; tazelik taramasında güncel çıktı (ikincil kaynak). Kuralın 4 alıntısının hepsi 6502 m.48'de birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 9)

- İnceleyen: claude-opus-5-6 (2026-12-28); surum 9 metnini yazan ajandan ayrıdır. Surum 8'de iki bulguyu ve düzeltme önerisini bu inceleyen yazdı, metni başka ajan yazdı. Yazarın raporu okunmadı; bu nota bıraktığı bekleme bölümü okundu, yerini bu bölüm aldı.
- Kapsam: surum 7'den sonra (surum 8 onaylanmadı) yalnız `yukumluluk` değişti: kapsam cümlesi, kalkan ve iptal edilen istisnalar, iade masrafı, geri ödemenin biçimi. Başka alanın değişmediği `e905b8b6` ile alan karşılaştırmasıyla görüldü. Yönetmelik hakkındaki her cümle, anılan madde metinde açılarak denetlendi.
- İncelenen özet: `603862d46228a7f97a4f54e1c600bb5576327c5509b4e9f0e3272d4a151deac2` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Adresteki metnin eski olduğu sözü kalktı: resmî birleştirilmiş metinde 1/1/2026 değişikliği vardır, m.2/2 ise önceki metinle aynıdır.
2. **Hiç uygulanmadan kalkan iki hüküm.** m.13/3 ile m.15/1-i 23/8/2022'de eklendi, yürürlükleri 1/1/2024'e bırakıldı (dipnot 2). Aynı gün yürürlüğe giren geçici m.1/1 (dipnot 3), m.13/3'ü (ç) ve m.15/1-i'yi (d) 1/1/2026'ya kadar uygulatmadı; 24/5/2025-32909 ikisini de 1/1/2026'da kaldırdı (dipnot 4). Metnin bugünkü sözüne göre arada uygulandıkları gün yoktur (geçici maddedeki tarih 10/8/2024-32628 ile değişti; önceki tarih iki metinde de yazmıyor). İkisinin ne dediği önceki metinden okundu; kural doğru aktarıyor.
3. **Danıştay'ın iptali.** Daire, tarih, esas ve karar numarası m.15/1-ı, j ve k'nin içindeki notla aynıdır; üç bendin konusu da oradaki sözle uyumludur. Bu üç bent için «hiç uygulanmadı» denmiyor, doğrusu da budur: geçici m.1'in süresi iptalden önce, 1/1/2026'da doldu.
4. **İade masrafı.** m.12/5: satıcının belirttiği taşıyıcıyla yapılan iadede de taşıyıcı hiç belirtilmemişse de masraf tüketiciden istenemez; şube yoksa malı satıcı aldırır. Kural üçünü de söylüyor.
5. **Geri ödeme.** m.12/4: tüketicinin kullandığı ödeme aracına uygun, masrafsız ve tek seferde. Kural aynısını söylüyor.
6. **Cayma istisnaları ve ayrıntıların yeri.** «Aksi kararlaştırılmadıkça» kaydı ile (ğ) ve (h) bentleri m.15/1'dedir; sürenin başlangıcı m.9'da, bildirim ve iade m.11–13'tedir.

Açık kalanlar: tüketici öngörülenden başka bir taşıyıcı seçerse masrafı kimin ödeyeceğini yeni metin düzenlemiyor, kuralın susması doğrudur. Danıştay kararının kendisi okunmadı; kesinleşip kesinleşmediği bilinmiyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği m.2, 9, 11–13, 15 ve geçici m.1; Finansal Hizmetlere İlişkin Mesafeli Sözleşmeler Yönetmeliği m.13. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`), mevzuat.gov.tr'nin birleştirilmiş metni, 2026-12-28'de alındı; işlenmiş son değişiklik 24/5/2025-32909 (dipnot 4: yürürlük 1/1/2026); tamamı okundu. 10/8/2024-32628'e kadar işlenmiş önceki metin (2026-12-22'de kapıdan alındı) ile satır satır karşılaştırıldı: değişen yerler m.5/1-g ve k, m.12/4–5, m.13/3, m.15/1-ı, i, j ve k, dipnot 4 ve değişiklik tablosudur. Kanuna dayanan cümleler ve alıntılar değişmediği için 6502 bu turda yeniden okunmadı; `kural-dogrula` koşulmadı. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-28
