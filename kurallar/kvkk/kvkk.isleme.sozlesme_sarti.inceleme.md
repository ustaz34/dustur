# İnceleme: kvkk.isleme.sozlesme_sarti

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 59e6faeef3e0f7963255151a18e5cb5e81b0e56796761e5a0c9ce02c19df2b56

## Kapsam ve tetik

Tetik `kisisel_veri: true`. m.5/2-c yalnız özel nitelikli olmayan veriler için dayanaktır; özel nitelikli veride kullanılamaz (m.6/3 listesinde sözleşme şartı yok). Bu sınırlama `kvkk.isleme.isleme_sartlari` düzeltmesinde taşınır; bu kuralda tekrarı tavsiye (zorunlu değil). Rol: şart sözleşmenin taraflarına ait veriler içindir; veri işleyen rolü tek başına bu şartı kullanmaz (veri sorumlusunun yetkisi altında işler); fazladan dönmesi güvenli yöndedir. m.28 istisnaları giriş kurallarında. Ticari elektronik ileti, mesafeli satış vb. sözleşmeler 8b alanındadır.

## Özet ve parametreler

Seed m.5/2-c: "Bir sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olması kaydıyla, sözleşmenin taraflarına ait kişisel verilerin işlenmesinin gerekli olması." `yukumluluk` bu iki ölçütü ("doğrudan doğruya ilgili" ve "gerekli") ve "sözleşmenin tarafları" sınırını koruyor. İkinci cümle ("Sözleşmeyle doğrudan ilgili olmayan veya sözleşmenin taraflarına ait olmayan veriler bu şarta dayandırılamaz") metnin olumsuz okumasıdır; yorum olarak doğru ve kanun lafzından çıkar (ek yükümlülük koymuyor). Parametre yok; doğru. "Bir sözleşmenin kurulması" ifadesi sözleşme öncesi aşamayı da kapsar; özet bunu "kurulması veya ifası" diyerek korumuş.

## Normlar hiyerarşisi

Kanun m.5/2-c tek kaynak; yönetmelik/tebliğ yok. Yurt dışı aktarımda benzer şart ayrıca m.9/6-b, -c (arızi); bu kural iç işlemeye aittir. Sözleşme şartına dayanılsa bile m.4 ilkeleri (ölçülülük, amaçla bağlantı) ve aydınlatma ayrıca aranır.

## İçtihat ve Kurul kararları

tr_uri listesi boş. Arama özetlerinde Kurul'un m.5/2-c'yi araç kiralama ve iş sözleşmesi bağlamında kabul ettiği ve "doğrudan doğruya ilgili" ile "gerekli" ölçütlerinin sınırlayıcı olduğu yönünde ikincil aktarımlar görüldü; karar numaraları doğrulanamadığından listeye alınmadı. Kuralla çelişen karar görülmedi. Bedesten/kapı: bakılmadı.

## Doktrin

- Evren, A. G. (2023), Kişisel Verileri Koruma Dergisi 5(2), 39–64: https://dergipark.org.tr/tr/pub/kvkd/article/1406457 — GDPR m.6/1-b ile karşılaştırmalı işleme dayanakları.
- Doktrinde "doğrudan doğruya ilgili" ölçütünün dar yorumlandığı yönünde genel kabul var; bu incelemede tek tek makaleye ulaşılamadı.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.5, m.6; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://dergipark.org.tr/tr/pub/kvkd/article/1406457
- Arama sonucu özeti (açılmadı): https://halilbakirci.av.tr/kvkk-kisisel-veri-isleme-sartlari-6698-madde-5/ , https://www.kvkkarar.com/2023-646/

## Önceki karar (eski tetik, surum 3): onay

