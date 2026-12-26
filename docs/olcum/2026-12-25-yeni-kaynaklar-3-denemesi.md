# Yeni kaynaklar: üçüncü grubun denemesi (2026-12-25)

Soru: üçüncü grubun on dokuz kaynağında Cloudflare çıkışından gelen gerçek sayfayı kapının kendi kodu eksiksiz okuyor mu, belgenin metni verilebilir mi?

**Sonuç.** On dokuzunun da listesi okundu; ağsız koşuda on dokuz kanaryanın on dokuzu geçti. Metin yalnız altısında verilir: AB ortaklık belgeleri, KGK duyuruları, Şanlıurfa genel emirleri, Kayseri ve Gaziantep yönetmelikleri, İzmir'de kümenin tanıtım sayfası. Kapı yayımlanıp günlük kanarya koşana kadar hiçbiri canlıda denenmiş sayılmaz.

| Karar | Sayı | Hangileri |
|---|---|---|
| etkin, metin verilir | 6 | AB ortaklık belgeleri, KGK duyuruları, Şanlıurfa genel emirleri, Kayseri ve Gaziantep yönetmelikleri, İzmir açık veri (yalnız küme sayfası) |
| etkin, yalnız künye ve bağlantı | 13 | TİHEK kararları, BEDK karar kitabı, Dışişleri arşivi, cezaevi istatistikleri, dört mahkemenin faaliyet raporları, Ankara meclis kararları, Giresun ve Mersin genel emirleri, Bursa ve Denizli yönetmelikleri |
| yalnız bağlantı | 9 | Erzurum ve İzmir meclis kararları, ASKİ, İBB, Eskişehir, vakıf kayıtları, ILO, TR Dizin, TÜİK |

**Yöntem.** Ölçüm Worker'ı, Cloudflare çıkışı; koşucu `tools/olcum/deneme-kaynak-acma.mjs`. AB listesi 24 Aralık 12.37'de, öbür listeler 25 Aralık 12.44–14.42'de (TİHEK'in veri ucu 20.56'da), örnek belgeler ve alt sayfalar 25 Aralık 14.06'da ve 20.52–21.58'de geldi (Türkiye saati). Yeniden deneme yok, yönlendirme izlenmedi, tarayıcı çalıştırılmadı. Ham yanıtlar git dışındadır; bu rapora kişi adı alınmadı. Adreslerin nasıl bulunduğu: `docs/olcum/2026-12-25-adres-kesfi.md`.

## Etkinleşen kaynaklar

«Okunan»: uyarlayıcının kayıtlı sayfadan ağsız çıkardığı kayıt. «En az»: kanaryanın beklediği sayı. Hak sözü yalnız kaydedilen sayfada arandı.

