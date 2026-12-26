# İnceleme: kvkk.isleme.mesru_menfaat_sarti

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: b327ba02d4bd610c9194644b970e4ab2bf3f93bb365ded65116ca1e3158d4bf4

## Kapsam ve tetik

Tetik `kisisel_veri: true`. Şart m.5/2-f'dedir ve yalnız **özel nitelikli olmayan** veriler için kullanılabilir (m.6/3 listesinde meşru menfaat yoktur). Kural bunu söylemiyor; ancak bu sınırlama giriş kuralı `kvkk.isleme.isleme_sartlari`nda yazılacağı (o notun düzeltmesi) için burada ayrıca zorunlu görmüyorum; yine de `ozel_nitelikli_veri: true` projede kuralı okuyan ajanın yanılmaması için yukumluluğa "özel nitelikli veriler bu şarta dayandırılamaz" cümlesi eklenmesi tavsiye edilir (öneri, zorunlu değil).

Rol: şart "veri sorumlusunun meşru menfaatleri"dir; veri işleyen kendi adına bu şarta dayanamaz. Yalnız `isleyen` rolündeki proje için kural fazladan döner (güvenli yön); tasarım notu özet dosyasında.

m.28 istisnaları giriş kurallarında taşındığından burada tekrar gerekmez. Başka kanuni istisna yok.

## Özet ve parametreler

`yukumluluk`: "Açık rıza aranmaksızın işleme, veri sorumlusunun meşru menfaatleri için veri işlenmesinin zorunlu olması ve ilgili kişinin temel hak ve özgürlüklerine zarar verilmemesi kaydıyla mümkündür." Seed m.5/2-f: "İlgili kişinin temel hak ve özgürlüklerine zarar vermemek kaydıyla, veri sorumlusunun meşru menfaatleri için veri işlenmesinin zorunlu olması." Aynı: üç unsur (meşru menfaat, zorunluluk, hak ve özgürlüklere zarar vermeme) korunmuş. Parametre yok; doğru. `tr://kanun/6698/m5/f2/b-f` adresi bent düzeyi; `kural-dogrula` DEĞİŞMEDİ.

## Normlar hiyerarşisi

Kanun m.5/2-f tek kaynak; yönetmelik/tebliğ yok. Kurul ilke/karar ve rehberleri (meşru menfaat) denge testini somutlaştırır; kanunun "zorunlu" ve "zarar vermemek" unsurlarını aşmaz, daraltmaz. Ticari elektronik ileti için 6563 ayrı rejimdir (8b): meşru menfaat ticari ileti iznini ikame etmez.

## İçtihat ve Kurul kararları

- tr://kurul/kvkk/2019-78 (25/3/2019; yayın 16/4/2019; akaryakıt dağıtıcısının araç tanıma projesi): Kurul m.5/2-f'ye dayanmayı kabul etti; ölçütler: (i) menfaatin mevcut, somut ve açık olması, (ii) işlemenin zorunluluğu (aynı amaca kişisel veri işlemeden de ulaşılabiliyorsa şart sağlanmaz), (iii) ilgili kişinin hak ve özgürlükleriyle denge (hak ve özgürlükler ağır basıyorsa dayanılamaz); yalnız ekonomik fayda yetmez; aydınlatma ve m.4 ilkeleri korunur. Kaynak: Legal500 ve Hukuki Haber özetleri (karar metni açılmadı). Kural bu ölçütleri yazmıyor ama kanun metnine aykırı da değil; kuralın "zorunlu" ve "zarar vermemek" unsurlarının uygulama içeriğidir.
- Kurul 2026/2035 ilke kararı (kurumsal e-posta denetimi; 16/9/2026; RG 8/10/2026-33394): ikincil özetlere göre denetim için denge testi aranıyor; doğrulanmadı.
- Bedesten/kapı: bakılmadı.

## Doktrin

