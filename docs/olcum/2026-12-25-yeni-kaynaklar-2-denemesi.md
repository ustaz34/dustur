# Yeni kaynaklar: ikinci deneme (2026-12-25)

Soru: 24 Aralık'ta kaydı görülmeyen, başka adrese yönlenen ya da açılmayan siteler Cloudflare çıkışından açılıyor mu; açılan sayfada aradığımız kayıt gerçekten duruyor mu?

**Sonuç.** 26 deneme, 25 site (EPDK'ye iki deneme), 44 istek. Koşucu 15 siteye «temiz» dedi; gövdeler açılınca yalnız yedisinde aranan kayıt görüldü.

| Karar | Site | Hangileri |
|---|---|---|
| açılabilir | 5 | KGK, CELLAR (EUR-Lex ve ABAD), Dışişleri arşivi, İzmir açık veri, cezaevi istatistikleri |
| bir kez daha | 8 | veri ucu: TİHEK, ILO, TBMM açık arşivi, TÜİK, TR Dizin, Konya; koşul sayfası: BM antlaşmaları, CLOUT |
| yalnız bağlantı | 10 | EPDK, BEDK, Sigorta Tahkim, KDK, MASAK, TNB, SEDDK, İBB, Şeffaf Ankara, Bilgi Üniversitesi arşivi |
| izin gerekir | 2 | OECD, CEPEJ |

**Yöntem.** Ölçüm Worker'ı, Cloudflare çıkışı, 12.43–12.51 (Türkiye saati); koşucu `tools/olcum/deneme-kaynak-acma.mjs --kume yeni-kaynaklar-2b`. Site başına önce `robots.txt`, sonra tek GET (EPDK'de ayrıca bir POST); yeniden deneme yok, yönlendirme izlenmedi, tarayıcı çalıştırılmadı. Ham yanıtlar git dışındadır; bu rapora kişi adı alınmadı.

## Açılan siteler

«Yok»: `robots.txt` yayımlanmamış (404, hata sayfası ya da yerine HTML), bize kural yok. Hak sözü sayfada göründüğü gibi yazıldı; ayrı bir koşul sayfası açılmadı.

