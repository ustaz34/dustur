# İnceleme: kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu ve task-8d dosyaları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Yeniden inceleme: claude-sonnet-5-5 (2026-12-21), `bc2c3ab` sonrası (surum 2); inceleyen yine kuralı yazandan bağımsızdır (yazar raporundan yalnız "Şema istekleri" bölümü okundu); Kural-ozeti aşağıda güncellendi
- Son inceleme: claude-sonnet-5-5 (2026-12-21), `de32afe` sonrası (surum 3); Kural-ozeti aşağıda güncellendi

Kural-ozeti: 4bfd92e4b4ef6083a3c97aecc6858e89379cf720c57e9297dd40f9f5514f7bac

## Kapsam ve tetik

Tetik `herhangi: [kamu_kurumu_musterisi: true, sektor: kamu]`. Bu kural için **kamu daraltması büyük ölçüde doğru**: Kanun m.6/1-h (kural `tr://kanun/7545/m6/f1` adresini kullanıyor; m.6/1-ı için bent adresi `tr_uri`de geçersiz çıkıyor, scratch denemesi: `b-ı` ve `b-ç` `tr_uri_gecersiz`, bu yüzden fıkra düzeyi doğru tercih) Başkanlığın "kamu kurum ve kuruluşları ile kritik altyapıların bilişim sistemlerinde kullanılacak ve siber güvenliğe etkisi olan yazılım, donanım, ürün ve hizmetlere dair kriterler"i belirlemesine ilişkindir; m.7/1-c tedarik yükümlülüğü de "kamu kurumları ve kuruluşları ile kritik altyapılar"ın siber güvenlik ürün/hizmeti tedarikine yöneliktir. Kamu müşterisi olan satıcı hedef kitledir.

Eksikler ve yanılgı riskleri:
1. **Kritik altyapı** (özel sektör işletmeci) tetikte yok: "kritik altyapı" (m.3/1-d) can kaybına, büyük ekonomik zarara ya da kamu düzeninin bozulmasına yol açabilecek bilişim sistemlerini barındıran altyapılardır; bunları belirleme Başkanlıkta (m.5/1-c) ve sektörleri belirleme Siber Güvenlik Kurulunda (m.9/4-ç). Bankacılık, sağlık, enerji, haberleşme gibi sektörlerdeki projeler profilde kamu müşterisi olmadan da bu kapsamda olabilir. Profilde "kritik altyapı" olgusu yok; yanıtta yalnız "kamu" yazan kullanıcı bankacılık/enerji tedarikçisiyse kuralı hiç görmez. Çözüm tetik genişletmesi değil (kritik altyapı sektör listesi doğrulanmadan sektör sayılamaz): yukumluluk'ta "kritik altyapı işleticisine hizmet veriyorsanız" cümlesi ve ürünleşme önerisi olarak profil alanı.
2. **Güvenlik şirketi yükümlülükleri yok.** Proje siber güvenlik ürün/hizmeti sunuyorsa m.7/1-ç ("Sertifikasyon, yetkilendirme ve belgelendirmeye tabi siber güvenlik şirketlerince faaliyete başlamadan önce … Başkanlığın onayını almak") ve onun yaptırımı m.16/2 (onay, yetki ya da izin almadan faaliyet yürütenlere 2–4 yıl hapis ve 1000–2000 gün adli para cezası) doğrudandır; Geçici m.1/4 (siber güvenlik alanında faaliyet gösteren ticaret şirketleri, düzenlemelerin yürürlüğünden itibaren bir yıl içinde sertifikasyon/yetkilendirme/belgelendirmeyi tamamlamazsa "siber güvenlik" ibarelerini ticaret unvanı ve faaliyet konusundan çıkarır ya da tasfiye sürecini başlatır; tohum `tam_metin`, birebir) ayrıca vardır. Kuralın tetiği kamu müşterisi olan satıcıyı yakalıyor ama bu yükümlülük metinde yok: "siber güvenlik ürün/hizmeti sunuyorsanız" cümlesiyle eklenmeli. Genel yazılım satıcısı için m.7/1-c ve -ç uygulanmaz (yalnız "siber güvenlik ürün, sistem ve hizmetleri" için); bunun yanlış okunmaması da metinde yazılmalı.
3. **"Kriter yok" sonucu** doğru biçimde engelleniyor ("yayımlanmış kriter ve usuller … doğrulanmadan … 'kriter yok' sonucuna varılamaz"). Ek bilgi: Başkanlık kriterleri yayımlamadan önce kamu kurumlarının fiilî kriter seti Cumhurbaşkanlığı Dijital Dönüşüm Ofisinin 2020 tarihli Bilgi ve İletişim Güvenliği Rehberidir (2019/12 sayılı Genelge dayanaklı); Bilgehan (2025) 7545 m.6/1-h'nin bu alandaki yetkiyi kanuna taşıdığını söyler. Rehberin 7545 sonrası geçerliliği ve DDO'nun kapatılması (183 sayılı CBK ile; ikincil arama sonucu, tarih ve devir doğrulanmadı) belirsizdir. Kullanıcıya kamu müşterisi için Rehber/Genelge işaretçisi verilmeli (Genelge kuralı taslak olduğu ve boru hattı onu doğrulayamadığı için bu işaretçi ancak bu kuralın metninde görünebilir).

