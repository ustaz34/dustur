# İnceleme: kamu.veri_yeri.genelge_2019_12_kamu_verisi

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu ve task-8d dosyaları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Yeniden inceleme: claude-sonnet-5-5 (2026-12-21), `bc2c3ab` sonrası (surum 2); inceleyen yine kuralı yazandan bağımsızdır (yazar raporundan yalnız "Şema istekleri" bölümü okundu); Kural-ozeti aşağıda güncellendi

Kural-ozeti: 503caf04db747e8faf089dc6bdfe5a24018074a988856dd9381e6621b1d833f5

Bu kural `taslak`tır ve `dayanak_kaynagi_bekleniyor` parametresiyle bilerek doğrulanamaz bırakılmıştır; inceleme, yükümlülüğün içeriği, tasarımı ve terfi yolu üzerinedir. Terfi önerilmez.

## Kapsam ve tetik

**Koruma tasarımı çalışıyor:** `kural-dogrula` (kapısız, scratch) "BAŞARISIZ (taslak kalır) — parametreler[0]: parametre_alintida_yok" verir; dayanak (7545 m.5/1-f) tohumda birebir bulunur. Parametre metni hiçbir alıntıda geçmediğinden otomatik terfi engelli; kural yanıtta dönmez.

**Terfi yolu bugünkü boru hattında yok (tasarım bulgusu).** YAML başlık yorumu "kaynak gelince: Genelge metni … birebir alıntı dayanağa eklenir; … kural-dogrula" yolunu varsayıyor. Oysa (a) `tr_uri` türleri: kanun, rg, yargitay, danistay, aym, yerel, istinaf, yonetmelik, teblig, cbk, khk, kurul; **genelge yok** (`gateway/src/tr-uri.ts`); Genelge ancak `tr://rg/2019-07-06/30823` (Resmî Gazete düzeyi, madde yok) ile adreslenir; (b) `kural-dogrula` kapısı yalnız {kanun, khk, cbk, yonetmelik, teblig} çözer (`kapi.mjs MEVZUAT_TURLERI`), diğerlerinde `kapi_tur_desteklenmiyor`; (c) `dogrulama_kaynagi` değerleri `arsiv_tohum | mevzuat_gov | bedesten | kvkk`: Resmî Gazete metni için uygun değer yok. Yani kural, kaynak elde olsa bile `kaynak_dogrulandi`ya çekilemez. Seçenekler: (i) boru hattına `genelge`/RG çözücü eklemek (sözleşme değişikliği; koordinatör kararı), (ii) kuralı kalıcı `taslak` bırakmak ve içeriği görünür bir kuralda işaretçi olarak taşımak (aşağıda ve `kamu_bilisim_sistemleri_kriterleri` notu). Mevcut tasarım (ii) ile tutarlıdır; YAML yorumu bunu açıkça söylemelidir.