| Site | Görülen kayıt | Belge, sayfalama, veri ucu | robots.txt | Hak sözü | Karar |
|---|---|---|---|---|---|
| KGK, duyurular | 50 duyuru; gün, başlık. 25'inin başlığı sınav, aday, başvuru, ilan ya da personel | 25 PDF, 19 HTML, 6 başka uygulama; 50'şer, 2 sayfa (2026). Sonraki sayfa: `/Assignments/GetPageData` | yok | «T.C. Kamu Gözetimi Kurumu © 2024» | **açılabilir**: duyurular görünüyor; kurul kararı sayfası görülmedi, aday listeleri elenir |
| CELLAR (AB) | sorulan 1 kayıt bulundu (GDPR, CELEX 32016R0679) | SPARQL sorgusu, JSON | 32 kural, sorgu yolu serbest | yanıtta yok | **açılabilir**: resmî veri ucu yanıt veriyor; ABAD kararı ayrıca sorulmadı |
| Dışişleri arşivi, kurucu antlaşmalar | 17 belge; ad, tarih, dil (çoğu Fransızca) | PDF, tek sayfa | kural var, yasak yok | «© 2027 T.C. Dışişleri Bakanlığı Diplomatik Arşiv Genel Müdürlüğü» | **açılabilir**: liste tam; metin katmanı bilinmiyor |
| İzmir açık veri | 255 veri kümesi; adresteki kısa ad, son değişiklik günü | site haritası, tek dosya; küme sayfası `/dataset/<ad>` | `/api/` yasak, `/dataset/<ad>` serbest, 10 sn aralık | yanıtta yok | **açılabilir**: izinli yoldan liste geliyor; hukukla ilgisi az |
| Cezaevi istatistikleri (CTE) | 6 belge; yalnız ad, tarih yazmıyor | PDF, tek sayfa | yok | «© Tüm Hakları Saklıdır» | **açılabilir**: güncel istatistikler sayfada |
| BM antlaşmaları (UNTC) | 27 insan hakları antlaşması; sıra no, ad, yer, tarih | HTML; taraf durumu ayrı sayfada (`ViewDetails.aspx?…mtdsg_no=IV-1`) | yasak yok, 2 sn aralık | yalnız «COPYRIGHT», «TERMS OF USE» bağlantıları | **bir kez daha**: BM'nin genel koşulu okunmadan açılmaz |
| UNCITRAL CLOUT, CISG özetleri | 1.087 satır; no, dava adı (kişi adı: var), madde, ülke. Türkiye'den karar yok | bağlantı `docs.un.org`a; tek sayfa | 57 kural, sayfa serbest | aynı BM bağlantıları | **bir kez daha**: aynı koşul; özetler izin isteyen BM belge sisteminde |
| TİHEK (`www`) | 0; tablo boş | sayfadaki uç: `POST /dinamik/ajax_kararlar.php?lang=0` (başlık, konu, açıklama, dosya); PDF `/public/images/kararlar/<dosya>` | yok | «©TİHEK Tüm hakları saklıdır» | **bir kez daha**: uç gövdede yazıyor |
| TBMM açık arşivi | 0; yalnız 13 koleksiyon adı | OAI-PMH. Kanun teklifi ya da gerekçe koleksiyonu yok; tutanaklar ve Meclis yayınları var | yok | yanıtta yok | **bir kez daha**: `ListRecords` ile bir koleksiyona bakılır |
| TÜİK | 0; betik yalnız yükleyici | robots'un gösterdiği `/sitemap.xml` | her yol serbest, yapay zekâ robotları adıyla serbest | yanıtta yok | **bir kez daha**: site haritası |
| TR Dizin | 0; betik | betikteki uç: `yonetim.trdizin.gov.tr/api/v1/api/defaultSearch/publication/?q=…&order=…&page=…&limit=…`; koşul sayfası `trdizin.gov.tr/kullanim-sartlari/` | yok; ucun ana makinesi ayrı, robots'u okunmadı | yanıtta yok | **bir kez daha**: önce o ana makinenin robots'u, sonra koşul |
| BEDK, kararlar | 0; sayfa kararların yalnız bir kitapta yayımlandığını yazıyor | tek PDF kitap | yok | «© Tüm Hakları Saklıdır» | **yalnız bağlantı**: tek tek karar yok; kitabın künyesi ve resmî bağlantısı verilir |
| Sigorta Tahkim | 0; betikte yalnız menü ve alt bilgi uçları | `/WebMenu/GetMenuList`, `/CmsContent/GetFooter` | yok | yanıtta yok | **yalnız bağlantı**: dergi listesinin ucu görünmedi |
| Şeffaf Ankara | 0; sayfa boş, harita uygulaması | gövdede veri ucu yok | yok | yanıtta yok | **yalnız bağlantı**: ilk gün 522, bugün kayıtsız |
| OECD | 0; betik | `/instruments?…`; sunucusunun adresi ayrı ayar dosyasında | yasak yok | «shall not be reproduced in whole or significant part without express permission» | **izin gerekir**: derlemenin kendi sözü |

## Açılmayan siteler

| Site | 24 Aralık | 25 Aralık | Karar |
|---|---|---|---|
| EPDK | liste sayfası 200, karar yok | betik ve veri ucu HTTP 418 | **yalnız bağlantı**: engel işareti, üçüncü istek yok |
| KDK, MASAK, Bilgi Üniversitesi arşivi | zaman aşımı | zaman aşımı (20 sn) | **yalnız bağlantı** |
| TNB, İBB | 522 | 522 | **yalnız bağlantı** |
| SEDDK | 504 | 504 | **yalnız bağlantı** |
| Konya | `robots.txt` açıldı, `/api/` yasak | `robots.txt` 522 | **bir kez daha**: ilk gün açılmıştı, açılmama ilk kez oldu; site haritası hiç istenemedi |
| ILO NORMLEX | 301 | 301, aynı ana makinede `/dyn/nrmlx_en/f?p=…`; robots'un `/dyn/` yasakları arasında değil | **bir kez daha**: yeni adres |
| CEPEJ | denenmedi | 302, aynı sitede `/en/` yolu | **izin gerekir**: Avrupa Konseyi site içeriğinin ticari kullanımına yazılı izin istiyor (kaynak haritası, 21 Aralık) |

## Bir kez daha istenecekler

En erken 26 Aralık 12.51 (son istekten 24 saat). Hedefleri henüz koşucuda yok. Biri daha açılmazsa «yalnız bağlantı» olur, üçüncü deneme yapılmaz.