## Özet ve parametreler

`yukumluluk` m.6/1 ve m.7/1-c'yi doğru özetliyor; alıntılar tohumda birebir (kural-dogrula DEĞİŞMEDİ). "Başkanlık … belirler; talep edebilir ve önleyici tedbirler alabilir" cümleleri Başkanlığın **yetkisini** anlatır (Kanun m.6/1-h ve -ı'nın "yetkiler" fıkrası); ilk iki cümle yükümlülük gibi okunmamalı, metin "yetki"yi ayrıca işaretlemeli. İkinci cümle ("tedarik edilir") m.7/1-c'dir ve kamu kurumu/kritik altyapının yükümlülüğüdür: kamuya ürün satan proje için bu, **alıcı kurumun** yükümlülüğüdür; satıcı için sonuç: kamuya siber güvenlik ürünü/hizmeti satıyorsa yetkilendirilmiş ve belgelendirilmiş olmak zorundadır. Bu ayrım metinde yazılmamış.
- Parametre yok: doğru; `veri_yeri_etkisi: null` doğru.
- m.5/1-ı (Başkanlık, kamu ve kritik altyapılarda kullanılacak siber güvenlik ürün/hizmetleri ve bunları sağlayacak işletmelerin taşıması gereken nitelikler için teknik kriter belirler ve denetler) ve m.5/1-ğ (test, sertifikasyon, yetkilendirme) da kuralın konusudur; dayanak eklenebilir.

## Normlar hiyerarşisi

Kanun m.5/1-ı, -ğ, m.6/1-h–ı, m.7/1-c–ç, m.16/2 → Cumhurbaşkanı yönetmeliği (m.6/3) ve Başkanlığın kriter/standartları → Rehber (2020) ve 2019/12 Genelge (idare içi düzenleme; bkz. `kamu.veri_yeri.genelge_2019_12_kamu_verisi` notu). Geçici m.1/6 gereği ikincil düzenlemeler çıkana kadar mevcut düzenlemelerin Kanuna aykırı olmayan hükümleri uygulanır; Başkanlığın m.6/1-h/ı kapsamında yayımlanmış kriter/standart metni bu incelemede bulunamadı (bakılmadı: kapı ve Başkanlık sitesi yok). Taslak Siber Dayanıklılık Yönetmeliği (Kasım 2026, ikincil) kritik altyapı işleticileri için ek yükümlülükler (BGYS belgesi, kritik sistemlerin ve verilerin Türkiye'de barındırılması ve işletilmesi, istisnalarla) ve tedarikçi güvenliği tedbirleri öngörüyor; bağlayıcı değildir, yürürlük tarihi sayfada yok.

## İçtihat ve Kurul kararları

7545 m.5–7 ve m.16/2'ye ilişkin AYM, Yargıtay ya da Danıştay kararı bulunamadı; Bedesten/kapı yok, bakılmadı. 7545 değişiklik tablosunda AYM satırı yok (tohum `mevzuat.parquet`). `celiski_taramasi: yapilmadi` kalmalı.

## Doktrin

Bilgehan, A. Deniz, "Siber Güvenlik Başkanlığının Düzenlenişine Dair Değerlendirme", İstanbul Medipol Üniversitesi Hukuk Fakültesi Dergisi 12(1), Bahar 2025, s.63 vd.: 7545 m.6/1-h kriter yetkisinin Rehber ve 2019/12 Genelgesindeki düzenlemelerin yerine kanuni dayanak getirdiğini, DDO'ya Rehber yetkisini veren açık bir hükmün CBK-1'de bulunmadığını belirtir (PDF metni doğrudan okundu): https://dergipark.org.tr/tr/download/article-file/4773511 . CMS Law özeti: kamu ve kritik altyapılarda yetkili kaynaklardan tedarik, siber güvenlik şirketlerinin Başkanlık onayı (WebFetch özeti): https://cms.law/en/tur/legal-updates/turkiye-adopts-first-cybersecurity-law

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233), `maddeler.parquet`: 7545 m.3, m.5, m.6, m.7, m.9, m.16; kural-dogrula DEĞİŞMEDİ (2026-12-21). `mevzuat.parquet` `tam_metin` (Geçici m.1/4 ve /6; Geçici m.2) ve `tertip: 5`: https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Bilgehan makalesi PDF (doğrudan okundu): https://dergipark.org.tr/tr/download/article-file/4773511
- Kaya derlemesi PDF (Rehber tedbirleri 4.3.1.1 ve 3.2.7.2 aktarımı; doğrudan okundu): https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf
- alomaliye, Genelge 2019/12 (WebFetch özeti; Rehber paragrafı): https://www.alomaliye.com/2019/07/06/bilgi-ve-iletisim-guvenligi-tedbirleri-2019-12/amp/
- Erdem & Erdem taslak yönetmelik haberi (WebFetch özeti): https://www.erdem-erdem.av.tr/siber-dayaniklilik-yonetmeligi-ve-denetim-yonetmeligi-taslaklari-yayimlandi ; CMS Law (yukarıda). Arama sonucu özeti (açılmadı): 183 sayılı CBK ile Dijital Dönüşüm Ofisinin kapatılması (ekonomim, DHA haberleri).