**Muhatap ve bağlayıcılık (sorulan).** Genelge 2019/12 (Cumhurbaşkanlığı, RG 6/7/2019, sayı 30823; imza 5/7/2019; alomaliye özeti) yayımlanmış bir Cumhurbaşkanlığı genelgesidir. İkincil özetlere göre metinde muhatap kurumların listesi yoktur; yükümlülükler ağırlıkla **kamu kurum ve kuruluşlarına** yöneliktir; numarasız "Rehber" paragrafı Rehberin "kamu kurum ve kuruluşları ile kritik altyapı niteliğinde hizmet veren işletmelerde" uygulanacağını söyler; m.20 ve m.21 haberleşme işletmecilerine doğrudan yükümlülük koyar (Türkiye'de internet değişim noktası kurma; kritik veri iletişiminde radyolink kullanmama); "yüklenici" ve "özel sektör" sözcükleri geçmez. Hukuki değerlendirme (inceleyenin görüşü; Danıştay/AYM içtihadı bu incelemede bulunamadı, bakılmadı):
- Genelge idarenin iç düzenleyici işlemidir; kamu idarelerini bağlar. Özel hukuk kişilerine doğrudan yükümlülük yükleyemez (temel hak sınırlaması kanunla yapılır, Anayasa m.13); bu nedenle genelgenin "kritik altyapı işletmeleri" ifadesi bile tek başına özel sektöre doğrudan bağlayıcı yükümlülük doğurmaz.
- Dolaylı etkisi gerçektir: kamu kurumu verisini barındıran/işleyen satıcı için kamu kurumunun ihale şartnamesi ve sözleşmesi, madde 3'ün "kurum kontrolündeki yerli hizmet sağlayıcı" istisnası ve Rehber tedbirleri belirleyici olur. Kamu müşterisi olan projede "yurt dışı bulut yasak" varsayımı genel olarak sözleşme gereğidir, Genelgenin kendiliğinden doğurduğu bir yükümlülük değil.
- Rehberin hukuki dayanağı tartışmalıdır: Bilgehan (2025), DDO'ya Rehber hazırlama yetkisinin 2019/12 Genelgesiyle verildiğini, oysa CBK-1'de bu yetkiyi veren açık hüküm bulunmadığını kaydeder; 7545 m.6/1-h ile aynı yöndeki kriter belirleme yetkisi kanuna taşınmıştır.

**Tetik `kamu_kurumu_musterisi: true` ya da `sektor: kamu`** ve `veri_yeri_etkisi: yurt_ici_zorunlu`: Genelgenin ikincil metne göre içeriği iki ayrı emirdir: m.1 "Nüfus, sağlık ve iletişim kayıt bilgileri ile genetik ve biyometrik veriler gibi kritik bilgi ve veriler yurtiçinde güvenli bir şekilde depolanacaktır." ve m.3 "Kamu kurum ve kuruluşlarına ait veriler, kurumların kendi özel sistemleri veya kurum kontrolündeki yerli hizmet sağlayıcılar hariç bulut depolama hizmetlerinde saklanmayacaktır." (Kaya derlemesi PDF'inden; resmî metinle birebir olduğu BİLİNMİYOR). m.3 yurt dışı bulutu ayırmaz: kurum kontrolündeki yerli sağlayıcı dışındaki **her** bulut depolama (yurt içi ticari bulut dâhil) kapsamdadır; m.1 ise yalnız "kritik" veri sınıfları için yurt içi depolama emridir. Dolayısıyla kamu müşterisi olan her proje için tek değer olarak `yurt_ici_zorunlu`, veri sınıfı ve depolama biçimine bakmadan aşırı kapsamadır; `kosullu` daha doğrudur (kritik veri → yurt içi zorunlu; kamu verisinin bulut depolaması → kurum kontrolü şartı; kamu verisi saklanmıyorsa etki yok). Terfi sırasında `veri_yeri_etkisi: kosullu` ve yukumluluk'ta bu üç ihtimal yazılmalı.

**Eksik kapsama değil:** Genelge kamu için yazıldığından tetik uygun; ancak "kritik altyapı niteliğinde hizmet veren işletmeler" (özel sektör) tetikte yok (profilde olgu yok). Rehber paragrafının hukuki gücü belirsiz olduğundan bu boşluk önemsiz sayılabilir.

## Özet ve parametreler

`yukumluluk`: Genelge ve 7545 m.5'e göndermeyi doğru yapıyor ve içerik uydurmuyor ("hangi veri sınıfları, yurt içinde tutma ölçütü, istisna ve izin koşulları … belirtilmemiştir"; "doğrulanana kadar … görünmez"). Dayanak 7545 m.5/1-f tohumda birebir ("kamu kurum ve kuruluşlarına güvenli sistem ve altyapılar üzerinden barındırma hizmeti sunmak veya sunulmasını sağlamak, bu faaliyetlere yönelik uygulama usul ve esaslarını belirlemek"): Başkanlığın görevidir, kamu kurumuna yüklenen yurt içi emir değildir; kuralın metni de bunu bu şekilde yazıyor (doğru).

Başlık yorumundaki olgusal iddialar:
- "7545 geçici m.1/6: ikincil düzenlemeler çıkana kadar mevcut düzenlemeler uygulanır": DOĞRU (tohum `tam_metin`, birebir: "Bu düzenlemeler yürürlüğe girinceye kadar mevcut düzenlemelerin bu Kanuna aykırı olmayan hükümlerinin uygulanmasına devam olunur"); bir yıllık süre 19/3/2026'da doldu.
- "Dijital Dönüşüm Ofisi'nin kapatılması": arama sonucunda 183 sayılı Cumhurbaşkanlığı Kararnamesi ile Dijital Dönüşüm, Finans ve İnsan Kaynakları ofislerinin kapatıldığı görüldü (ekonomim, DHA; açılmadı); tarih ve görevlerin kime devredildiği doğrulanmadı (bir arama sonucu Siber Güvenlik Başkanlığının dijital devlet görevlerini üstlendiğini bildiriyor). 7545 Geçici m.1/1 DDO'nun ulusal siber güvenlik varlıklarının Başkanlığa devrini öngörür (tohum). Rehberi kimin güncelleyeceği, Genelgenin hangi kurumca yürütüldüğü belirsiz.
- Kamu Bulut Bilişim Stratejisi ve Eylem Planı taslağı (DDO, 2023; Telkoder görüşü 20/11/2023) Genelge 2019/12'nin kamunun bulut kullanımını kolaylaştıracak biçimde güncellenmesini öngörüyor; 2025 Ocak tarihli Bulut Göç Rehberi taslağı da arama sonucunda görüldü. Stratejinin yayımlanıp yayımlanmadığı ve Genelgenin değiştirilip değiştirilmediği bu incelemede doğrulanamadı: kural terfi etse bile bayat riski yüksektir.
- Taslak Siber Dayanıklılık Yönetmeliği (Kasım 2026; ikincil: Erdem & Erdem) kritik altyapı işleticileri için "kritik altyapı sistemleri ve verilerinin Türkiye'de barındırılması ve işletilmesi" (istisnalarla) öngörür; bağlayıcı değil, yürürlük tarihi yok. Yürürlüğe girerse veri yeri için Kanun düzeyinde dayanaklı yeni bir kural gerekir (boru hattında doğrulanabilir).

Parametre `dayanak_kaynagi_bekleniyor` (metin değeri): tasarım amacına uygun.

## Normlar hiyerarşisi

Anayasa m.13 (temel hak sınırlaması kanunla) → 7545 (m.5/1-f barındırma hizmeti, m.6/1-h kriterler) → Cumhurbaşkanlığı genelgesi (idare içi) → DDO Rehberi (2020; Genelge dayanaklı; kamu kurumlarına yönelik tedbir seti). Rehber tedbir 4.3.1.1 ("Kritik verilerin yurt içinde depolandığı ve yurt dışında barındırılmayacağı garanti altına alınmalıdır") ve 3.2.7.2 ("… kurumsal kritik verilerin saklanması/depolanması amacıyla bulut depolama hizmetleri kullanılmamalıdır", kurum kontrolündeki yurt içi sağlayıcılar hariç) Genelge m.3'ü **kritik kurumsal veriyle daraltır** (Kaya derlemesi, doğrudan okundu): Genelge ile Rehber arasında kapsam farkı var; hangisi uygulanır sorusu kapıdan metinler gelince çözülmeli. Sektörel düzenlemeler (bankacılık: Bilgi Sistemleri Yönetmeliği m.25; sağlık: Sağlık Bakanlığı mevzuatı) Genelgeyle birlikte uygulanır; çelişki durumunda kamu kurumu için daha kısıtlayıcı olan fiilen uygulanır (inceleyenin yorumu).

## İçtihat ve Kurul kararları

Genelge 2019/12'ye ilişkin Danıştay/AYM kararı bulunamadı; Bedesten/kapı yok, bakılmadı. AYM, E.2018/134, K.2021/13 (14 sayılı CBK m.17/2; `tr://aym/norm/2018-134`) CBK düzeyindeki bilgi talebi yetkisini iptal etmedi; genelge hukuki niteliğine ilişkin doğrudan karar değildir (Bilgehan makalesinden aktarım; karar metni açılmadı). `celiski_taramasi: yapilmadi` kalmalı.

## Doktrin

- Kaya, Mehmet Bedii, veri lokalizasyonu derlemesi (Genelge m.1, 3, 20; Rehber tedbirleri; bağlayıcılık ve kapsam tartışması): https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf
- Bilgehan, A. Deniz, İstanbul Medipol Üniversitesi Hukuk Fakültesi Dergisi 12(1), Bahar 2025 (Rehber/Genelge yetki dayanağı): https://dergipark.org.tr/tr/download/article-file/4773511
- Telkoder, "Kamu Bulut Bilişim Stratejisi ve Eylem Planı Taslağı: TELKODER Görüşleri", 20/11/2023 (strateji taslağının Genelge 2019/12'nin güncellenmesini öngördüğü, kritik veri sınıflandırması; PDF metni doğrudan okundu): https://telkoder.org.tr/wp-content/uploads/2023/11/2023-11-20-CBDDOKamuBulutBilisimStrateji_TelkoderGorusleri.pdf

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233), `maddeler.parquet`: 7545 m.3, m.5, m.6; kural-dogrula: dayanak tamam, parametre `parametre_alintida_yok` → taslak kalır (2026-12-21). `mevzuat.parquet` (`tam_metin` Geçici m.1, m.2; `tertip: 5`): https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Kaya derlemesi PDF (doğrudan okundu): Genelge 2019/12 m.1, m.3, m.20; Rehber 4.3.1.1 ve 3.2.7.2: https://mbkaya.com/hukuk/turkiye-kisisel-veri-lokalizasyon.pdf (erişim 2026-12-21)
- alomaliye, Genelge 2019/12 (WebFetch özeti; muhatap, Rehber paragrafı, m.12/17/20/21; metin birebir sınanmadı): https://www.alomaliye.com/2019/07/06/bilgi-ve-iletisim-guvenligi-tedbirleri-2019-12/ ve /amp/ (erişim 2026-12-21)
- trthaber, "Kamu verileri bulutta saklanmayacak" (WebFetch özeti): https://www.trthaber.com/haber/bilim-teknoloji/kamu-verileri-bulutta-saklanmayacak-421986.html
- Telkoder PDF ve Bilgehan PDF (doğrudan okundu; yukarıda). Erdem & Erdem taslak yönetmelik haberi (WebFetch özeti): https://www.erdem-erdem.av.tr/siber-dayaniklilik-yonetmeligi-ve-denetim-yonetmeligi-taslaklari-yayimlandi
- Arama sonucu özeti (açılmadı): 183 sayılı CBK ve DDO'nun kapatılması (ekonomim, DHA, Sayıştay raporları); Telkoder Bulut Göç Rehberi taslağı görüşü (31/1/2025).

## Önceki karar (28e524b, surum 1): duzelt

Gerekçe: Taslak koruması doğru çalışıyor ve kural, doğrulanmayan içeriği yazmıyor; bu yönüyle tasarım sağlam. Ancak (1) terfi yolu boru hattında yok: Genelge için `tr_uri` türü, kapı çözücüsü ve `dogrulama_kaynagi` değeri bulunmuyor, YAML'daki "kaynak gelince … kural-dogrula" planı uygulanamaz; (2) `veri_yeri_etkisi: yurt_ici_zorunlu` Genelge m.3'ün (bulut depolama) ve m.1'in (kritik veri) içeriğine göre aşırı kapsayıcı, `kosullu` doğru; (3) bağlayıcılık/muhatap sorusu YAML'da açık bırakılmış ve burada cevaplanabilir: Genelge kamu idaresini bağlar, özel satıcıyı dolaylı (sözleşme/şartname/Rehber) etkiler; (4) başlık yorumundaki DDO kapatılması iddiası doğrulanmamış, Strateji taslağı ve Rehber güncellemesi eksik.

Somut değişiklik (`surum: 2`; `durum: taslak` ve `dayanak_kaynagi_bekleniyor` korunur):
1. YAML başlık yorumuna eklenir: "Terfi yolu: boru hattında Genelge için tr_uri türü ve çözücü yoktur (yalnız tr://rg/2019-07-06/30823); kaynak elde olsa bile bu kural kaynak_dogrulandi'ya çekilemez. Genelge/Rehber işaretçisi `kamu.siber_guvenlik.kamu_bilisim_sistemleri_kriterleri` kuralının metninde taşınır. Muhatap: kamu kurum ve kuruluşları (idare içi düzenleme); özel satıcıyı sözleşme/şartname ve Rehber yoluyla dolaylı etkiler. Genelge m.1 (kritik veri yurt içi) ve m.3 (bulut depolama) ikincil kaynaktan bilinir, birebir doğrulanmamıştır."
2. `veri_yeri_etkisi: yurt_ici_zorunlu` → `kosullu` (terfi sırasında; taslak olduğu için bugün çıktıyı etkilemez).
3. Başlık yorumundaki "Dijital Dönüşüm Ofisi'nin kapatılması" cümlesi "(183 sayılı CBK ile kapatıldığı ikincil kaynaklardan bildirilmektedir; tarih ve görev devri doğrulanmadı)" biçiminde yumuşatılır; Kamu Bulut Bilişim Stratejisi taslağı (2023) ve Bulut Göç Rehberi taslağı (2025) eklenir.
4. Terfi için ayrı iş (koordinatör kararı): boru hattına RG/Genelge çözücüsü ya da bu kuralın kalıcı taslak kalıp bilgi taşıyıcısı olarak kullanılmasına karar verilmesi. Kararı verilene kadar `kamu_bilisim_sistemleri_kriterleri` notundaki işaretçi cümlesi (Rehber/Genelge doğrulanmadı) kamu müşterisi olan kullanıcıya bu konunun varlığını gösterir.

## Yeniden inceleme (bc2c3ab, surum 2)

**Önceki bulguların durumu** (kural `taslak` kalır; bu karar tasarım ve koruma içindir, terfi değil)

1. Terfi yolu yok: YAZILDI. Başlık yorumu Genelge için `tr_uri` türü olmadığını (yalnız `tr://rg/2019-07-06/30823`, madde adresi yok), kapının yalnız kanun/khk/cbk/yonetmelik/teblig çözdüğünü ve `dogrulama_kaynagi` değerlerinde Resmî Gazete bulunmadığını söylüyor: kaynak elde olsa da kural `kaynak_dogrulandi`ya çekilemez. Bu tespit doğru: `contract/tr-uri.md` açıkça "`CB_KARAR`, `CB_GENELGE`, `TUZUK` ve `MULGA` türlerine adres tanımlı DEĞİLDİR" diyor; yalnız `tr://rg/…` ailesi var.
2. `veri_yeri_etkisi: yurt_ici_zorunlu` → `kosullu`: UYGULANDI. Gerekçe doğru (m.3 yerli/yabancı ayırmadan her bulut depolamayı, m.1 yalnız kritik veriyi anıyor; tek `yurt_ici_zorunlu` aşırı kapsayıcı).
3. Muhatap: UYGULANDI. Hem başlık yorumunda hem `yukumluluk`ta "Genelgenin muhatabı kamu kurum ve kuruluşlarıdır (idare içi düzenleme); kamu kurumuna hizmet veren özel hukuk kişisi Genelge'den doğrudan değil, şartname ve sözleşmesi yoluyla dolaylı olarak etkilenir". Anayasa m.13 anılması yerinde (kişilere yükümlülük kanunla getirilir); Danıştay/AYM içtihadı bu incelemede de bakılmadı, yazar bunu açıkça yazmış.
4. DDO kapatılması: yumuşatma yerine KANITLANDI. Yazar tohuma dayanarak CBK 1 geçici m.1 "Kapatılan Dijital Dönüşüm Ofisinde, İnsan Kaynakları Ofisinde ve Finans Ofisinde …" ifadesini anıyor; bu ifade tohumda var, ayrıca 183 sayılı CBK (RG 28/3/2025-32855) CBK 1'deki "Dijital Dönüşüm Ofisi" anmalarını çıkaran değişikliklerle dipnotlanmış. Rehber/Genelge'nin güncel yürütücüsü ve görev devri doğrulanmamıştır (doğru söylenmiş; 7545 Geçici m.1/1 ulusal siber güvenlik faaliyetlerini Başkanlığa devrediyor, ancak Rehber hakkında bir hüküm değil).
5. Kamu Bulut Bilişim Stratejisi (2023) ve Bulut Göç Rehberi (2025) taslakları: EKLENDİ ("ikincil; yayımlanıp yayımlanmadığı doğrulanmadı; bayatlama riski yüksek").
6. Başlık yorumundaki "kamu sitelerine gidilmez" gibi makineye özgü ifadeler çıkarıldı; yorum şimdi içerik taşıyor.

**Yeni hukuki hata bulunamadı.** Tek dayanak (7545 m.5/1-f, "barındırma hizmeti sunmak veya sunulmasını sağlamak") metni tohumla uyumlu; taslak olduğundan sha256/tarih boş (şemaya uygun).

**Ş8 (`kamu_verisi_isleme`) ve Ş10 (kaynak hattı) değerlendirmesi**

- **Ş8: hukuken GEREKLİ, ancak tanımı Genelge metnine bağlı.** `kamu_kurumu_musterisi`, Genelge m.3'ün konusunu (verinin saklanması/barındırılması) yakalamaz: kamu kurumuna yerinde (on-prem) yazılım satan, veriyi hiç barındırmayan satıcı ile kamu verisini bulutta işleyen satıcı aynı değildir. Tetik `herhangi: [kamu_verisi_isleme: true, sektor: kamu]` olmalı (projenin kendisi kamu kurumuysa Genelge doğrudan bağlar, satıcıda dolaylıdır). "Kamu verisi" kavramı Genelgede nasıl tanımlıdır, bilinmiyor; alan açıklaması bu yüzden kaynak çözülmeden yazılamaz: Ş8, Ş10'a bağımlıdır ve önce kaynak, sonra alan gelmelidir.
- **Ş10: GEREKLİ DEĞİL, alternatif yeterli.** Kural kalıcı taslak kalır, bilgi `kamu_bilisim_sistemleri_kriterleri` kuralının metnindeki işaretçiyle taşınır. Bu çözüm hukuken tutarlıdır: iki kuralın tetiği aynıdır (`kamu_kurumu_musterisi` veya `sektor: kamu`), yani işaretçi, Genelgeden etkilenebilecek aynı kitleye görünür. Taslak `veri_yeri_etkisi` kuralı motorda "bekleyen" listesine bile girmediğinden (spec kararı) başka kanal yoktur; işaretçi bu yüzden vazgeçilmezdir ve mevcuttur. Boru hattı yatırımı (`genelge` türü, `resmi_gazete` kaynak değeri, kapı çözücüsü) tek belge için gerekçelendirilemez; yalnız katalog başka Genelge/Rehber/Kurul kararı türü kaynaklara (BDDK genelgeleri, SPK, Rehberler) ihtiyaç duyacaksa genel çözüm olarak tasarlanmalı. Madde adresi olmayan bir RG kaydı için çözücü yalnız metin eşleşmesi yapabilir ve bunun için resmî kaynağa erişim gerekir; bu ortamda erişim olmadığından yatırım hemen karşılığını vermez, kalıcı taslak şimdilik daha uygundur.

### Yeniden incelemede bakılan kaynaklar

- `git show bc2c3ab` (7 YAML, hepsi `surum: 2`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` (bankacılık + kamu): 5 kural DEĞİŞMEDİ (alıntılar tohumla birebir), 2 taslak BAŞARISIZ (`parametre_alintida_yok`; taslak için beklenen); `kurallar.mjs --ozet` ile güncel Kural-ozeti.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): `maddeler.parquet` ve `mevzuat.parquet` `tam_metin`: 7545 m.2–9, m.16, Geçici m.1; 6493 m.3, 4, 5, 12–14, 18, 23, 27–29; CBK 1 geçici m.1 ve 183 sayılı CBK dipnotları. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Yazar raporundan yalnız "Şema istekleri" bölümü okundu (görev gereği); raporun başka bölümleri ve diğer `task-8d-*` dosyaları okunmadı. Hiçbir `*.gov.tr` adresi açılmadı (arama sonucu olarak çıkanlar dâhil).

## Karar: onay

Gerekçe: Taslak koruması korunmuş ve bu turda güçlendirilmiş (terfi yolunun olmadığı açıkça yazılı; muhatap idare, özel satıcı dolaylı; `veri_yeri_etkisi: kosullu`; DDO kapatılması tohumla desteklenmiş). Bu onay TASARIM ve KORUMA içindir; kural Genelge metni ve kaynak hattı çözülmeden terfi edemez (Ş10 alternatifi: kalıcı taslak; işaretçi kriterler kuralında).