Gerekçe: Alıntı birebir, özet doğru, "doğrudan doğruya ilgili" ve "gerekli" ölçütleri ile "taraflarına ait" sınırı korunmuş; parametre yok; çelişen karar bulunmadı. Öneri (şart değil): yukumluluğa "Özel nitelikli kişisel veriler bu şarta dayandırılamaz." cümlesi.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 3 → 4; task-9-kararlar.md (seçmeli işleme şartı), Ş13): `tum[kisisel_veri, degil{veri_isleme_rolu: isleyen}]` → aynı kapı + `{alan: isleme_sartlari, icinde: [sozlesme]}`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `task-9-kararlar.md` "seçmeli işleme şartı" ve `sema-istekleri.md` Ş13).
- Kapsam: yalnız `surum: 3 → 4` tetik geçişi (rol kapısı korunarak `+ {alan: isleme_sartlari, icinde: [sozlesme]}`); `yukumluluk` ve dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 6698 m.5/2-c ("bir sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olması kaydıyla, sözleşmenin taraflarına ait kişisel verilerin işlenmesinin gerekli olması") seçmeli bir şarttır; her kişisel veri işleyen projeye "sözleşme şartı" yükümlülüğü bindirmek (eski tetik) fazla geniş ve yanıltıcıydı. Yeni tetik beyana bağlı: doğru. Fazla dar riski: yanlış/eksik beyan kuralı düşürür ama üst kural `kvkk.isleme.isleme_sartlari` döner (bkz. 2).

2. **Bilinmiyor → koşullu doğru; netleştiren alanlar doğru.** `isleme_sartlari` yok/`bilinmiyor` → koşullu, netleştiren `isleme_sartlari` (rol ya da `kisisel_veri` de bilinmiyorsa onlar da). Motor deneyi: `{kisisel_veri: true, veri_isleme_rolu: sorumlu, isleme_sartlari: bilinmiyor}` → üç şart kuralı da koşullu [isleme_sartlari]; boş profilde [isleme_sartlari | kisisel_veri | veri_isleme_rolu]. `isleme_sartlari: []` (hiçbir şarta dayanılmıyor) → üçü de dönmez; bu sessiz düşme değildir: `kvkk.isleme.isleme_sartlari` (şartların tümünü ve özel nitelikli sınırını sayan üst kural; aynı rol kapısı) sorumlu rolündeki her projede yükümlülük olarak dönmeye devam eder (deney: dönüyor). Rol kapısı `degil{veri_isleme_rolu: isleyen}` değişmedi ve doğru (şartlara veri sorumlusu dayanır; `her_ikisi` döner).

3. **Metin yeni tetikle uyumlu**: "doğrudan doğruya ilgili", "gerekli" ve "sözleşmenin tarafları" sınırları korunuyor; ikinci cümle (sözleşmeyle ilgisiz ya da taraf olmayan veriler bu şarta dayandırılamaz) lafzın olumsuz okumasıdır ve "bu şarta dayanıyorsanız" işleviyle örtüşüyor. **Bloklamayan, üçüncü kez tekrarlanan öneri:** "Özel nitelikli kişisel veriler bu şarta dayandırılamaz (6 ncı madde; sözleşme şartı m.6/3 listesinde yoktur)." cümlesi eklensin; yeni tetikte kural "bu şarta dayanıyorum" beyanıyla döndüğü için, özel nitelikli veri işleyen ve sözleşme şartını bildiren projede "mümkündür" cümlesi yanıltabilir (deney: `{isleme_sartlari: [sozlesme], ozel_nitelikli_veri: true}` → bu kural yükümlülük olarak dönüyor; sınır üst kuralda ve `kvkk.ozel_nitelikli.*`ta yazılı). Eklenirse özet değişir.
4. Yurt dışı aktarımda sözleşme temelli yol m.9/6-b/-c (arızi) ayrı kuraldadır (`arizi_aktarim`); bu kural iç işlemeye aittir (önceki not geçerli). Çelişki taraması `kismi`.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: Tetik m.5/2-c'nin seçmeli niteliğine uygun; bilinmiyor/`[]`/`isleyen` davranışları doğru; üst kural sessiz düşmeyi önlüyor; metin uyumlu; alıntılar DEĞİŞMEDİ. Bloklamayan öneri: özel nitelikli veri cümlesi.