- **Bir istekle yetinenler:** TİHEK (ölçüm Worker'ı yalnız JSON gövde gönderiyor, bu uç form gövdesi bekliyor: önce küçük bir ek gerekir), ILO, TBMM, TÜİK, Konya (`robots.txt`, izin veriyorsa site haritası).
- **TR Dizin:** `yonetim.trdizin.gov.tr/robots.txt` ve veri ucu; `trdizin.gov.tr`nin robots'u ve koşul sayfası.
- **BM:** `www.un.org/robots.txt` ve `www.un.org/en/about-us/terms-of-use`. Koşul yalnız ticari olmayan kullanıma izin veriyorsa UNTC de CLOUT da «izin gerekir»e geçer. Öyle çıkmasını bekliyoruz, ama metin elimizde yok.

## Örnek belgeler

24 Aralık'ta listesi görülen on kaynaktan birer belge (`yeni-kaynaklar-4`, Cloudflare çıkışı, 13.05–13.07; 10/10 HTTP 200, hiçbirinin `robots.txt`si belge yolunu yasaklamıyor). Belgeler kapının kendi okuma yoluyla (`belge-metni.ts`, `pdf.ts`, `pdf-resim.ts`, `html.ts`) yerelde okundu. Süre: üç koşu, geliştirme makinesi. Kişi adı: açık yazılmış ad var mı; adlar rapora alınmadı.

| Kaynak | Metin katmanı | Karakter | Süre | Numara, tarih, konu nerede | Kişi adı | Düzen |
|---|---|---|---|---|---|---|
| RTÜK (yaptırım kararı) | HTML, tam | 16.104 | 12–16 ms | ilk satırlarda `Toplantı No`, `Toplantı Tarihi`, `Karar No`, `Karar Konusu` | **VAR**: haberde anılan kişiler düz cümlede, işaretsiz (13 ad adayı; metnin bütününde «Sayın», «Dr.», «isimli» gibi tek işaret); üyeler | gerekçe, hüküm (a, b, c), karşı oy satırı |
| HSK (ilke kararı) | PDF, 4 sayfa | 6.543 | 190–194 ms | yalnız başlık; numara ve tarih belgede de yok | YOK | madde madde |
| TBB (disiplin kararı) | HTML, tam | 12.502 (`<article>`) | 12–22 ms | ilk satırlarda karar tarihi, esas, karar no, konu | YOK: kurum adları noktayla kapatmış | olay, savunma, gerekçe, sonuç |
| ÇSGB (8. dönem toplu sözleşme) | **resim**: indirilen 23 sayfanın 23'ü sayfa boyu görüntü | okunamadı | — | listede | bilinmiyor | 55 sayfa, 30,8 MB (PDF'in kendi başlığından); kapının sınırı 20 MiB, hiç açılamaz |
| Uyuşmazlık Mahkemesi | PDF, 7 sayfa | 20.093 | 291–325 ms | `ESAS NO`, `KARAR NO`, `KARAR TR`, `ÖZET` ilk 8 satırda | taraflar baş harfle; heyet, raportör ve savcılar açık | karar, I–V başlıkları, hüküm |
| CİGM (genelge 2026/2) | PDF, 3 sayfa | 7.975 | 228–311 ms | `Sayı` satırında tarih, `Konu`, `GENELGE / No` | yalnız imzalayan Bakan | düz metin, numaralı maddeler |
| HİGM (genelge 109) | **resim**, 1 sayfa | 0 | 51–62 ms | resimde: sayı, tarih (2006), konu, no; listede yalnız konu | yalnız imzalayan Bakan | taranmış; site yükleme günü 2019, belge 2006 |
| Arabuluculuk (2026 tarifesi) | PDF, 6 sayfanın 3'ü; **ücret cetveli resim** | 7.666 | 186–232 ms | Resmî Gazete satırı (tarih, sayı), başlık | YOK | 11 madde metin; saatlik ücretler ve yüzdeler yalnız resimde |
| Bilirkişilik (genelge 2025/1) | **resim**, 9 sayfa | 0 | 56–84 ms | resimde: sayı, tarih, konu, no; listede konu ve no | ilk sayfada YOK | taranmış |
| YÖK (usul ve esaslar) | PDF, 4 sayfa | 10.007 | 217–241 ms | yalnız başlık; tarih yalnız değişiklik notlarında | YOK | madde madde |

