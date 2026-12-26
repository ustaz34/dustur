# İnceleme: ticari_ileti.onay.onceden_onay

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 2d467900ad15b2d6c7ec29ba43b0ed04242ddb9bdad86e8d67cd0ceb99764064

## Kapsam ve tetik

Tetik `ticari_ileti` ∩ {sms, eposta, arama, push, mesajlasma_uygulamasi}: m.6 hizmet sağlayıcının **bütün** ticari elektronik iletileri için geçerli. Kanal kararı için ticari_ileti.icerik.onaya_uygunluk_ve_bilgiler notuna bakınız (beş kanal da kapsanır; "gibi vasıtalar" lafzî yorum; mesajlaşma uygulaması için Bakanlık görüşü bulunamadı).

**Kanuni istisnalar (m.6/1 son cümle, m.6/2) doğru ve eksiksiz:** (a) alıcının "kendisiyle iletişime geçilmesi amacıyla" verdiği iletişim bilgisine dayanarak yalnız **temin edilen mal/hizmete ilişkin değişiklik, kullanım ve bakım** iletileri için ayrıca onay aranmaz (tanıtım iletisi bu kapsama girmez; kural bunu "değişiklik, kullanım ve bakıma yönelik" diye koruyor); (b) esnaf ve tacirlere onaysız ileti gönderilebilir. Kanunda başka onay istisnası yoktur; istisna alıntıları (f1, f2) tohum metniyle birebir. Üç eksik/uyarı:

1. **Esnaf/tacir istisnası ret hakkını ortadan kaldırmaz.** m.8/1 hakkı "alıcılar"a tanır (tüketici/tacir ayrımı yok); Yönetmelik m.6/3 istisnayı açıkça "reddetme hakkını kullanmamış olmaları şartıyla" tanır ve (2020) tacir/esnaf adreslerinin gönderimden önce İYS'ye kaydedilip ret durumunun İYS'den kontrolünü ister (ikincil kaynak). `ilgili` olarak ret kuralı birlikte döndüğü için kural yanıltıcı değildir; yine de `yukumluluk`a tek cümle eklenmesi önerilir.
2. **"Esnaf/tacir" sıfatı alıcıya ve adrese göre değerlendirilir** (Kanunda ve Yönetmelikte tanım yok; TTK m.12 ve 5362 sayılı Kanun; ticari faaliyetle ilgili adres/numara). Gerçek kişi tacirin kişisel numarası/adresi şüphe doğurur; KVKK açısından da kişi adıyla anılan adres kişisel veridir (ikincil: hukukihaber). Ajan bunu kendi olgularına göre değerlendirir.
3. **Tanım gereği yalnız ticari amaçlı iletiler kapsamdadır;** sözleşme/abonelik/teslimat/tahsilat bildirimi gibi tanıtım içermeyen iletiler Yönetmelik m.6/2'ye göre onaysız gönderilebilir (ikincil; Kanun m.2/1-c "ticari amaçlarla gönderilen" ifadesi zaten bunu sağlar).

## Özet ve parametreler

`yukumluluk` m.2/1-c ve m.6/1'in doğru özeti: önceden onay; onay yazılı ya da her türlü elektronik iletişim aracıyla; istisnalar `istisnalar` alanında ve "yükümlülüğü kaldırmaz, ajan olgulara göre değerlendirir" uyarısı var. Parametre yok; doğru. Tohum madde metni üzerinde dayanak alıntıları (m2/f1/b-c ve m6/f1) birebir; `kural-dogrula` DEĞİŞMEDİ. Onayın biçimsel şartları (olumlu irade beyanı, ad-soyad ve elektronik adres; önceden işaretli kutu yok; hizmetin ön şartı yapılamaz; ispat yükü hizmet sağlayıcıda) Kanunda değil Yönetmelikte (m.5, m.7; ikincil) — kuralda yok.

## Normlar hiyerarşisi

Kanun m.6 üst norm. Yönetmelik (RG 15/7/2015-29417; 2020 değişiklikleri) Kanunu tamamlar: m.7 onayın şekli ve ispatı, m.6/2 onay aranmayan bildirim iletileri, m.6/4 aracı kurumların müşterilerine bilgilendirme iletileri, m.2/2 kapsam dışı iletiler (EHK işletmecilerinin kendi aboneleri, vakıf üniversiteleri, meslek kuruluşları, kamu duyuruları). Not: m.2/2'deki kapsam dışı sayma Kanunda dayanağı olmayan genişletmedir (Kanunun açık onay istisnaları yalnız m.6/1 son cümle ve m.6/2'dir); bu istisnaların Kanuna uygunluğu normlar hiyerarşisi açısından tartışmalıdır, kural Kanuna bağlı kalarak güvenli yönde kalıyor. İYS ayrıntıları için ticari_ileti.sistem.onay_ve_ret_sistemi notuna bakınız.

