# İnceleme: e_ticaret.mesafeli_sozlesme.ifa_suresi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 079ef39e046ee399e026daa162c9ac285e165b459a19a26a9a0b17538c1c479a

## Kapsam ve tetik

Tetik `tum: [elektronik_ticaret: true, b2c_satis: true]`; m.48/3 mesafeli sözleşmede satıcı/sağlayıcıya yüklenir (B2C). Kanuni istisna: "tüketicinin isteği veya kişisel ihtiyaçları doğrultusunda hazırlanan mallara ilişkin sözleşmeler" yalnız **otuz günlük üst sınırdan** muaftır, ifa yükümlülüğünden değil — kural bunu açıkça yazıyor (doğru). Tetik doğru.

**Yazarın bayrağı: dijital içerik/hizmet "mal" mı? — karar.** 6502 m.3/1-h (tohum metni): "Mal: alışverişe konu olan; taşınır eşya, konut veya tatil amaçlı taşınmaz mallar ile **elektronik ortamda kullanılmak üzere hazırlanan yazılım, ses, görüntü ve benzeri her türlü gayri maddi malları**"; m.3/1-d "Hizmet: … mal sağlama dışındaki her türlü tüketici işlemi". Sonuç: (i) yazılım, e-kitap, müzik, video gibi dijital **içerik "mal"dır**; otuz günlük üst sınır bunların satışına da uygulanır (anında teslimde pratik sonucu yoktur; ön sipariş/lisans anahtarı sonradan gönderilen satışta vardır); (ii) erişim/abonelik/SaaS/akış gibi **dijital hizmet "hizmet"tir**: otuz gün sınırı değil, yalnız "taahhüt edilen süre içinde ifa" uygulanır. Yazılım lisansı ile hizmet ayrımı olguya bağlıdır (ajan değerlendirir). Bu çözüm Kanun metnindedir (kuralda dayanak olarak eksik).

## Özet ve parametreler

`yukumluluk` m.48/3'ün doğru özeti: sipariş ulaşınca taahhüt edilen sürede ifa; malda her hâlükârda 30 gün; sürede ifa edilmezse tüketici sözleşmeyi feshedebilir (7392/7 ile değişen cümle). Parametre `mal_satisinda_ifa_suresi_ust_siniri: 30 gun`, `olcum_baslangici: siparisin_saticiya_ulastigi_an` Kanun lafzıyla ("siparişinin kendisine ulaştığı andan") aynı; `kural-dogrula` DEĞİŞMEDİ. Çözülmemiş inceleme notu ("dijital … incelemede ele alınmalı") yukarıdaki kararla çözülür ve metinde kalmamalıdır.

## Normlar hiyerarşisi

Kanun m.48/3 üst norm; Mesafeli Sözleşmeler Yönetmeliği m.16 (2022 değişikliğiyle; ikincil): m.16/1 teslim ve 30 gün, **m.16/4 ifanın imkânsızlaşması hâlinde satıcı (ve bedeli tahsil eden aracı) tüketiciye üç gün içinde bildirir ve ödenen bedeli 14 gün içinde iade eder; stok yokluğu imkânsızlık sayılmaz** — sayısal, tüketici lehine ve kuralda **yok** (kapı doğrulaması gerekir). Kanunla çelişmez, tamamlar.

## İçtihat ve Kurul kararları

- Bedesten/kapı ve Tüketici Hakem Heyeti taraması **bakılmadı**; m.48/3'e özgü doğrulanabilir karar bulunamadı. Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Doğar, M., "7392 Sayılı Kanun'un Ön Ödemeli Konut Satışı ve Mesafeli Sözleşmeler Bakımından Getirdiği Değişiklikler", Necmettin Erbakan Üniversitesi Hukuk Fakültesi Dergisi, 2022 (arama özeti; link doğrulanamadı; m.48/3 değişikliğini de ele aldığı varsayımı doğrulanmadı).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6502 m.3, m.48; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası). Önerilen yeni dayanak alıntıları (m.3/1-h, m.3/1-d) scratch kopyada `kural-dogrula` ile birebir doğrulandı.
- https://www.alomaliye.com/2022/08/23/mesafeli-sozlesmeler-yonetmeliginde-degisiklik-23-08-2022/ (MSY m.16; ikincil)

## Karar: onay