| Kaynak, ana makine | Sayfada görülen | Okunan / en az | robots.txt | Hak sözü | Metin |
|---|---|---|---|---|---|
| AB ortaklık belgeleri, `www.ab.gov.tr` | 896 belge; alınan dört bölümde 100 | 100 / 100 | her yol serbest | yok | **verilir** |
| Kurucu antlaşmalar, `dagm.mfa.gov.tr` | 17 belge | 17 / 15 | yasak yok | `meta` etiketi: «© 2027 T.C. Dışişleri Bakanlığı Diplomatik Arşiv Genel Müdürlüğü» | verilmez: açılan Lozan dosyası taramadır (okunan 80 sayfada metin katmanı yok) |
| Cezaevi istatistikleri, `cte.adalet.gov.tr` | 6 dosya | 6 / 5 | yok (404) | «© Tüm Hakları Saklıdır» | verilmez: açılan dosyada sayının sütunu metinden belli olmuyor; dosyada «hizmete özel olarak hazırlanmıştır» yazıyor |
| İzmir açık veri, `acikveri.bizizmir.com` | 255 küme | 254 / 20 | `/api/` yasak, kapının iki yolu serbest, 10 sn aralık | CC BY 4.0, «aksi belirtilmedikçe» | **küme sayfası verilir**, dosyalar indirilmez |
| Adana bölge adliye, `adanabam.adalet.gov.tr` | 7 rapor (2019–2025) | 7 / 6 | yalnız `/yonetim/` yasak | yok | verilmez: rapor açılmadı |
| Ankara bölge adliye, `ankarabam.adalet.gov.tr`; rapor `rayp.adalet.gov.tr` | 10 rapor (2016–2025) | 10 / 9 | aynı; rapor sitesinde dosya yok (404) | yok | verilmez: rapor açılmadı |
| Ankara bölge idare, `ankarabim.adalet.gov.tr`; rapor `rayp.adalet.gov.tr` | 7 rapor (2020–2025) | 7 / 6 | aynı | yok | verilmez: rapor açılmadı |
| Erzurum bölge adliye, `erzurumbam.adalet.gov.tr`; rapor `rayp.adalet.gov.tr` | 4 rapor (2017–2020) | 4 / 3 | aynı | yok | verilmez: rapor açılmadı |
| Ankara meclis kararları, `www.ankara.bel.tr`; belge `s.ankara.bel.tr` | sayfada 20 karar, 1.226 sayfa | 20 / 18 | yasak yok; belge sitesinde dosya yok (404) | yok | verilmez; **özet de verilmez**: gün, karar numarası ve resmî bağlantı |
| TİHEK kararları, `www.tihek.gov.tr` | 5.105 karar, sayfada 10 | 10 / 10 | yok (404) | «©TİHEK Tüm hakları saklıdır» | verilmez: başvurular hassas bilgi taşıyor; tek karar okundu, on kararlık kişi adı denetimi yapılmadı |
| KGK duyuruları, `www.kgk.gov.tr` | 50 duyuru (Şubat–Kasım 2026) | 24 / 1 | yok (hata sayfasına 302) | yalnız «T.C. Kamu Gözetimi Kurumu © 2024» | **verilir**: 22'sinin belgesi istenir (ikisi okundu), 2'sinin yalnız başlığı var |
| BEDK karar kitabı, `bedk.adalet.gov.tr` | 1 kitap | 1 / 1 | yok (404) | «© Tüm Hakları Saklıdır» | verilmez: kitap açılmadı |
| Giresun genel emirleri, `www.giresun.gov.tr` | 11 emir | 11 / 10 | liste serbest, PDF'lerin yolu `/kurumlar` **yasak** | `meta` telif etiketi | **verilemez**: belge yasak yolda |
| Mersin genel emirleri, `www.mersin.gov.tr` | 23 emir (2015–2026) | 23 / 21 | aynı | `meta` telif etiketi | **verilemez**: belge yasak yolda |
| Şanlıurfa genel emirleri, `www.sanliurfa.gov.tr` | en yeni 10 emir | 10 / 9 | liste ve emrin sayfası serbest, `/kurumlar` yasak | `meta` telif etiketi | **verilir**: metin sayfada yazı olarak duruyor |
| Kayseri yönetmelikleri, `kayseri.bel.tr` | 87 satır, 85'inin belgesi bu sitede | 85 / 75 | yasak yok | «Tüm Hakları Saklıdır.» | **verilir**: on belge (152 sayfa) okundu, görevli imzası dışında kişi adı yok; dördü taranmış, onların yalnız künyesi gelir |
| Gaziantep yönetmelikleri, `www.gaziantep.bel.tr`; belge `dosya.gaziantep.bel.tr` | 10 belge, 4'ü yönetmelik | 4 / 3 | yasak yok; belge sitesinde dosya yok (404) | «Tüm Hakları Saklıdır.» | **verilir**: dördü okundu, biri yarım (kopyası 12 MB'ta kesik) ve taranmış |
| Bursa yönetmelikleri, `www.bursa.bel.tr` | 50 yönetmelik | 50 / 45 | yasak yok | «Tüm hakkı saklıdır.» | verilmez: okunan on belgeden biri baştan sona «Hizmete Özel» damgalı |
| Denizli yönetmelikleri ve yönergeleri, `www.denizli.bel.tr`; belge çoğunlukla `www2.denizli.bel.tr` | 162 belge | 162 / 145 | yok (404) | «Tüm hakları saklıdır.» | verilmez: belge açılmadı |

- **KGK'de verilmeyen 26 satır:** 25'i sınav ya da personel duyurusu (kişi listesi taşıyabilir), 1'i standardın kendisi. En az sayısı 1'dir, çünkü sayfa her yıl baştan başlar.
- **Mersin'in sayısı** adres keşfindeki 26 satırdan azdır: üçü belge değil, numarasız alt sayfadır ve listeye alınmaz. **Giresun'unki** keşifteki 9'dan çoktur: 9, deneme kalıbının sayısıydı; yayımlanacak kalıp aynı sayfadan 11 emir okuyor.
- **İzmir** kümelerinden biri (meclis üyeleri) kişi listesi olduğu için bilerek dışarıda.
- **Ankara'nın eski sayfaları:** 400. sayfa (Eylül 2022) ve 900. sayfa (Eylül 2016) da kaydedildi; ikisinde 20/20 karar okunuyor. Özetlerde kişi adı geçebiliyor. Ad geçeni ayıklayan kural bu 60 özette ad kaçırmadı, ama 25 Aralık gecesi görülmemiş sayfalardaki sınavı geçemedi: bir özette açık kişi adı kaldı. Özetler bu yüzden bütünüyle kapatıldı, konuya göre arama yok.
- **AB'nin 1/80 sayılı Kararı** (PDF): yazı tipi yanlış tanıtılmış; kapı 20.756 karakterin 681'ini harf harf onarıyor. Öbür 99 belge açılmadı.

## Uçtan uca, ağsız

Yayımlanacak manifestler hiç değiştirilmeden: araç → federasyon → gerçek uyarlayıcı → kayıtlı sayfa. «Açılan»: listeden dönen kimlikle yeniden sorulan öge; «istenen belge»: o sırada liste dışında çıkan istek.

