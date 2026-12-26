# İnceleme: odeme.izin.elektronik_para_ihraci_izni

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazar raporları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 9bf57261f07529b90e0cc216141c67bd72e43fc95571bab3a5ba7a238f56ba00

## Kapsam ve tetik

Tetik: `tum[elektronik_para_ihraci: true, degil{sektor: bankacilik}]`. Yükümlülük: 5411 kapsamındaki bankalar, PTT ve 6493 uyarınca izin verilmiş elektronik para kuruluşları dışındakilerin elektronik para ihracı yasaktır (m.18/1); ihraç etmek isteyen elektronik para kuruluşu Bankadan (TCMB) izin alır (m.18/2).

**Tetik doğru ve dar.** Elektronik para (m.3/1-ç): "ihraç eden kuruluş tarafından kabul edilen fon karşılığı ihraç edilen, elektronik olarak saklanan, ... ihraç eden kuruluş dışındaki gerçek ve tüzel kişiler tarafından da ödeme aracı olarak kabul edilen parasal değer". Yalnız ihraççı yükümlüdür; e-para kuruluşunun hizmetini kullanan/entegre eden proje ihraççı değildir (kuralın metni ve alan açıklaması aynısını söylüyor). Motor deneyi: `elektronik_para_ihraci: false` ve/veya `odeme_hizmeti_sunma: false` profillerinde bu kural dönmüyor; `elektronik_para_ihraci: true` (sektör ≠ bankacılık) → yükümlülük + `require_human_review` ipucu (`lisans_gerektirir: true`); iki alan da boşken koşullu [elektronik_para_ihraci]; `odeme_hizmeti_sunma: true` tek başına bu kuralı **döndürmüyor** (ayrı rejim; alan açıklaması bunu yazıyor): doğru, çünkü ödeme hizmeti sunmak e-para ihracı değildir ve izin rejimleri ayrıdır (m.14 / m.18).

