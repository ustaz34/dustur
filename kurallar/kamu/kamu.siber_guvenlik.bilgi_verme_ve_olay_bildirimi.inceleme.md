# İnceleme: kamu.siber_guvenlik.bilgi_verme_ve_olay_bildirimi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu ve task-8d dosyaları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Yeniden inceleme: claude-sonnet-5-5 (2026-12-21), `bc2c3ab` sonrası (surum 2); inceleyen yine kuralı yazandan bağımsızdır (yazar raporundan yalnız "Şema istekleri" bölümü okundu); Kural-ozeti aşağıda güncellendi
- Son inceleme: claude-sonnet-5-5 (2026-12-21), `de32afe` sonrası (surum 3); Kural-ozeti aşağıda güncellendi

Kural-ozeti: 4faf7d12b94d32ebdbe050319f6cc937d86f4da6adb88e8acae4c7ea53b6a900

## Kapsam ve tetik

Tetik `herhangi: [kamu_kurumu_musterisi: true, sektor: kamu]`. **Bu daraltma hukuken yanlış sonuç veriyor.**

- Kanun m.2/1 (tohum, birebir): "Bu Kanun, siber uzayda varlık gösteren, faaliyet yürüten, hizmet sunan kamu kurum ve kuruluşları, kamu kurumu niteliğinde meslek kuruluşları, gerçek ve tüzel kişiler ile tüzel kişiliği bulunmayan kuruluşları kapsar." m.2/2 yalnız istihbari faaliyetleri dışarıda bırakır. m.7/1'in hitabı: "Bu Kanun kapsamında yer alan ve bilişim sistemleri kullanmak suretiyle hizmet sunan, veri toplayan, işleyen ve benzeri faaliyet yürütenler". Bir yazılım/web/mobil projesi tanım gereği bunların içindedir; kamu müşterisi aranmaz. m.4/1-e de siber güvenlik tedbirlerinden "tüm kamu kurum ve kuruluşları ile gerçek ve tüzel kişiler"i sorumlu tutar. İkincil kaynaklar (CMS Law; hukukihaber; Bilgehan 2025) da kapsamı kamu/özel ayrımı olmaksızın geniş okur.
- Kuralın kendi metni bunu biliyor ("Kanunun kapsamı (m.2) kamu kurumlarıyla sınırlı değildir … diğer projeler için bu yükümlülüğün bulunmadığı sonucu çıkarılamaz"). Ama **bu uyarı yalnız kuralı alan projelere görünür**: tetik kamu müşterisi/sektörü olmayan projede kural dönmez, uyarı da dönmez. Motor `kamu_kurumu_musterisi`/`sektor`ü başka kurallarda tetik alanı olduğu için `kapsam_disi`ne de koymaz; `kapsam_disi` işaretçileri ise yalnız tetiği hiçbir kuralda geçmeyen alanlar içindir (ve `arama-ipuclari` her konuya tek ifade verir). Sonuç: özel sektör bir proje 7545 hakkında yanıtta tek satır görmez ve "yükümlülük yok" izlenimi alır. Kuralın en önemli cümlesi yanlış kitleye yazılmış.
- Aşırı kapsama değil, **eksik kapsama** sorunu. Kamu müşterisi olan projeyi yakalaması doğru; kamu kurumları hakkında m.16/1 hapis yaptırımı uygulanmaz ("Kamu kurum ve kuruluşları hariç olmak üzere" — tohum), yani tetik yaptırımın en ağır olduğu kitleyi (özel sektör) dışarıda bırakıyor.
- Öneri: tetik evrensel olmalı (7545 m.7/1-a, -b ve -d her kapsam içindekine yöneliktir). Tetik dilinde "her zaman" ilkeli yok; mevcut dille kurulabilen eşdeğeri `herhangi: [{kisisel_veri: true}, {kisisel_veri: false}]` (scratch kopyada `kurallar.mjs --ozet` ile şemaya uyduğu görüldü); `kisisel_veri` bilinmiyorsa kural kaybolmaz, `koşullu` döner. Kalıcı çözüm sözleşme değişikliğidir (tetik diline `her_zaman`); koordinatörün kararı.

**Yürürlük ve alt düzenleme (sorulan).**
- m.20: Kanun yayımı tarihinde yürürlüğe girdi (Resmî Gazete 19/3/2025, sayı 32846). Ceza ve idari para cezası hükümleri için ayrı erteleme yok (tohum `tam_metin` okundu).
- Geçici m.1/6 (tohum `mevzuat.parquet` `tam_metin`, birebir): "Bu Kanunun uygulanmasına ilişkin düzenlemeler, bir yıl içinde yürürlüğe konulur. Bu düzenlemeler yürürlüğe girinceye kadar mevcut düzenlemelerin bu Kanuna aykırı olmayan hükümlerinin uygulanmasına devam olunur." Bir yıl 19/3/2026'da doldu. Yayımlanmış genel bir uygulama yönetmeliği bu incelemede bulunamadı; Siber Güvenlik Başkanlığı "Siber Dayanıklılık Yönetmeliği Taslağı" ile "Denetim Yönetmeliği Taslağı"nı görüşe açmıştır (görüş süresi 3/12/2026; ikincil: Erdem & Erdem, 20/11/2026): tüm kapsam içindekiler için temel siber hijyen ve siber olayların "gecikmeksizin" bildirimi, kritik altyapı için ek yükümlülükler; bildirim süresi (saat/gün), yürürlük ve geçiş süreleri sayfada yok. Yani m.7/1-b'nin **somut bildirim süresi, kanalı ve eşiği henüz doğrulanabilir bir metinde yok**; kural "gecikmeksizin"den fazlasını yazmıyor ve doğru yapıyor.
- m.16/10 (tohum): idari para cezası "(a), (b) ve (c) bentlerindeki" görevler için 1.000.000–10.000.000 TL; **(a) bendi 7590 sayılı Kanunla (24/7/2026) eklendi ve 31/7/2026'da yürürlüğe girdi** (tohum dipnotu [1] ve değişiklik tablosu). Bilgi/belge verme yükümlülüğünün idari yaptırımı bu tarihten önce yoktu. Kuralın metni ve alıntısı güncel hâle uygun.
- m.6/1-g: Başkanlık kapsam içindekileri sınıflandırabilir ve yükümlülükleri farklılaştırabilir; bu nedenle somut kapsamın daralacağı beklenebilir ama bugün için yasada daralma yok.

## Özet ve parametreler

