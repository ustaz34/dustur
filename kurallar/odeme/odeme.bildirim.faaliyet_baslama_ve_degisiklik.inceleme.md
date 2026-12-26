# İnceleme: odeme.bildirim.faaliyet_baslama_ve_degisiklik

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazar raporları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 8cdf2b7a20ae50db267c34bdefb193395749e012d51f897dba725b426655b6cc

## Kapsam ve tetik

Tetik: `tum[herhangi[odeme_hizmeti_sunma: true, elektronik_para_ihraci: true], degil{sektor: bankacilik}]`. Üç yükümlülük: (i) faaliyet izni verilen kuruluş faaliyete başladığı tarihten itibaren **on gün** içinde Bankaya (TCMB) bildirir (m.15/5; e-para kuruluşu için m.19); (ii) Banka tarafından istenen bilgi ve belgelerin geçerliliğini etkileyecek değişiklikte sistem işleticisi, ödeme kuruluşu ve e-para kuruluşu Bankayı **derhâl** bilgilendirir (m.23/3); (iii) Banka denetiminde istenen bilgi ve belge verilir, defter ve belgeler ibraz edilir ve incelemeye hazır tutulur (m.21/3).

**Tetik uygun.** Yükümlüler yalnız izinli ödeme/e-para kuruluşlarıdır; `herhangi[odeme_hizmeti_sunma, elektronik_para_ihraci]` bu kümeyi yakalar. Lisanslı PSP'yi kullanan sıradan mağaza iki alanı da `false` verdiği için hiçbir ödeme kuralı görmez (motor deneyi, bkz. izin kuralı notu); bir alan `true` ise kural yükümlülük döner ve iki alan da bilinmiyorsa koşullu kalır. Kuralın "izin almamış bir projenin faaliyete başlama bildirimi yoktur" cümlesi, tetiğin Kleene mantığıyla ifade edemediği ön koşulu (izinli olmak) metin düzeyinde kapatıyor: yeterli; daha önce izin kuralı notundaki "izni olan kuruluş" cümlesi eklenirse iki kural birbirini tamamlar.

