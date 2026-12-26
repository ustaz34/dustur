# Beş kaynağın liste adresi: belediye, valilik, adliye, vakıf (2026-12-25)

Soru: belediye meclis kararları ve yönetmelikleri, valilik genel emirleri, adliye faaliyet raporları ve dergisi ile vakıf kayıtları için bulduğumuz liste adresleri Cloudflare çıkışından açılıyor mu; açılan listeyi eldeki `liste_belge` uyarlayıcısı okur mu?

**Sonuç.** 19 siteden 15'inin listesi açıldı, 3'üne Cloudflare'den ulaşılamadı, 1'inin zamanı gelmedi. Vakıf satır ucu ayrıca denendi, 302 verdi. Açılmasını önerdiğimiz 6 site var; hiçbirinin belgesi henüz görülmedi.

| Karar | Sayı | Hangileri |
|---|---|---|
| **AÇ** | 6 | Bursa, Kayseri ve Gaziantep yönetmelikleri; Ankara meclis kararları; Şanlıurfa ve Mersin genel emirleri |
| **YALNIZ BAĞLANTI** | 12 | Erzurum, İzmir, Denizli, Giresun; Ankara, Erzurum ve Adana bölge adliye ile Ankara bölge idare mahkemesi raporları; vakıf kayıtları; ASKİ, İBB, Eskişehir |
| **ALMA** | 1 | Adalet İstanbul Dergisi |
| bekliyor | 1 | CTE dergisi, en erken 27 Aralık 14.10 |

**Kararı değiştiren üç bulgu**