- **Okunuyor:** RTÜK, HSK, TBB, Uyuşmazlık, CİGM, YÖK. **Bir bölümü resim:** Arabuluculuk; okuyucu uyarıyı (`govde_resim_olabilir`) kendisi verdi. **Okunmuyor:** ÇSGB, HİGM, Bilirkişilik; künye ve resmî bağlantı verilir, OCR yok.
- **RTÜK'ün metni verilmez** (`metin: yok`): Reklam Kurulu'nun maskesi taraf satırına ve «isimli», «Dr.», «Sayın» gibi işaretlere dayanır, burada adlar işaretsizdir.
- **Listeler yeniden ayrıştırıldı** (kayıtlı sayfalar, plandaki kalıplarla): RTÜK 30/30, TBB 10/10, HSK 7/7, ÇSGB 7/7, CİGM 31/31, HİGM 11/11, Arabuluculuk 7/7, Bilirkişilik 3/3, YÖK 9/9, Uyuşmazlık 20/20 satır. Bugünkü uyarlayıcı üç ek olmadan TBB ve ÇSGB'nin numaralarını okuyamıyor.
- **Ölçülen ana makineler** (listeleri 24 Aralık'ta, örnek belgeleri 25 Aralık'ta, 2026-12-25; manifestin `izinli_hostlar`ı yalnız bunlardan olur): `www.rtuk.gov.tr`, `www.barobirlik.org.tr`, `www.hsk.gov.tr`, `www.csgb.gov.tr`, `kararlar.uyusmazlik.gov.tr`, `cigm.adalet.gov.tr`, `higm.adalet.gov.tr`, `adb.adalet.gov.tr`, `bilirkisilik.adalet.gov.tr`, `www.yok.gov.tr`.

## Uyarlayıcının kendi sorguları

25 Aralık 2026 akşamı, Cloudflare çıkışı. Gönderilen sorgu metni uyarlayıcının ürettiğiyle birebir aynıdır; yanıtlar kaydedildi ve ağsız olarak uyarlayıcıdan geçirildi.

| Kaynak | Sorgu | Yanıt | Uyarlayıcıdan çıkan |
|---|---|---|---|
| CELLAR, `publications.europa.eu` | dava numarası (C-311/18) | 200, 215 ms, 48 satır | 2 kayıt: karar ve hukuk sözcüsü görüşü; tarih, ECLI, dava numarası dolu; uyarı 0 |
| CELLAR | CELEX 32016R0679 (kanarya) | 200, 181 ms, 24 satır | 1 kayıt; tarih, ELI dolu; 24 dil, Türkçe yok; uyarı 0 |
| CELLAR | başlıkta «personal data protection» | 200, 307 ms, 21 satır | 20 kayıt, sonraki sayfa var; tarih, başlık, tür 20/20; ABAD'da ECLI 18/18, mevzuatta ELI 2/2 |
| CELLAR | başlıkta «Regulation 2016/679» | 200, 303 ms, 21 satır | 20 kayıt, sonraki sayfa var; tarih, başlık, tür 20/20 |
| HCCH, `www.hcch.net` | taraf tablosu, `cid=24` (kanarya) | 200, 867 ms, 90.755 bayt | 103 satır; imza 27, onay 102, tür 103, yürürlük 102, çekince ya da beyan 62 hücrede dolu; Türkiye satırı var; uyarı 0 |
| UNTC, `treaties.un.org` | sözleşme sayfası, `IV-4` (kanarya) | 200, 1.231 ms, 3.381.145 bayt | 181 satır; sayfanın yazdığı 175 taraf ve 74 imzacı tabloyla tutuyor; Türkiye satırında imza, onay ve çekince kaydı var; uyarı 0 |
| TBMM, `acikerisim.tbmm.gov.tr` | «anayasa» araması, ikinci sayfa (`rpp=20&start=20`) | 200, 547 ms, 12.783 bayt | 609 sonuçtan 21–40; 20/20 kaydın başlığı ve yılı dolu, hepsi yayın kaydı (koleksiyon yok); ilk sayfanın kayıtlı 10 kaydıyla ortak kayıt yok; uyarı 0 |
| TBMM | tek kayıt (`GetRecord`, 11543/4329) | 200, 410 ms, 1.743 bayt | 1 kayıt; üç `dc:date` değeri `ListRecords`takiyle aynı, yayın yılı 2010 |

