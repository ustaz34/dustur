# İnceleme: bankacilik.musteri_sirri.ucuncu_kisilere_aktarim_yasagi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu ve task-8d dosyaları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Yeniden inceleme: claude-sonnet-5-5 (2026-12-21), `bc2c3ab` sonrası (surum 2); inceleyen yine kuralı yazandan bağımsızdır (yazar raporundan yalnız "Şema istekleri" bölümü okundu); Kural-ozeti aşağıda güncellendi

Kural-ozeti: 3beec469137b9310063c0f0aabc43a0299eec09f7447fa4afc1dbbdaaa63837e

## Kapsam ve tetik

Tetik `sektor: bankacilik`. Kuralın hukuki özü 5411 m.73/3'tür (tohumda "Değişik üçüncü fıkra: 6111/146" + "Ek cümleler: 7222/10, 20/2/2020"; 7222 yürürlüğü 25/2/2020 — 5411 değişiklik tablosu, tohum `mevzuat.parquet`). Dayanak alıntılarının hepsi tohumda birebir (kural-dogrula, kapısız: DEĞİŞMEDİ).

**Yükümlü kim?** Kural bunu söylemiyor; söylemesi gerekir.
- Sır saklama yükümlülüğü (m.73/3, ilk cümle): "Sıfat ve görevleri dolayısıyla bankalara veya müşterilerine ait sırları öğrenenler". Bu, bankanın kendisi, organ ve çalışanlarıyla sınırlı değil; sırra sıfat ya da görev gereği ulaşan herkestir. Kanun m.159/1 yaptırımı aynı genişlikte kurar: m.73/1 ve /3'e uymayanlar için 1–3 yıl hapis ve 1000–2000 gün adlî para cezası; ikinci cümle: "Banka ve müşterilere ait sırları açıklayan üçüncü kişiler hakkında da aynı cezalar uygulanır" (tohum, birebir). Doktrin de failleri üçe ayırır: banka mensupları, banka mensubu olmayıp sıfat/görev nedeniyle sırra erişenler ve üçüncü kişiler (Yıldırım 2020, künye sayfası).
- Talep/talimat olmadan paylaşma ve aktarma yasağı (7222 ek cümleleri): lafız pasiftir; fiilen sırrı elinde tutan bankaya yönelir (ikincil: Bilgi Sistemleri Yönetmeliği m.10/1 "Banka … paylaşamaz ve bunlara aktaramaz").