## İçtihat ve Kurul kararları

- Bedesten/kapı taraması **bakılmadı**. Açık aramada m.6 onayı/ispat yüküne ilişkin doğrulanabilir mahkeme kararı bulunamadı; ispat yükünün hizmet sağlayıcıda olduğu Yönetmelik hükmü (m.7/10; ikincil kopya) uygulamanın dayanağıdır.
- Onay (duzelt ise düzeltme sonrası yeniden onay) için derleyici `celiski_taramasi` değerinin `yapildi` ya da `kismi` olmasını ister; bu inceleme yalnız ikincil kaynaklarla yapıldığından **`kismi`** önerilir (progress.md 8a kararı: `kismi` = ikincil kaynaklarla tarandı, canlı Kurul/içtihat taraması bekliyor; `kismi` şema değişikliği inene dek `yapildi` yazılmaz, kural `taslak`/`kaynak_dogrulandi` kalır); önerilen `celiski_notu`: `{ not: "Çelişen karar/Kurul görüşü bulunmadı; tarama yalnız açık ikincil kaynaklarda yapıldı, Bedesten/kapı taraması yapılmadı.", tr_uri: [] }` ("çelişki yok" ile "bakılmadı" ayrımı notta korunur).

## Doktrin

- Durgut, R., "Ticari Elektronik İletiler", Regesta 10(1), 2025, 37–74. https://avesis.istanbul.edu.tr/yayin/55108286-0f46-421f-b9a0-66d2a38b5f36/ticari-elektronik-iletiler — onay, istisnalar ve ret hakkı (özet yalnız künye sayfasından).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6563 m.2, m.6, m.8; `kural-dogrula` DEĞİŞMEDİ (2026-12-21; scratch kopyası).
- https://alomaliye.com/2015/07/15/ticari-iletisim-ve-ticari-elektronik-iletiler-hakkinda-yonetmelik/ (Yönetmelik konsolide metni; ikincil)
- https://www.hukukihaber.net/ticari-elektronik-ileti-ve-ileti-yonetim-sistemi/amp (ikincil)
- Arama özeti (açılmadı): https://alomaliye.com/2020/01/04/ticari-iletisim-ve-ticari-elektronik-iletiler/ (2020 değişikliği); https://hukukcularevi.com/ticari-elektronik-ileti-iys-izin-6563-reklam/

## Karar: onay