## Önceki karar (28e524b, surum 1): duzelt

Gerekçe: Kural metni 7545'e sadık ve dürüst ("Kanun bu kriterleri kendisi saymaz"); kamu tetiği doğru kitleyi yakalıyor. Eksikler: (1) siber güvenlik ürün/hizmeti sunan satıcı için asıl ağır yükümlülük (Başkanlık onayı/belgelendirmesi; m.16/2 hapis; Geçici m.1/4 unvan/faaliyet konusu) yok; (2) genel yazılım satıcısı için m.7/1-c ve -ç'nin uygulanmadığı yazılı değil; (3) yetki cümleleri ile yükümlülük cümleleri ayrılmamış; (4) kritik altyapı özel işleticisi hakkında ve Rehber/Genelge için kullanıcıya hiçbir işaret yok.

Somut değişiklik (`surum: 2`; `tetik` değişmez):
1. `yukumluluk` sonuna: "Kamu kurumuna ya da kritik altyapı işleticisine siber güvenlik ürünü, sistemi veya hizmeti sunuyorsanız ayrıca: sertifikasyon, yetkilendirme ve belgelendirmeye tabi siber güvenlik şirketleri faaliyete başlamadan önce Başkanlığın onayını almalıdır (m.7/1-ç); bu onay, yetki ya da izin olmadan faaliyet yürütenlere iki yıldan dört yıla kadar hapis ve bin günden ikibin güne kadar adli para cezası öngörülmüştür (m.16/2); siber güvenlik alanında faaliyet gösteren ticaret şirketleri, uygulama düzenlemelerinin yürürlüğünden itibaren bir yıl içinde sertifikasyon, yetkilendirme ve belgelendirmeyi tamamlamazsa unvan ve faaliyet konularındaki siber güvenliğe ilişkin ibareleri çıkarmak ya da tasfiye sürecini başlatmak zorundadır (Geçici m.1/4). Siber güvenlik ürün/hizmeti sunmayan genel yazılım ve hizmet sağlayıcıları için bu tedarik ve belgelendirme yükümlülükleri uygulanmaz; onlar için Başkanlığın yayımlayacağı kriterler (m.6/1-h) belirleyicidir. Başkanlık kriterlerini yayımlayana kadar kamu kurumlarının fiilen Cumhurbaşkanlığı Dijital Dönüşüm Ofisinin 2020 tarihli Bilgi ve İletişim Güvenliği Rehberine (2019/12 sayılı Genelge dayanaklı) uyum istediği bilinmektedir; Rehberin ve Genelgenin güncel geçerliliği ve kamu verisinin yurt içinde/bulutta tutulmasına ilişkin hükümleri bu katalogda doğrulanmamıştır, kamu kurumunun şartnamesi ve sözleşmesiyle birlikte ayrıca doğrulanmalıdır. Kritik altyapı işleticilerine hizmet veriyorsanız (ör. bankacılık, enerji, haberleşme, sağlık) aynı kriterlerin onlar için de geçerli olabileceği unutulmamalıdır; hangi altyapıların kritik sayıldığı Başkanlık ve Siber Güvenlik Kurulu tarafından belirlenir (m.5/1-c, m.9/4-ç)."
   (Bu öneri uzundur; koordinatör ikiye bölebilir: tek kural yeterli.)
2. `dayanaklar` eklenir (ikisi scratch kopyada `kural-dogrula` ile DOĞRULANDI, `tertip: "5"`):
   ```yaml
   - tr_uri: tr://kanun/7545/m7/f1
     alinti: "Sertifikasyon, yetkilendirme ve belgelendirmeye tabi siber güvenlik şirketlerince faaliyete başlamadan önce mevcut düzenlemeler çerçevesinde Başkanlığın onayını almak."
   - tr_uri: tr://kanun/7545/m16/f2
     alinti: "Bu Kanun uyarınca alınması gerekli onay, yetki veya izinleri almaksızın faaliyet yürütenler iki yıldan dört yıla kadar hapis ve bin günden ikibin güne kadar adli para cezası ile cezalandırılır."
   ```
   Geçici m.1/4 adreslenemez (Geçici madde); metinde anılır.