- Yıldız, K., "Veri Sorumlusunun Meşru Menfaati (5/2-f)", Medeni Hukuk Dergisi, 2024, 1(2), 214–237. https://dergipark.org.tr/tr/pub/mhd/article/1453286 — içeriğin direktif/yargı/kurul kararlarıyla belirlendiği, üç aşamalı denge testi.
- Dülger, M. V., "Kişisel Verileri Koruma Kurulunun 16 Nisan 2019 Tarihinde Yayınlamış Olduğu Kararı Bağlamında 'Veri Sorumlusunun Meşru Menfaati' Kavramı", Hukuki Haber (makale): https://www.hukukihaber.net/kisisel-verileri-koruma-kurulunun-16-nisan-2019-tarihinde-yayinlamis-oldugu-karari-baglaminda-veri-sorumlusunun-mesru-menfaati-kavrami-makale,6765.html — zorunluluk unsurunun tam karşılanmadığı eleştirisi; sonucu makul bulur.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.5; `kural-dogrula` DEĞİŞMEDİ (2026-12-21).
- https://www.legal500.com/intelligence/turkey/privacy/ki%C5%9Fisel-verileri-koruma-kurulu'nun-me%C5%9Fru-menfaat-karar%C4%B1
- https://www.hukukihaber.net/kisisel-verileri-koruma-kurulunun-16-nisan-2019-tarihinde-yayinlamis-oldugu-karari-baglaminda-veri-sorumlusunun-mesru-menfaati-kavrami-makale,6765.html
- https://dergipark.org.tr/tr/pub/mhd/article/1453286
- Arama sonucu özeti (açılmadı): https://hanifibayri.av.tr/post/kvkk-kapsaminda-veri-isleme-sartlari-ve-mesru-menfaat-testi/ , https://kvkkrehberi.com/blog/kurumsal-e-posta-denetimi-ilke-karari/

## Önceki karar (eski tetik, surum 3): onay

Gerekçe: Alıntı ve özet m.5/2-f ile uyumlu, üç unsur korunmuş; parametre yok; tetik makul (fazla kapsama güvenli yöndedir); çelişen karar bulunmadı. Öneriler (karar için şart değil; uygulanırsa Kural-ozeti değişir ve inceleme tazelenmelidir): (1) yukumluluğa "Özel nitelikli kişisel veriler bu şarta dayandırılamaz (6 ncı madde)." eklenmesi, (2) `celiski_notu`: `{ not: "Kurul 2019/78: meşru menfaat için somut/açık menfaat, zorunluluk ve hak-özgürlüklerle denge aranır; kanun unsurlarıyla uyumludur, çelişki yok. İkincil kaynak; kapı/Bedesten taraması yapılmadı.", tr_uri: [tr://kurul/kvkk/2019-78] }`.

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 3 → 4; task-9-kararlar.md (seçmeli işleme şartı), Ş13): `tum[kisisel_veri, degil{veri_isleme_rolu: isleyen}]` → aynı kapı + `{alan: isleme_sartlari, icinde: [mesru_menfaat]}`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `task-9-kararlar.md` "seçmeli işleme şartı" ve `sema-istekleri.md` Ş13).
- Kapsam: yalnız `surum: 3 → 4` tetik geçişi (rol kapısı korunarak `+ {alan: isleme_sartlari, icinde: [mesru_menfaat]}`); `yukumluluk` ve dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 6698 m.5/2-f açık rızaya alternatif, **seçmeli** işleme şartlarından biridir; yalnız ona dayanan veri sorumlusu için anlam taşır. Eski tetik "meşru menfaat" kuralını her sorumluya yükümlülük olarak döndürüyordu: fazla genişti ve yanlış sinyal veriyordu (proje başka bir şarta dayanıyor olabilir). Yeni tetik beyana bağlı: doğru. Fazla dar riski: proje m.5/2-f'ye dayanıp bunu `isleme_sartlari`na yazmazsa kural dönmez; alan açıklaması "dayandığınız TÜM şartları yazın" diyor ve üst kural `kvkk.isleme.isleme_sartlari` her sorumluya döndüğü için yanlış beyan hiçbir şartı görünmez kılmaz (kabul edilebilir).

2. **Bilinmiyor → koşullu doğru; netleştiren alanlar doğru.** `isleme_sartlari` yok/`bilinmiyor` → koşullu, netleştiren `isleme_sartlari` (rol ya da `kisisel_veri` de bilinmiyorsa onlar da). Motor deneyi: `{kisisel_veri: true, veri_isleme_rolu: sorumlu, isleme_sartlari: bilinmiyor}` → üç şart kuralı da koşullu [isleme_sartlari]; boş profilde [isleme_sartlari | kisisel_veri | veri_isleme_rolu]. `isleme_sartlari: []` (hiçbir şarta dayanılmıyor) → üçü de dönmez; bu sessiz düşme değildir: `kvkk.isleme.isleme_sartlari` (şartların tümünü ve özel nitelikli sınırını sayan üst kural; aynı rol kapısı) sorumlu rolündeki her projede yükümlülük olarak dönmeye devam eder (deney: dönüyor). Rol kapısı `degil{veri_isleme_rolu: isleyen}` değişmedi ve doğru (şartlara veri sorumlusu dayanır; `her_ikisi` döner).