## Düzeltme (son inceleme, R2 M-12; surum 5)

`yukumluluk` metnine tek cümle eklendi: "Özel nitelikli kişisel veriler de bu şarta dayandırılamaz (6 ncı madde)." Gerekçe: kural `ozel_nitelikli_veri: true` + `isleme_sartlari: [sozlesme]` profilinde şartı geçerli dayanak gibi sunuyordu; sınır yalnız `kvkk.isleme.isleme_sartlari` kuralında yazılıydı (bu incelemenin "Kapsam ve tetik" bölümündeki tespit metne taşındı). Yeni bir hukuki iddia getirilmedi (m.6/3 listesi `kvkk.isleme.isleme_sartlari` dayanağında doğrulanmış); dayanaklar ve tetik aynı, durum düşürülmedi. Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi. Bu bölüm bir karar değildir; yukarıdaki onay kararı geçerliliğini korur.

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 5 metninin tamamı; özellikle eklenen "Özel nitelikli kişisel veriler de bu şarta dayandırılamaz (6 ncı madde)." cümlesi.
- İncelenen özet: `581a257c6d0df5d5e591982e2ad3ea8690134e33d646b4c5e2eaaa8d4eb4351c` (`kurallar.mjs --ozet` çıktısı ve bu notun başındaki satırla eşit).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6698 m.5/2-c'nin üç ölçütü korunmuştur: sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olma, sözleşmenin taraflarına ait veri, gereklilik. İkinci cümle aynı bendin olumsuz okumasıdır, yeni bir yükümlülük getirmez.
2. **Özel nitelikli veri cümlesi mutlak hâliyle doğrudur.** m.6/3 (2/3/2024 tarihli ve 7499 sayılı Kanunla değişik) işlemeyi yasaklar ve yalnız (a)–(g) bentlerindeki hâllerde izin verir. Bu sekiz bent arasında sözleşmenin kurulması veya ifası yoktur. (d) hakkın tesisi ve (f) istihdam ve sosyal güvenlik alanındaki *hukuki yükümlülükler* ayrı şartlardır; sözleşme şartını geri getirmez. Kanunda bu cümleye istisna bulunmadı: m.28/1'deki hâllerde Kanun hiç uygulanmaz, m.28/2 yalnız m.10, m.11 ve m.16'ya ilişkindir. m.9/6-b (sözleşmenin ifası) yalnız arızi yurt dışı aktarıma ilişkin ayrı bir hâldir ve m.5/2-c'yi özel nitelikli veriye açmaz; arızi aktarımda m.6 şartının ayrıca aranıp aranmadığı bu incelemede araştırılmadı.
3. **Mimari karar riski.** Cümle güvenli yöndedir: `ozel_nitelikli_veri: true` ve `isleme_sartlari: [sozlesme]` bildiren proje sözleşmeyi sağlık ya da biyometrik veri için dayanak saymaz. İzin verilen yollar `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` ve `kvkk.isleme.isleme_sartlari` kurallarındadır.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- Yeni cümlenin dayanağı kayıtta yok (iki dayanak da m.5/2). `tr://kanun/6698/m6/f3` dayanak olarak eklensin; m.6 değişirse bu kural da `metin_parmak_izi_farkli` versin.
- İlk cümle "Bu şarta dayanılarak açık rıza aranmaksızın işleme, …" diye başlasın: bugünkü hâli başlıktan koparılırsa açık rızasız işlemenin tek yolu sözleşmeymiş gibi okunabilir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, m.5, m.6, m.9, m.28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Kaynak sitelere, kapıya ve ikincil sitelere gidilmedi; 2026-12-15 sonrası değişiklik ve Kurul uygulaması bu incelemede taranmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 6 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 6 metninin tamamı, üç dayanağı, tetiği ve `ilgili` alanı; özellikle "Bu şarta dayanılarak …" diye başlayan ilk cümle ve yeni 6698 m.6/3 dayanağı.
- İncelenen özet: `da370249b898e35dac3ab31d6cb11e723320020b84daf0d2576c5adad450fb76` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** İlk cümle 6698 m.5/2-c'nin ölçütlerini korur: sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olma, sözleşmenin taraflarına ait veri, işlemenin gerekli olması. İkinci cümle aynı bendin olumsuz okumasıdır, yeni bir yükümlülük getirmez. Üç alıntı da tohumdaki madde metninde birebir vardır.
2. **Yeni dayanak (m.6/3).** Alıntı, özel nitelikli verinin işlenmesinin yasak olduğunu ve sayılan hâllerin bulunduğunu gösterir. Sözleşmenin bu hâller arasında olmadığı fıkranın tamamından çıkar: (a), (b), (c), (ç), (d), (e), (f) ve (g) bentlerinin hiçbirinde sözleşmenin kurulması veya ifası yoktur. m.8/2 de yurt içi aktarımda m.5/2 ve m.6/3 şartlarını iki ayrı bentte sayar. Alıntı liste girişinde noktalı virgülle biter; devamı olduğu görülür ve yasağı istisnasız göstermez, bu yüzden yanıltıcı değildir. m.6 değişirse parmak izi artık bu kuralı da işaretler.
3. **Mimari karar riski.** "Bu şarta dayanılarak" başlangıcı, açık rızasız işlemenin tek yolu sözleşmeymiş okumasını kapatır. Cümle başlıktan koparılsa da hangi şarttan söz edildiği devamından anlaşılır. Güvensiz yönde bir okuma bulunmadı.
4. **Tetik.** Kural, `isleme_sartlari` içinde `sozlesme` bildiren ve yalnız veri işleyen olmayan projeye döner; alan bilinmiyorsa koşullu döner. Değişen metin bununla uyumludur.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- Başlığa "(özel nitelikli veri hariç)" eklensin: yanıt kırpıldığında kural özet döner, özette başlık görünür ama sınır cümlesi görünmez.
- Son cümle gerekçesini de söylesin: "… bu şarta dayandırılamaz (6 ncı madde): üçüncü fıkrada sayılan hâller arasında bu şart yoktur."

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.4, m.5, m.6, m.8, m.9, m.28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Kurul kararları ve içtihat bu incelemede taranmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 7 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 7 metninin tamamı, üç dayanağı ve tetiği; özellikle başlığa eklenen "(özel nitelikli veri hariç)" ve son cümlenin gerekçesi.
- İncelenen özet: `59e6faeef3e0f7963255151a18e5cb5e81b0e56796761e5a0c9ce02c19df2b56` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** İlk cümle 6698 m.5/2-c'nin ölçütlerini korur: sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olma, sözleşmenin taraflarına ait veri, işlemenin gerekli olması. İkinci cümle aynı bendin olumsuz okumasıdır. Üç alıntı da tohumda birebir vardır.
2. **Değişen yerler.** m.6/3 özel nitelikli verinin işlenmesini yasaklar ve sekiz hâl sayar: (a), (b), (c), (ç), (d), (e), (f), (g). Hiçbirinde sözleşmenin kurulması veya ifası yoktur; başlıktaki sınır ve son cümlenin gerekçesi doğrudur.
3. **Mimari karar riski.** Kırpılan yanıtta yalnız başlık kalır; sınır artık orada da görünür. "Bu şarta dayanılarak" başlangıcı, açık rızasız işlemenin tek yolu sözleşmeymiş okumasını önler. Güvensiz yönde bir okuma bulunmadı.
4. **Tetik.** Kural, `isleme_sartlari` içinde `sozlesme` bildiren ve yalnız veri işleyen olmayan projeye kesin döner; alan bilinmiyorsa koşullu döner. Metin bununla uyumludur.

Bloklamayan öneri yoktur.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3–9, 28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Kurul kararları ve içtihat taranmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