1. Erzurum Büyükşehir ile üç valilik aynı hazır siteyi kullanıyor ve `robots.txt` `/kurumlar` yolunu yasaklıyor. Erzurum, Mersin ve Giresun'un PDF'leri o yolda duruyor: liste serbest, **belge yasak**. Yalnız künye ve bağlantı verilebilir.
2. Ankara, Gaziantep, Denizli (162 belgenin 110'u) ve Adana dışındaki adliyeler belgeyi listeden **başka bir ana makinede** tutuyor. Uyarlayıcı bugün bu bağlantıları kabul etmiyor, sıfır satır okuyor.
3. Satırın okunması yetmiyor: numarası da uygun bir dosya adı da yoksa satır künye almıyor ve listeden düşüyor. Kayseri'nin 86 belgesinden yalnız 7'si bugünkü kurala uyuyor.

**Yöntem.** Ölçüm Worker'ı, Cloudflare çıkışı, 14.37–14.42 (Türkiye saati); `tools/olcum/deneme-kaynak-acma.mjs --kume adres-kesfi-1`. Site başına önce `robots.txt`, sonra tek GET. Bu rapor kayıtlı yanıtlardan yazıldı, siteye yeni istek gitmedi, hiçbir belge açılmadı. Satır sayıları `tur17/g1-ortak` dalındaki uyarlayıcının kendi okuma işleviyle, deneme kalıplarıyla alındı.

## Liste ve belge

Listelerin tarihi ve konusu sayfada yazdığı kadardır. «Sunucudan»: satırlar gelen HTML'in içinde.

| Site | Liste | Belge | Biçim ve ana makine | Tarih, sayı, konu | Sayfalama |
|---|---|---|---|---|---|
| Ankara, meclis kararları | sunucudan | sayfada 20 | docx, `s.ankara.bel.tr` | üçü de 20/20 | `?page=N`, son sayfa 1.226 (yaklaşık 24.500 karar) |
| İzmir, meclis kararları | **betikle dolan boş tablo** | 0 | görülmedi | yok | görülmedi |
| Erzurum, meclis karar özetleri | sunucudan | 75 (2021–2026) | 74 pdf, 1 doc; aynı ana makine | yalnız tarih, 75/75 | yok |
| Bursa, yönetmelikler | sunucudan | 50 | PDF simgeli, uzantısız adres; aynı ana makine | ad, belge kodu ve tarih, 50/50 | yok |
| Gaziantep, yönetmelikler | sunucudan | 10 | 7 pdf, 3 doc; `dosya.gaziantep.bel.tr` | yalnız ad | yok |
| Kayseri, yönetmelikler | sunucudan | 86 (84'ünün adında «yönetmelik») | pdf, aynı ana makine | ad 86/86; tarih yalnız 1 satırda | yok |
| Denizli, kurumsal mevzuat | sunucudan | 162; klasör adına göre 108 yönerge, 31 teşkilat yönetmeliği, 22 yönetmelik, 1 imza yönergesi | pdf; 110'u `www2.denizli.bel.tr`, 52'si `www` | yalnız ad | yok |
| Şanlıurfa, genel emirler | sunucudan | 10 alt sayfa (2024–2026) | HTML sayfa, aynı ana makine | ad; sayı 9 adreste, yılla | «daha fazla» düğmesi var, ardı görülmedi |
| Mersin, genel emirler | sunucudan | 26 satır (2015–2026) | 23'ü pdf, 3'ü numarasız alt sayfa; aynı ana makine | okunan 22 satırda üçü de | yok |
| Giresun, genel emirler | sunucudan | 9 | pdf, aynı ana makine | sayı 6, tarih 1 | yok |
| Ankara bölge adliye | sunucudan | 10 yıllık rapor | pdf, `rayp.adalet.gov.tr` | yıl | yok |
| Erzurum bölge adliye | sunucudan | 4 yıllık rapor | pdf, `rayp.adalet.gov.tr` | yıl | yok |
| Adana bölge adliye | sunucudan | 7 alt sayfa | HTML sayfa; raporun kendisi görülmedi | yıl | yok |
| Ankara bölge idare | sunucudan | 7 satır, 6 ayrı yıl | pdf, `rayp.adalet.gov.tr` | yıl | yok |
| İstanbul adliyesi, dergi | ana sayfada | 4 sayı | pdf, `rayp.adalet.gov.tr` | dergi sayısı | yok |

### Sıfır bağlantı veren üç site

- **Bursa:** liste sayfada. Belge adresi `/yonetmelikler/dosya/<kod>` biçiminde ve uzantısız; koşucu uzantıya göre saydığı için sıfır yazdı. Yanıtın gerçekten PDF olduğu görülmedi.
- **Şanlıurfa:** her emir ayrı bir alt sayfa, liste sayfasında dosya yok. Emrin metni alt sayfada yazı olarak mı, yoksa resim ya da PDF olarak mı duruyor, bilinmiyor. PDF ise aynı hazır sitedeki öbür dosyalar gibi `/kurumlar` altında, yani yasak olması beklenir.
- **İzmir:** tablo boş geliyor, satırları betik yıl, ay ve gün seçimiyle dolduruyor. Menüde başka bir sayfa var: `/tr/MeclisKararOzetleri/57`. Aramada bu sayfanın tarihli özet PDF'leri görüldü, adres denenmedi.

## robots.txt ve hak satırı

«Bilinmiyor»: belgenin ana makinesi ayrı, onun `robots.txt`si okunmadı. Otomatik okumayı, ticari kullanımı ya da izinsiz kullanımı yasaklayan bir söz **okunan 15 sayfanın hiçbirinde yok**; ayrı koşul sayfaları açılmadı.

| Site | Kural | Liste | Belge | Hak satırı |
|---|---|---|---|---|
| Ankara | yasak yok | serbest | **bilinmiyor** (`s.ankara.bel.tr`) | hak sözü yok |
| İzmir | dosya yok (404) | serbest | görülmedi | yalnız `meta` telif etiketi |
| Erzurum Büyükşehir | 5 yasak: `/kullanicilar`, `/ortak_icerik`, `/kurumlar` ve iki büyük harfli yazımı | serbest | **yasak**, 75/75 | yalnız «hakları saklıdır» |
| Bursa | yasak yok | serbest | serbest | yalnız «hakları saklıdır» |
| Gaziantep | yasak yok | serbest | **bilinmiyor** (`dosya.gaziantep.bel.tr`) | yalnız «hakları saklıdır» |
| Kayseri | yasak yok | serbest | serbest | yalnız «hakları saklıdır» |
| Denizli | dosya yok (404) | serbest | 52'si serbest, 110'u **bilinmiyor** (`www2`) | yalnız «hakları saklıdır» |
| Şanlıurfa | Erzurum ile aynı 5 yasak | serbest | alt sayfa serbest; ekindeki dosya yasak olabilir | yalnız `meta` telif etiketi |
| Mersin | aynı 5 yasak | serbest | PDF'ler **yasak**; 3 alt sayfa serbest | `meta` etiketi; «Kullanım ve Gizlilik» bağlantısı **okunmadı** |
| Giresun | aynı 5 yasak | serbest | **yasak**, 9/9 | yalnız `meta` telif etiketi |
| Beş adliye sitesi | 1 yasak: `/yonetim/` | serbest | serbest: `rayp.adalet.gov.tr`de dosya yok (404, 24 Aralık) | hak sözü yok |

Kullanıcının genel onayı yalnız «hakları saklıdır» satırını kapsar. Hak sözü hiç olmayan sitelerde de engel görülmedi. Mersin'in bağlantısı açılmadan okunmalı.

## Kişi adı riski

Sayım yalnız başlık ve liste satırında yapıldı; belgelerin içi görülmedi. Yöntem sık ön adlar listesi ve baş harfle kısaltma araması olduğu için sıfır, «ad yok» demek değildir.

| Liste | Satır | Ad olabilecek satır | Öneri |
|---|---|---|---|
| Ankara, karar özetleri | 20 (5 imar, 3 tahsis ya da taşınmaz, 1 personel, 0 borç) | 0 | `metin: yok`; docx için **on belgelik denetim ister**. 24.500 kararın yalnız 20'si görüldü |
| Erzurum, özetler | 75 (hepsi yalnız tarih) | 0 | `metin: yok` (belge yasak) |
| Bursa | 50 | 0 | **on belgelik denetim ister** |
| Kayseri | 86 | 1 | **on belgelik denetim ister** |
| Gaziantep | 10 | 0 | **on belgelik denetim ister** (belgelerin hepsi) |
| Denizli | 162 | 0 | `metin: yok` |
| Şanlıurfa | 10 | 0 | **on belgelik denetim ister** (belgelerin hepsi) |
| Mersin | 26 | 2 | `metin: yok` (PDF yasak) |
| Giresun | 9 | 1 | `metin: yok` (belge yasak) |

Dört aday satırın kişi mi, yer adı mı taşıdığı ayırt edilmedi. Adliye raporlarında ve dergide sayım yapılmadı. Bugün hiçbir site için `metin: tam` önermiyoruz: hiçbirinin belgesi okunmadı.

**Bursa için ayrı uyarı.** Arama sonuç özetlerinde bu listedeki bazı belgelerin «Hizmete Özel» damgası taşıdığı görüldü. Liste sayfasında böyle bir söz yok. Damgalı belgenin metni verilmemeli; on belgelik denetim buna da bakmalı.

## Bir hukuk sorusuna ne yanıt verir

1. **Yönetmelik ve genel emir.** Bağlayıcı kuraldır: «bu ilde ya da belediyede ne yasak, hangi izin gerekir, hangi birim yetkili» sorusuna doğrudan yanıt verir. Mevzuat arşivimizde bunlardan kaçının bulunduğuna bakılmadı. Teşkilat yönetmelikleri yalnız yetkili birimi gösterir, iç yönergeler dışarıdakini bağlamaz.
2. **Meclis kararı.** İmar, tahsis ve ücret tarifesi uyuşmazlığında dava konusu işlemin kendisidir. Aranan karar bilinmiyorsa konu başlığı gerekir; Ankara bunu yazıyor, Erzurum yazmıyor.
3. **Faaliyet raporu, dergi.** Kural da karar da değildir. Rapor iş yükü sayısı verir; dergi yazıları öğretidir, yazarlarının eseridir.

## Hangi kalıp kaç siteye yeter

| Kalıp | Site | Ne gerekir |
|---|---|---|
| Aynı ana makine, numaralı satır | 4: Bursa (belge kodu), Mersin, Giresun, Erzurum (numara yerine tarih) | manifest ve numara kalıbı satırı |
| HTML alt sayfa | 2: Şanlıurfa, Adana | manifest; belge gövdesinin başlangıç ve bitiş işareti görülmeli |
| Belge başka ana makinede | 6: Ankara, Gaziantep, üç adliye, dergi | manifeste «belge ana makinesi» alanı: tek ek, altısına da yeter |
| Numarasız, uygunsuz dosya adı | 2: Kayseri, Gaziantep | dosya adından kısa ve kararlı kimlik üreten kural |
| Kendi başına | 1: Denizli | dördü birden: başka ana makine, `http://` bağlantı (52), sonda `?v=…` (122), yüzde kodlu dosya adı (162) |
| Okunamaz | 1: İzmir | betiğin veri ucu; yeni kod ve yeni deneme |

### Mevcut `liste_belge` yeni kod istemeden neyi okur

Manifest, kurum listesi ve numara kalıbı satırı «yeni kod» sayılmadı; metin verecek kurumun metin işleyicisi ayrıca bağlanır.

| Site | Okunan satır | Künye kimliği alan | Uyarı |
|---|---|---|---|
| Bursa | 50/50 | 50, hepsi ayrı | yok |
| Erzurum | 75/75 | 75, hepsi ayrı | yok |
| Şanlıurfa | 10/10 | 10, hepsi ayrı | yok; tarih okunmuyor |
| Mersin | 22/26 | 22, hepsi ayrı | **yok**, oysa 1 PDF'li satır ve 3 alt sayfa listeden düşüyor |
| Giresun | 6/9 | 6, hepsi ayrı | `alinan` süzgeciyle `ayristirma_kaymasi_olasi`; süzgeçsiz 3 satır uyarısız düşüyor |
| Kayseri | 86/86 | **7** | satırlar okunuyor, 79'u kimliksiz düşüyor |
| Ankara | 0; ana makine izinliyken 20/20 | 20, hepsi ayrı | yok |
| Gaziantep | 0; ana makine izinliyken 9/10 | en çok 9 ayrı | `eslesme_belirsiz` |
| Ankara bölge adliye | 0; ana makine izinliyken 10/10 | 10 | yok |
| Denizli, İzmir | 0 | 0 | yukarıdaki nedenler |

## Karar tablosu

| Site | Karar | Neden |
|---|---|---|
| Bursa yönetmelikleri | **AÇ** | Yeni kod istemiyor, 50 belgenin adı, kodu ve tarihi tam, belge yolu serbest; metin on belgelik denetimden sonra. |
| Şanlıurfa genel emirleri | **AÇ** | Bağlayıcı kural, alt sayfalar serbest, uyarlayıcı on emri de okuyor; önce bir alt sayfanın gövdesi görülmeli. |
| Mersin genel emirleri | **AÇ**, yalnız künye | Sayı, tarih ve konu listede yazıyor; PDF'ler yasak olduğu için metin verilmez, «Kullanım ve Gizlilik» önce okunur. |
| Kayseri yönetmelikleri | **AÇ**, kimlik kuralından sonra | Yönetmelik sayısı en yüksek liste (84) ve belge yolu serbest; 79 belge bugün kimlik alamıyor. |
| Ankara meclis kararları | **AÇ**, ana makine alanından sonra | Konusu yazan tek meclis listesi. Tarih, karar no ve özetle arayan form POST istiyor ve sayfa CSRF belirteci taşıyor; belirteç aşılmaz, yalnız sayfa sayfa okunur. |
| Gaziantep yönetmelikleri | **AÇ**, aynı ekten sonra | Yalnız 10 belge, ama Ankara ve Kayseri için yapılacak iki ek buna da yetiyor. |
| Erzurum meclis özetleri | **YALNIZ BAĞLANTI** | Belgeler `robots.txt` ile yasak, listede konu yok: künye aranacak bir şey söylemiyor. |
| Giresun genel emirleri | **YALNIZ BAĞLANTI** | Belgeler yasak, dokuz emrin yalnız birinde tarih var. |
| Denizli mevzuatı | **YALNIZ BAĞLANTI** | Dört ayrı ek istiyor, listenin üçte ikisi iç yönerge. |
| İzmir meclis kararları | **YALNIZ BAĞLANTI** | Liste betikle doluyor; özet sayfası ayrı bir denemede bakılabilir. |
| Dört mahkemenin faaliyet raporu | **YALNIZ BAĞLANTI** | Engel yok, ama yıllık iş yükü raporu bir hukuk sorusuna yanıt vermiyor. |
| Vakıf kayıtları | **YALNIZ BAĞLANTI** | Satır ucu 302 verdi; oturum ya da belirteç aşılmaya çalışılmaz. |
| ASKİ, İBB, Eskişehir | **YALNIZ BAĞLANTI** | Cloudflare'den ulaşılamadı (ASKİ ve İBB'de `robots.txt` 522, Eskişehir'de 20 saniyelik zaman aşımı); ikinci deneme yok. |
| Adalet İstanbul Dergisi | **ALMA** | Dört sayılık kurum dergisi; yazılar resmî veri değil, yazarların eseri. |

Denizli, Giresun ve dört mahkeme izin yüzünden değil, değeri emeğine göre az olduğu için dışarıda bırakıldı. Kullanıcı hepsini isterse mahkemeler ucuzdur: Ankara için yapılacak «belge ana makinesi» eki üçünü de okutur, Adana alt sayfa ister.

## Yeni ana makineler

**`.gov.tr` dışı, kullanıcıya sorulacak.** Manifest kuralı yalnız `.gov.tr` sonekine izin veriyor; öbürleri tam adıyla eklenir.

| Site | Liste | Belge |
|---|---|---|
| Bursa | `www.bursa.bel.tr` | aynı |
| Kayseri | `kayseri.bel.tr` | aynı |
| Ankara | `www.ankara.bel.tr` | `s.ankara.bel.tr` (`robots.txt` okunmadı) |
| Gaziantep | `www.gaziantep.bel.tr` | `dosya.gaziantep.bel.tr` (`robots.txt` okunmadı) |

**`.gov.tr`.** `www.sanliurfa.gov.tr`, `www.mersin.gov.tr`. Mahkeme raporları istenirse ayrıca `ankarabam.adalet.gov.tr`, `erzurumbam.adalet.gov.tr`, `adanabam.adalet.gov.tr`, `ankarabim.adalet.gov.tr` (listeler) ve `rayp.adalet.gov.tr` (belgeler; Adana dışındaki üçünde).

## Açmadan önce istenecekler

Her siteye son istekten en az 24 saat sonra; belge denetimi için ayrıca örnek kümesi gerekir.

1. `s.ankara.bel.tr/robots.txt` ve `dosya.gaziantep.bel.tr/robots.txt`. Belge yolunu yasaklıyorlarsa o site yalnız künye verir.
2. Mersin'in «Kullanım ve Gizlilik» sayfası.
3. Şanlıurfa'dan bir emrin alt sayfası, Bursa'dan bir belge (içerik türü ve damga).
4. Bunlar temizse Bursa ve Kayseri'den onar belge, Gaziantep ile Şanlıurfa'nın hepsi, Ankara'dan imar, tahsis ve personel konulu on karar: açık kişi adı sayımı.