3. **Metin yeni tetikle uyumlu**: "Açık rıza aranmaksızın işleme … zorunlu olması ve … zarar verilmemesi kaydıyla mümkündür" m.5/2-f'nin üç unsurunu (meşru menfaat, zorunluluk, hak ve özgürlüklere zarar vermeme) taşıyor ve "bu şarta dayanıyorsanız" okunuşuyla çelişmiyor. **Bloklamayan, üçüncü kez tekrarlanan öneri:** "Özel nitelikli kişisel veriler bu şarta dayandırılamaz (6 ncı madde; meşru menfaat m.6/3 listesinde yoktur)." cümlesi eklensin. Yeni tetikte önemi arttı: kural artık "bu şarta dayanıyorum" beyanıyla dönüyor; özel nitelikli veri işleyip yanlışlıkla bu şarta dayandığını bildiren proje "mümkündür" cümlesini okuyabilir. (Motor deneyi `{isleme_sartlari: [sozlesme], ozel_nitelikli_veri: true}`: ilgili şart kuralı yükümlülük olarak dönüyor; özel nitelikli sınırı üst kuralda ve `kvkk.ozel_nitelikli.*` kurallarında yazılı, bu kuralda değil.) Cümle eklenirse özet değişir ve not tazelenmelidir.
4. Çelişki taraması `kismi` (Kurul 2019/78 notu önceki incelemede); bu turda yeni içtihat aranmadı.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: Seçmeli işleme şartının beyana bağlanması m.5/2-f'nin doğasına uygun; bilinmiyor/`[]`/`isleyen` davranışları doğru; üst kural sessiz düşmeyi önlüyor; alıntılar DEĞİŞMEDİ. Bloklamayan öneri: özel nitelikli veri cümlesi.

## Düzeltme (son inceleme, R2 M-12; surum 5)