Gerekçe: Kanun metni ve her iki kanuni istisna doğru aktarılmış; istisnaların "yükümlülüğü kaldırmaz" çerçevesi ve ilgili kurallara bağlantı yeterli; çelişen karar bulunmadı. Öneriler (zorunlu değil; uygulanırsa Kural-ozeti değişir): (1) `yukumluluk`a: "Esnaf/tacir istisnası alıcının m.8 uyarınca reddetme hakkını kullanmasını engellemez; ret sonrası gönderim durdurulur." (2) "Yalnız ticari amaçla gönderilen iletiler kapsamdadır; tanıtım içermeyen işlem/teslimat bildirimleri tanım dışıdır." (3) Yönetmelik m.7'nin onay şekli hükümleri (olumlu irade; önceden işaretli kutu yok; ön şart yapılamaz; ispat yükü) kapıdan alıntılanabildiğinde ek dayanak/parametre dışı not olarak eklenir.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notunu ve surum 3 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: surum 2'den sonra değişen kanal çekincesi ("Kanundaki ticari elektronik ileti tanımı …" diye başlayan iki cümle) ve kuralın bütünüyle tutarlılığı.
- İncelenen özet: `8e9f500a2df9483aaeabf416c0b146440aa8d7a3bbbe5b41748058ca9ca92c1a` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** "gibi vasıtalar" sözü kuralın kendi dayanağında (6563 m.2/1-c) birebir vardır; liste açık uçludur. "push" ve "mesajlaşma" sözcükleri Kanunun tohumdaki 16 maddesinde geçmez. Onay şartı, onayın şekli ve iki istisna m.6/1–2 ile örtüşür; dört alıntı da tohumda birebir vardır.
2. **Kesin sonuç iması yok.** Metin iki kanal için ne "kapsamdadır" ne "kapsam dışıdır" der; kuralın bu kanallarda neden döndüğünü söyler ve tetikteki beş kanalla uyumludur.
3. **Düşen söz.** Çekincedeki "ajan kendi olgularına göre değerlendirir" hukuki bilgi değil, süreç yönergesiydi; çıkması kapsam kararını ajana bırakmaz. İstisnalar için yazılmış benzer cümle durmaktadır.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "İstisnalar yükümlülüğü kaldırmaz" yerine "İstisnalar yükümlülüğü kendiliğinden kaldırmaz" yazılsın. İstisnaya giren iletide onay aranmaz (m.6/1 son cümle, m.6/2); önceki cümle bunu söylediği için bugünkü metin yanıltmaz.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 6 (kanal adları için m.1–16); `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Kanunun ek ve geçici maddeleri, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 3'ten sonra değişen tek söz: "İstisnalar yükümlülüğü kendiliğinden kaldırmaz". Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `3bbfcc98c71233698a6d22923edc9b6eef22f7dcdfe107c6cc65b5d637142621` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Eski söz fazla kesindi, yenisi Kanuna uyuyor.** 6563 m.6/1'in son cümlesindeki iletiler için "ayrıca onay alınmaz", m.6/2'ye göre esnaf ve tacirlere önceden onay alınmaksızın ileti gönderilebilir: istisnaya giren iletide onay şartı yoktur.
2. **Yanlış iş riski yok.** "Kendiliğinden" sözünün anlamını iki noktadan sonrası belirler: ajan önce iletinin türüne ve alıcının sıfatına bakar. Onaysız toplu gönderime kapı açmaz, istisnaya giren iletide de gereksiz onay istetmez.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 6; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki önerisinden doğdu; metni yazan başka ajandır.
- Kapsam: surum 4'ten sonra değişen iki yer: istisnanın sonucunu anlatan cümle ("alıcının ret hakkı ise sürer (m.8/1)" eki dâhil) ve tanımın maddesi (m.2/1-c). Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü ayrıca yerel Kanun metniyle karşılaştırıldı.
- İncelenen özet: `390138a0e1e77630c88cb5c10dea90b7eacaa32fe43623057bbcf21fc43b77ce` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İstisnanın sonucu Kanuna uyuyor.** 6563 m.6/1'in son cümlesi "ayrıca onay alınmaz", m.6/2 "önceden onay alınmaksızın" der. İkisi de yalnız onay şartını düşürür; "önceden onay aranmaz" tam bunu söyler.
2. **Ret hakkı eki kabul edildi.** Görev tanımında yoktu. m.8/1 ret hakkını bütün alıcılara ve bütün ticari elektronik iletilere tanır, esnaf ve tacir için ayrık koymaz. Ek olmasaydı ajan, onay aranmayan iletide ret yolunu da atlayabilirdi.
3. **Tanımın maddesi doğru;** cümle artık dört ticari ileti kuralında aynıdır.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.2, 6, 8; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan ayrıdır ve bu kuralı ilk kez bütünüyle okumuştur. Karar, yazanın raporu ve bu nottaki önceki bölümler okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra değişen yerler: esnaf ve tacirin ölçütü (6102), eski veri tabanlarına ilişkin cümle, ceza cümlesi. Başka alanın değişmediği `010afd2` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `97b76eeda46cb9ba8c24c3dd5456c5268fbb16f128803c40aab8fdbc3299342d` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ceza doğru bende ve muhataba bağlı.** 6563 m.12/1-a, 6 ncı maddenin birinci fıkrasına aykırılığı sayar: 1.000–5.000 TL, "hizmet sağlayıcılara ve aracı hizmet sağlayıcılara". Parantezdeki tanım m.2/1-ç ile uyumludur. m.12/2 onaysız ileti "bir defada birden fazla kimseye" gönderilmişse bu cezayı on katına kadar artırır; metin hem koşulu hem üst sınırı yazar. Yıllık artış 5326 m.17/7'dedir.
2. **Eski veri tabanları.** Geçici m.1/1 iki koşul arar: veri tabanı Kanunun yürürlüğünden (1/5/2015, m.15) önce oluşturulmuş olmalı ve onay ticari elektronik ileti göndermek için alınmış olmalıdır. Metin ikisini de yazar; onaysız toplanmış eski listeye kapı açmaz. Madde yalnız m.6/1'i dışarıda bırakır, "ret hakkı onlarda da sürer" sözü bundan ve m.8/1'den çıkar.
3. **Tacir ve esnafın ölçütü.** 6563 bu iki sıfatı tanımlamaz. Taciri 6102 m.12 tanımlar; m.16 tacir sayılan kurumları ve tacir sayılmayan kamu tüzel kişilerini gösterir; esnaf m.15'tedir. 5362 m.3'teki tanım yalnız o Kanunun uygulanması içindir. Metin numaraları ölçüt diye verir, 6563'ün sözü gibi yazmaz.
4. **Kuralın kalanı.** Tanım m.2/1-c, onay şartı ve şekli m.6/1, iki istisna m.6/1'in son cümlesi ve m.6/2, ret hakkı m.8/1 ile karşılaştırıldı; fark yok. Yeni cümleler bunlarla çelişmiyor.
5. **Tetik.** Kural beş kanalda döner. Onayın Bakanlığın sistemine aktarılması (m.11/5) aynı tetikle dönen `ticari_ileti.sistem.onay_ve_ret_sistemi` kuralındadır.

Geçici m.1/1 `istisnalar` alanında değil, metindedir: `tr://` dilbilgisi geçici maddeyi adreslemez. Eski veri tabanları için Yönetmelikte bir geçiş hükmü olup olmadığına bakılmadı.

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.8, 12, 15, geçici m.1; 6102 m.12, 15, 16; 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 6–8, 11, 12, 15, geçici m.1; 6102 m.11–17; 5362 m.1–3; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Yönetmelik ve Bakanlık görüşleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Kuralın önceki onayını da (surum 6) bu inceleyen vermişti. Önce kural ile Kanunun ve düzenlemenin metni okundu, karar verildi; denetim raporu ve yazarın raporu sonra okundu, karar değişmedi. Bu turun yazım kararları baştan biliniyordu.
- Kapsam: surum 6'dan sonra değişen yerler: geçerli onayın biçimi, tacir ve esnafta İYS kaydı ile ret denetimi (metinde ve ikinci istisnanın özetinde), işlem bildirimleri, ceza cümlesinin başı; ileti tanımına ilişkin cümle kısaldı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü Kanunun ve anılan düzenlemenin metniyle karşılaştırıldı.
- İncelenen özet: `9a346aae73269e7f41b3e8a02db3d62e8e94983e03a456d9c85efcf85469b266` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Onayın biçimi.** Üç yasak da Yönetmelik m.7'dedir: önceden seçilmiş onay (7/8), onayı mal ya da hizmetin ön şartı yapmak (7/9), ileti göndererek onay istemek (7/4).
2. **İYS dışında alınan onay ayrı yazılmış.** Ad ve soyad yalnız bu onayda aranır (m.7/1). 24 saat içinde bildirme yalnız elektronik onay içindir ve İYS üzerinden alınan onaya uygulanmaz (m.7/3). Metin iki koşulu da taşır.
3. **Onay aranmayan iletiler.** Yönetmelik m.6/2 abonelik, üyelik, tahsilat, satın alma ve teslimat gibi bildirimlerde onay aramaz, ama içlerinde tanıtım yapılmasını yasaklar; metin ikisini birlikte yazar. Tacir ve esnafa onaysız gönderim Kanundandır (m.6/2); önce kayıt ve ret denetimi Yönetmeliktendir (m.6/6) ve istisnanın özetinde de yazılıdır.
4. **Ceza Kanuna bağlı kaldı.** "Kanuna aykırılıkta (m.6/1)" sözü cezayı Yönetmeliğin ek koşullarına yaymaz. m.12/1-a'nın muhatabı ve tutarı ile m.12/2'nin on kat artırımı aynıdır.
5. **surum 6 notunun açık bıraktığı soru kapandı.** Yönetmelikte eski veri tabanları için geçiş hükmü vardır: eski onay geçerli sayılır (geçici m.1), eldeki onayların 1/12/2020'ye kadar İYS'ye aktarılması istenir (geçici m.2/1). Kuralın cümlesi Kanunun geçici m.1/1'iyle aynıdır; İYS'ye ilişkin eksik, aşağıdaki birinci öneridedir.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): (1) "onay şartı (m.6/1) uygulanmaz (geçici m.1/1); ret hakkı onlarda da sürer" cümlesi tek başına okununca eski listeye İYS kaydı olmadan gönderilebilir sanılır. Oysa İYS'de onayı olmayana gönderim yasaktır (Yönetmelik m.5/3) ve birlikte dönen `ticari_ileti.sistem.onay_ve_ret_sistemi` kuralı bunu artık yazıyor. Öneri: "uygulanmaz (geçici m.1/1); onlar da İYS'de kayıtlı olmalıdır (Yönetmelik m.5/3), ret hakkı da sürer." (+52 B). (2) "ileti göndererek onay istenemez. Bakanlığın" yerinde adres yalnız ikinci cümlededir; nokta yerine noktalı virgül iki cümleyi aynı adrese bağlar (0 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.8, 12, 15, geçici m.1; 6102 m.12, 15, 16; 5326 m.17; Yönetmelik m.6, 7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 6, 8, 11, 12, 15, geçici m.1; 6102 m.12, 15, 16; 5326 m.17; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; tamamı okundu). `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı, düzenlemenin güncelliği ikincil kaynaklardan biliniyor.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 8 metnini yazan ajandan da, iki değişikliği surum 7 notunda öneren ajandan da ayrıdır. surum 7 ile gelen Yönetmelik cümlelerini denetim turunda bu inceleyen önermişti; onları surum 7 bölümünde başka bir denetçi onayladı. Eski veri tabanları ile İYS arasındaki gerilimi de denetim raporuna kuşkulu diye bu inceleyen yazmış, ama metnin kalmasını önermişti; şimdi eklenen cümleyi doğru buluyor. Bu bölüm yalnız surum 8'in farkını onaylar. Önce değişiklik ile dayandığı maddeler okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi. surum 7 notundaki öneri baştan biliniyordu.
- Kapsam: surum 7'den sonra iki yer değişti. (1) Eski veri tabanları: "ret hakkı onlarda da sürer" yerine "bu onaylar da İYS'de kayıtlı olmalıdır (Yönetmelik m.5/3), ret hakkı da sürer". (2) "ileti göndererek onay istenemez" sözünün ardındaki nokta noktalı virgül oldu. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü.
- İncelenen özet: `2d467900ad15b2d6c7ec29ba43b0ed04242ddb9bdad86e8d67cd0ceb99764064` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İYS cümlesi doğru.** Yönetmelik m.5/3, İYS'de onayı bulunmayan alıcıya gönderimi yasaklar ve eski veri tabanları için ayrık koymaz. Eldeki onayların 1/12/2020'ye kadar aktarılması istenmişti (geçici m.2/1); İYS'ye kaydedilmeyen onay geçersiz sayılır (m.7/12). Kanun da sisteme aktarılmayan onayı geçersiz sayar (6563 m.11/5).
2. **Kanunun geçiş hükmü bozulmadı.** 6563 geçici m.1/1 yalnız m.6/1'i uygulamaz; metin bunu söylemeyi sürdürüyor. "Bu onaylar" sözü de yerinde: İYS'de aranan veri tabanı değil, onaydır.
3. **Ret hakkı sürüyor.** 6563 m.8/1 bütün alıcılar içindir; geçici madde onu anmaz.
4. **Noktalı virgül adresi doğru yayıyor.** Önceden seçili kutu (m.7/8), ön şart (m.7/9) ve iletiyle onay isteme (m.7/4) yasakları da, ad ve soyad (m.7/1) ile 24 saat (m.7/3) de m.7'dedir; cümlenin sonundaki adres artık hepsini kapsıyor.
5. **Kardeş kuralla çelişki kapandı.** Birlikte dönen `ticari_ileti.sistem.onay_ve_ret_sistemi`, İYS'de onayı olmayana ileti gönderilmeyeceğini yazıyor; iki kural artık aynı şeyi söylüyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 6563 m.8, 12, 15, geçici m.1; 6102 m.12, 15, 16; 5326 m.17; Yönetmelik m.5, 6, 7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6563 m.1, 2, 6, 8, 11, geçici m.1; Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik (`tr://yonetmelik/20914`; 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/8/2020-31227; m.1–11, 17/A, geçici m.1–2 okundu). Dayanak alıntıları bu surumda değişmedi; `kural-dogrula` bu turda koşulmadı. Hiçbir siteye gidilmedi; Kanunun 2026-12-15 sonrası değişiklikleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