**Banka dışlaması: büyük ölçüde doğru, bir istisnayla.** m.15/5 ("faaliyet izni verilen kuruluş"; bankalar 6493'ten izin almaz) ve m.23/3 (listede yalnız "sistem işleticisi, ödeme kuruluşu ve elektronik para kuruluşu") bankaları kapsamaz. Ancak m.21/3 "birinci fıkrada belirtilen kuruluşlar" der ve m.21/1 bu kümeye 5411 kapsamındaki **bankaları** ve PTT'yi de sayar; yani Banka (TCMB) denetiminde bilgi/belge verme ve ibraz yükümlülüğü bankalar için de geçerlidir. Kuralın bankalar için verdiği gerekçe ("banka 6493 kapsamında ayrıca izne tabi ödeme kuruluşu değildir ve bankanın yükümlülükleri bankacılık kurallarındadır") m.15/5 ve m.23/3 için doğrudur, m.21/3 için değildir (bankacılık kurallarında böyle bir kural da yok). Sonuç sakıncalı değil (bankalar zaten BDDK/TCMB denetimine alışıktır; bu kural bir fintech'e yöneliktir), ancak gerekçe cümlesi m.21/3'te eksik söylüyor. Bloklamayan öneri: m.21/3 cümlesine "bankalar da bu denetim yükümlülüğüne tabidir (m.21/1); bu kural bankalar için ayrıca gösterilmez" notu.

**Kapsam ve süre parametresi.** `faaliyete_baslama_bildirim_suresi: 10 gün`, `olcum_baslangici: faaliyete_baslama_tarihi`: m.15/5 ile birebir ("faaliyete başladığı tarihten itibaren on gün içinde"); doğru. "Derhâl" için sayısal parametre yok; doğru (kanun gün sayısı yazmıyor; uydurma süre konmamış). `lisans_gerektirir: false` doğru: bildirimin kendisi izin gerektirmez. İzin kuralı `lisans_gerektirir: true`; çıktıda "insan incelemesi" ipucunu izin kuralı üretir, bu kural üretmez: tutarlı.

## Özet ve parametreler

Dört alıntı tohuma karşı `kural-dogrula` ile (kapısız) DEĞİŞMEDİ; taslağa döndürülmüş scratch kopyada DOĞRULANDI (2026-12-21): m.15/f5; m.19; m.23/f3; m.21/f3. İncelemede tek teknik bulgu: **m.19 alıntısı** "Bu Kanunun 15 inci, 16 ncıve 17 nci maddelerinde yer alan hükümler elektronik para kuruluşları için de uygulanır." tohumdaki yazım hatasını ("ncıve") birebir taşıyor. Tohum (HF veri seti) ile birebir olduğu için `arsiv_tohum` doğrulamasından geçiyor; ancak canlı kaynak (mevzuat.gov.tr) büyük olasılıkla "16 ncı ve 17 nci" yazar ve `--kapi` doğrulamasında bu alıntı **kırılır** (kapıya gidilmeden bilinen, ama doğrulanmamış bir risk). Düzeltme: alıntıyı hata içermeyen ikinci yarıya kısalt: `maddelerinde yer alan hükümler elektronik para kuruluşları için de uygulanır.` (tohum metninde birebir alt dize; doğrudan metin eşleştirmesiyle sınandı); "15 inci, 16 ncı ve 17 nci" maddelerin sayımı özet metninde zaten yazılı.

`ilgili: [odeme.izin.odeme_hizmeti_tcmb_izni]` yalnız bir yönlü; diğer ödeme kuralları (e-para izin, saklama) bu kuralı `ilgili` listelemiyor (izin kuralının `ilgili`si de yalnız `odeme.kayit.yurt_ici_saklama`). Tutarlılık açısından karşılıklı bağlantı önerilir; zorunlu değil.

## Normlar hiyerarşisi

Hepsi kanun düzeyinde (m.15/5, m.19, m.21/3, m.23/3). Banka (TCMB) yönetmelik ve tebliğleri bildirimin biçim/kanalını ayrıntılandırabilir (ikincil: Yönetmelik; açılmadı); kural bunları söylemiyor ve söylememesi doğru (kapıdan doğrulanmadı).

**Yaptırım (kuralda yok; eklenmesi bloklamayan öneri).** m.16/1-d: m.23/3'e aykırı davranmak (derhâl bilgilendirmemek) faaliyet izninin iptal edilebileceği hâllerdendir (e-para için m.19 ile uygulanır); m.29/1–2: Banka denetim/gözetim görevinin yerine getirilmesini engelleyenler bir yıldan üç yıla kadar hapis, denetim kapsamında istenen bilgi ve belgeleri vermeyenler üç aydan bir yıla kadar hapis ve bin beş yüz güne kadar adli para cezası ile cezalandırılır; m.27 idari para cezası bu bölümde ayrı yaptırım bulunmayan aykırılıklar için (m.23/3 ve m.15/5 için ceza hükmü ayrıca yok; m.27 genel kural). Bu yaptırımlar yükümlülüğün ciddiyetini belirler; metne eklenmesi yararlıdır (alıntılar scratch'te DOĞRULANDI: m.29/f2; m.16/f1-d).

## İçtihat ve Kurul kararları

Bu oturumda doğrulanmış karar yok; kapı/Bedesten kullanılmadı. Çelişki taraması yapılmadı (`yapilmadi`); terfi için `kismi` gerekir (aşağıda).

## Doktrin

Okunmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6493 m.15, m.16, m.19, m.21, m.23, m.27, m.29; `kural-dogrula` kapısız scratch DEĞİŞMEDİ / taslağa döndürülünce DOĞRULANDI (2026-12-21).
- Motor deneyi: worktree `kurallar.json` + `uyumDegerlendir` (scratch esbuild paketi; worktree'ye yazılmadı).

## Önceki karar (fc1a841): onay

Kuralın tetiği ve üç yükümlülüğü kanun lafzıyla örtüşüyor; süre parametresi birebir; banka dışlaması m.15/5 ve m.23/3 için doğru, m.21/3 için gerekçe eksik ama sonuç kabul edilebilir; alıntılar birebir. **Onay, aşağıdaki bloklamayan düzeltmelerle** (yazar isterse `surum: 3`):

1. m.19 alıntısını `maddelerinde yer alan hükümler elektronik para kuruluşları için de uygulanır.` biçimine kısalt (canlı kaynakta "ncıve" yazım hatasının bulunmama olasılığı; `--kapi` doğrulaması için).
2. Bankalar cümlesini m.21/3 için de doğrula ("bankalar da Banka denetimine tabidir (m.21/1); bu kural bankalara ayrıca gösterilmez").
3. Yaptırım cümlesi ekle: m.23/3 ihlali izin iptali sebebidir (m.16/1-d); denetimi engelleme ve bilgi/belge vermeme için m.29.
4. `celiski_taramasi: kismi` (terfi şartı); bu değişiklik `Kural-ozeti`ni değiştirir: `--ozet` ile yenilenip bu nota yazılmalı. (Not: bu not yalnız `onay` ise derleyiciyi geçer; digest değişirse yeniden onay satırı gerekir.)
5. `ilgili` karşılıklı bağlantılar.

## Yeniden inceleme (e9fb6e9)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı düzelten: ayrı ajan (`e9fb6e9`; inceleyen bağımsızdır, yazar raporu okunmadı). Kapsam: `git show e9fb6e9` ile yalnız bu kuralı ve ilgili şema açıklamalarını değiştiren hunk'lar.
- Yöntem: kuralın `e9fb6e9` sürümü okundu; `kural-dogrula --siki` (kapısız; scratch kopyası) kaynak_dogrulandi kuralda DEĞİŞMEDİ, taslağa döndürülmüş scratch kopyada DOĞRULANDI (tüm alıntılar, istisna dahil); `e9fb6e9` kuralları scratch'te `kurallar.mjs` ile derlendi (hata yok) ve motor deneyleri bu çıktıyla çalıştırıldı (profiller: PSP kullanan mağaza, yalnız `odeme_alma`, fintech, banka, yalnız e-para, aracılık × B2C); worktree'ye, YAML'lara ve `kurallar.json`'a yazılmadı; devlet sitesi açılmadı.

Kuralın içeriği `e9fb6e9`'da DEĞİŞMEDİ (yalnız bir YAML yorumu eklendi); `Kural-ozeti` yeniden hesaplandı: aynı (`cdd407f5…`). Önceki turdaki bloklamayan önerilerin durumu (koordinatör istedi: her biri "gerekli" ya da "isteğe bağlı"):

1. **m.19 alıntısındaki "ncıve" yazım hatası:** yazar alıntıya dokunmadı, YAML yoruma "canlı kaynakta boşluklu ise `--kapi` doğrulaması `alinti_bulunamadi` ile kırılabilir; o zaman alıntı yazım hatasız bölümle yeniden yazılmalı" notunu ekledi. Bu yeterli: alıntı tohumla birebir (`arsiv_tohum` doğrulaması geçer), risk belgelenmiş ve çözümü yazılı. **İsteğe bağlı.** (Test de alıntının tohumla birebir kaldığını sınıyor.)
2. **m.21/3 için bankalar gerekçesi:** uygulanmadı. **İsteğe bağlı.** Gerekçe: banka (`sektor: bankacilik`) bu kuralı hiç görmüyor (tetik dışlıyor; motor deneyi: banka profilinde dönmüyor), dolayısıyla metindeki "banka ... bankanın yükümlülükleri bankacılık kurallarındadır" cümlesi bir bankaya hiç gösterilmez; yalnız katalog okuyucusunu yanıltır. Sonuç (bankaya göstermemek) kabul edilebilir.
3. **m.16/1-d ve m.29 yaptırım cümlesi:** uygulanmadı. **İsteğe bağlı** (önerilir). Gerekçe: kuralın temel yükümlülükleri (m.15/5 on gün, m.23/3 derhâl) için kanundaki sonuç idari düzeydedir (izin iptali sebebi: m.16/1-d; ayrı ceza hükmü yok); suç hükmü (m.29/2) yalnız denetimde bilgi/belge vermemeyi kapsar (m.21/3 cümlesi). İzin/saklama kurallarında yaptırımı "gerekli" saymamın nedeni, orada çekirdek yükümlülüğün doğrudan suç (m.28, m.31/1) olmasıydı; burada çekirdek yükümlülük suç değil.
4. **`ilgili` karşılıklılığı:** yalnız e-para izin kuralı tarafı bildirim ve saklamaya bağlandı; bildirim → izin tek yönlü kalıyor. **İsteğe bağlı** (derleyici simetri istemiyor).
5. **`celiski_taramasi: kismi`:** terfide; kabul ("Terfi adımı").

Motor deneyi (`e9fb6e9` derlemesi): fintech ve yalnız e-para profillerinde bildirim yükümlülük; PSP kullanan mağaza ve banka profillerinde dönmüyor; `odeme_alma` tek başına verilirse koşullu. Değişen bir şey yok.

**Kalan öneriler.** *Gerekli (onay bunu bekler):* yok. *İsteğe bağlı:* 1–4. maddeler (özellikle 3).

Terfi adımı (içerik kararı değil): yazar `celiski_taramasi` alanını terfide denetleyiciye bıraktı; `ajan_incelemeli` için `kismi` gerekir ve `celiski_notu: null` yeter (diğer terfi etmiş kurallarda böyle). Bu alan `Kural-ozeti`ne girer: terfi anında `kurallar.mjs --ozet` ile yenilenen özet bu notun `Kural-ozeti:` satırına yazılmalıdır; yalnız bu iki alan (ve `durum`) değişiyorsa bu onay geçerlidir, başka içerik değişirse yeniden inceleme gerekir.

## Karar: onay

Gerekçe: kural içeriği değişmedi, özet aynı; önceki onay yerinde; üç bloklamayan öneri uygulanmadı ama hiçbiri onayı bekletmiyor (hepsi isteğe bağlı; m.19 yazım hatası YAML yorumuyla belgelenmiş).

## Bağımsız yeniden inceleme (surum 3)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 3 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 3 metninin tamamı, dört dayanağı, parametresi ve tetiği; özellikle yeniden yazılan banka cümlesi.
- İncelenen özet: `98378e5183bfc4e04334614dc8a970de9a1f1b22eceb0760157e0743634667dc` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6493 m.15/5'in on günlük bildirimi, m.19 ile elektronik para kuruluşlarına uygulanması, m.23/3'ün derhâl bilgilendirme ödevi ve m.21/3'ün denetimde belge verme ödevi doğru muhataplarla yazılmıştır. Dört alıntı da tohumda birebir vardır; m.19 alıntısı kaynaktaki "16 ncıve" yazımını bilerek korur.
2. **Parametre.** On gün ve başlangıcı (`faaliyete_baslama_tarihi`) m.15/5 ile aynıdır.
3. **Banka cümlesi.** m.15/5 izin verilen kuruluşa yöneliktir, m.23/3 bankaları saymaz; m.21/3 "Birinci fıkrada belirtilen kuruluşlar" der ve m.21/1 bankaları sayar. Cümle bu ayrımı doğru kurar.
4. **Mimari karar riski.** "izin almamış bir projenin faaliyete başlama bildirimi yoktur" cümlesi izinsiz faaliyete kapı açmaz: kuralın kesin döndüğü, denenen 25 profil bileşiminin hepsinde en az bir izin kuralı da kesin dönmüştür.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): başlıkta "Bankaya" yerine "Bankaya (TCMB)" yazılsın; özet kayıtta yalnız başlık görünür.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 15, 19, 21, 23; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 3'ten sonra değişen tek yer: başlıkta "Bankaya (TCMB)". Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `ffd12e29eb92fc528ed1d6ffea98e35ff47c86f2bee4f7a3e0f89fa0bc8eaf05` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Başlık Kanuna uygun.** 6493 m.3/1-b'ye göre "Banka" Türkiye Cumhuriyet Merkez Bankasıdır; m.15/5'teki on günlük bildirim de m.23/3'teki derhâl bilgilendirme de ona yapılır.
2. **Yanlış iş riski azaldı.** Özet kayıt yükümlülük metnini taşımaz, başlığı taşır; "Bankaya" artık ticari banka diye okunmaz.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 15, 19, 21, 23; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi ve o sırada bulgu yazılmamıştı; ikisi sonra okundu, karar değişmedi. Aşağıdaki küçük bulgu bu okumadan sonra eklendi: eksiği yazan kendi raporunda bildirmişti, Kanun metninden doğrulandı.
- Kapsam: surum 4'ten sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): Birliğe başvuru, izin iptali ve ceza cümleleri eklendi; denetim cümlesi öznesiyle yazıldı; m.15/5 ve 23/3 cümleleri kısaldı, tetik cümlesi çıktı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `ce80038743e6da53b1811b8f54131e7f63e0b4426a01d964de9cd478a5ea8a05` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İptal sebepleri doğru.** 6493 m.16/1-a bir yıl içinde başlanmamasını, m.16/1-d m.23/3'e aykırılığı sayar; m.19 ikisini elektronik para kuruluşlarına da uygular. Kanun iptali bir yetki olarak verir, metin de "iptal edebilir" der.
2. **Para cezası doğru hükme bağlı.** m.27/1 yalnız ayrı cezası olmayan aykırılık içindir ve tüzel kişiye verilir; tutar 40.000–900.000 TL'dir. Denetimi engellemek m.29/1'de, istenen bilgi ve belgeyi vermemek m.29/2'de ayrıca suçtur; metin ikisini kendi sürelerine bağlar.
3. **Denetimin öznesi doğru.** m.21/3 "Birinci fıkrada belirtilen kuruluşlar ve ilgili diğer gerçek ve tüzel kişiler" der; m.21/1 sistem işleticisini saymaz, metin de saymaz. Bankalar kendi cümlesinde anılır.
4. **Birliğe başvuru** ek m.1/1 ile aynıdır: faaliyet izninden itibaren bir ay içinde üyelik başvurusu. On günlük bildirim ve parametresi değişmedi (m.15/5).

Küçük bulgu (onayı engellemez; uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): m.27/1'in ikinci cümlesi yazılmamış: menfaat temin edilmiş ya da zarara sebebiyet verilmişse ceza bunun iki katından az olamaz. Böyle bir durumda 900.000 TL üst sınır olmaktan çıkar. Üçüncü ve dördüncü cümledeki yineleme hâli de (ceza iki kat artırılır; menfaat ya da zararın üç katından az olamaz) yazılmamıştır. Tutar ayracının sonuna "; menfaat ya da zarar varsa onun en az iki katı" eklenebilir (+48 B); aynı metinde üç söz kısalınca net +24 B olur.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.16, 27, 29, ek m.1; 5326 m.17/7. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 13–17, 19, 21, 23, 24, 27, 29, 30, 37, ek m.1, geçici m.2–3; 5326 m.17. Kuralın 4 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve bu nottaki önceki bölüm okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra değişen yerler: ceza ayracına eklenen alt sınır ve üç kısaltma ("Bankanın istediği", "Bankayı derhâl", "denetimde"). Başka alanın değişmediği `010afd2` ile alan karşılaştırmasıyla görüldü. Kuralın bütünü anılan maddelerle bir kez daha karşılaştırıldı.
- İncelenen özet: `8cdf2b7a20ae50db267c34bdefb193395749e012d51f897dba725b426655b6cc` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Alt sınır doğru.** 6493 m.27/1'in ikinci cümlesine göre menfaat temin edilmiş ya da zarara sebebiyet verilmişse ceza "bu menfaatin ya da sebep olunan zararın iki katından az olamaz". Metin bunu yazar; 900.000 TL artık her hâlde üst sınır gibi okunmaz.
2. **Kısaltmalarda unsur düşmedi.** "Bankanın istediği" ile m.23/3'teki "Banka tarafından istenen" aynıdır. "Bu konuda" sözü cümlenin konusunu yineliyordu. "Denetimde" sözünün Banka (TCMB) denetimi olduğu bir önceki denetim cümlesinden ve m.21/3 numarasından anlaşılır.
3. **Kalan metin.** On günlük bildirim (m.15/5, 19), Birliğe başvuru (ek m.1/1), iptal sebepleri (m.16/1-a, d), denetim (m.21/1, 21/3) ve hapis cezaları (m.29/1, 29/2) yeniden karşılaştırıldı; fark yok.

m.27/1'in yinelemeye ilişkin üçüncü ve dördüncü cümlesi (ceza iki kat artırılır; menfaat ya da zararın üç katından az olamaz) metinde yoktur. Ajanın yapacağı işi değiştirmediği için bulgu sayılmadı.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.16, 27, 29, ek m.1; 5326 m.17. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 12–16, 18, 19, 21, 23, 27–30, ek m.1, geçici m.1–3; 5326 m.17; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