`yukumluluk` metnine, bu incelemenin öneri (1)'inde istenen cümle eklendi: "Özel nitelikli kişisel veriler bu şarta dayandırılamaz (6 ncı madde)." Gerekçe: kural `ozel_nitelikli_veri: true` + `isleme_sartlari: [mesru_menfaat]` profilinde meşru menfaati geçerli dayanak gibi sunuyordu. Öneri (2) (`celiski_notu`) UYGULANMADI (ikincil kaynaklı not; kapı/Bedesten taraması yok). Dayanaklar ve tetik aynı, durum düşürülmedi. Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi. Bu bölüm bir karar değildir; yukarıdaki onay kararı geçerliliğini korur.

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 5 metninin tamamı; özellikle eklenen "Özel nitelikli kişisel veriler bu şarta dayandırılamaz (6 ncı madde)." cümlesi.
- İncelenen özet: `31a95ea68f01abe68f66593a72b03ae31511bfff096930db6f0e754c78f96464` (`kurallar.mjs --ozet` çıktısı ve bu notun başındaki satırla eşit).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6698 m.5/2-f'nin üç unsuru korunmuştur: veri sorumlusunun meşru menfaati, işlemenin zorunluluğu, ilgili kişinin temel hak ve özgürlüklerine zarar vermeme.
2. **Özel nitelikli veri cümlesi mutlak hâliyle doğrudur.** m.6/3 (2/3/2024 tarihli ve 7499 sayılı Kanunla değişik) işlemeyi yasaklar ve yalnız (a)–(g) bentlerindeki hâllerde izin verir. Bu sekiz bent arasında veri sorumlusunun meşru menfaati yoktur. (g) bendi siyasi, felsefi, dini veya sendikal amaçlarla kurulan ve kâr amacı gütmeyen kuruluşların mevcut veya eski üye ve mensuplarına ya da düzenli temasta oldukları kişilere yönelik sınırlı bir hâldir; genel bir meşru menfaat şartı değildir. Kanunda bu cümleye istisna bulunmadı: m.28/1'deki hâllerde Kanun hiç uygulanmaz, m.28/2 yalnız m.10, m.11 ve m.16'ya ilişkindir, m.9/6-f'deki "meşru menfaat" ibaresi yalnız sicilden arızi yurt dışı aktarıma özgüdür.
3. **Mimari karar riski.** Cümle güvenli yöndedir: `ozel_nitelikli_veri: true` ve `isleme_sartlari: [mesru_menfaat]` bildiren proje, örneğin biyometrik girişi ya da sağlık verisi analitiğini meşru menfaate dayandırmaz. İzin verilen yollar `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` ve `kvkk.isleme.isleme_sartlari` kurallarındadır.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- Yeni cümlenin dayanağı kayıtta yok (iki dayanak da m.5/2). `tr://kanun/6698/m6/f3` dayanak olarak eklensin; m.6 değişirse bu kural da `metin_parmak_izi_farkli` versin.
- İlk cümle "Bu şarta dayanılarak açık rıza aranmaksızın işleme, …" diye başlasın.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3, m.5, m.6, m.9, m.28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Kaynak sitelere, kapıya ve ikincil sitelere gidilmedi; önceki notta anılan Kurul 2019/78 kararı bu incelemede yeniden okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 6 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 6 metninin tamamı, üç dayanağı, tetiği ve `ilgili` alanı; özellikle "Bu şarta dayanılarak …" diye başlayan ilk cümle ve yeni 6698 m.6/3 dayanağı.
- İncelenen özet: `d7852cb0dd98016bd2daa102e63519abad76f2404101d0ca4ddb5e566d3db41c` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** İlk cümle 6698 m.5/2-f'nin unsurlarını korur: veri sorumlusunun meşru menfaati, işlemenin zorunlu olması, ilgili kişinin temel hak ve özgürlüklerine zarar verilmemesi. Metin, bentte olmayan üçüncü kişi menfaatini eklemez. Üç alıntı da tohumdaki madde metninde birebir vardır.
2. **Yeni dayanak (m.6/3).** Alıntı, özel nitelikli verinin işlenmesinin yasak olduğunu ve sayılan hâllerin bulunduğunu gösterir. Meşru menfaatin bu hâller arasında olmadığı fıkranın tamamından çıkar: (a), (b), (c), (ç), (d), (e), (f) ve (g) bentlerinin hiçbirinde veri sorumlusunun meşru menfaati yoktur. (g) bendi yalnız siyasi, felsefi, dini veya sendikal amaçlarla kurulan, kâr amacı gütmeyen kuruluşlara özgüdür; genel bir meşru menfaat şartı değildir. Alıntı liste girişinde noktalı virgülle biter; devamı olduğu görülür ve yasağı istisnasız göstermez, bu yüzden yanıltıcı değildir. m.6 değişirse parmak izi artık bu kuralı da işaretler.
3. **Mimari karar riski.** "Bu şarta dayanılarak" başlangıcı, açık rızasız işlemenin tek yolu meşru menfaatmiş okumasını kapatır. Zorunluluk ve hak ve özgürlüklere zarar vermeme koşulları aynı cümlededir; koparılarak okunsa da şart koşulsuz bir izin gibi görünmez. Güvensiz yönde bir okuma bulunmadı.
4. **Tetik.** Kural, `isleme_sartlari` içinde `mesru_menfaat` bildiren ve yalnız veri işleyen olmayan projeye döner; alan bilinmiyorsa koşullu döner. Değişen metin bununla uyumludur.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- Başlığa "(özel nitelikli veri hariç)" eklensin: yanıt kırpıldığında kural özet döner, özette başlık görünür ama sınır cümlesi görünmez.
- Son cümle gerekçesini de söylesin: "… bu şarta dayandırılamaz (6 ncı madde): üçüncü fıkrada sayılan hâller arasında bu şart yoktur."

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.4, m.5, m.6, m.8, m.9, m.28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Kurul kararları (önceki notta anılan 2019/78 dâhil) ve içtihat bu incelemede okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 7 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 7 metninin tamamı, üç dayanağı ve tetiği; özellikle başlığa eklenen "(özel nitelikli veri hariç)" ve son cümlenin gerekçesi.
- İncelenen özet: `b327ba02d4bd610c9194644b970e4ab2bf3f93bb365ded65116ca1e3158d4bf4` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** İlk cümle 6698 m.5/2-f'nin unsurlarını korur: veri sorumlusunun meşru menfaati, işlemenin zorunlu olması, ilgili kişinin temel hak ve özgürlüklerine zarar verilmemesi. Bentte olmayan üçüncü kişi menfaatini eklemez. Üç alıntı da tohumda birebir vardır.
2. **Değişen yerler.** m.6/3 özel nitelikli verinin işlenmesini yasaklar ve sekiz hâl sayar: (a), (b), (c), (ç), (d), (e), (f), (g). Hiçbirinde veri sorumlusunun meşru menfaati yoktur; (g) bendi yalnız siyasi, felsefi, dini veya sendikal amaçlı, kâr amacı gütmeyen kuruluşlara özgüdür. Başlıktaki sınır ve son cümlenin gerekçesi doğrudur.
3. **Mimari karar riski.** Kırpılan yanıtta yalnız başlık kalır; sınır artık orada da görünür. Zorunluluk ve zarar vermeme koşulları şartla aynı cümlededir; şart koşulsuz bir izin gibi okunmaz. Güvensiz yönde bir okuma bulunmadı.
4. **Tetik.** Kural, `isleme_sartlari` içinde `mesru_menfaat` bildiren ve yalnız veri işleyen olmayan projeye kesin döner; alan bilinmiyorsa koşullu döner. Metin bununla uyumludur.

Bloklamayan öneri yoktur.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.3–9, 28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler, Kurul kararları ve içtihat taranmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