**Banka dışlaması doğru.** m.18/1 bankaları ve PTT'yi yasağın dışında bırakır: bir bankanın e-para ihracı için TCMB'den ayrı bir "elektronik para kuruluşu izni"ne ihtiyacı yoktur (5411 yetkisi yeter). `degil{sektor: bankacilik}` bu yüzden yerinde. Eksik: PTT için profilde alan/sektör yok (m.18/1'de ihraççı olarak sayılır); sıradan yazılım projesi için önemsiz, ihmal edilebilir.

**"Banka = TCMB".** Metin "Bankadan (TCMB)" yazıyor; "5411 sayılı Kanun uyarınca faaliyet gösteren bankalar" (küçük harf) ile ayrım korunmuş. m.18/2 alıntısındaki "Bankadan" TCMB'dir (m.3/1-b). Kozmetik eksik yok (yükümlülük ikinci cümlesinde "Bankadan (TCMB)" açıkça yazılı).

**Kapalı devre (m.18/5) ve alan açıklaması.** Alan açıklaması "kapalı devre ön ödemeli araç (m.18/5) kapsam dışıdır, false yazın" diyor; m.18/5 kapsam dışı olanı üç ölçüte bağlar ("sadece kendi mağaza ağında", "sadece belirli bir mal veya hizmet grubunun satın alınmasında", "yapılan bir anlaşma sonucunda sadece belirli bir hizmet ağında kullanılabilen ön ödemeli araçlar") ve Bankaya toplam büyüklük ve etki alanı eşiği aşıldığında bu araçları kanun kapsamına alma yetkisi verir. Açıklamadaki "false yazın" talimatı bu eşik yetkisini ve ölçütlerin dar yorumunu söylemiyor: birden çok bağımsız satıcıda kullanılan bir pazaryeri cüzdanı ya da hediye kartı "kendi mağaza ağı"nda sayılmayabilir. Hukuki yönden risk: ajan "evet kapalı devre"yi gevşek yorumlayıp `false` yazarsa kural yükümlülük olarak dönmez. Açıklamaya "ölçütler dar yorumlanır; birden çok bağımsız işyerinde geçerli bakiye bu istisnaya girmeyebilir; emin değilseniz `bilinmiyor`" cümlesi eklenmeli (şema açıklaması; kural özetini etkilemez).

**Eksik: yaptırım.** m.28/1–2 (bkz. `odeme.izin.odeme_hizmeti_tcmb_izni` notu): izin almaksızın "elektronik para kuruluşu gibi faaliyet gösteren" ve bu izlenimi yaratan söz/deyimleri kullananlar bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezasıyla cezalandırılır. Yaptırımı doğrudan ihracı yasaklayan m.18/1 ile tamamlamak gerekir; kuralda m.28 yok. (m.18/1'in kendisi "yasaktır" diyor, ama ceza hükmü m.28'dedir.)

**İhraççıya özgü ikinci bir yükümlülük (kapsam notu).** m.18/4: "Elektronik para kuruluşları faaliyetlerini 5411 sayılı Kanunda tanımlanan bankalar aracılığıyla yürütürler." İzinli e-para kuruluşunun fon akışını bankalar üzerinden yapması zorunludur; kural bunu söylemiyor (izin kuralının konusu değil), ama kullanıcıya "izin alınca da operasyon bir banka üzerinden yürür" bilgisi yararlıdır. Bloklamayan öneri: m.18/4 ayrı kural ya da `yukumluluk`a tek cümle (alıntı tohum metninde birebir alt dize olarak sınandı).

## Özet ve parametreler

Dayanak alıntıları (m.18/f1, m.18/f2) ve istisna alıntısı (m.18/f5 birinci cümle) tohuma karşı birebir (kapısız `kural-dogrula`: DEĞİŞMEDİ; taslak durumuna döndürülmüş scratch'te DOĞRULANDI). Parametre yok (doğru: m.18/3-ç "ödenmiş sermayesinin en az beş milyon Türk Lirası" gibi izin şartları kuralın konusu değildir; tutar tohum metnindedir ve yönetmelikle/değişikliklerle güncellenmiş olabilir, bu yüzden parametreye alınmaması doğru).

**Alıntı-özet uyumsuzluğu (düzeltilmeli).** `istisnalar[0].ozet` "Banka toplam büyüklük ve etki alanı eşiğine ulaşırsa kapsama alınmasına karar verebilir" diyor; ama `alinti` yalnız m.18/5'in **birinci** cümlesi ("... bu Kanun kapsamı dışındadır."). Eşik yetkisi **ikinci** cümlededir ("Banka, bu fıkrada bahsi geçen ödeme araçları ile yapılan işlemlerin toplam büyüklük ve etki alanı açısından Bankaca belirlenecek seviyeye ulaşması durumunda, bu Kanun kapsamında değerlendirilmesine karar verebilir."). Özet, alıntıda bulunmayan bir hükmü iddia ediyor (hukuki sonuç doğru; atıf eksik). Çözüm: ikinci cümleyi ayrı dayanak olarak ekle (alıntı birebir ve scratch'te DOĞRULANDI) ya da özetten bu cümleyi çıkar. Ekleme önerilir; çünkü eşik yetkisi kapalı devre güvencesini sınırlayan asıl hükümdür.

## Normlar hiyerarşisi

Kanun m.18 esastır; m.18/6 yönetmelik yetkisini verir (elektronik para kuruluşunun kuruluş şartları, işleyişi, ihraç ve geri ödeme usulü; Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik, ikincil kaynaklara göre RG 1/12/2021-31676; kapıdan doğrulanmadı). Kural kanun düzeyinde kalıyor; doğru. Yönetmelikle kanun arasında çelişki aranmadı.

## İçtihat ve Kurul kararları

Elektronik para ihracının izinsiz yapılmasına ilişkin doğrulanmış karar bu oturumda yok; aranmadı (Bedesten/kapı kullanılmadı). Çelişki taraması yapılmadı (`yapilmadi`); terfi için `kismi`/`yapildi` olmalı (aşağıda).

## Doktrin

Doğrudan doktrin okunmadı. İkincil: TCMB Rehber özeti (m.12/2-b/-h) bu kuralın istisnası olan m.18/5 ile ilgili değildir; bir pazaryeri cüzdanının e-para sayılıp sayılmayacağı konusunda ikincil kaynak okunmadı. Bu nedenle "çok satıcılı cüzdan kapalı devre değildir" ifadesi bu notun hukuki değerlendirmesidir, kaynaklı bir tespit değildir; açıklama metnine "sayılmayabilir" çekincesiyle konmalıdır.

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6493 m.3, m.18, m.28; `kural-dogrula` (kapısız, scratch) DEĞİŞMEDİ / taslağa döndürülünce DOĞRULANDI (2026-12-21). Önerilen yeni alıntılar: m.18/f5 ikinci cümle, m.28/f1, m.28/f2 `kural-dogrula` ile scratch'te DOĞRULANDI; m.18/f4 cümlesi tohum metninde birebir alt dize olarak sınandı.
- Motor deneyi: worktree `kurallar.json` + `uyumDegerlendir` (scratch esbuild paketi; worktree'ye yazılmadı).
- Profil alanı açıklaması: `gateway/src/uyum/tipler.ts` `PROFIL_ACIKLAMALARI.elektronik_para_ihraci`.

## Önceki karar (surum 2, fc1a841): duzelt

Hukuki yön (ihraççı yükümlü, kullanıcı/entegrasyon değil; banka dışlaması; "Banka = TCMB") doğru. Düzeltilecekler (`surum: 3`):

1. `dayanaklar`a ekle: `tr://kanun/6493/m18/f5`, alıntı: `Banka, bu fıkrada bahsi geçen ödeme araçları ile yapılan işlemlerin toplam büyüklük ve etki alanı açısından Bankaca belirlenecek seviyeye ulaşması durumunda, bu Kanun kapsamında değerlendirilmesine karar verebilir.` (özet iddiasını destekler; alternatif: özetten bu cümleyi çıkar).
2. `dayanaklar`a ekle: `tr://kanun/6493/m28/f1` (alıntı: `Bu Kanuna göre alınması gereken izinleri almaksızın sistem işleticisi, ödeme kuruluşu veya elektronik para kuruluşu gibi faaliyet gösteren gerçek kişiler ile tüzel kişilerin görevlileri bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezası ile cezalandırılır.`) ve `yukumluluk`a: "İzin almadan elektronik para kuruluşu gibi faaliyet göstermek ya da bu izlenimi yaratacak ifadeleri kullanmak m.28/1–2'ye göre bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezası gerektirir; m.18/1'in yasağı bu suçun temelidir."
3. `yukumluluk`ta kapalı devre cümlesine ekle: "Bu istisna dar yorumlanır; birden çok bağımsız işyerinde geçerli bakiye ya da kart istisnaya girmeyebilir." (Doktrin/kaynak yok; "girmeyebilir" çekincesi korunmalı.)
4. `PROFIL_ACIKLAMALARI.elektronik_para_ihraci` ve şema açıklamasına (özet etkilenmez): m.18/5 ölçütleri ve Banka eşik yetkisi ile "birden çok bağımsız işyerinde geçerli bakiye için emin değilseniz `bilinmiyor` yazın" cümlesi.
5. `celiski_taramasi: kismi`, `celiski_notu`: "Aynı alandaki diğer ödeme kuralları ve KVKK/e-ticaret kuralları ile çelişki aranmadı/yok; Yönetmelik ve TCMB metinleri kapıdan doğrulanmadı." (`Kural-ozeti` değişir; `--ozet` ile yenilenip nota yazılmalı.)
6. Bloklamayan: `yukumluluk`a m.18/4 cümlesi ("Elektronik para kuruluşları faaliyetlerini 5411 sayılı Kanunda tanımlanan bankalar aracılığıyla yürütürler"); `ilgili` listesine `odeme.bildirim.faaliyet_baslama_ve_degisiklik` ve `odeme.kayit.yurt_ici_saklama` (izinden sonra doğan yükümlülükler).

## Yeniden inceleme (e9fb6e9)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı düzelten: ayrı ajan (`e9fb6e9`; inceleyen bağımsızdır, yazar raporu okunmadı). Kapsam: `git show e9fb6e9` ile yalnız bu kuralı ve ilgili şema açıklamalarını değiştiren hunk'lar.
- Yöntem: kuralın `e9fb6e9` sürümü okundu; `kural-dogrula --siki` (kapısız; scratch kopyası) kaynak_dogrulandi kuralda DEĞİŞMEDİ, taslağa döndürülmüş scratch kopyada DOĞRULANDI (tüm alıntılar, istisna dahil); `e9fb6e9` kuralları scratch'te `kurallar.mjs` ile derlendi (hata yok) ve motor deneyleri bu çıktıyla çalıştırıldı (profiller: PSP kullanan mağaza, yalnız `odeme_alma`, fintech, banka, yalnız e-para, aracılık × B2C); worktree'ye, YAML'lara ve `kurallar.json`'a yazılmadı; devlet sitesi açılmadı.

Önceki turdaki (`fc1a841`) değişiklik isteklerinin durumu:

1. **m.18/5 ikinci cümle (Banka eşik yetkisi):** ayrı dayanak olarak eklendi (alıntı benim önerdiğimle birebir aynı; DOĞRULANDI) ve `istisnalar[0].ozet` yeniden yazıldı: birinci cümlenin kapsam dışı olduğunu, ikinci cümlenin (Banka eşik/kapsama alma yetkisi) alıntıda bulunmadığını ve ayrı dayanakla alıntılandığını söylüyor. Alıntı–özet uyumsuzluğu giderildi. Uygulandı. (İsteğe bağlı kozmetik: özetin kendi alıntısında olmayanı açıkça "bu alıntıda yoktur" diye yazması kullanıcı çıktısında tuhaf okunur; ikinci cümleyi özetten çıkarıp yalnız yükümlülük + ayrı dayanakta bırakmak daha temiz olurdu. Bir test bu ifadeyi bekliyor; değiştirilecekse test birlikte güncellenir. Bloklamaz.)
2. **m.28 yaptırımı:** m.28/f1 ve f2 dayanak olarak eklendi (f2 benim istediğimin üstünde; "izlenim" cümlesini destekler, doğru), yükümlülüğe "m.28/1–2'ye göre bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezası gerektirir; m.18/1'in yasağı bu suçun temelidir" cümlesi girdi; lafızla örtüşüyor. Uygulandı.
3. **Kapalı devre darlığı:** yükümlülük metninde "Bu istisna dar yorumlanır; birden çok bağımsız işyerinde geçerli bakiye ya da kart istisnaya girmeyebilir" (çekince "girmeyebilir" korunmuş: kaynaklı bir tespit değil, değerlendirme). Uygulandı.
4. **Profil alanı açıklaması** (`PROFIL_ACIKLAMALARI.elektronik_para_ihraci`, JSON Şema, `araclar.json`): "kapalı devre ön ödemeli araç (m.18/5: yalnız ihraç edenin kendi mağaza/hizmet ağında kullanılabilen araç; Banka büyüklük ve etki alanı eşiğinde kapsama alabilir) kapsam dışıdır, false yazın; birden çok bağımsız işyerinde geçerli bakiye bu istisnaya girmeyebilir (emin değilseniz "bilinmiyor")": istenen üç unsurun hepsi (dar ölçüt, Banka eşiği, `bilinmiyor` yolu) var; üç yerdeki metin aynı (zod = JSON Şema = `araclar.json`). Uygulandı. (İsteğe bağlı: m.18/5'in diğer iki ayağı, "belirli bir mal veya hizmet grubu" ve "anlaşma sonucu belirli bir hizmet ağı", açıklamada "kendi mağaza/hizmet ağı" diye özetleniyor; kanun lafzı biraz daha geniş sayar. Önemli bir yanlışlık değil.)
5. **`ilgili` bağlantıları:** bildirim ve saklama eklendi. Uygulandı. m.18/4 cümlesi (e-para kuruluşu faaliyetlerini bankalar aracılığıyla yürütür) uygulanmadı: isteğe bağlıydı.
6. **`celiski_taramasi`:** terfide; kabul ("Terfi adımı").

Motor deneyi (`e9fb6e9` derlemesi): `elektronik_para_ihraci: true` (sektör fintech) → izin + bildirim + saklama yükümlülüğü; `odeme_hizmeti_sunma: true` tek başına e-para iznini döndürmüyor (koşullu: `elektronik_para_ihraci`); banka dönmüyor. Yeni hukuki hata yok.

**Kalan öneriler.** *Gerekli (onay bunu bekler):* yok. *İsteğe bağlı:* yukarıda 1. ve 4. maddedeki kozmetik, m.18/4 cümlesi.

Terfi adımı (içerik kararı değil): yazar `celiski_taramasi` alanını terfide denetleyiciye bıraktı; `ajan_incelemeli` için `kismi` gerekir ve `celiski_notu: null` yeter (diğer terfi etmiş kurallarda böyle). Bu alan `Kural-ozeti`ne girer: terfi anında `kurallar.mjs --ozet` ile yenilenen özet bu notun `Kural-ozeti:` satırına yazılmalıdır; yalnız bu iki alan (ve `durum`) değişiyorsa bu onay geçerlidir, başka içerik değişirse yeniden inceleme gerekir.

## Karar: onay

Gerekçe: Banka eşik yetkisi artık alıntıyla (m.18/5 ikinci cümle) destekli, m.28 yaptırımı hem metinde hem dayanakta, kapalı devre istisnası hem kuralda hem alan açıklamasında dar yorumlanıyor; alıntılar DOĞRULANDI; gerekli kalan öneri yok.

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 4 metninin tamamı, beş dayanağı, istisnası ve tetiği; özellikle yeniden yazılan banka cümlesi.
- İncelenen özet: `e7d9a8e456135fb7e34b82b5508477cf6805964078fbabad3dd74a5b76ef97e6` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6493 m.18/1'in yasağı ve ihraç edebilecekler (bankalar, PTT, izinli elektronik para kuruluşları), m.18/2'nin izni ve m.28/1–2'nin cezası doğrudur. Altı alıntı da tohumda birebir vardır.
2. **Kapalı devre istisnası.** Metin m.18/5'in üç "sadece" kaydını korur ve Bankanın yetkisini saklı tutar. "bu kural onun için doğmaz" sonucu yalnız kapalı devre araç çıkaran projeyle sınırlıdır; hemen önceki cümle, birden çok bağımsız işyerinde geçerli bakiyenin istisnaya girmeyebileceğini söyler.
3. **Banka cümlesi.** m.18/1 bankaları ihraç edebilecekler arasında sayar, m.18/2 izni elektronik para kuruluşları içindir. m.21/1 hatırlatması, bankalara 6493 uygulanmazmış okumasını önler.
4. **Mimari karar riski.** Başlık tek başına kimlerin ihraç edebileceğini ve izin şartını söyler; kural kesin doğduğunda yanıt `require_human_review` der. Güvensiz yönde bir okuma bulunmadı.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): "Bu istisna dar yorumlanır" kaynağı gösterilmeyen bir yorum ilkesidir, güvenli yöndedir; "Kanun bu istisnayı "sadece" sözüyle sınırlar" yazılırsa m.18/5'in lafzına dayanır.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 18, 19, 21, 28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 4'ten sonra değişen tek söz: "Kanun bu istisnayı "sadece" sözüyle sınırlar". Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `1194b147049b91071a6166f0fc000c6673e5191e7b70f81f7e0ba17522741805` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Söz Kanunun lafzına dayanıyor.** 6493 m.18/5 üç ölçütün her birini "sadece" ile kurar: kendi mağaza ağı, belirli mal veya hizmet grubu, anlaşmayla belirli hizmet ağı. Kaynağı gösterilmeyen "dar yorumlanır" ilkesi kalktı.
2. **Çekince yerinde.** Anlaşmayla kurulan belirli bir hizmet ağı birden çok işyerini kapsayabilir; "girmeyebilir" kesin hüküm kurmaz ve izinsiz ihraca kapı açmaz.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 18, 21, 28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra yalnız `yukumluluk` ve istisna özeti değişti (alan karşılaştırmasıyla görüldü): elektronik paranın tanımı, tüzel kişide ceza ve iş yerinin kapatılması eklendi; Bankanın yetkisini saklı tutan ayraç ile istisna özetinin ikinci cümlesi yeniden yazıldı; iki açıklama çıktı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `f37ece12746f32aa412277692df6b21ab91725aa28f3665c4182145b64d7541a` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Tanım tam.** 6493 m.3/1-ç'nin dört unsuru da metindedir: fon karşılığı ihraç, elektronik olarak saklama, ödeme işleminde kullanma, ihraç eden dışındakilerce ödeme aracı olarak kabul.
2. **Kapalı devre istisnası korunuyor.** m.18/5'in üç "sadece" kaydı metindedir. Bankanın bunları kapsama alma yetkisi saklı tutulur; yetkinin koşulu, işlemlerin Bankanın belirleyeceği büyüklük ve etki alanına ulaşmasıdır ve istisna özetinde yazılıdır.
3. **Suç cümlesi doğru.** m.28/1–2 bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezası öngörür, tüzel kişide cezayı görevlilere verir; m.28/3 iş yerinin kapatılmasına imkân tanır. Metin "kapatılabilir" der.
4. **Silinenler Kanun hükmü değildi.** "Bu kural onun için doğmaz" ile "m.18/1'in yasağı bu suçun temelidir" açıklama cümleleriydi.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.3, 21. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.1–3, 13, 18–21, 24, 28, 34, geçici m.2. Kuralın 6 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Denetim raporu bulguların kaynağı olarak baştan okundu. Yazanın gerekçesi (commit iletisi ve testteki açıklamalar) karardan sonra okundu, karar değişmedi; yazanın bu göreve ait raporu o sırada yoktu.
- Kapsam: surum 6'dan sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): istisnaya girmeyen ön ödemeli aracın iki ölçütü ve temsilcilik cümlesi eklendi; çıkan söz yok. Kuralın bütünü Kanunla, yeni cümleler dayandıkları yönetmelik maddesinin tamamıyla karşılaştırıldı.
- İncelenen özet: `63652186e2bb407ddc4844a4a8f1b495b478e2bb5f2df6a39eb3776a3652070e` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapalı devre ölçütü araca bakıyor ve kaynağını söylüyor.** Yönetmelik m.5/7, sözleşmeyle eklenen bütün iş yerlerinde geçerli olacak biçimde tasarlanan ya da 5464'teki kartlı sistem kuruluşlarıyla uyumlu ihraç edilen ön ödemeli aracı 6493 m.18/5 istisnasının dışında bırakır; metin bunu "girmez" diye kesin yazıyor. Kanundaki "sadece" sözünden çıkan sonuç (birden çok bağımsız iş yeri: "girmeyebilir") olasılık olarak kaldı. İki sözün kesinliği dayanağına uyuyor.
2. **Temsilcilik cümlesi doğru kişiyi anlatıyor.** Kuruluş, temsilcilik dışında üçüncü kişiyi ödeme hizmeti sunmaya yetkilendiremez (Yönetmelik m.18/1) ve listeye kaydedilmemiş temsilciyle hizmet sunamaz (m.18/2). Kuruluş adına ödeme hizmeti sunan proje bu yüzden kayıtlı temsilci olmak zorundadır. Fon aktarımına aracılık etmeyen dış hizmet (m.18/1 son cümle) "ödeme hizmeti sunan" sözüne girmiyor.
3. **Kalan metin Kanunla uyuşuyor:** m.3/1-ç tanımı, m.18/1–2 yasağı ve izni, m.18/5 istisnası ile Bankanın kapsama alma yetkisi, m.28/1–3 cezası. Yönetmelik cümleleri ceza cümlesine bağlanmadı.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): Yönetmelik m.18/23, yalnız elektronik paranın dağıtımını ve fona çevrilmesini yürüteni temsilcilik hükümlerinin dışında tutar. Cümle "ödeme hizmeti sunan proje"yi söylediği için yanlış değil; kuralın konusu elektronik para olduğundan ayrık yazılsa dağıtıcı proje boşuna temsilcilik aramaz: "listesine kayıtlı temsilcisi olmalıdır; yalnız elektronik para dağıtan ve fona çeviren ayrıktır (Yönetmelik m.18)." (+63 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.3, 21; Yönetmelik m.5, 18. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.1–3, 12–16, 18–34. Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik (`tr://yonetmelik/39080`, 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/3/2025-32855): m.1–5, 4/A, 10, 18, 19, 82, 83. Kopyada eksik üç değişiklik (31/12/2025, 19/3/2026, 4/9/2026: m.34, 35, 36/A, 41, m.83'e altıncı fıkra) m.5 ve m.18'e dokunmuyor; bu bilgi ikincil kaynaktandır. Kuralın 6 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 8 metnini yazan ajandan da, ayrığın yazılmasını öneren denetçiden de ayrıdır. Temsilcilik cümlesinin surum 7'deki hâlini ise inceleyenin kendisi önermişti: ayrığı denetim raporunda anmış, cümleye yazmamıştı. O cümleyi surum 7 bölümünde başka bir denetçi onayladı. Bu bölüm yalnız surum 8'in farkını onaylar. Önce kural ile Yönetmelik, sonra öneren denetçinin raporu okundu. Yazarın gerekçesi karardan sonra okundu, karar değişmedi.
- Kapsam: surum 7'den sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): temsilcilik cümlesine "işi yalnız elektronik para dağıtmak ve fona çevirmek olan ayrıktır" sözü eklendi.
- İncelenen özet: `1aad3b3e2e9c2ef2b3f72132487bac2719f5c53f26fc694f690520e13f94af8c` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Ayrık m.18/23 ile aynı genişlikte.** Fıkra şöyle: "Sadece elektronik paranın dağıtımı ve fona çevrilmesi işlemlerini yürütenler bu madde hükümlerine tabi değildir." Kuraldaki "işi yalnız … olan" sözü "sadece"yi koruyor: bunların yanında başka ödeme hizmeti de sunan proje ayrığa girmez, kayıtlı temsilci olmak zorundadır.
2. **Neyin ayrığı olduğu belli.** Söz temsilcilik cümlesinin içinde ve aynı maddeyi gösteriyor. İhraç yasağına ve izne (6493 m.18/1–2) dokunmuyor.
3. **Kalan metin değişmedi;** surum 7 bölümünde Kanun ve Yönetmelikle karşılaştırılmıştı. Yeni söz onunla çelişmiyor.

Surum 7 bölümündeki bloklamayan öneri bununla kapandı. Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.3, 21; Yönetmelik m.5, 18. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: 2026-12-22'de kapıdan alınan metin: Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik (`tr://yonetmelik/39080`, işlenmiş son değişiklik 28/3/2025-32855) m.18, tamamı. Kopyada eksik üç değişiklik (31/12/2025, 19/3/2026, 4/9/2026) m.18'e dokunmuyor; bu bilgi ikincil kaynaktandır. Kuralın 6 alıntısının hepsi 6493 m.18 ve m.28'de birebir bulundu (yerel CC0 tohum `Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15; salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 9)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 9 metnini yazan ajandan ayrıdır. Bulgu da öneri de yazarın kendi taramasındandır. Surum 8'deki temsilcilik ayrığını ise inceleyen önermişti; onu surum 8 bölümünde başka bir denetçi onayladı. Surum 7'yi onaylayan da bu inceleyendir: kapalı devre ölçütünü Yönetmelik m.5/7 ile aynı saymış, ilk cümledeki koşulun metinde eksik olduğunu görmemişti. Bu bölüm yalnız surum 9'un farkını onaylar. Karar, yazarın raporları okunmadan verildi; sonra okundular, karar değişmedi.
- Kapsam: surum 8'den sonra `yukumluluk`ta bir cümle, istisna özetinde bir söz değişti (alan karşılaştırmasıyla görüldü). "Birden çok bağımsız işyerinde geçerli bakiye ya da kart istisnaya girmeyebilir" sözünün yerine Yönetmeliğin mağaza ölçütü geldi; özete "anlaşmayla" eklendi. İkisi Yönetmelik m.5'in ve 6493 m.18'in tamamıyla karşılaştırıldı.
- İncelenen özet: `9bf57261f07529b90e0cc216141c67bd72e43fc95571bab3a5ba7a238f56ba00` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Mağaza ölçütü Yönetmelikten sert değil.** m.5/7'nin ilk cümlesi, aracın "sadece belirli bir mağaza veya mağaza ağından yapılacak alışverişlerde kullanılabiliyor olması gerekmektedir" der. Kuraldaki "yalnız belirli bir mağazada ya da mağaza ağında kullanılabilmelidir" aynı koşuldur, kesinliği de aynıdır. "Alışveriş" sözünün yazılmaması sonucu değiştirmiyor: mağazada kullanılan araç alışverişte kullanılır.
2. **Ölçüt yalnız hizmet ağı dalına bağlı.** Yönetmelik ilk cümleyi "sadece belirli bir hizmet ağında kullanılabilen" araç için kurar; kural da "hizmet ağında geçen araç" diyor. Kendi mağaza ağında ya da belirli bir mal veya hizmet grubunda geçen araca bu koşul yüklenmiyor.
3. **Öbür iki ölçüt bütün ön ödemeli araçlar için.** Sözleşmeyle eklenen bütün iş yerlerinde geçerli olacak biçimde tasarlanan ya da kartlı sistem kuruluşlarıyla uyumlu çıkarılan araç istisnaya girmez (m.5/7 ikinci cümle). Kural da bunu dal ayırmadan söylüyor.
4. **"Anlaşmayla" Kanunun koşuludur.** m.18/5 hizmet ağını "yapılan bir anlaşma sonucunda" diye sınırlar. Koşul `yukumluluk`ta vardı, özette eksikti.
5. **Çıkan söz boşluk bırakmadı.** Birkaç bağımsız iş yerinde geçen bakiye için eski metin olasılık bildiriyordu. Aynı durumu şimdi mağaza ölçütü ile sözleşmeyle eklenen iş yeri ölçütü karşılıyor, ikisi de Yönetmeliğin kesin sözüyle.

Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.3, 21; Yönetmelik m.5, 18. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 12, 18. 2026-12-22'de kapıdan alınan metin: Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik (`tr://yonetmelik/39080`, işlenmiş son değişiklik 28/3/2025-32855) m.4, 5. Kopyada eksik üç değişiklik (31/12/2025, 19/3/2026, 4/9/2026) m.5'e dokunmuyor; bu bilgi ikincil kaynaktandır. Kuralın 6 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