- `X-SQL-State` (yarım yanıt işareti) dördünde de yok. `X-SQL-Message` başlığına bakılmadı.
- TBMM: yanıtta `itemsPerPage` 20, `startIndex` 20 (0'dan sayar). İki yanıttaki 18 yazar ve katkı değerinden kapının yanıtına ve günlüğüne yalnız «TBMM» (kurum adı) girdi, kişi adı girmedi. Sayfada 20 kayıt isteyen ilk sayfa ayrıca istenmedi.
- HCCH'nin öbür sekiz tablosu açılmadı: numarası tutmayan sayfada uyarlayıcı tablo yerine hata verir.
- UNTC'nin sayfası 25 Aralık 2026'da, 12.46'daki turda kaydedildi. Uyarlayıcı onu 40–100 ms'de okur; tablo sayfanın 35 KB'ıdır, yarısı `__VIEWSTATE`tir. 26 Aralık'ta iki sayfa daha alındı (aşağıda). Bağlı öbür 13 sayfa açılmadı: adı bölüm listesindekiyle aynı değilse satır yerine hata döner.
- Başlık araması en yeniden eskiye sıralar: «Regulation 2016/679» sorgusunun ilk sayfasında tüzüğün kendisi değil, onu anan kararlar vardır. Bu yüzden uyarlayıcı artık numaranın olası CELEX'lerini önce sorar (`cellar.ts`); bu iki istekli yolun örneği 23.02'de alındı (aşağıda).

### CELLAR, 23.02: numarayla aramanın dört sorgusu

| Sorgu | Yanıt | Bulgu |
|---|---|---|
| `2016/679`: olası CELEX'ler | 200, 171 ms, 24 satır | işlemin kendisi, gün başlıktakiyle aynı |
| `2016/679`: başlığında ananlar | 200, 362 ms, 21 satır | **21 kaydın hepsinde gün 2026-12-09, hepsi yanlış** |
| `95/46`: olası CELEX'ler | 200, 221 ms, 34 satır | direktif ve aynı numaralı karar; günler doğru |
| `95/46`: başlığında ananlar | 200, 3.120 ms, 21 satır | **21 kaydın 16'sında gün yanlış** |

- Neden: o iki sorgu günü `MIN(?gun)` ve `MAX(?gun)` ile istiyordu. 21.59'daki iki başlık sorgusu `SAMPLE(?gun)` kullanmıştı; orada 42 kaydın hepsinde gün doğruydu. İki turda da gelen üç kaydın günü 21.59'da doğru, 23.02'de yanlıştır. Yanlış gün sırayı da bozdu.
- Uyarlayıcı yeniden `SAMPLE` ile sorar; kurduğu sorgular 21.59'da ve 23.02'de gönderilenlerle aynıdır. Ayrıca başlığın yazdığı günle tutmayan gün artık tarih diye verilmez, ikisi de yazılır.
- Süre: en yavaş sorgu 3,1 sn. İki istek ve aradaki en çok 5 saniyelik bekleme 9 saniyenin altındadır (istek sınırı 20 sn, araç sınırı 50 sn).
- `X-SQL-State` ve `X-SQL-Message` dördünde de yok.

### 26 Aralık 2026, 04.10: düzeltilen CELLAR sorgusu ve iki UNTC sayfası

| Kaynak | İstek | Yanıt | Uyarlayıcıdan çıkan |
|---|---|---|---|
| CELLAR | başlığında `2016/679` geçenler (`SAMPLE`) | 200, 454 ms, 21 satır | gün 21/21 başlıktakiyle aynı, yeniden eskiye; gün uyarısı 0 |
| CELLAR | başlığında `95/46` geçenler (`SAMPLE`) | 200, 6.627 ms, 21 satır | gün 21/21 başlıktakiyle aynı, yeniden eskiye; gün uyarısı 0 |
| UNTC | `IV-8` (kadınlara karşı ayrımcılık) | 200, 1.524 ms, 1.557.070 bayt | 191 satır, 189 taraf ve 99 imzacı tutuyor; Türkiye: katılım 1985-12-20, çekince ya da beyan kaydı var; uyarı 0 |
| UNTC | `IV-11-b` (çocukların silahlı çatışmaya katılması) | 200, 1.297 ms, 859.143 bayt | 180 satır, 173 taraf ve 130 imzacı tutuyor; Türkiye: imza 2000-09-08, onay 2004-05-04, çekince ya da beyan kaydı var; uyarı 0 |

- İki CELLAR sorgusu kodun kurduğuyla bayt bayt aynıdır. En yavaşı 6,6 sn sürdü: numarayla arama iki istek ve aradaki bekleme ile yaklaşık 12 sn tutar (istek sınırı 20 sn, araç sınırı 50 sn).
- Üç UNTC sayfasındaki 552 satırın hepsi araçtan, devletin sayfadaki adıyla açıldı.

## Ölçülmeyenler

- Örnek kaynak başına tektir: öbür belgelerin metin katmanı, boyu ve kişi adı bilinmiyor. HİGM ve Bilirkişilik'in bütünü taranmış olmayabilir.
- KGK'nin kurul kararı sayfası, ikinci sayfalar, art arda isteklerde sitelerin tutumu.
- Koşul sayfaları: görünen hak sözleri dışında hiçbir sitenin ayrı koşul metni okunmadı.
- KGK, TİHEK ve gümrük genelgelerinin örnek belgesi; sitelerin arama formlarının nasıl eşleştirdiği (RTÜK, TBB, Uyuşmazlık).