`yukumluluk` m.7/1-a ve -b'yi ve m.16/10 idari para cezasını doğru özetliyor (tohum alıntıları birebir; kural-dogrula DEĞİŞMEDİ). Eksik/yanıltıcı olanlar:
1. **"Bu görev ve sorumlulukları yerine getirmeyenlere idari para cezası verilir" eksik**: bilgi, belge, yazılım, veri ve donanımı vermeyenler veya alınmasını engelleyenler hakkında (kamu kurum ve kuruluşları hariç) 1–3 yıl hapis ve 500–1500 gün adli para cezası öngören **m.16/1** kuralda yok (tohum, birebir). İdari para cezası ve hapis birbirini dışlamaz biçimde okunmamalı; fiilin suç mu kabahat mi sayılacağı (Kabahatler Kanunu m.15 uygulaması) bu incelemede doğrulanmadı.
2. m.7/1-d ("Başkanlık tarafından geliştirilen politika, strateji, eylem planı ile yayımlanan diğer düzenleyici işlemlerde yer alan hususları yerine getirmek ve gerekli tedbirleri almak") kuralda yok; m.16/10 bu bendi anmaz, yine de yükümlülüktür.
3. m.8/4 denetime açıklık ("ilgili cihaz, sistem, yazılım ve donanımları verilen sürelerde denetlemeye açık tutmak, … gerekli önlemleri almak") ve yaptırımı m.16/11 (100.000–1.000.000 TL; ticari şirketlerde brüt satış hasılatının %5'ine kadar) bu kuralın konusu dışında ama aynı kapsamdaki projeye aynı ölçüde yöneliktir; ayrı kural olarak katalogda yok (kapsam boşluğu, aşağıda).
4. "Bilişim sistemleri kullanmak suretiyle hizmet sunan, veri toplayan, işleyen" tanımı çok geniştir; AYM'nin 2021/13 sayılı kararında İletişim Başkanlığının "gerekli gördüğü bilgileri" isteme yetkisini iptal etmediği; Bilgehan'ın ise "her türlü veri, bilgi" ifadesinin sınırının belirlenemez olduğunu ve kişisel verilerden ayrı düşünülemeyeceğini kaydedip yine de yetkinin CBK'de değil kanunda düzenlenmiş olmasını (Anayasa m.13 ve m.20 gereği) yerinde bulduğu görüldü (aşağıda); bu, kuralın "yükümlülük" niteliğini ortadan kaldırmaz.
5. Parametre yok: doğru.

## Normlar hiyerarşisi

Kanun m.2, m.6/1-b–ç ve -g, m.7, m.8, m.16 esastır. Uygulama düzenlemeleri Cumhurbaşkanı yönetmeliğine (m.6/3, m.9/5) ve Başkanlığın usul/esaslarına (m.8/2, m.18/4) bırakılmıştır; çıkana kadar Geçici m.1/6 uyarınca mevcut düzenlemelerin Kanuna aykırı olmayan hükümleri uygulanır. 7590/2026 ile eklenen Geçici m.2 (BTK'dan devredilen görevlerde ikincil düzenleme çıkana kadar mevcut düzenlemelerin uygulanması; BTK/Telekomünikasyon İletişim Başkanlığı atıflarının Siber Güvenlik Başkanlığına yapılmış sayılması) sektör düzenlemelerinin Başkanlığa bağlandığını gösterir; 7545 m.19 5651 ve 5809'a işlenmiştir (tohum). Sektörel siber güvenlik düzenlemeleri (ör. nükleer tesisler için NDK yönetmeliği, RG 5/5/2026; EPDK yetkinlik modeli) ayrıca vardır; bu incelemede açılmadı (ikincil arama sonucu). Kanun ile yönetmelik arasında çelişki doğrulanamadı: yönetmelik yok.

## İçtihat ve Kurul kararları

- 7545 hakkında AYM iptal kararı bulunamadı; bir milletvekilinin Kanunu AYM'ye taşıma açıklaması arama sonucunda görüldü (başvuru/esas numarası yok). tohum `mevzuat.parquet` 7545 değişiklik tablosunda AYM satırı yok (yalnız 7590).
- AYM, E.2018/134, K.2021/13, 3/3/2021 (RG 16/6/2021-31513) `tr://aym/norm/2018-134`: 14 sayılı CBK m.17/2 (İletişim Başkanlığının gerekli gördüğü bilgileri doğrudan isteme yetkisi) iptal edilmedi; gerekçe ve beş üyenin karşı oyu Bilgehan makalesindeki aktarımdan (karar metni açılmadı). 7545 m.7/1-a ile benzer ifade nedeniyle emsal olarak anıldı; doğrudan 7545 hakkında değildir.
- Yargıtay/Danıştay: 7545 yürürlükte olduğu kısa sürede uygulamaya ilişkin karar bulunamadı; Bedesten/kapı yok, bakılmadı. `celiski_taramasi: yapilmadi` kalmalı.

## Doktrin

- Bilgehan, A. Deniz, "Siber Güvenlik Başkanlığının Düzenlenişine Dair Değerlendirme", İstanbul Medipol Üniversitesi Hukuk Fakültesi Dergisi 12(1), Bahar 2025, s.63 vd.: m.6/1-b'deki "gerekli tedbir" yetkisini hukuki belirlilik bakımından eleştirir (tedbirlerin yönetmelikle ya da her olayda Başkanlıkça belirlenmesi ihtimali); m.7/1-a'daki "her türlü veri, bilgi, belge" için sınırın belirlenemezliğine ve kişisel verilerle ilişkisine dikkat çekmekle birlikte yetkinin kanunda düzenlenmiş olmasını Anayasa m.13 ve m.20 bakımından yerinde bulur. DergiPark dosyası (PDF metni doğrudan okundu): https://dergipark.org.tr/tr/download/article-file/4773511
- CMS Law, "Türkiye adopts first cybersecurity law": kapsamı kamu/özel ayrımı olmaksızın siber uzayda faaliyet gösteren herkes; hizmet sağlayıcı ve veri işleyenlerin bilgi verme, tedbir ve bildirim görevleri (WebFetch özeti): https://cms.law/en/tur/legal-updates/turkiye-adopts-first-cybersecurity-law
- hukukihaber, Siber Güvenlik Kanunu 2025 (WebFetch özeti; m.7 görevleri ve bekleyen düzenlemeler listesi): https://www.hukukihaber.net/siber-guvenlik-kanunu-2025/amp

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233), `maddeler.parquet`: 7545 m.1–21; kural-dogrula DEĞİŞMEDİ (2026-12-21). `mevzuat.parquet` (`tam_metin`, `dipnotlar`, `degisiklik_tablosu`, `tertip`; Geçici m.1 ve m.2 buradan okundu): 7545 `tertip: 5`. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Bilgehan makalesi PDF (doğrudan okundu): https://dergipark.org.tr/tr/download/article-file/4773511
- alomaliye ve lexpera Resmî Gazete metinleri (WebFetch özeti; Geçici m.1 özeti tohum `tam_metin`le birebir uyumlu çıktı): https://www.alomaliye.com/2025/03/19/7545-sayili-siber-guvenlik-kanunu/ ; https://www.lexpera.com.tr/resmi-gazete/metin/7545-siber-guvenlik-kanunu-32846 (erişim 2026-12-21)
- Erdem & Erdem, Siber Dayanıklılık ve Denetim Yönetmeliği Taslakları, 20/11/2026 (WebFetch özeti; taslak, bağlayıcı değil): https://www.erdem-erdem.av.tr/siber-dayaniklilik-yonetmeligi-ve-denetim-yonetmeligi-taslaklari-yayimlandi
- Arama sonucu özetleri (açılmadı): resmigazete.gov.tr 5/5/2026 (NDK yönetmeliği), AYM norm kararları arama sonuçları, EY Digilaw Quarterly (PDF okundu; "11 Aralık 2027" AB Siber Dayanıklılık Yasasına aittir, 7545 ile ilgisiz).

## Önceki karar (28e524b, surum 1): duzelt

Gerekçe: Kural metni 7545 m.7/1 ve m.16/10'a sadık, "gecikmeksizin"in ötesinde somut süre uydurmuyor ve kapsamı kendi metninde doğru anlatıyor. Ama (1) tetik özel sektörü dışarıda bıraktığı için kuralın "kamu ile sınırlı değildir" uyarısı gereken kitleye hiç ulaşmıyor: bu, kullanıcıya "yükümlülük yok" yanılgısı veriyor ve sistemin "yokluğu uygunluk gibi sunmama" ilkesiyle bağdaşmıyor; (2) m.16/1 hapis yaptırımı eksik; (3) uygulama durumu (alt düzenleme bekleniyor) yükümlülük metninde yok.

Somut değişiklik (`surum: 2`):

1. `tetik`:
   ```yaml
   tetik:
     herhangi:
       - kisisel_veri: true
       - kisisel_veri: false
   ```
   (Geçici çözüm; kalıcısı tetik diline `her_zaman`. `kamu_kurumu_musterisi`/`sektor: kamu` kolları artık gereksiz.)
2. `yukumluluk` yeniden yazılır (kısaltılmış öneri): "7545 sayılı Siber Güvenlik Kanunu siber uzayda varlık gösteren, faaliyet yürüten, hizmet sunan kamu kurum ve kuruluşlarını, gerçek ve tüzel kişileri ve tüzel kişiliği bulunmayan kuruluşları kapsar (m.2); kamu müşterisi olmayan özel sektör projeleri de kapsamdadır. Bu Kanun kapsamında yer alan ve bilişim sistemleri kullanmak suretiyle hizmet sunan, veri toplayan, işleyen ve benzeri faaliyet yürütenler; Siber Güvenlik Başkanlığının görev ve faaliyetleri kapsamında talep ettiği her türlü veri, bilgi, belge, donanım, yazılım ve diğer katkıyı öncelikle ve zamanında Başkanlığa iletmekle; siber güvenliğe yönelik olarak milli güvenlik, kamu düzeni veya kamu hizmetinin gereği gibi yürütülmesi amacıyla mevzuatın öngördüğü tedbirleri almakla ve hizmet sundukları alanda tespit ettikleri zafiyet veya siber olayları gecikmeksizin Başkanlığa bildirmekle; Başkanlığın yayımladığı politika, strateji, eylem planı ve diğer düzenleyici işlemlerdeki hususları yerine getirmekle sorumludur (m.7/1-a, -b, -d). Bu görevleri yerine getirmeyenlere bir milyon ile on milyon Türk lirası arasında idari para cezası verilir (m.16/10); Başkanlığın ve denetim görevlilerinin istediği bilgi, belge, yazılım, veri ve donanımı vermeyen ya da alınmasına engel olanlar (kamu kurum ve kuruluşları hariç) bir yıldan üç yıla kadar hapis ve adli para cezasıyla cezalandırılır (m.16/1). Kanun 19/3/2025'te yürürlüğe girmiştir; uygulamaya ilişkin düzenlemelerin bir yıl içinde çıkarılması öngörülmüş ve çıkana kadar mevcut düzenlemelerin Kanuna aykırı olmayan hükümlerinin uygulanması kararlaştırılmıştır (Geçici m.1/6). Başkanlık kapsamdakileri sınıflandırıp yükümlülükleri farklılaştırabilir (m.6/1-g); bildirimin süresi, kanalı ve eşikleri yayımlanmış bir düzenlemeyle doğrulanmadan bu kuraldan somut bir süre ya da eşik çıkarılamaz."
3. `dayanaklar` eklenir (hepsi scratch kopyada `kural-dogrula` ile DOĞRULANDI, `tertip: "5"`):
   ```yaml
   - tr_uri: tr://kanun/7545/m2/f1
     alinti: "Bu Kanun, siber uzayda varlık gösteren, faaliyet yürüten, hizmet sunan kamu kurum ve kuruluşları, kamu kurumu niteliğinde meslek kuruluşları, gerçek ve tüzel kişiler ile tüzel kişiliği bulunmayan kuruluşları kapsar."
   - tr_uri: tr://kanun/7545/m7/f1/b-d
     alinti: "Siber olgunluğun artırılmasına yönelik Başkanlık tarafından geliştirilen politika, strateji, eylem planı ile yayımlanan diğer düzenleyici işlemlerde yer alan hususları yerine getirmek ve gerekli tedbirleri almak."
   - tr_uri: tr://kanun/7545/m16/f1
     alinti: "Kamu kurum ve kuruluşları hariç olmak üzere bu Kanunla yetkilendirilen mercilerin ve denetim görevlilerinin görev ve yetkileri kapsamında istedikleri bilgi, belge, yazılım, veri ve donanımı vermeyenler veya bunların alınmasına engel olanlar"
   - tr_uri: tr://kanun/7545/m16/f1
     alinti: "bir yıldan üç yıla kadar hapis ve beşyüz günden binbeşyüz güne kadar adli para cezası ile cezalandırılır."
   ```
   Geçici m.1/6 `kural-dogrula` ile adreslenemez (Geçici madde; tohum `maddeler`inde yok); metinde anılır, dayanağa kapıdan alınabilirse eklenir.
4. `ilgili`: `kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri` kalır.
5. Kapsam boşlukları (ayrı kural önerisi): m.8/4 denetime açıklık + m.16/11 yaptırım (alıntılar scratch'te DOĞRULANDI: "Denetime tabi tutulanlar, ilgili cihaz, sistem, yazılım ve donanımları verilen sürelerde denetlemeye açık tutmak, denetim için gerekli altyapıyı temin etmek ve çalışır vaziyette tutmak için gerekli önlemleri almak zorundadır." ve "8 inci maddenin dördüncü fıkrasındaki yükümlülüklerini yerine getirmeyenlere, yüzbin Türk lirasından bir milyon Türk lirasına kadar,").
6. `celiski_taramasi: yapilmadi` kalır. Alt düzenleme yayımlandığında (Siber Dayanıklılık/Denetim Yönetmelikleri) kural yeniden gözden geçirilmeli.

## Yeniden inceleme (bc2c3ab, surum 2)

**Önceki bulguların durumu**

1. Tetik evrensel olmalı: BÜYÜK ÖLÇÜDE UYGULANDI; özel sektör projeleri artık yakalanıyor (biçimi ve yan etkileri aşağıda).
2. m.16/1 hapis: UYGULANDI (iki alıntı tohumla birebir; "hapis ile idari para cezasının birbirini dışlayıp dışlamadığı doğrulanmamıştır" ifadesi dürüst).
3. m.2 ve m.7/1-d: UYGULANDI; metin (d) bendinin m.16/10 sayımında olmadığını ayrıca belirtiyor (doğru: tohum m.16/10 "(a), (b) ve (c)").
4. Uygulama durumu: UYGULANDI (m.20 yürürlük; Geçici m.1/6; m.6/1-g sınıflandırma yetkisi; "somut süre ya da eşik çıkarılamaz").
5. m.8/4 + m.16/11 ayrı kuralı: yazarın yeni-kural listesinde (denetime açıklık); bu kuralı bloklamaz.

**ÖZEL SORU: yeni 8 kollu tetik (sektor ≠ diger, kisisel_veri, log_tutma, elektronik_ticaret, dijital_icerik, aracilik_hizmeti, internet hizmet rolleri, kamu müşterisi) — Kanun m.2/m.7 kapsamına göre doğru mu, aşırı mı?**

Hüküm: Kanunun kapsamı bakımından AŞIRI DEĞİL. "Kişisel veri işleyen hemen her projede yükümlülük olarak dönmesi" kanunun kendi sonucudur. Aşağıda iki iyileştirme (tetik biçimi, sunum) önerilir; ikisi de bloklamaz.

- **Kapsam.** m.2/1 (tohum): "Bu Kanun, siber uzayda varlık gösteren, faaliyet yürüten, hizmet sunan kamu kurum ve kuruluşları, kamu kurumu niteliğinde meslek kuruluşları, gerçek ve tüzel kişiler ile tüzel kişiliği bulunmayan kuruluşları kapsar." m.7/1'in hitabı: "bu Kanun kapsamında yer alan ve bilişim sistemleri kullanmak suretiyle hizmet sunan, veri toplayan, işleyen ve benzeri faaliyet yürütenler". Ne kişisel veri, ne sektör, ne kamu müşterisi, ne log tutma, ne bir büyüklük eşiği aranır. Kişisel veri işleyen proje, "veri toplayan, işleyen"in tam ortasındadır. Başkanlık m.6/1-g ile kapsamdakileri sınıflandırıp yükümlülükleri farklılaştırabilir; ancak bu yetkiyle yayımlanmış bir daraltma bulunamadı (ikincil kaynaklar 16/12/2026 itibarıyla Siber Dayanıklılık ve Denetim Yönetmeliği taslaklarının, 18/11/2026'da görüşe açılıp görüş süresi 3/12/2026'da dolanların, yayımlanmadığını bildiriyor; arama sonucu özeti, sayfalar açılmadı). Bugün dar bir tetik, kanunun söylemediği bir daralmayı uydurmak olur.
- **'Koşullu + netleştiren alan' doğru yaklaşım DEĞİL.** `koşullu`, "kapsam belirsiz, şu alanı söylerseniz belli olur" demektir; oysa burada kapsam KESİN, belirsiz olan içeriktir (bildirim süresi, kanal, eşik; "mevzuatın öngördüğü tedbirler"). `koşullu` kullanıcıya "belki bu yükümlülüğünüz yoktur" sinyali verir; bu, kanunun m.2'sine aykırı bir izlenimdir ve motorun `kapsam_disi`/sessizlik sorununu geri getirir. Yükümlülük olarak dönmesi doğrudur; sunum içeriği düzeltmelidir (aşağıda 2).
- **Yükümlülüğün gerçek ağırlığı.** (a) bendi Başkanlığın TALEBİ doğunca işler; (b) bendi projenin tespit ettiği zafiyet/olayda ve "mevzuatın öngördüğü tedbirler" için işler (tedbirlerin içeriği doğrulanmış bir metinde yok; Bilgehan'ın belirlilik eleştirisi bunu vurgular); (d) bendi Başkanlık düzenleyici işlemleri yayımlayınca işler. Yani kural bugün projeye "önceden yapılacak bir kayıt/başvuru" yüklemez; yükümlülük talep ve olay hâlinde doğar. Kullanıcı bunu aksine anlarsa kural aşırı gibi görünür.

**Tetiğin biçimi (asıl bulgu).** 8 kollu `herhangi`, kanunun kapsamını bu alanlara bağlıymış gibi gösteren bir VEKİLDİR. Motorun üç değerli (Kleene) mantığı, scratch'te `src/uyum/tetik.ts` paketlenip altı profille denendi:

| Profil | 8 kollu (bc2c3ab) | `sektor` tümü (öneri) |
|---|---|---|
| boş profil | koşullu; 8 alan sorulur | koşullu; yalnız `sektor` sorulur |
| `sektor: diger`, diğerleri bilinmiyor | koşullu; 7 alan sorulur | doğru |
| `sektor: diger` + 7 alan `false`/`[]` | YANLIŞ (kural dönmez, sessiz) | doğru |
| `sektor: diger` + `kisisel_veri: true` | doğru | doğru |
| `sektor: saas` | doğru | doğru |

(a) Seyrek profilde 8 alan "netleştirilsin" diye sorulur; cevap sonucu değiştirmediği hâlde kanunun kapsamı bu alanlara bağlıymış gibi gösterilir. (b) `diger` + hepsi `false` profilinde kural sessizce kaybolur; böyle bir proje hizmet sunmayan/veri toplamayan bir yazılım olabilir (m.7/1 hitabı dışında), ama tetik bunu "hizmet yok" kanıtı olarak değil vekil olarak kullandığından garanti etmez; bu sınır durumu YAML yorumunda anlatılmış ama çıktıya yansımaz (kayıt `yukumluluk`, `parametreler`, `dayanaklar` vb. taşır, yorum değil). Her iki sorun nadir ve yanlış sonuç üretmez, sessizlik üretir: bloklamaz.

Öneri (tetik): geçici olarak `tetik: { alan: sektor, icinde: [e_ticaret, fintech_odeme, bankacilik, saglik, kamu, egitim, oyun, saas, diger] }` (profil `sektor` enum'unun tamamı; scratch'te `kurallar.mjs --ozet` ile şemaya uyduğu ve yukarıdaki tablo sonuçlarını verdiği görüldü). Bu, ilk turdaki `kisisel_veri: true/false` önerimden iyidir: `sektor` zaten diğer kurallar için sorulan temel alan olduğundan "netleştirme" bir ek soru doğurmaz. Kalıcı çözüm Ş9'dur.

**Ş9 (`her_zaman` tetiği) değerlendirmesi: hukuken GEREKLİ, geçici alternatif yeterli.** Kanun kapsamı m.2/m.7'de kişi türüne ya da sektöre bağlanmamıştır; "her proje" kuralları katalogda yalnız bu kural için değil (ör. genel hükümler) çıkacaktır. `her_zaman`, `herhangi`/`icinde` hileleriyle aynı sonucu daha açık ifade eder ve `kapsam_disi` hesabını bozmaz. Alternatif `bilisim_hizmeti_sunma` alanı HUKUKEN GEREKSİZ ve zararlı: m.7/1 hitabı "bilişim sistemleri kullanmak suretiyle hizmet sunan, veri toplayan, işleyen" kitlesidir ve katalogun her profili zaten böyle bir sistemdir; ek bir soru kullanıcıyı yanıltıcı bir "hayır" cevabına ve yanlış sessizliğe iter.

**Sunum önerileri (bloklamaz)**
1. `yukumluluk`a: "Yükümlülükler Başkanlığın talebi ve projenin tespit ettiği zafiyet ya da siber olay hâlinde doğar; bu kuraldan önceden yapılacak bir kayıt ya da başvuru çıkmaz." cümlesi.
2. m.16/10: "(a) bendine ilişkin idari para cezası 7590 sayılı Kanunla (24/7/2026) eklenmiş olup 31/7/2026'dan beri uygulanır; (b) ve (c) bentleri için ceza Kanunun yayımından beri vardır" (tohum dipnotu [1], değişiklik tablosu). Metin yalnız "Kanun yayımı tarihinde yürürlüğe girmiştir (m.20)" diyor; bu, (a) bendi için ceza tarihini geriye çekilmiş gösterebilir.
3. m.16/1'in ilk alıntısı "bu Kanunla yetkilendirilen mercilerin ve denetim görevlilerinin" der; metindeki "Başkanlığın ve denetim görevlilerinin" ifadesi bunu daraltır ("bu Kanunla yetkilendirilen merciler").
4. Taslak Siber Dayanıklılık Yönetmeliği'nin önerdiği 12 saatlik ilk bildirim süresi ikincil kaynaklarda bildirilmektedir (taslak, bağlayıcı değil; arama sonucu özeti): kural bunu yazmıyor ve doğru yapıyor; yönetmelik yayımlanana dek yazılmamalı.

Kaynaklar (arama sonucu özetleri, sayfalar açılmadı): https://kamerbilisim.com/haberler/siber-dayaniklilik-yonetmeligi-taslagi-12-saatte-bildirim-sarti ; https://www.cyberartspro.com/tr/siber-dayaniklilik-yonetmeligi-taslagi/

### Yeniden incelemede bakılan kaynaklar

- `git show bc2c3ab` (7 YAML, hepsi `surum: 2`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` (bankacılık + kamu): 5 kural DEĞİŞMEDİ (alıntılar tohumla birebir), 2 taslak BAŞARISIZ (`parametre_alintida_yok`; taslak için beklenen); `kurallar.mjs --ozet` ile güncel Kural-ozeti.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): `maddeler.parquet` ve `mevzuat.parquet` `tam_metin`: 7545 m.2–9, m.16, Geçici m.1; 6493 m.3, 4, 5, 12–14, 18, 23, 27–29; CBK 1 geçici m.1 ve 183 sayılı CBK dipnotları. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Yazar raporundan yalnız "Şema istekleri" bölümü okundu (görev gereği); raporun başka bölümleri ve diğer `task-8d-*` dosyaları okunmadı. Hiçbir `*.gov.tr` adresi açılmadı (arama sonucu olarak çıkanlar dâhil).

## Önceki karar (b628883, surum 2): onay

Gerekçe: Kural kanuna sadık; 8 kollu tetik kanunun kapsamı bakımından aşırı değil (m.2 ve m.7/1 kişisel veri, sektör ya da kamu müşterisi aramaz) ve ilk turdaki "özel sektör sessiz kalıyor" bulgusunu kapatıyor. Tetik biçimi (vekil alanlar, sınır durumunda sessizlik, 8 alanlı netleştirme listesi) ve sunum için bloklamayan öneriler yukarıda: geçici olarak `sektor` enum'unun tamamı, kalıcı olarak Ş9 `her_zaman`; `yukumluluk`a "talep/olay hâlinde doğar" cümlesi; m.16/10 (a) bendi tarihi. `celiski_taramasi: yapilmadi` olduğundan bu onay tek başına `ajan_incelemeli`ye terfi sağlamaz; terfi için çelişki taraması ayrıca gerekir.

## Yeniden inceleme (de32afe, surum 3)

**Önceki önerilerimin uygulanması**

1. Tetik: DOĞRU UYGULANDI. `tetik: { alan: sektor, icinde: [e_ticaret, fintech_odeme, bankacilik, saglik, kamu, egitim, oyun, saas, diger] }` (profil `sektor` enum'unun tamamı); YAML yorumu bunu bir vekil olduğunu ve Ş9 `her_zaman`ın kalıcı çözüm olduğunu açıkça söylüyor ("kapsam dışı bırakma anlamı taşımaz"). Önceki turda scratch'te sınanan tabloya göre: `sektor` bilinen her profilde doğru, yalnız `sektor` bilinmiyorsa `koşullu` ve yalnız `sektor` sorulur; `diger` + tüm bayraklar `false` profili artık sessiz kalmaz. `kurallar.mjs --ozet` şemaya uyduğunu doğruladı.
2. m.16/1 "bu Kanunla yetkilendirilen mercilerin ve denetim görevlilerinin": DOĞRU UYGULANDI (tohum m.16/1 ile birebir).
3. m.16/10 (a) bendi tarihi: UYGULANDI; doğruluğu aşağıda.
4. "Önceden yapılacak kayıt/başvuru çıkmaz" cümlesi: UYGULANDI; bir kusuru aşağıda (bloklamaz).
5. Taslak yönetmeliğin 12 saatlik süresi: kurala yazılmadı (doğru).

**Özel kontrol: m.16/10 (a) bendi tarihleri ve "(b), (c) ilk metinden beri" çıkarımı** (tohum `mevzuat.parquet`, 7545, `tertip: 5`; `maddeler.parquet`'te DEĞİL)

- `dipnotlar` sütunu tek dipnot taşır: "[1] 24/7/2026 tarihli ve 7590 sayılı Kanunun 27 nci maddesiyle bu fıkraya “(b)” ibaresinden önce gelmek üzere “(a),” ibaresi eklenmiştir." `tam_metin`de m.16/10'un sonunda [1] işareti var. YAML'daki "7590 sayılı Kanunun 27 nci maddesiyle … eklenmiştir" DOĞRU.
- `degisiklik_tablosu` tek satır taşır: "7590 | 6, 16, Geçici Madde 2, Ekli (1) Sayılı Liste | 31/7/2026" (Yürürlüğe Giriş Tarihi). "31/7/2026'da yürürlüğe girmiştir" DOĞRU, ancak kaynağı tablonun bu birleşik satırıdır: tarih m.6, m.16, Geçici m.2 ve ek liste için birlikte verilir, madde madde ayrılmaz. 7590'ın kendi metni ve yürürlük maddesi tohumda aranmadı/okunmadı; "tohumdaki değişiklik tablosuna göre" diyen YAML ifadesi bu sınırı doğru yansıtıyor.
- "24/7/2026", 7590 sayılı Kanunun TARİHİDİR (kabul tarihi), eklenmenin yürürlük günü değildir. YAML "7590 sayılı Kanunun 27 nci maddesiyle (24/7/2026 tarihli) eklenmiştir" der; parantez Kanuna bağlanmalıdır ("24/7/2026 tarihli 7590 sayılı Kanunun 27 nci maddesiyle"). Mevcut biçim eklenme günü gibi okunabilir; küçük ifade nitidir, bloklamaz. Fiilî uygulama tarihi 31/7/2026'dır ("uygulanır" ifadesi doğru).
- "(b) ve (c) bentleri için ceza Kanunun ilk metninden beri vardır": ÇIKARIM DOĞRU, bir sınırla. Dayanaklar: (i) dipnot "(a),"nın "(b)" ibaresinden ÖNCE eklendiğini söyler; yani önceki metin "(b) ve (c)" ile başlıyordu; (ii) 7545 için değişiklik tablosunda başka hiçbir kanun ya da AYM kararı yok, 7590'ın etkilediği maddeler arasında m.7 de yok (dolayısıyla (b) ve (c) bentlerinin kendisi de değişmedi); (iii) m.20: Kanun yayımı gününde (RG 19/3/2025-32846) yürürlüğe girdi ve m.16 için ayrı erteleme yok. Sınır: derlenmiş metin ve dipnot sistemi kullanıldı; ilk Resmî Gazete metni açılmadı, yani "ilk metin" çıkarımı tohumun dipnot bütünlüğüne dayanır (ikincil nitelikte).

**Yeni bulgu (bloklamaz; kusur benim önerimden gelir).** Eklenen cümle "Bu yükümlülükler Başkanlığın talebi ya da projenin tespit ettiği zafiyet veya siber olay hâlinde doğar" (m.7/1-a, -b, -d için) yalnız (a) bendi ve (b) bendinin bildirim ayağı için kesin doğrudur. (b) bendinin tedbir ayağı ("mevzuatın öngördüğü tedbirleri almak") ve (d) bendi ("Başkanlık tarafından … yayımlanan düzenleyici işlemlerde yer alan hususları yerine getirmek") sürekli yükümlülüklerdir; doğumları Başkanlık talebine ya da olaya değil, ilgili mevzuatın/işlemin varlığına bağlıdır, içerikleri ise bu katalogda doğrulanmamıştır. Cümlenin parantezi ("tedbirlerin ve düzenleyici işlemlerin içeriği … doğrulanmamıştır") bunu kısmen dengeliyor, somut süre ya da eşik uydurulmuyor; bu yüzden bloklamıyor. Terfi sırasındaki bir sonraki surumda şöyle yazılması önerilir: "(a) bendi Başkanlığın talebiyle, (b) bendinin bildirim ayağı projenin tespit ettiği zafiyet ya da siber olayla doğar; (b) bendinin tedbir ayağı ve (d) bendi süreklidir ancak içeriği mevzuata ve Başkanlığın düzenleyici işlemlerine bağlıdır ve doğrulanmamıştır; bu kuraldan önceden yapılacak bir kayıt ya da başvuru çıkmaz."

**Başka yeni hata bulunamadı.** Dayanak alıntıları (m.2/f1, m.7/f1, m.7/f1/b-a, -b, -d, m.16/f10, m.16/f1 ×2) kural-dogrula ile DEĞİŞMEDİ; yürürlük (m.20) ve Geçici m.1/6 özetleri tohumla uyumlu.

### Son incelemede bakılan kaynaklar

- `git show de32afe` (2 YAML, `surum: 3`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` kamu: bilgi_verme ve kriterler DEĞİŞMEDİ (alıntılar tohumla birebir), Genelge taslağı beklenen BAŞARISIZ; `kurallar.mjs --ozet` ile güncel Kural-ozeti; yeni `sektor` tetiği şemaya uyuyor.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233), `mevzuat.parquet` `dipnotlar`, `degisiklik_tablosu` ve `tam_metin` (7545, `tertip: 5`): m.16/10 dipnotu ve değişiklik tablosu doğrudan okundu. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Hiçbir `*.gov.tr` adresi açılmadı; YAML ve `kurallar.json`'a dokunulmadı.

## Önceki karar (vekil `sektor` tetiği, surum 4): onay

Gerekçe: Önerilen tetik (`sektor` enum'unun tamamı), m.16/1 ifadesi, "önceden kayıt/başvuru çıkmaz" cümlesi ve m.16/10 (a) bendi tarihleri doğru uygulandı; m.16/10 dipnotu ve değişiklik tablosu tohumda doğrulandı, "(b), (c) ilk metinden beri" çıkarımı dipnot ve değişiklik tablosuyla tutarlı. Bloklamayan iki not: "doğar" cümlesinin (b) tedbir ayağı ve (d) bendi için hassaslaştırılması (kusur önerimden gelir) ve "(24/7/2026 tarihli)" parantezinin Kanuna bağlanması; ikisi de terfi sırasındaki bir sonraki surumda yapılabilir. `celiski_taramasi: yapilmadi` olduğundan bu onay tek başına `ajan_incelemeli`ye terfi sağlamaz; terfi için çelişki taraması ayrıca gerekir.

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 4 → 5; task-9-kararlar.md uygulama sırası 2, Ş9): `{alan: sektor, icinde: [9 sektörün tamamı]}` (vekil tetik) → `{ her_zaman: true }`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `sema-istekleri.md` Ş9 ve `task-9-kararlar.md` uygulama sırası 2).
- Kapsam: yalnız `surum: 4 → 5` tetik geçişi (`{alan: sektor, icinde: [9 sektörün tamamı]}` vekil tetiği → `{ her_zaman: true }`) ve YAML yorumu; `yukumluluk` ve dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 7545 m.2/1 kanunun kapsamını "siber uzayda varlık gösteren, faaliyet yürüten, hizmet sunan kamu kurum ve kuruluşları, … gerçek ve tüzel kişiler ile tüzel kişiliği bulunmayan kuruluşlar" olarak çizer (m.2/2 yalnız istihbari faaliyetleri dışarıda bırakır; tohumda birebir okundu); m.7/1'in hitabı "bilişim sistemleri kullanmak suretiyle hizmet sunan, veri toplayan, işleyen ve benzeri faaliyet yürütenler"dir. Kapsam kişi türüne, sektöre, kişisel veriye ya da kamu müşterisine bağlı değildir: `her_zaman` hukuken doğru tetiktir. Önceki vekil tetik (9 sektörün tamamı) aynı sonucu veriyordu ama `sektor` bilinmeyen profilde gereksiz koşullu/soru üretiyordu; yeni biçim bunu kaldırır.
2. **Fazla geniş mi? (her projeye yükümlülük).** Kapsam iddiası bir uygunluk hükmü değildir ve kural metni "herkese bir şey yapın" demiyor: (a) bendi yalnız Başkanlığın talebiyle, (b) bendinin bildirim ayağı yalnız projenin tespit ettiği zafiyet/siber olayla doğar; (b)'nin tedbir ayağı ile (d) süreklidir ama içeriği mevzuata bağlıdır ve "doğrulanmamıştır"; "bu kuraldan önceden yapılacak bir kayıt ya da başvuru çıkmaz" cümlesi vardır. Uç durum: siber uzayla hiç bağlantısı olmayan (ağa bağlı olmayan) bir yazılım m.2/1 ölçütü ("siber uzayda varlık gösteren"; m.3/1-i: internete/ağlara bağlı bilişim sistemleri) dışında kalabilir; kuralın ilk cümlesi bu ölçütü zaten yazıyor ve profilde karşılığı olan bir alan yok (`bilisim_hizmeti_sunma` alanı Ş9'da zararlı bulunup reddedilmişti: katalogdaki her proje bir bilişim sistemidir). Kabul.
3. **Bilinmiyor.** `her_zaman` hiçbir alana bakmaz; koşullu üretmez, netleştiren alan ve `kapsam_disi` katkısı yoktur. Motor deneyi: boş profil, `{kisisel_veri: false}`, banka, ödeme kuruluşu, kamu müşterisi dâhil denenen **her** profilde yükümlülük olarak döndü; hiçbirinde koşullu/yok.
4. **Metin tetikle uyumlu ve güncel.** m.7/1-a, -b, -d özeti; m.16/10 idari para cezası ((a) bendi 7590 sayılı Kanunla eklendi, 31/7/2026'dan itibaren; (b), (c) ilk metinden beri), m.16/1 hapis (kamu kurum ve kuruluşları hariç) ve "doğrulanmamıştır" ayrımları önceki incelemelerle tutarlı; YAML yorumu `her_zaman` semantiğini doğru anlatıyor. Alıntılar DEĞİŞMEDİ.
5. **İzlenecekler (zaman bombaları; ikincil).** Siber Dayanıklılık ve Denetim Yönetmeliği taslakları (Erdem & Erdem, 20/11/2026; görüş 3/12/2026): kapsamdakilerin tümü için temel siber hijyen ve siber olayların "gecikmeksizin" bildirimi; taslakta somut bildirim süresi yok; yönetmelik çıkınca bildirim süresi/kanalı yazılabilir ve kural yeniden gözden geçirilmelidir (Başkanlık sınıflandırması m.6/1-g ile yükümlülükleri farklılaştırabilir). Siber Güvenlik Kurulu'nun 5/5/2026 tarihli kritik altyapı sektör kararı (Legal 500 özeti; ikincil) bu kuralı değiştirmez; `kamu_bilisim_sistemleri_kriterleri` notunda ele alındı.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta); önceki karar başlığı "Önceki karar" olarak yeniden adlandırıldı.

## Karar: onay

Gerekçe: 7545 m.2/1 ve m.7/1 kapsamı herkestir; `her_zaman` tetiği doğru ve vekil sektör tetiğinin gereksiz koşullusunu kaldırıyor; kural metni yükümlülüğün hangi hâlde doğduğunu ayırıyor (talep / olay) ve önceden kayıt çıkmadığını söylüyor; alıntılar DEĞİŞMEDİ. İzlenecek: Siber Dayanıklılık Yönetmeliği (bildirim süresi).

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 6 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: metnin tamamı, cümle cümle 7545'e ve surum 5'e karşı.
- İncelenen özet: `71d17cd9f2ee477b216b0c530770fa33886e93f33e90640029b387614a9d6dde` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **düzelt**. Bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ön onay yükümlülüğü anılmıyor.** Metin m.7/1'in beş bendinden üçünü "görevleri (m.7/1)" diye verir ve "önceden yapılacak bir kayıt ya da başvuru çıkmaz" der. Aynı fıkranın (ç) bendi, belgelendirmeye tabi siber güvenlik şirketine faaliyetten önce Başkanlık onayı almayı yükler; onaysız faaliyet iki yıldan dört yıla kadar hapis gerektirir (m.16/2). Kural her projeye döner; (ç)'yi anlatan kardeş kural yalnız kamu müşterisi, kamu sektörü ya da kritik altyapı bildirene döner. `siber_guvenlik_urun_hizmeti_sunma` bildirilmezse yanıtta (ç)'ye işaret eden bir söz yoktur. Surum 5 özetlediği bentleri "(m.7/1-a, -b, -d)" diye sayıyordu; bu kayıt kısaltmada düştü.
2. **"her kişi ve kuruluşu kapsar (m.2)" fazla geniş.** m.2/2 kolluğun istihbari faaliyetleri ile 2937 ve 211 sayılı kanunlara göre yürütülen faaliyetleri kapsam dışında tutar. Hata güvenli yöndedir, tek başına düzeltme nedeni değildir.
3. **Kalanı Kanuna sadık.** m.7/1-a, -b, -d, m.16/1, m.16/10, m.17/2, m.20, m.6/1-g ve geçici m.1/6 metinle örtüşür; dokuz alıntı tohumda birebir vardır. 5326 m.17/7 doğru aktarılmış ve numarasıyla anılmıştır.

İstenen değişiklik (surum 7): görevler "görevlerinden üçü (m.7/1)" diye sunulsun; ön başvuru cümlesi bu üç bentle sınırlansın, (ç) ve m.16/2 anılsın; "her" kalksın, "(m.2/1)" yazılsın. Metni bu inceleyen önerdiği için surum 7'yi başka bir ajan inceler.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 7545 m.1–21; geçici m.1, m.16/10 dipnotu ve değişiklik tablosu (`mevzuat.parquet` tam metninden); 5326 m.3, 15, 17. `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Başkanlık düzenlemeleri okunmadı, hangi şirketlerin belgelendirmeye tabi olduğu doğrulanmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 7 metnini yazan ajanlardan bağımsızdır. Surum 6'yı inceleyen ajan düzeltme metnini önerdiği için surum 7'ye o karar vermedi.
- Kapsam: metnin tamamı, cümle cümle 7545'e ve 5326'ya karşı.
- İncelenen özet: `53deee3ba2c163fc9cdde6dca44048ccfbce2c8335c047b6a4dfdfad57563924` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ön onay yazılı.** Belgelendirmeye tabi siber güvenlik şirketinin faaliyetten önce onay alması (m.7/1-ç) ve onaysız faaliyetin suç olması (m.16/2) Kanuna uygun aktarılmıştır. "Önceden kayıt ya da başvuru istemez" sözü (a), (b) ve (d) bentlerinin metni için doğrudur. (b)'deki tedbirler ile (d)'nin gönderme yaptığı düzenlemeler okunmamıştır; metin bunu bir önceki cümlede söyler.
2. **Kalan cümleler Kanuna sadık.** m.2/1, m.7/1-a, -b, -d, m.16/1, m.16/10, m.17/2, m.20, geçici m.1/6, m.6/1-g ve 5326 m.17/7 ile karşılaştırıldı. (d) özetinde düşen "siber olgunluğun artırılmasına yönelik" kaydı görevi olduğundan geniş gösterir, daraltmaz; alıntıda durur.
3. **(a) cezasının tarihi doğru.** m.16/10 dipnotuna göre "(a)," ibaresini 7590 sayılı Kanunun 27 nci maddesi eklemiştir; değişiklik tablosu m.16 için yürürlük tarihini 31/7/2026 verir.
4. **"Doğrulanmamıştır" denen yerler.** Tedbirlerin ve (d)'nin içeriği ile bildirimin süresi, kanalı ve eşikleri tohumda yoktur. Hapis ile idari para cezasının ilişkisi ise 5326 m.15/3'tedir: aynı fiile yalnız suçtan yaptırım uygulanır, suçtan uygulanamıyorsa kabahatten. Metin bunu açık bırakır; ihtiyatlı yönde bir eksiktir, bloklamaz.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 7545 m.1–21, geçici m.1–2, m.16/10 dipnotu ve değişiklik tablosu (`mevzuat.parquet` tam metninin yerel dökümünden); 5326 m.3, 8, 15, 17; 5237 m.20. `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi. 2026-12-15 sonrası değişiklikler, Başkanlık düzenlemeleri ve içtihat okunmadı; hangi şirketlerin onaya tabi olduğu doğrulanmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 8 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 7'den sonra değişen beş yer: önceden kayıt cümlesi, suç ile kabahatin ilişkisi ve kısaltılan üç cümle (yıllık artış, ceza çarpanı, geçici m.1/6). Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `490430e770d67906e1ec49cc018105cc9353332e2078f1d76c9e8846a5606a29` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Suç ile kabahatin ilişkisi doğru.** 5326 m.15/3: fiil hem kabahat hem suçsa yalnız suçtan yaptırım uygulanabilir, uygulanamayan hâllerde kabahatten uygulanır. m.3/1-b bu genel hükmü idari para cezası gerektiren bütün fiillere uygular; 7545 m.16–17'de aksine hüküm yoktur. İstenen bilgiyi vermemek hem m.16/1'deki suç hem (a) bendi yönünden m.16/10'daki kabahattir. Kamu kurumları m.16/1'in dışındadır, onlar için kabahat yolu açık kalır; cümle bunu da karşılar.
2. **"Yalnız Kanun metnine bakılırsa" kaydı yerinde.** m.7/1-a, -b ve -d kayıt ya da başvuru anmaz; (b) ve (d)'nin gönderme yaptığı düzenlemeler okunmadı.
3. **Kısaltmalar kabul edilebilir.** "Üç ila beş katıdır", m.17/2'nin alt ve üst sınırıyla aynıdır. Yıllık artış cümlesi aynı bilgiyi aynı maddeyle (5326 m.17/7) verir. Geçici m.1/6'dan yalnız düzenlemelerin bir yıl içinde çıkarılacağı kaydı düştü; bu süre idareye verilmiştir, projeye ödev ya da hak yüklemez.
4. **Bilinen sınır (bloklamaz).** Tüzel kişiye ceza yaptırımı uygulanamaz (5237 m.20/2), ama idari para cezası verilebilir (7545 m.17/2 "gerçek veya tüzel kişiye"). Metin şirketi bu cezanın dışında göstermez, bunu açıkça da söylemez.

Bloklamayan not (kuralı değiştirmez): 5326 bu kuralın dayanağı değildir: m.15 ya da m.17 değişirse parmak izi bunu göstermez. Kaynak nöbeti kurulurken bu iki maddenin de izlenmesi önerilir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 7545 m.2, 5–7, 9, 16–18, 20, geçici m.1; 5326 m.2–5, 8, 15–17; 5237 m.20; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Başkanlık düzenlemeleri ve içtihat okunmadı. Değişmeyen (a) cezası tarihi (31/7/2026) surum 7 incelemesinde değişiklik tablosundan doğrulanmıştı; tablo madde dosyasında bulunmadığından burada yeniden bakılmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 9)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 9 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 8'den sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): kapsam dışı faaliyetler, bilgi talebinden kaçınma yasağı ve siber olayın tanımı eklendi; ceza cümleleri kısaldı ve (c) bendi çıktı; (a) cezasının başlangıç tarihi ile m.20 cümlesi silindi. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `4faf7d12b94d32ebdbe050319f6cc937d86f4da6adb88e8acae4c7ea53b6a900` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam ayrığı doğru.** 7545 m.2/2 iki kümeyi dışarıda bırakır: 2559, 2692 ve 2803 sayılı kanunlara göre yürütülen istihbari faaliyetler; 2937 ve 211 sayılı kanunlara göre yürütülen faaliyetler. "Kolluk istihbaratı" birinci kümeyi karşılar. İkincisinde Kanun "istihbari" kaydı koymaz, metin de koymaz.
2. **Kaçınma yasağı Kanundaki konuyla sınırlı.** m.6/1-ç bilgi, belge, veri ve kaydı sayar; donanım ve yazılımı saymaz. Metin dördünü aynen yazar.
3. **Siber olayın tanımı** m.3/1-g ile aynıdır: bilişim sistemi ya da veri; gizlilik, bütünlük veya erişilebilirlik.
4. **Ceza cümleleri doğru.** m.16/10, (a) ve (b) için 1–10 milyon TL öngörür; metnin anlatmadığı (c) çıkmış, (d)'nin o fıkrada yer almadığı yazılı kalmıştır. m.17/2'nin üç ila beş katı ile en çok iki katına artırılan tek cezası kısalırken korunmuştur. m.16/1'deki kamu ayrığı ve 5326 m.15/3 yerindedir.
5. **Silinenler sonucu değiştirmez.** (a) cezasının başlangıç tarihi yalnız ondan önceki fiilleri, m.20 ise Kanunun yürürlüğe girişini ilgilendirir. Kamu müşterisi olmayan projelerin de kapsamda olduğu, kapsam cümlesinden ve başlıktan okunur.

Metinde anılan ama dayanaklarda olmayan maddeler: 7545 m.3, 6, geçici m.1; 5326 m.15/3, 17/7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 7545 m.1–9, 16–21, geçici m.1–2; 5326 m.5, 15, 17. Kuralın 9 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Başkanlık düzenlemeleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