| Kaynak | Liste | Uyarı | Ayrı kimlik | Tarihli | Açılan | İstenen belge | Metin gelen |
|---|---|---|---|---|---|---|---|
| `ab_baskanligi` | 100 | 0 | 100 | 0 | 4 | 4 | 1 (yalnız onun kaydı var) |
| `disisleri_arsiv` | 17 | 0 | 17 | 16 | 17 | 0 | – |
| `cte_istatistik` | 6 | 0 | 6 | 0 | 6 | 0 | – |
| `izmir_acik_veri` | 254 | 0 | 254 | 254 | 1 | 1 | 1 (küme sayfası) |
| `adana_bam` | 7 | 0 | 7 | 0 | 7 | 0 | – |
| `ankara_bam` | 10 | 0 | 10 | 0 | 10 | 0 | – |
| `ankara_bim` | 7 | 0 | 7 | 0 | 7 | 0 | – |
| `erzurum_bam` | 4 | 0 | 4 | 0 | 4 | 0 | – |
| `ankara_meclis` | 20 | dolu sayfa | 20 | 20 | 20 | 0 | – |
| `tihek` | 10 (sitede 5.105) | 0 | 10 | 0 | 10 | 0 | – |
| `kgk` | 24 | 0 | 24 | 24 | 24 | 22 | 2 (yalnız onların kaydı var) |
| `bedk` | 1 | 0 | 1 | 0 | 1 | 0 | – |
| `giresunvalilik` | 11 | 0 | 11 | 0 | 11 | 0 | – |
| `mersinvalilik` | 23 | 0 | 23 | 22 | 23 | 0 | – |
| `sanliurfavalilik` | 10 | 0 | 10 | 0 | 10 | 10 | 10 |
| `kayseribelediye` | 85 | 0 | 85 | 0 | 85 | 85 | 6 (onunun kaydı var, dördü taranmış) |
| `gaziantepbelediye` | 4 | 0 | 4 | 0 | 4 | 4 | 3 (dördüncüsü taranmış) |
| `bursabelediye` | 50 | 0 | 50 | 50 | 50 | 0 | – |
| `denizlibelediye` | 162 | 0 | 162 | 0 | 162 | 0 | – |

- **Kanarya:** aynı manifestler ve sayfalarla on dokuz kaynağın on dokuzu `saglikli`; kaynak başına bir istek.
- Metni kapalı on üç kaynakta belge hiç istenmedi. Valiliklerde `/kurumlar` yoluna istek çıkmadı.
- Bütün bağlantılar manifestte izinli ana makinelerde.
- «Dolu sayfa» uyarısı Ankara'da beklenir: liste sayfa sayfa okunur, sonraki sayfa ayrıca istenir.

## Bağlantı olarak kalanlar

| Site | Denemeler | Gerekçe |
|---|---|---|
| Erzurum Büyükşehir, meclis kararları | liste 200 | belgeler `robots.txt` ile kapalı, listede konu yok |
| İzmir Büyükşehir, meclis kararları | liste 200 | tablo betikle doluyor, boş geliyor |
| ASKİ; İBB | 522; 522 (üç kez) | Cloudflare çıkışından açılmıyor |
| Eskişehir | 20 saniyede yanıt yok | aynı |
| Vakıf kayıtları (VGM) | form sayfası 200, kayıt ucu 302 | sorgu formu; sütunlarda telefon ve e-posta var |
| ILO NORMLEX, Türkiye'nin onayları | 301, 301, 302 | her denemede başka adres |
| TR Dizin | arama ucu 401 | giriş istiyor |
| TÜİK | sayfalar ve site haritası 200 | betik; haritada bülten adresi yok |

ILO, TR Dizin ve TÜİK ikinci raporda «bir kez daha» idi; son denemeleri 25 Aralık 20.57'de yapıldı.

## Ölçülmeyenler

- Örnek sayısı azdır: AB'de 1, Dışişleri'nde 1, cezaevinde 1, İzmir'de 1, TİHEK'te 1, KGK'de 2, Kayseri'de ve Bursa'da 10'ar, Gaziantep'te 4 belge ya da sayfa. Mahkeme raporlarının ve Denizli belgelerinin hiçbiri açılmadı.
- Ankara'da 1.226 sayfanın üçü görüldü; aradaki yıllar ve son sayfanın ötesi görülmedi.
- Şanlıurfa'nın «daha fazla» düğmesinin ardı ve ondan eski emirler.
- KGK'nin sayfa biçimindeki duyuruları: listede adres ayrışık harflerle yazıyor (`u` + `¨`), örnek ise bileşik harfle (`ü`) istendi. Sitenin ayrışık yazılmış adresi de açtığı görülmedi.
- TİHEK'in sözü kararın metninde arayıp aramadığı, ikinci sayfası; KGK'nin yılbaşındaki listesi; BEDK kitabının içi.
- Kayseri'nin 75, Bursa'nın 40 belgesi okunmadı. Denizli'de `http`den `https`e çevrilen 52 bağlantının açıldığı görülmedi.
- Ayrı koşul sayfaları: kaydedilen sayfadaki sözler dışında hiçbir koşul metni okunmadı.
- Sitelerin art arda isteklerde tutumu.