(İlk inceleme kararı `duzelt` idi (08c1d28); istenen değişiklikler b3adb81'de uygulandı ve 2026-12-21 tarihli yeniden incelemede doğrulandı — bkz. `## Yeniden inceleme`. Aşağıdaki gerekçe ve liste ilk incelemenin tarihsel kaydıdır.)

Gerekçe: Kanun aktarımı ve 30 gün parametresi doğru; ancak yükümlülük metninde çözülmemiş bir inceleme notu ("incelemede ele alınmalı") kalmış ve cevabı Kanunun kendi tanımındadır. Somut değişiklik (`surum: 3`):

1. `yukumluluk`taki son cümleyi (dijital … "mal" sayılıp sayılmadığı …) şu metinle değiştir: "6502 m.3/1-h uyarınca elektronik ortamda kullanılmak üzere hazırlanan yazılım, ses, görüntü ve benzeri gayri maddi mallar 'mal'dır; otuz günlük üst sınır bunların satışına da uygulanır. Mal sağlama dışındaki her türlü tüketici işlemi (m.3/1-d; ör. dijital hizmete erişim, abonelik) 'hizmet'tir ve yalnız taahhüt edilen süre içinde ifa gerekir. Bir yazılım satışı mı hizmet sunumu mu olduğu ayrımı olguya bağlıdır; ajan kendi olgularına göre değerlendirir."
2. `dayanaklar`a ekle (scratch kopyada `kural-dogrula` ile birebir doğrulandı; `tertip: "5"`, damga alanları `kural-dogrula` yazar):
   ```yaml
   - tr_uri: "tr://kanun/6502/m3/f1/b-h"
     alinti: "Mal: Alışverişe konu olan; taşınır eşya, konut veya tatil amaçlı taşınmaz mallar ile elektronik ortamda kullanılmak üzere hazırlanan yazılım, ses, görüntü ve benzeri her türlü gayri maddi malları,"
   - tr_uri: "tr://kanun/6502/m3/f1/b-d"
     alinti: "Hizmet: Bir ücret veya menfaat karşılığında yapılan ya da yapılması taahhüt edilen mal sağlama dışındaki her türlü tüketici işleminin konusunu,"
   ```
3. (Zorunlu değil) Yönetmelik m.16/4 (3 gün bildirim, 14 gün iade) kapıdan alıntılanabildiğinde ayrı dayanak/parametre olarak eklenir.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Yeniden inceleme (2026-12-21)

Sonuç: **onay** (b3adb81'deki düzeltme ilk incelemenin istediğini doğru uyguluyor; yeni hata bulunmadı). Önceki karar: duzelt (08c1d28). Kural-ozeti satırı b3adb81 sürümüne göre yenilendi.

- Uygulanan: `surum: 3`. Çözülmemiş "dijital içerik mal mı" notu yerine 6502 m.3/1-h (yazılım, ses, görüntü ve benzeri gayri maddi mallar = mal; otuz gün sınırı uygulanır) ve m.3/1-d (mal sağlama dışındaki her türlü tüketici işlemi = hizmet) açıklaması konuldu; iki dayanak eklendi (`b-h`, `b-d`).
- Kontrol: İki yeni alıntı tohum m.3/1-h ve m.3/1-d metniyle birebir (kural-dogrula DEĞİŞMEDİ; olumsuz kontrolde bozulan bir sözcük `alinti_bulunamadi` verdi).
- Kontrol: Tohum 6502 m.3'te ayrı bir "dijital içerik"/"dijital hizmet" tanımı yok → metin yürürlükteki Kanunla çelişmiyor; "yazılım satışı mı hizmet sunumu mu olduğu ayrımı olguya bağlıdır" ihtiyatı yerinde.
- Kontrol: `parametreler` değişmedi (30 gün); `istisnalar` (kişisel ihtiyaç/istek) olduğu gibi.
- Açık/küçük not: Yok.
- `celiski_taramasi`/`celiski_notu` bilerek boş (`yapilmadi`/`null`; HEAD şemasında `kismi` yok). `kismi` şemaya girip alanlar doldurulduğunda **Kural-ozeti yeniden değişir** (celiski alanları özete girer): terfide `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile satır yeniden yenilenmelidir.
- Yöntem: `git archive HEAD` (b3adb81) scratch kopyasında `node scripts/kural-dogrula.mjs ../kurallar/ticari_ileti ../kurallar/e_ticaret ../kurallar/internet` (`--kapi` yok, `--siki` da denendi): 18 kural, 18 DEĞİŞMEDİ, 0 başarısız (alıntılar tohumda birebir; denetimin gerçekten alıntı sınadığı olumsuz kontrolle gösterildi: bir sözcüğü bozulmuş alıntı `alinti_bulunamadi` verdi). Scratch'te `node scripts/kurallar.mjs` derlemesi hatasız. Düzeltmeler `git show b3adb81` farkından okundu; yazarın raporunun yalnız `celiski_taramasi`/`celiski_notu` bölümü (koordinatör yönlendirmesiyle) okundu.

Bakılan ek kaynaklar (yeniden inceleme):
- Tohum 6502 m.3, m.48/3.

İnceleyen: claude-sonnet-5-5 · Yeniden inceleme tarihi: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, ikisinin raporu okunmadan verildi; raporlar sonra okundu ve karar değişmedi.
- Kapsam: surum 3'ten sonra değişen yerler: tetik; feshin mal ve hizmette geçerli olduğu, mesafeli sözleşmenin tanımı, yükümlü ve aracı, abonelik ve ceza cümleleri. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `8ad47c6b68c1108e274273c6986796d5fe2e46743fa1b62e4e9ce4c8c738a862` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yanlış söz düzeldi.** surum 3 aboneliği hizmet örneği sayıyordu. m.52/1 aboneliği "belirli bir mal veya hizmeti" edinme sözleşmesi diye tanımlar; m.3/1-d hizmeti "mal sağlama dışındaki" işleme bağlar. Mal aboneliğinde otuz günlük üst sınır artık doğru uygulanır.
2. **Fesih.** m.48/3'ün son cümlesi mal ile hizmeti ayırmaz; otuz gün yalnız mal satışınadır. Tüketicinin isteği veya kişisel ihtiyaçları doğrultusunda hazırlanan malda yalnız üst sınır kalkar, taahhüt edilen sürede ifa yükümlülüğü sürer; metin ikisini de korur.
3. **Aracının sorumluluğu.** m.48/6-d yalnız bedel tahsil eden aracıyı teslim veya ifadan müteselsilen sorumlu tutar. Bedelin teslim veya ifadan sonra aktarılması ayrığı yazılı; m.11 ve 15 ayrığı ile ona ilişkin iptal bilgisi için kardeş kurala gönderilir. Bendin tohumdaki metni "11 inci ve 15 inci maddelerde" sözünü hâlâ taşır.
4. **Tetik.** m.48/1 tüketici ister, m.48/6 aracıyı da yükümlü tutar. Yeni tetik satıcının kendi mağazasında ve tüketiciye satış yapılan pazaryerinde döner; `b2c_satis: false` olan işletmeler arası satışta dönmez.
5. **Ceza.** m.77/1-a 48 inci maddenin üçüncü ve altıncı fıkralarını sayar ve "aykırılığı tespit edilen her bir işlem veya sözleşme için" 2.200 TL öngörür. Tutar nispi değildir, bu yüzden 5326 m.17/7 ile her yıl artar. Yıllık toplamın sınırı için m.77/19'a gönderme doğrudur.

İzlenecek: kardeş kurala göre Anayasa Mahkemesi m.48/6-d'deki "ile 11 inci" ibaresini iptal etmiştir ve iptal yaklaşık 2/3/2027'de yürürlüğe girer (ikincil kaynak; burada doğrulanmadı). O tarihte bu kuraldaki "ayıplı mal ve hizmetten doğan haklara ilişkin ikinci ayrık" sözüne de bakılmalıdır.

Metinde anılan ama dayanaklarda olmayan maddeler: m.52, 77 ve 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.3, 11, 15, 48, 49, 52, 77; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Anayasa Mahkemesi kararı okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 4) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 4'ten sonra (ara surum 5 onaylanmamıştı) değişen yerler: kapsam dışı sözleşmeler ve adresteki metnin tarihi eklendi. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `257a248e6b6da41c300aecc9d85c5e684ff31ebd614e6547247bccf12e9aa496` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek de Yönetmelik m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Cümle listenin tamamına gönderir, örnekleri tam liste gibi sunmaz. Adresteki metnin 10/8/2024 tarihli olduğunu ve 1/1/2026'da yürürlüğe giren değişikliğin orada olmadığını söyler; değişikliğin kaynağının ikincil olduğunu da yazar. Cümle dört mesafeli sözleşme kuralında bire bir aynıdır.
2. **Kuralın kalanı Yönetmelikle de uyuşuyor.** Yönetmelik m.16/1–2, 6502 m.48/3'teki dört unsuru yineler: taahhüt edilen süre, mal satışında en çok otuz gün, tüketicinin isteğine göre hazırlanan mal ayrığı, süresinde ifa edilmezse fesih.
3. **Ceza.** 6502 m.77/1-a, 48 inci maddenin üçüncü ve altıncı fıkralarını sayar; tutar ve m.77/19 göndermesi değişmedi.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): Öbür üç mesafeli kural ayrıntının Yönetmelikteki maddesini anıyor, bu kural anmıyor. m.16/3'e göre fesihte bedel on dört gün içinde kanuni faiziyle geri ödenir; iade akışını kuran ajan faizi atlayabilir. Öneri: "sözleşmeyi feshedebilir (iadenin süresi ve faizi: Yönetmelik m.16/3)." (+47 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 52, 77; 5326 m.17; Yönetmelik m.2. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.3, 48, 49, 52, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 10/8/2024-32628; tamamı okundu; 24/5/2025-32909 değişikliği bu metinde yok, ne getirdiği ikincil kaynaktan biliniyor). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, bu değişikliği surum 6 notunda öneren ajandan da ayrıdır. Kuralda duran bazı sözleri (mal aboneliği, ceza, mesafeli sözleşmenin tanımı) denetim turunda bu inceleyen önermişti; onları başka bir denetçi onayladı. Bu bölüm yalnız surum 7'nin farkını onaylar. Önce değişiklik ile dayandığı madde okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi. surum 6 notundaki öneri baştan biliniyordu.
- Kapsam: surum 6'dan sonra tek yer değişti: fesih cümlesine "(iadenin süresi ve faizi: Yönetmelik m.16/3)" ayracı eklendi. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü.
- İncelenen özet: `55c86ae74c5175cf13aa8f13a00c9f74d6fd9b8cb4b1890fafc434b59c569561` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Adres doğru fıkraya gidiyor.** Yönetmelik m.16/3 feshin sonucunu düzenler: teslimat masrafı dâhil tahsil edilen bütün ödemeler, fesih bildiriminin ulaşmasından itibaren on dört gün içinde kanuni faiziyle geri verilir. Ayraç süreyi ve faizi kendisi yazmaz, yerini gösterir; yanlış okunacak bir sayı yoktur.
2. **Fesih cümlesiyle uyumlu.** 6502 m.48/3 ve Yönetmelik m.16/2 feshi satıcıya da sağlayıcıya da karşı tanır, m.16/3 de ikisini birden bağlar. "Mal için de hizmet için de" sözüyle çelişki yok.
3. **Adresteki metnin eski olması bu fıkrayı etkilemiyor.** 1/1/2026'da yürürlüğe giren değişikliğin (RG 24/5/2025-32909) dokunduğu bilinen maddeler m.5, 12, 13 ve 15'tir; m.16 aralarında değildir (ikincil kaynak). Metnin tarihini kural zaten yazıyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 52, 77; 5326 m.17; Yönetmelik m.2, 16. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6502 m.48; Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 10/8/2024-32628; m.2, 15, 16, 17 okundu; 24/5/2025-32909 değişikliği bu metinde yok, ne getirdiği ikincil kaynaktan biliniyor). Dayanak alıntıları bu surumda değişmedi; `kural-dogrula` bu turda koşulmadı. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-28); surum 8 metnini yazan ajandan ayrıdır. Bu inceleyen bu kurala bulgu ya da öneri yazmadı. Yazarın raporu okunmadı; bu nota bıraktığı bekleme bölümü okundu, yerini bu bölüm aldı.
- Kapsam: surum 7'den sonra yalnız `yukumluluk` değişti: adresteki metnin 10/8/2024 tarihli olduğunu söyleyen cümle kalktı. Başka alanın değişmediği `e905b8b6` ile alan karşılaştırmasıyla görüldü. Yönetmelik hakkındaki her cümle, anılan madde metinde açılarak denetlendi.
- İncelenen özet: `079ef39e046ee399e026daa162c9ac285e165b459a19a26a9a0b17538c1c479a` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi.** Dört örnek m.2/2'dedir: finansal hizmetler (a), konut kiralama (e), paket turlar (f), yolcu taşıma (h). Adresteki metnin eski olduğu sözü kalktı: resmî birleştirilmiş metinde 1/1/2026 değişikliği vardır, m.2/2 ise önceki metinle aynıdır.
2. **Fesihte iade.** m.16/3 süreyi (fesih bildiriminin ulaşmasından itibaren on dört gün) ve kanuni faizi düzenler; kuralın göndermesi doğru fıkrayadır. m.16'nın tamamı önceki metinle aynıdır.
3. **Fesih ve süre.** m.16/1–2 kuralın Kanuna dayanan cümleleriyle uyumludur: taahhüt edilen süre, mal satışında otuz günlük üst sınır, kişiye özel mal ayrığı, satıcıya da sağlayıcıya da karşı fesih.

Metinde anılan ama dayanaklarda olmayan maddeler: 6502 m.49, 52, 77; 5326 m.17; Mesafeli Sözleşmeler Yönetmeliği m.2, 16. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: Mesafeli Sözleşmeler Yönetmeliği (`tr://yonetmelik/20237`), mevzuat.gov.tr'nin birleştirilmiş metni, 2026-12-28'de alındı; işlenmiş son değişiklik 24/5/2025-32909 (dipnot 4: yürürlük 1/1/2026); tamamı okundu. 10/8/2024-32628'e kadar işlenmiş önceki metin (2026-12-22'de kapıdan alındı) ile satır satır karşılaştırıldı: değişen yerler m.5/1-g ve k, m.12/4–5, m.13/3, m.15/1-ı, i, j ve k, dipnot 4 ve değişiklik tablosudur. Kanuna dayanan cümleler ve alıntılar değişmediği için 6502 bu turda yeniden okunmadı; `kural-dogrula` koşulmadı. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-28