**Rol sorusu.** Kural üç farklı durumu ayırmıyor: (a) proje bir banka (Kanun m.2: mevduat, katılım, kalkınma ve yatırım bankaları; yurt dışı bankaların Türkiye şubeleri): yükümlülük doğrudan onundur. (b) Proje bankaya yazılım, bilgi sistemi, barındırma ya da başka bir destek hizmeti veriyor ve müşteri verisine erişiyor ya da işliyor: banka değildir; ama m.73/3'ün ilk cümlesi ve m.159 doğrudan onu (ve çalışanlarını) bağlar, bankanın aktarım yasağı da sözleşme zinciriyle ona yansır (m.73/4 istisnası gizlilik sözleşmesi ve amaç sınırı koşuluna bağlıdır). (c) Proje banka müşteri verisine hiç erişmiyor: kural uygulanmaz.
- "Sen bankasın" denmiyor: yukumluluk üçüncü şahıs ve pasif yazılı (hiçbir yerde "projeniz bankadır" yok). Ama yükümlü adı da yazılı değil ve (b) hâli hiç görünmüyor. Bankaya yazılım satan bir ajan `sektor`ü `saas` ya da `diger` yazarsa kural dönmez; `sektor` başka kurallarda tetik alanı olduğu için motor onu `kapsam_disi`ne de koymaz, yani "bankacılık sırrı yok" izlenimi doğar. `sektor: bankacilik` yazan satıcı ise (b) rolünü kuralın metninden okuyamaz.
- Aşırı kapsama yok: `fintech_odeme` kapsam dışıdır ve doğru öyledir (5411 m.2 sayımı bankalar ve finansal holding vb.; ödeme/elektronik para kuruluşlarının sır rejimi 6493'tedir, katalogda yok).
- Öneri (kalıcı): `sektor: bankacilik` değerinin tanımı "bankanın kendisi ya da bankaya bilgi sistemi, yazılım veya destek hizmeti sunan proje" olarak şema `description`ına ve araç açıklamasına yazılsın (enum değişmez), yukumluluk'a rol cümlesi eklensin (aşağıda). Daha ince ayrım istenirse ayrı profil alanı (sözleşme büyütmesi) koordinatörün kararıdır.

**İstisnalar (m.73/4).** Kuralda `istisnalar[0]` var ve doğru kurulmuş (alıntı fıkranın kapanış yüklemi). Eksik: özet "her biri fıkradaki koşullarla" diyor ama koşulu yazmıyor. Fıkradaki koşul: "gizlilik sözleşmesi yapılması ve sadece belirtilen amaçlar ile sınırlı kılınması koşuluyla" (tohum); destek hizmeti, değerleme, derecelendirme ve bağımsız denetim ile hizmet alımı kolunda ayrıca "gerekli tedbirlerin alınması kaydıyla". Bankaya hizmet veren bir proje için kuralın en çok işe yarayacak yeri burasıdır (bankadan veri alabilmesinin sözleşmesel koşulu); özette yoktur.

## Özet ve parametreler

`yukumluluk` m.73/3'ün altı unsurunu doğru özetliyor: müşteri sırrının tanımı (7222), "diğer kanunların emredici hükümleri saklı", "6698 uyarınca açık rıza alınsa dahi", "müşteriden gelen bir talep ya da talimat olmaksızın", "yurt içindeki ve yurt dışındaki" üçüncü kişiler, amaçla sınırlılık ve ölçülülük, sırrı açıklama yasağı. Parametre yok: doğru.
- "Açık rıza yetmez": doğru ve kvkk açık rıza kuralları için kritik; `ilgili`de `kvkk.riza.acik_riza_nitelikleri` yok (eklenmeli). İkincil kaynaklara göre Sır Paylaşımı Yönetmeliği m.6/3 bunu pekiştirir: açık rıza ya da talimat bankanın hizmetleri için ön şart yapılamaz (alomaliye özeti; kapıdan doğrulanmalı). Bilgi Sistemleri Yönetmeliği m.10/2 de aynı yönde (alomaliye özeti).
- "Diğer kanunların emredici hükümleri saklı": uygulamada İİK m.367'dir; Yargıtay 12. HD sır saklamanın cebri icrayı kapsamadığını kabul etmiştir (aşağıda).
- Yaptırım kuralda yok: m.159/1 (1–3 yıl hapis, 1000–2000 gün adlî para) dayanak ve metin olarak eklenmeli. İdari yaptırım (m.148) bu incelemede doğrulanmadı.
- Sağlık ve cinsel hayata ilişkin veri için istisnalar da uygulanmaz (Sır Paylaşımı Yönetmeliği m.6/2, ikincil özet); kapıdan doğrulanınca ayrı kural olarak yazılmalı.

## Normlar hiyerarşisi

Kanun m.73/3–5 esastır. m.73/5 Kurula "kapsam, şekil, usul ve esasları belirleme" yetkisi verir ve bu yetki kullanılmıştır: Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik (Resmî Gazete 4/6/2021, alomaliye sayfasında sayı 31501; yürürlük 1/1/2022; 24/12/2021 değişikliği; 5411 m.73 ve 93'e dayanır — hepsi ikincil özet, tek kaynak). Yönetmelik ikincil özete göre: yükümlü "görevi nedeniyle banka veya müşteri sırlarını öğrenenler" (m.4/1); istisnalar m.5/2 (destek hizmeti dâhil, gizlilik sözleşmesi + amaç sınırı); talep şekli m.6/4; destek hizmeti ve değerleme/derecelendirme/bağımsız denetim dışındaki hizmet alımında müşteri talebi zorunlu (m.6/5); yurt dışı paylaşımda karşılıklılık ve Kurul yasağı (m.6/11); Bilgi Paylaşım Komitesi (m.7). Bu yönetmelik katalogda hiçbir yerde anılmıyor: kuralın `yukumluluk` metnine işaret cümlesi, ayrıca yeni bir taslak kural (aşağıda) eklenmeli. Kanun ile yönetmelik arasında çelişki görülmedi; Yönetmelik m.6/5'in "destek hizmeti dışındaki hizmet alımı" ayrımı Kanun m.73/4'ün "hizmet alımlarına yönelik işlemler" koluna sıkılaştırıcı bir okuma getiriyor (tohum metni "destek hizmeti alınması ile … gerekli tedbirlerin alınması kaydıyla hizmet alımlarına yönelik işlemlerde" der): bu uyumsuzluk kapıdan metin gelince yeniden tartılmalıdır.

Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (RG 15/3/2020-31069) m.10 aynı konuyu bankaya yönelik yinelemektedir (ikincil: alomaliye özeti ve Kaya derlemesi; m.10/1 metni Kaya'da birebir okundu).

## İçtihat ve Kurul kararları

- Yargıtay 12. HD, 2018/9226 E., 2019/11509 K., 1/7/2019 (`tr://yargitay/12-hukuk-dairesi/2018-9226/2019-11509`): borçlunun tebliğe elverişli adresinin bankadan istenmesi; m.73 sır yükümlülüğü cebri icrayı etkileyen bir kısıtlama içermediği için cebri icrayı kapsamaz (hukukihaber özeti; karar metni açılmadı).
- Yargıtay 12. HD, 2024/5926 E., 2024/10436 K., 11/12/2024 (`tr://yargitay/12-hukuk-dairesi/2024-5926/2024-10436`): borçlunun T.C. kimlik numarasının bankadan istenmesi; aynı gerekçe, BAM kararı bozuldu (hukukihaber özeti; karar metni açılmadı). Her iki karar kuralın "diğer kanunların emredici hükümleri saklı" kaydını İİK m.367 bakımından doğrular; 7222 sonrası genişletilmiş müşteri sırrı tanımının bu içtihadı değiştirip değiştirmediği sayfalarda tartışılmıyor: bilinmiyor.
- KVKK Kurul kararları (arama sonucu özetleri; kvkk.gov.tr açılmadı, metinler görülmedi): 2023/1050 (m.73 müşteri sırrı tanımı ve Sır Yönetmeliği anıldığı bildirilir), 2023/1509 (banka/finansal kuruluşların kurduğu ortak şirket üzerinden bilgi alışverişi; kanuni istisna kapsamında olduğu bildirilir), 2021/79 (başlığı bankacılık/müşteri verisi), 2020/559 (AB ülkesindeki bulut sunucuda müşteri veritabanı; açık rıza ve 6698 m.9 üzerinden değerlendirilmiş; m.73 değerlendirmesi görünmüyor, bu kural için emsal sayılmaz). Kapı ya da kurum sitesi açılmadan hiçbiri `celiski_notu`na yazılamaz: `celiski_taramasi: yapilmadi` kalmalıdır (bakılmadı).
- AYM: 5411 m.73 hakkında iptal kararı yok (5411 değişiklik tablosunda m.73'te AYM satırı bulunmuyor; tohum `mevzuat.parquet`).

## Doktrin

- Yıldırım, Renas, "Vergi Usul Kanununda Yer Alan Suç ve Cezaların Bankacılık Kanununda Yer Alan Suç ve Cezalara Etkileri", On İki Levha, Ağustos 2020; "Sırların Açıklanması" bölümü (lexpera künye sayfası; faillerin banka mensupları, mensup olmayıp sıfat/görev nedeniyle erişenler ve üçüncü kişiler olarak üçe ayrıldığı görünür; tam metin üyeliğe açık, okunmadı): https://www.lexpera.com.tr/literatur/kitaplar/4-sirlarin-aciklanmasi-978-625-7899-80-2
- Okumuş, Begüm Yavuzdoğan – Bada, Direnç, bankacılık mevzuatında veri aktarımı ve saklanmasına dair düzenlemeler (18/9/2020; muhasebenews; 7222 değişikliği ve m.159 yaptırımı özeti): https://www.muhasebenews.com/bankacilik-mevzuatinda-veri-aktarimi-ve-saklanmasina-dair-yeni-duzenlemeler/
- Arama sonucunda adı geçen, açılmayan kaynaklar: "Türk Hukukunda bankaların sır saklama yükümlülüğü" (tez, YÖK kaydı; bir kez .gov.tr adresine erişim denendi, DNS hatası verdi, içerik alınmadı), BATİDER "Bankacılıkta Dijital Yoldan Edinilen Kişisel Verilerin Korunması 4 – Müşteri Sırrı, Bankacılık Sırrı…" (lexpera).
- TCK m.239 ile 5411 m.159'un birlikte uygulanması (fikri içtima) arama sonucunda tartışmalı olarak geçti; doğrulanmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233), `maddeler.parquet`: 5411 m.2, m.3, m.73, m.159; kural-dogrula DEĞİŞMEDİ (2026-12-21). `mevzuat.parquet` (aynı commit; yalnız `dipnotlar`, `degisiklik_tablosu`, `tertip`, `url` sütunları uzaktan okundu): 5411 `tertip: 5` (url sütunu: MevzuatNo=5411&MevzuatTur=1&MevzuatTertip=5; mevzuat.gov.tr'ye gidilmedi). https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi (erişim 2026-12-21)
- Kaya, Mehmet Bedii, "Kişisel Verileri Türkiye'de Barındırma Zorunluluğu / Türk Hukukunda Veri Lokalizasyon Hükümleri" (tarihsiz; 6698'in 2024 değişikliğine atıf yapar), PDF metni çıkarılıp doğrudan okundu (Bilgi Sistemleri Yön. m.10; 5411 m.73): https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf (erişim 2026-12-21)
- alomaliye, Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik (WebFetch özeti; sayfa metni özetleyici modelden geçti, madde numaraları birebir sınanmadı): https://www.alomaliye.com/2021/06/04/sir-niteligindeki-bilgilerin-paylasilmasi-hakkinda-yonetmelik/ (erişim 2026-12-21)
- alomaliye, Bankaların Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik, RG 15/3/2020 (WebFetch özeti): https://www.alomaliye.com/2020/03/15/bankalarin-bilgi-sistemleri-ve-elektronik-bankacilik (erişim 2026-12-21)
- hukukihaber, Yargıtay 12. HD kararları (WebFetch özeti): https://www.hukukihaber.net/borclunun-teblige-elverisli-adresinin-bankadan-istenmesinin-musteri-sirri-niteliginde-olmadigi ; https://www.hukukihaber.net/yargitay-12-hukuk-dairesinin-20245926-e-202410436-k-sayili-karari
- Açılmadı (yalnız arama sonucu özeti): kvkk.gov.tr/Icerik/7111/2021-79, /7781/2023-1509, /7769/2023-1050, /6790/2020-559.

## Önceki karar (28e524b, surum 1): duzelt

Gerekçe: Alıntılar ve yükümlülük metni resmî metne sadık; hata yok. Ama (1) yükümlü ve rol hiçbir yerde yazılı değil; bankaya hizmet veren proje için asıl pratik sonuç (kendisi de m.73/3 ve m.159 kapsamında, bankadan veri alma koşulu gizlilik sözleşmesi + amaç sınırı) kuralda yok; (2) hapis yaptırımı yok; (3) istisna özeti koşulu söylemiyor; (4) Kurulun m.73/5 yetkisini kullandığı Yönetmelik hiç anılmıyor. Kural "uygundur" demiyor; kaynaklı yükümlülük listesi tarzına uygun, yalnız eksik.

Somut değişiklik (`surum: 2`):

1. `yukumluluk` başına eklenir: "Yükümlüler: bankalar ile sıfat ve görevleri dolayısıyla bankalara veya müşterilerine ait sırları öğrenen herkes (ör. bankaya destek hizmeti ya da dış hizmet veren kuruluşlar ve çalışanları). Bu yükümlülüğe uymayanlar için bir yıldan üç yıla kadar hapis ve bin günden ikibin güne kadar adlî para cezası öngörülür; banka ve müşterilere ait sırları açıklayan üçüncü kişiler hakkında da aynı cezalar uygulanır (m.159/1). Proje banka değil ama bankaya hizmet verip müşteri verisine erişiyorsa bu yükümlüler arasında olabilir; banka müşteri verisine hiç erişmeyen bir proje için kural uygulanmaz." Sonuna eklenir: "Kurul sır niteliğindeki bilgilerin paylaşım ve aktarımına ilişkin usul ve esasları 'Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik' ile belirlemiştir (Resmî Gazete, 4/6/2021); metni bu katalogda doğrulanmamıştır, kapıdan alınmadan somut bir sonuç çıkarılamaz."
2. `dayanaklar` eklenir (üçü de scratch kopyada `kural-dogrula` ile DOĞRULANDI, `tertip: "5"`):
   ```yaml
   - tr_uri: tr://kanun/5411/m159/f1
     alinti: "Bu Kanunun 73 üncü maddesinin birinci ve üçüncü fıkralarında belirtilen yükümlülüğe uymayanlar için bir yıldan üç yıla kadar hapis ve bin günden ikibin güne kadar adlî para cezası hükmolunur."
   - tr_uri: tr://kanun/5411/m159/f1
     alinti: "Banka ve müşterilere ait sırları açıklayan üçüncü kişiler hakkında da aynı cezalar uygulanır."
   - tr_uri: tr://kanun/5411/m73/f4
     alinti: "gizlilik sözleşmesi yapılması ve sadece belirtilen amaçlar ile sınırlı kılınması koşuluyla bankaların ve finansal kuruluşların, kendi aralarında"
   ```
3. `istisnalar` eklenir ve `istisnalar[0].ozet` koşulu söyler:
   ```yaml
   - dayanak:
       tr_uri: tr://kanun/5411/m73/f4
       tertip: "5"
       alinti: "ya da değerleme, derecelendirme veya destek hizmeti alınması ile bağımsız denetim faaliyetlerinde ve gerekli tedbirlerin alınması kaydıyla hizmet alımlarına yönelik işlemlerde kullanılmak üzere bilgi ve belge taleplerinin karşılanması sırasında"
     ozet: "Gizlilik sözleşmesi yapılması ve yalnız belirtilen amaçlarla sınırlı kılınması koşuluyla, değerleme, derecelendirme ya da destek hizmeti alınması, bağımsız denetim ve gerekli tedbirlerin alınması kaydıyla hizmet alımına yönelik işlemlerde kullanılmak üzere bilgi ve belge taleplerinin karşılanması sırasında banka ya da müşteri sırrı niteliğindeki bilgilerin öğrenilmesi sır saklama yükümlülüğü dışındadır (m.73/4)."
   ```
   `istisnalar[0].ozet` başına "Gizlilik sözleşmesi yapılması ve yalnız belirtilen amaçlarla sınırlı kılınması koşuluyla" eklenir.
4. `ilgili` eklenir: `bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari`, `kvkk.riza.acik_riza_nitelikleri`.
5. Yeni taslak kural önerisi (ayrı iş): `bankacilik.musteri_sirri.sir_paylasim_yonetmeligi` (`durum: taslak`, `dayanak_kaynagi_bekleniyor` korumasıyla; dayanak 5411 m.73/f5; kaynak kapıdan `tr://yonetmelik/<no>`). `veri_yeri_etkisi` `kosullu` kalır.
6. `celiski_taramasi: yapilmadi` kalır; kapı taraması (Bedesten, KVKK Kurul 2023/1050, 2023/1509) yapılınca `yapildi` ve not (özet değişir, terfi sırasına dikkat: önce celiski alanları, sonra özet, sonra durum).

## Yeniden inceleme (bc2c3ab, surum 2)

**Önceki bulguların durumu**

1. Yükümlü/rol cümlesi: UYGULANDI. Metin "Yükümlüler: bankalar ile sıfat ve görevleri dolayısıyla bankalara veya müşterilerine ait sırları öğrenen herkes (ör. bankaya yazılım, bilgi sistemi ya da destek hizmeti veren kuruluşlar ve çalışanları)" diyor ve müşteri verisine hiç erişmeyen proje için kuralın uygulanmadığını söylüyor; m.73/3 son cümle ("sıfat ve görevleri dolayısıyla … sırları öğrenenler") alıntısı dayanakta.
2. m.159/1: UYGULANDI. İki ayrı alıntı (73 üncü maddenin birinci ve üçüncü fıkralarındaki yükümlülüğe uymayanlara 1–3 yıl hapis ve 1000–2000 gün adlî para cezası; üçüncü kişiler hakkında aynı cezalar) tohumla birebir (kural-dogrula DEĞİŞMEDİ); `yukumluluk` ikisini doğru özetliyor.
3. m.73/4 koşulu: UYGULANDI. İstisna özeti "gizlilik sözleşmesi yapılması ve yalnız belirtilen amaçlarla sınırlı kılınması koşuluyla" diyor (dayanak: m73/f4 koşul alıntısı); destek hizmeti/değerleme/derecelendirme/bağımsız denetim/hizmet alımı kolu ikinci istisna olarak ayrıldı.
4. `ilgili`: UYGULANDI (+ destek_hizmeti, + kvkk.riza.acik_riza_nitelikleri).
5. Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik işaretçisi: UYGULANDI ("metni bu katalogda doğrulanmamıştır"). Ayrı taslak kural önerisi yazarın yeni-kural listesinde; bu kuralı bloklamaz.

**Yeni hukuki hata bulunamadı.** v2 metninde tohumla çelişen ifade yok; yeni dayanaklar tohumdan birebir. Tek ifade önerisi (bloklamaz): "Kanuni istisnalar … yükümlülüğü kaldırmaz" cümlesi yanlış okunabilir (istisnanın koşulları gerçekleşince yasak uygulanmaz). "İstisnalar yalnız kendi koşulları gerçekleştiğinde uygulanır; koşullar gerçekleşmedikçe yasak sürer" daha açık olur.

**Tetik ve Ş4/Ş5 (banka hizmet sağlayıcısı) değerlendirmesi**

- Hukuken GEREKLİ. m.73/3 ve m.159/1 yalnız bankayı değil, "sıfat ve görevleri dolayısıyla" sırları öğrenenleri ve açıklayan üçüncü kişileri de bağlar; bankaya yazılım, bilgi sistemi ya da bulut hizmeti veren proje sektörünü `saas`/`diger` bildirir ve bugünkü `sektor: bankacilik` tetiği onu görmez. `sektor` başka kuralların tetiğinde geçtiği için motor onu `kapsam_disi`ne de koymaz: satıcı sessiz kalır. v2'nin "kural dönmez ve bu, yükümlülük bulunmadığı anlamına gelmez" cümlesi dürüsttür ama yalnız kuralı alan (banka) projeye görünür; asıl okuyucu olan satıcıya ulaşmaz.
- Ş4 (`banka_hizmet_saglayicisi`), Ş5'in fallback'inden (`sektor` tanımını "bankanın kendisi ya da bankaya hizmet veren" diye genişletmek) HUKUKEN TERCİH EDİLİR: iki rol aynı değildir (banka birincil muhatap; satıcı, sır erişimi nedeniyle doğrudan, diğer yükümlülükler bakımından sözleşme yoluyla bağlanır) ve `sektor`ü genişletmek satıcıyı kendi sektörünün kurallarından (saas, e_ticaret, KVKK sektörel kuralları) çıkarıp tek bir etiketle iki kural kümesini bozar. Ş5'in "enum değişmez, açıklama = bankanın kendisi (5411 kapsamındaki banka)" kısmı doğrudur ve Ş4 ile birlikte yeterlidir.
- Ş4'ün YETERLİ olması için alan tanımı: "bankanın müşteri verisine ya da bilgi sistemlerine erişen/işleten ya da bankanın faaliyetlerini banka adına yürüten veya yardımcı hizmet veren (destek hizmeti, dış hizmet, bulut, yazılım)"; yani 5411 m.3'teki destek hizmeti kuruluşunun iki koluyla hizalı. Önerilen tetik `herhangi: [sektor: bankacilik, banka_hizmet_saglayicisi: true]` doğrudur; müşteri verisine hiç erişmeyen satıcı için kuralın "uygulanmaz" cümlesi surum 3'te de kalmalıdır.
- Bu turdaki karar `sektor: bankacilik` tetiğiyle (bankanın kendisi) ilgilidir. Tetik değişikliği (surum 3) Kural-ozeti'ni değiştirir; yeniden inceleme gerekir.

### Yeniden incelemede bakılan kaynaklar

- `git show bc2c3ab` (7 YAML, hepsi `surum: 2`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` (bankacılık + kamu): 5 kural DEĞİŞMEDİ (alıntılar tohumla birebir), 2 taslak BAŞARISIZ (`parametre_alintida_yok`; taslak için beklenen); `kurallar.mjs --ozet` ile güncel Kural-ozeti.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): `maddeler.parquet` ve `mevzuat.parquet` `tam_metin`: 7545 m.2–9, m.16, Geçici m.1; 6493 m.3, 4, 5, 12–14, 18, 23, 27–29; CBK 1 geçici m.1 ve 183 sayılı CBK dipnotları. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Yazar raporundan yalnız "Şema istekleri" bölümü okundu (görev gereği); raporun başka bölümleri ve diğer `task-8d-*` dosyaları okunmadı. Hiçbir `*.gov.tr` adresi açılmadı (arama sonucu olarak çıkanlar dâhil).

## Önceki karar (`sektor: bankacilik` tetiği, surum 2): onay

Gerekçe: Önceki turdaki bulguların hepsi uygulandı; yeni dayanaklar tohumla birebir (kural-dogrula DEĞİŞMEDİ) ve v2 metninde hukuki hata yok. Bu onay `sektor: bankacilik` tetiğiyle (bankanın kendisi) sınırlıdır; satıcı kolu Ş4 ile surum 3'te gelince yeniden incelenecektir. `celiski_taramasi: yapilmadi` olduğundan bu onay tek başına `ajan_incelemeli`ye terfi sağlamaz; terfi için çelişki taraması ayrıca gerekir.

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 2 → 3; sema-istekleri.md Ş4): `sektor: bankacilik` → `herhangi[{sektor: bankacilik}, {banka_hizmet_saglayicisi: true}]`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `sema-istekleri.md` Ş4/Ş5 ve `task-9-kararlar.md` "İniş ekleri" #2).
- Kapsam: yalnız `surum: 2 → 3` tetik geçişi (`sektor: bankacilik` → `herhangi[sektor: bankacilik, banka_hizmet_saglayicisi: true]`) ve `yukumluluk`taki tetik cümleleri; dayanaklar ve istisnalar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 5411 m.73/3 son cümle ("sıfat ve görevleri dolayısıyla bankalara veya müşterilerine ait sırları öğrenenler … kanunen açıkça yetkili kılınan mercilerden başkasına açıklayamazlar") ve m.159/1 ("banka ve müşterilere ait sırları açıklayan **üçüncü kişiler** hakkında da aynı cezalar") yükümlüyü bankayla sınırlamaz; bankaya yazılım/bilgi sistemi/destek hizmeti veren ve müşteri verisine erişen kuruluş ve çalışanları da bağlar. Eski tetik (yalnız `sektor: bankacilik`) bu kitleyi kaçırıyordu ("kural dönmez ve bu, yükümlülük bulunmadığı anlamına gelmez" diye metinde itiraf edilen **fazla darlık**); yeni kol bunu giderir.
2. **Fazla geniş mi?** `banka_hizmet_saglayicisi` tanımı geniştir ("bankanın müşteri verisine ya da bilgi sistemlerine erişen/işleten ya da bankanın faaliyetlerini banka adına yürüten veya yardımcı hizmet veren") ve müşteri verisine hiç erişmeyen satıcıyı da içerebilir; ancak (a) alan açıklaması ilgili kuralın kendi "uygulanmaz" cümlesine yönlendiriyor, (b) bu kuralın metni "banka müşteri verisine hiç erişmeyen bir proje için kural uygulanmaz" ve "bankaya hizmet verip müşteri verisine erişiyor ya da işliyorsa bu yükümlüler arasında olabilir" diyor: aşırı kapsama olgusal ayrımla dengeleniyor. Kabul.
3. **Bilinmiyor → koşullu doğru.** Sektörü bankacılık olmayan ve `banka_hizmet_saglayicisi` yazmayan her profil bu kuralı koşullu görür (netleştiren `banka_hizmet_saglayicisi`; `sektor` bilinmiyorsa o da); `false` + sektör ≠ bankacılık → dönmez; `sektor: bankacilik` → kol bilinmese de döner (`herhangi`). Motor deneyi: `{sektor: saas, kisisel_veri: true}` → koşullu [banka_hizmet_saglayicisi]; `{sektor: saas, veri_isleme_rolu: isleyen, banka_hizmet_saglayicisi: true}` → yükümlülük (fikstür p17 beklentisi, denetleyici #2); `{sektor: bankacilik}` → yükümlülük. Gürültü maliyeti (alanı hiç yazmayan her profilde üç banka kuralı koşullu) denetleyici kararıyla (#3: p01–p15'te açık `false`) kabul edildi.
4. **Metin yeni tetikle uyumlu.** Tetik cümlesi (sektör ya da `banka_hizmet_saglayicisi`) doğru; yükümlüler cümlesi satıcıyı açıkça anıyor; m.73/3 "açık rıza yetmez / talep ya da talimat", m.73/4 istisna koşulları (gizlilik sözleşmesi + amaç sınırı) ve Sır Paylaşımı Yönetmeliği'nin "doğrulanmadı" notu önceki incelemeden değişmedi. `veri_yeri_etkisi: kosullu` satıcı için de doğru (kanun yalnız yetki/yasak koyar; bağlayıcı yurt içi emir yönetmelik düzeyindedir ve doğrulanmamıştır). Alıntılar DEĞİŞMEDİ (`fikra_daraltilamadi` yalnız bilgi satırı).
5. Çelişki taraması `kismi`; bu turda yeni içtihat aranmadı.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: m.73/3 son cümle ve m.159/1 bankaya hizmet verip sır öğrenenleri de bağlar; `banka_hizmet_saglayicisi` kolu eski tetiğin fazla darlığını gideriyor; "erişmeyen için uygulanmaz" cümlesi aşırı kapsamayı dengeliyor; bilinmiyor → koşullu doğru; alıntılar DEĞİŞMEDİ.

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki bulgu ve önerisinden doğdu; metni yazan başka ajandır.
- Bağımsızlık sınırı: şu söz inceleyenin önerisinden aynen alındı: "mercilerin taleplerinin Kurumca (BDDK) karşılanması". Bu sözde öneren ile onaylayan aynıdır.
- Kapsam: surum 3'ten sonra değişen alanlar: metin ve `istisnalar[0].ozet`. surum 4 bu inceleyence onaylanmamıştı. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `9d3e73145f257cf157d70caf8101546b4572668af6fb2f761b8ee6cab7202460` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **surum 4'ün onaylanmama nedeni giderildi.** 5411 m.73/4'teki istisna, yabancı mercilerin "taleplerinin Kurumca karşılanması"dır. Özet artık bunu ve doğrudan yanıtın buna girmediğini söyler. m.98/3 ile çelişmez: yabancı merciin Türkiye'deki şube ve ortaklıkta denetim ve bilgi talebinin yerine getirilmesi orada Kurul iznine bağlanmıştır.
2. **Öbür istisna hâlleri Kanundaki koşullarıyla yazılı.** Bankalar arası alışveriş doğrudan, Risk Merkezi ya da en az beş banka veya finansal kuruluşun kurduğu şirket aracılığıyla yapılır; başka aracı bu istisnaya girmez. Pay satışında ve ana ortaklıkta eşik yüzde ondur. Gizlilik sözleşmesi ve amaç sınırı bu hâllerin hepsine bağlıdır, Kurumun karşıladığı talebe bağlı değildir; özet sırayı da böyle kurar.
3. **Süre ve sonuç doğru.** Yükümlülüğün görevden ayrıldıktan sonra da sürmesi m.73/3'ün ikinci cümlesidir. m.159/2: yarar sağlamak için açıklamada ceza altıda bir artırılır; görev yasağı "iki yıldan aşağı olmamak üzere geçici veya sürekli" olur.
4. **Kapsam artık Kanun kadar geniş.** Eski metin yalnız müşteri verisine erişimi sayıyordu; m.73/3 bankaya ait sırları da korur. Çıkarılan tetik cümlesi hukuki bilgi taşımıyordu.

Bloklamayan öneri: yabancı merci hâlinin yanına m.98/3'teki Kurul izni anılabilir. Metin bugünkü hâliyle ihtiyat yönündedir; onayı engellemez.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.2, 73, 98, 159; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): ifşa sayılmayan kurum paylaşımları cümlesi eklendi; yönetmelik cümlesi kısaldı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `6a72cfb75b3c8b68d734bcc2d64c649404d0ed742c247a62fd4becc1788f67f1` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Eklenen ayrık doğru ve dar.** 5411 m.73/3'ün son bölümü, ücret hesabı bilgilerinin, 5510 sayılı Kanun ile gelir testi için gereken bilgilerin ve sosyal yardım bilgilerinin orada sayılan bakanlık ve kurumlara verilmesini sırrın ifşası saymaz. Metin konuyu, koşulu ("m.73/3'teki koşullarla") ve alıcıyı ("orada sayılan kurumlara") sınırlar; her kamu kurumuna açık bir istisna gibi okunmaz.
2. **Yönetmelik cümlesi kısalırken anlam kaymadı.** Metninin doğrulanmadığı yazılı kaldı; kural yönetmelikten hiçbir sonuç aktarmaz.
3. **Kuralın kalanı** m.73/3–4 ve 159/1–2 ile uyuşur: yükümlüler, talep ya da talimat koşulu, açık rızanın yetmemesi, amaç ve ölçülülük sınırı, görevden sonra süren yükümlülük; bir yıldan üç yıla kadar hapis ve bin günden iki bin güne kadar adli para cezası, yarar sağlamada altıda bir artırım, görev yasağı.

Metinde adı geçen ama dayanaklarda olmayan düzenleme: Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik. Bu düzenleme değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmesi gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.2, 3, 73, 159, 161–164, ek m.1. Kuralın 10 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 9)

- İnceleyen: claude-opus-5-6 (2026-12-22); metni yazan ajandan da, değişiklikleri öneren ajanlardan da ayrıdır. Bu inceleyen kurala cümle önermedi, önceki onaylarını vermedi. surum 7 ve 8 onaylanmamıştı; iki ret raporu baştan okundu. Önce değişiklik ile dayandığı maddeler okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi.
- Kapsam: surum 6'dan sonra değişen yerler: müşteri sırrının sınırı (Yönetmelik m.4/3–4), talep ve talimatın biçimi ile işlem emri (m.6/3–4, 6/6), sağlık ve cinsel hayat verisi (m.6/2), yabancı mercie bankanın kendi yanıtı (5411 m.98/3; Yönetmelik m.5/5, 6/9), ana ortaklıkta müşterinin kimliği (m.6/1-ç, 6/8, 6/10), hizmet alımında talimat ve ayrıkları (m.5/7, 6/5) eklendi; Yönetmelik metninin doğrulanmadığını söyleyen cümle çıktı. Başka alanın değişmediği `db8422a` ile alan karşılaştırmasıyla görüldü. Kuralın kalanı surum 6 ile onaylanmıştı; bu turda yalnız yeni sözlerle çelişip çelişmediğine bakıldı, çelişki yok.
- İncelenen özet: `3beec469137b9310063c0f0aabc43a0299eec09f7447fa4afc1dbbdaaa63837e` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İşlem emri ayrığı m.6/6'nın koşullarını taşıyor.** Fıkra, başka kuruluşun sistemiyle etkileşimin "gerekli", bilgi paylaşımının da "işlemin zorunlu unsuru" olmasını arar; metin ikisini "başka banka ya da ödeme sistemiyle bilgi paylaşılmadan tamamlanamayan işlemde" sözüyle kuruyor. Emir yalnız "bu paylaşım için" talimat yerine geçiyor; fıkra da "söz konusu paylaşımlar bakımından" der. "Gibi" sözü yerinde, çünkü fıkradaki işlem listesi açık. Ödeme hizmeti sağlayıcısı, menkul kıymet mutabakatı ve mesajlaşma sistemi anılmıyor; ayrık fıkradan dar kalıyor, yanlış serbestlik doğurmuyor.
2. **Vekile bilgi ayrığı m.5/7'nin koşullarını taşıyor.** Banka uyuşmazlığın tarafıdır, bilgi "uyuşmazlığın taraflarına ait"tir, ispat için zorunludur, alan da bankayı temsil edendir. Bunda talep ya da talimat aranmaması m.6/5'in son cümlesidir.
3. **Hizmet alımında kural ve ayrık doğru yerde.** m.6/5, birincil sistem kapsamında olmayan destek hizmeti ve hizmet alımında müşterinin talep ya da talimatını zorunlu kılar; değerleme, derecelendirme ve bağımsız denetimi dışarıda tutar. Metin üçünü sayıyor, listeyi açık bırakmıyor.
4. **Sırrın sınırı ve talimatın biçimi doğru.** Müşteri olduğunu gösteren her bilgi sırdır (m.4/3); önceden var olan veri tek başına sır değildir, bunu gösterecek biçimde işlenince sır olur (m.4/4). Hizmet rızaya, talebe ya da talimata bağlanamaz (m.6/3). Talimat yazılı ya da kanıtlanabilir kalıcı veri saklayıcısıyla alınır, aynı yolla iptal edilir, elektronik bankacılıkta görüntülenir (m.6/4).
5. **Yabancı mercie yanıtın iki yolu ayrılmış.** Müşteri sırrında Kurul izni gerekir (5411 m.98/3; Yönetmelik m.6/9). Yalnız bankaya ait sırda yönetim kurulu kararı (m.5/5) ile paylaşımdan önce Kuruma yazılı bildirim (m.6/9) birlikte aranıyor. Yetkinin genel müdürlüğe devri yazılmamış; bu da dar yazımdır. surum 5 notundaki m.98/3 önerisi böylece kapandı.
6. **Ana ortaklıkta kimliğin gizlenmesi.** "Kural olarak" sözü, m.6/8'de Kurumun uygun görüşüne ve yüzde on kredi eşiğine bağlanan ayrıkları saklı tutuyor. İç denetimde ayrık yoktur (m.6/10); metin de "her zaman" diyor.
7. **Sağlık ve cinsel hayat verisi.** m.6/2 bu verinin istisnalardan biri dayanak gösterilerek paylaşılmasını yasaklar; metin yasağı aynı yere, istisnalara bağlıyor.
8. **Ceza Kanundaki yükümlülüğe bağlı kaldı.** "Uymayanlara" sözü 5411 m.73/3'teki sır yükümlülüğünün hemen ardında duruyor; Yönetmelikten gelen cümleler araya girmiyor (m.159/1).

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): vekil ayrığı m.5/7'nin öbür yarısını, bilginin doğrudan yargı, tahkim ya da arabuluculuk makamına verilmesini anmıyor. Söz dar, yanlış değil. surum 8'i inceleyen de bunu küçük saymış, düzeltme sonraki dalgaya bırakılmıştı; bu bölüm aynı sonuca varıyor.

Metinde anılan ama dayanaklarda olmayan maddeler: 5411 m.98; Yönetmelik (39171) m.4, 5, 6. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.73, 98, 159. 2026-12-22'de kapıdan alınan metin: Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik (`tr://yonetmelik/39171`, işlenmiş son değişiklik 24/12/2021-31699): m.1–6. Sonraki bir değişikliğe rastlanmadığı bilgisi ikincil kaynaktandır. Dayanak alıntıları surum 6'dan beri değişmedi; `kural-dogrula` ve test bu turda koşulmadı. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