3. `ilgili` aynı kalır (+ ürünleşme: kritik altyapı profil alanı; kararı koordinatörün).
4. `celiski_taramasi: yapilmadi` kalır; Başkanlık kriterleri/yönetmelik yayımlanınca yeniden inceleme.

## Yeniden inceleme (bc2c3ab, surum 2)

**Önceki bulguların durumu**

1. Güvenlik şirketi yükümlülükleri: EKLENDİ (m.7/1-ç alıntısı ve m.16/2 alıntısı tohumla birebir; Geçici m.1/4 doğru özetlenmiş: ticaret şirketleri için süre "altıncı fıkrada belirtilen düzenlemelerin yürürlüğe girmesinden itibaren bir yıl" ve sonuç ticaret unvanı/faaliyet konusundaki siber güvenlik ibarelerinin çıkarılması ya da tasfiye; metin Geçici maddenin adreslenemediğini ve tohum metnine göre özetlendiğini söylüyor). Önemli: Geçici m.1/4'ün bir yıllık süresi uygulama düzenlemeleri yürürlüğe girmeden BAŞLAMAMIŞTIR; bu sürenin işlemediği yazılı değil ama "yürürlüğe girmesinden itibaren" ifadesi doğru taşınmış.
2. Genel yazılım satıcısına uygulanmaz notu: EKLENDİ ve doğru (m.7/1-c ve -ç siber güvenlik ürün/hizmeti ve tedarik içindir).
3. Yetki/yükümlülük ayrımı: EKLENDİ ("YETKİ (m.6/1-h, -ı)" ve "YÜKÜMLÜLÜK (m.7/1-c, -ç; m.16/2)"; m.6/1-h ve -ı metni tohumla uyumlu).
4. Rehber/Genelge işaretçisi ve kritik altyapı: EKLENDİ (DDO'nun 2020 tarihli Rehberi, "güncel geçerliliği doğrulanmamıştır"; kritik altyapıyı belirleyen merciler m.5/1-c ve m.9/4-ç: Başkanlık ve Siber Güvenlik Kurulu, tohumla uyumlu). Yeni m.5/1 dayanağı (teknik kriter belirleme görevi, ı bendi) tohumla birebir.
5. `ilgili` + Genelge kuralı: EKLENDİ.

**Yeni bulgu (DÜZELT) — müşteri kayıtlı daraltma yanlış.** `yukumluluk` şöyle başlıyor: "Kamu kurumuna ya da kritik altyapı işleticisine siber güvenlik ürünü, sistemi veya hizmeti sunuyorsanız ayrıca: …(m.7/1-ç) … (m.16/2) … (Geçici m.1/4)". Tohumda (7545 tam metin) üç hükmün hiçbiri müşteri türüne bağlı değildir: m.7/1-ç "sertifikasyon, yetkilendirme ve belgelendirmeye tabi siber güvenlik şirketlerince faaliyete başlamadan önce … Başkanlığın onayını almak"; m.16/2 "bu Kanun uyarınca alınması gerekli onay, yetki veya izinleri almaksızın faaliyet yürütenler"; Geçici m.1/4 "siber güvenlik alanında faaliyet icra eden … ticaret şirketleri". Müşterisi yalnız özel sektör olan siber güvenlik şirketi de bu rejimdedir (m.5/1-ğ ve m.6/1-ı de müşteri ayrımı yapmaz; yalnız m.7/1-c tedarik görevi ile m.5/1-ı teknik kriterler "kamu kurum ve kuruluşları ile kritik altyapılarda kullanılacak" ürünlerle sınırlıdır). Bu cümle benim ilk turdaki önerimden gelir; hata bana aittir ve yazar önerimi aynen almıştır. Düzeltme: "Siber güvenlik ürünü, sistemi veya hizmeti sunuyorsanız (müşteriniz kamu, kritik altyapı ya da özel sektör olsun) ayrıca: …". Kuralın tetiği kamu müşterisi/sektörüdür; yani bugün bu cümleyi okuyan proje zaten kamu müşterisi olduğundan yanlış sonuç doğmaz, ama özel müşterili güvenlik şirketi bu kuralı hiç görmez (Ş7 kuralı bunu kapatır) ve metin kanunun kapsamını yanlış anlatır. Ayrıca m.16/2'nin "alınması gerekli" ve m.7/1-ç'nin "mevcut düzenlemeler çerçevesinde … tabi" ifadeleri, onay rejiminin işleyişinin uygulama düzenlemelerine bağlı olduğunu gösterir (Geçici m.1/6: bu düzenlemeler çıkana kadar mevcut düzenlemelerin Kanuna aykırı olmayan hükümleri uygulanır); metin "onay rejiminin kapsamı ve süreci bu katalogda doğrulanmamıştır; Başkanlıktan teyit edin" cümlesini taşımalıdır.

Küçük ifade önerisi (bloklamaz): yeni m.5/1-ı dayanağı metinde anılmıyor; "YETKİ (m.5/1-ı, m.6/1-h, -ı)" yazılabilir.

**Ş6 (`kritik_altyapi`) ve Ş7 (`siber_guvenlik_urun_hizmeti_sunma`) değerlendirmesi**

- **Ş6: GEREKLİ ama tek başına yeterli değil.** m.3/1-d tanımı işlevseldir ("bozulduğunda can kaybına, büyük ölçekli ekonomik zarara … yol açabilecek bilişim sistemlerini barındıran altyapılar"); hangi altyapıların kritik olduğu Başkanlık (m.5/1-c: "kritik altyapılar ile ait oldukları kurumları ve konumları belirlemek") ve Kurul (m.9/4-ç: "kritik altyapı sektörlerini belirlemek") tarafından belirlenir. Proje bunu kendi başına bilemez; alan çoğu zaman `bilinmiyor` kalacak ve kural `koşullu` dönecektir, bu doğrudur. İki ayrı olgu (projenin sahibi/işleticisi kritik altyapı; projenin sistemi kritik altyapıda kullanılıyor) m.5/1-ı ve m.7/1-c bakımından aynı sonuca gider; tek alan yeterlidir. Alan açıklaması: "Başkanlık/Kurul belirlemesi ya da müşterinin bildirimi; bilinmiyorsa bilinmiyor". Tetik kolu (`kamu_kurumu_musterisi`, `sektor: kamu` yanına `kritik_altyapi: true`) doğrudur. Bankacılık/enerji gibi sektörler kendiliğinden kritik sayılmamalı (belirleme yayımlanmadıkça bu yanıt yanlış olur).
- **Ş7: GEREKLİ.** Kapsam yukarıdaki bulguda: müşteri ayrımsız, m.7/1-ç + m.16/2 (iki yıldan dört yıla hapis) + Geçici m.1/4 + m.5/1-ğ + m.6/1-ı. Yeni kuralın (`kamu.siber_guvenlik.guvenlik_sirketi_onay_ve_belgelendirme`) tetiği yalnız `siber_guvenlik_urun_hizmeti_sunma: true` olmalı (kamu müşterisi koşulu eklenmemeli). `lisans_gerektirir: true` kabul edilebilir, ancak yukumluluk metni onay rejiminin uygulama düzenlemelerine bağlı olduğunu ve hangi şirketlerin "tabi" olduğunun doğrulanmadığını söylemeli; aksi hâlde bugün işleyen bir izin süreci varmış izlenimi doğar. Yeni kural yazıldığında ayrıca incelenmelidir.

### Yeniden incelemede bakılan kaynaklar

- `git show bc2c3ab` (7 YAML, hepsi `surum: 2`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` (bankacılık + kamu): 5 kural DEĞİŞMEDİ (alıntılar tohumla birebir), 2 taslak BAŞARISIZ (`parametre_alintida_yok`; taslak için beklenen); `kurallar.mjs --ozet` ile güncel Kural-ozeti.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): `maddeler.parquet` ve `mevzuat.parquet` `tam_metin`: 7545 m.2–9, m.16, Geçici m.1; 6493 m.3, 4, 5, 12–14, 18, 23, 27–29; CBK 1 geçici m.1 ve 183 sayılı CBK dipnotları. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Yazar raporundan yalnız "Şema istekleri" bölümü okundu (görev gereği); raporun başka bölümleri ve diğer `task-8d-*` dosyaları okunmadı. Hiçbir `*.gov.tr` adresi açılmadı (arama sonucu olarak çıkanlar dâhil).

## Önceki karar (b628883, surum 2): duzelt

Gerekçe: Önceki turdaki bulguların hepsi uygulandı ve metin 7545'e sadık; kalan TEK düzeltme, m.7/1-ç, m.16/2 ve Geçici m.1/4 yükümlülüklerinin "Kamu kurumuna ya da kritik altyapı işleticisine … sunuyorsanız" koşuluna bağlanmasıdır (üç hüküm müşteri türüne bağlı değildir; bu ifade benim ilk öneri metnimden gelmiştir).

Somut değişiklik (`surum: 3`; `tetik` değişmez, Ş6 ayrıca):
1. "Kamu kurumuna ya da kritik altyapı işleticisine siber güvenlik ürünü, sistemi veya hizmeti sunuyorsanız ayrıca:" → "Siber güvenlik ürünü, sistemi veya hizmeti sunuyorsanız (müşteriniz kamu, kritik altyapı ya da özel sektör olsun) ayrıca:".
2. Aynı cümle zincirine: "Onay rejiminin kapsamı ve süreci (hangi şirketlerin 'tabi' olduğu) uygulama düzenlemelerine bağlıdır (Geçici m.1/6) ve bu katalogda doğrulanmamıştır; Başkanlıktan teyit edin."
3. İsteğe bağlı (bloklamaz): "YETKİ (m.5/1-ı, m.6/1-h, -ı)".
4. Ş7 kuralı yazıldığında bu cümle zinciri kısaltılıp o kurala işaret edilebilir; her iki kural da ayrı incelenir.

## Yeniden inceleme (de32afe, surum 3)

Önceki turdaki `duzelt` bulgusunun üç maddesi de DOĞRU UYGULANDI:

1. Müşteri kayıtlı daraltma kalktı: "Siber güvenlik ürünü, sistemi veya hizmeti sunuyorsanız (müşteriniz kamu, kritik altyapı ya da özel sektör olsun) ayrıca: …". m.7/1-ç, m.16/2 ve Geçici m.1/4 şimdi müşteri türüne bağlanmadan anlatılıyor; tohum metniyle (7545 tam metin) uyumlu. Tedarik görevi (m.7/1-c) hâlâ alıcı kurum/kritik altyapı işleticisine bağlanmış (doğru).
2. Onay rejiminin kapsamı ve sürecinin uygulama düzenlemelerine bağlı olduğu eklendi: "(hangi şirketlerin 'tabi' olduğu) uygulama düzenlemelerine bağlıdır (geçici m.1/6: …) ve bu katalogda doğrulanmamıştır; Başkanlıktan teyit edin". Geçici m.1/6 özeti tohumla birebir uyumlu ("mevcut düzenlemelerin bu Kanuna aykırı olmayan hükümlerinin uygulanmasına devam olunur").
3. İsteğe bağlı "YETKİ (m.5/1-ı, m.6/1-h, -ı)" yapıldı ve m.5/1-ı (teknik kriterleri belirleme; "bunları sağlayacak işletmelerin taşıması gereken nitelikler") metni tohumla uyumlu cümleyle yazıldı. Küçük not (bloklamaz): m.5, "Başkanlığın görevleri"dir, m.6 "yetkileri"; "YETKİ" başlığı altında m.5/1-ı için "görev ve yetki" demek daha kesin olur.

**Yeni hata bulunamadı.** Metin ve alıntılar tohumla uyumlu; tetik, `lisans_gerektirir: false` ve `veri_yeri_etkisi: null` değişmedi ve doğru (siber güvenlik şirketi için ayrı kural Ş7 ile gelecek).

### Son incelemede bakılan kaynaklar

- `git show de32afe` (2 YAML, `surum: 3`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` kamu: bilgi_verme ve kriterler DEĞİŞMEDİ (alıntılar tohumla birebir), Genelge taslağı beklenen BAŞARISIZ; `kurallar.mjs --ozet` ile güncel Kural-ozeti; yeni `sektor` tetiği şemaya uyuyor.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233), `mevzuat.parquet` `dipnotlar`, `degisiklik_tablosu` ve `tam_metin` (7545, `tertip: 5`): m.16/10 dipnotu ve değişiklik tablosu doğrudan okundu. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Hiçbir `*.gov.tr` adresi açılmadı; YAML ve `kurallar.json`'a dokunulmadı.

## Önceki karar (eski tetik, surum 3): onay

Gerekçe: Önceki turdaki `duzelt` bulgusu (müşteri kayıtlı daraltma, onay rejiminin uygulama düzenlemelerine bağlılığı, m.5/1-ı) doğru uygulandı; metin ve alıntılar tohumla uyumlu, yeni hata yok. Ş6 ve Ş7 değerlendirmeleri önceki bölümde geçerlidir. `celiski_taramasi: yapilmadi` olduğundan bu onay tek başına `ajan_incelemeli`ye terfi sağlamaz; terfi için çelişki taraması ayrıca gerekir.

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 3 → 4; denetleyici kararı "İniş ekleri" #1, sema-istekleri.md Ş6): `herhangi[kamu_kurumu_musterisi, sektor: kamu]` → `herhangi[kamu_kurumu_musterisi, sektor: kamu, kritik_altyapi]`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken yeni kolun etkisi (kritik altyapı bilinmeyen her projede koşullu dönmesi) ve `yukumluluk` son cümlesinin güncellenmesi (profil artık `kritik_altyapi` alanını taşır) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `task-9-kararlar.md` "İniş ekleri" #1 ve `sema-istekleri.md` Ş6).
- Kapsam: yalnız `surum: 3 → 4` tetik geçişi (`herhangi[kamu_kurumu_musterisi, sektor: kamu]` → `+ kritik_altyapi: true`) ve `yukumluluk`un son cümlesi; dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 7545 m.5/1-ı ve m.6/1-h kriterleri "kamu kurum ve kuruluşları **ile kritik altyapıların** bilişim sistemlerinde kullanılacak" yazılım, donanım, ürün ve hizmetler için öngörür; m.7/1-c tedarik görevini "kamu kurumları ve kuruluşları ile kritik altyapılarda" kullanılacak siber güvenlik ürün/hizmetleri için koyar. Eski tetik (kamu müşterisi ya da kamu sektörü) kritik altyapı tedarikçisini (özel bankacılık/enerji/haberleşme/sağlık işleticisine hizmet veren) kaçırıyordu: **fazla dardı**; yeni kol kanun lafzıyla birebir örtüşüyor.
2. **Fazla geniş mi?** Hayır: `kritik_altyapi` yalnız Başkanlık/Kurul belirlemesine ya da müşterinin bildirimine dayanır ("tahmin etmeyin"; "bankacılık, enerji gibi sektörler kendiliğinden kritik sayılmaz") ve m.3/1-d tanımına (işlediği veri bozulduğunda can kaybı, büyük ölçekli ekonomik zarar, güvenlik açıkları ya da kamu düzeninin bozulması) bağlıdır. `herhangi` ile (kamu müşterisi / kamu sektörü / kritik altyapı) kapsam, kanunun iki alıcı kümesinin birleşimidir.
3. **Bilinmiyor → koşullu: doğru, bedeli bilinen.** Kritik altyapı belirtilmemiş her profil bu kuralı koşullu görür (netleştiren `kritik_altyapi`; ayrıca `kamu_kurumu_musterisi`/`sektor` bilinmiyorsa onlar). Motor deneyi: boş profil [kamu_kurumu_musterisi | kritik_altyapi | sektor]; `{sektor: e_ticaret, …}` [kamu_kurumu_musterisi | kritik_altyapi]; `{kritik_altyapi: true, sektor: saas, kamu_kurumu_musterisi: false}` → **yükümlülük**; `kritik_altyapi: false` + kamu değil + sektör kamu değil → dönmez (fikstür p01/p15 yolu). Denetleyici kararı (#1) bunu bilerek kabul etti (alanın doğal değeri çoğu zaman `bilinmiyor`); koşullu yükümlülük sayılmaz ve uydurma `false` beklenmez: doğru.
4. **Metin yeni tetikle uyumlu.** Son cümle ("bu bilgi profilde `kritik_altyapi` alanıyla … verilir ve bilinmiyorsa kural koşullu döner") yeni durumu anlatıyor; Başkanlığın yetki/yükümlülük ayrımı (YETKİ m.5/1-ı, m.6/1-h, -ı; YÜKÜMLÜLÜK m.7/1-c, -ç, m.16/2) ve "kriter yok sonucuna varılamaz" ihtiyatı korunuyor. Alıntılar DEĞİŞMEDİ.
5. **Güncel gelişme (ikincil; bloklamayan güncelleme önerisi).** Legal 500 özetine göre (Başkanlık haber sayfasına atıflı; Resmî Gazete sayısı verilmemiş, doğrulanmadı) Siber Güvenlik Kurulu 5/5/2026'da kritik altyapı **sektörlerini** belirledi (15 sektör: dijital altyapı, dijital hizmetler, elektronik haberleşme, enerji, finans, gıda ve tarım, imalat, kamu hizmetleri, medya ve kriz iletişimi, posta ve kargo, sağlık, savunma sanayii, su yönetimi, ulaştırma, uzay); somut kuruluş ve altyapıları belirleme yetkisi Başkanlıktadır. Etki: kuralın "hangi altyapıların kritik sayıldığı … belirlenir" cümlesi hâlâ doğru; ancak "bankacılık, enerji gibi sektörler kendiliğinden kritik sayılmaz" ifadesi (alan açıklaması ve YAML yorumu) sektör düzeyindeki bu belirlemeyle nüanslanmalıdır: sektör Kurulca sayılsa da işletme/altyapı Başkanlıkça belirlenmedikçe ya da müşteri bildirmedikçe `true` yazılmaz. Resmî metin kapıdan doğrulanınca açıklamaya bir cümle eklenir (özet etkilenmez; yalnız şema açıklaması).
6. **Bu geçişle değişmeyen, bilinen boşluk.** Metindeki "siber güvenlik ürün ya da hizmeti sunuyorsanız (müşteriniz kamu, kritik altyapı ya da özel sektör olsun)" cümlesi, yalnız özel müşterili siber güvenlik şirketini (tetik dışı) da anıyor; `siber_guvenlik_urun_hizmeti_sunma` alanı hiçbir kuralda kullanılmıyor (Ş7'deki ayrı kural hâlâ yazılmadı). Geçişi kötüleştirmiyor; Ş7 açık iş olarak kalır.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: `kritik_altyapi` kolu 7545 m.5/1-ı, m.6/1-h ve m.7/1-c'nin lafzıyla örtüşüyor ve eski tetiğin fazla darlığını gideriyor; bilinmiyor → koşullu bilinçli ve doğru; metin yeni tetikle uyumlu; alıntılar DEĞİŞMEDİ. Bloklamayan: Kurul 5/5/2026 sektör kararı (ikincil) doğrulanınca `kritik_altyapi` açıklaması güncellenmeli; Ş7 açık.

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 4'ten sonra değişen iki söz: "(Kanunda yer almaz)" ve "Kanunun açık veri kopyasından özetlenmiştir". Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `bfacbda94aebd69d03c775ca918cecd59d1d920b34ad151112793b84973379b8` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **"Kanunda yer almaz" doğru.** 7545 m.5/1-ı ile m.6/1-h ve -ı Başkanlığa kriter belirleme görevi ve yetkisi verir, kriterleri saymaz. "Ayrıca doğrulanmadan" kaydı ve "kriter yok" sonucunu kapatan söz durur.
2. **"Açık veri kopyası" doğru.** Geçici m.1 yerel kopyada vardır. m.1/4'ün ticaret şirketleri için öngördüğü bir yıl, unvan ve faaliyet konusundaki ibarelerin çıkarılması ya da tasfiye, özetle örtüşür.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): Geçici m.1/4 ayrıca "Bu yükümlülüğün yerine getirilmemesi halinde siber güvenlik alanında faaliyette bulunulamaz" der; metinde yoktur. Eksik bu değişiklikten gelmez, surum 4'te de vardı; sonraki içerik turunda eklenmesi önerilir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 7545 m.5–7, 9, 16, geçici m.1; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Başkanlık kriterleri, Rehber ve Genelge okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki bulgu ve önerisinden doğdu; metni yazan başka ajandır.
- Bağımsızlık sınırı: şu sözler inceleyenin önerisinden aynen alındı: "satın alanın görevidir: çoğunlukla kamu kurumunun ya da kritik altyapı işleticisinin, onlar için satın alıyorsa yüklenicinin"; "dernek, federasyon ve vakfın tüzel kişiliğine ise Başkanlığın talebi üzerine mahkeme kararıyla son verilir"; "Siber güvenlik ürün ya da hizmeti sunmayan, kamu kurumu ya da kritik altyapı için böyle bir ürün ya da hizmet de satın almayan … uygulanmaz". Bu sözlerde öneren ile onaylayan aynıdır.
- Kapsam: surum 5'ten sonra değişen alanlar: başlık ve metin. surum 6 bu inceleyence onaylanmamıştı. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `4bfd92e4b4ef6083a3c97aecc6858e89379cf720c57e9297dd40f9f5514f7bac` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Tedarik görevi Kanunun öznesine göre yazıldı.** 7545 m.7/1 görevi, kapsamdaki "hizmet sunan, veri toplayan, işleyen ve benzeri faaliyet yürütenlerin" hepsine verir; (c) bendi ürünün kullanılacağı yeri sınırlar, satın alanı değil. Kurum için satın alan yüklenici bu yüzden sayılıdır ve "uygulanmaz" cümlesi buna göre daraldı.
2. **Bu, önceki incelemelerden ayrılan bir okumadır.** Bu notun önceki bölümleri görevi alıcı kuruma bağlayan metni doğru saymıştı; surum 5'i onaylayan bu inceleyen de cümleyi sınamamıştı. Burada Kanunun sözü esas alındı. Uygulama düzenlemeleri ve Başkanlığın uygulaması görülmedi; yayımlandıklarında cümleye yeniden bakılmalıdır.
3. **Geçici m.1/4 artık eksiksiz.** Dört özne de süresinde tamamlamazsa faaliyette bulunamaz; ticaret şirketi ibareleri çıkarır ya da tasfiyeyi başlatır; dernek, federasyon ve vakfın tüzel kişiliğine mahkeme kararıyla son verilir.
4. **Görev tanımında olmayan ekler de doğru.** m.6/1-ı'nın ilk iki cümlesi (asgari güvenlik kriterleri; sağlayacak ya da tedarik edecek kişiler için belgelendirme süreçleri), m.16/10 ((c) bendine aykırılığa idari para cezası) ve m.2/2 (kapsam dışı faaliyetler) Kanunla aynıdır. Yeni başlık kritik altyapıyı ve satın almayı da anar; tetik ve metinle uyumludur.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 7545 m.2, 3, 5, 6, 7, 9, 16, geçici m.1; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Başkanlık düzenlemeleri, Rehber ve Genelge okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
