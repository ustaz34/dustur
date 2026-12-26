# İnceleme: odeme.kayit.yurt_ici_saklama

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazar raporları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 98ce8560380b2ecfc58f3d0591b972adf702602962800f40b221c7f76e7a0aad

## Kapsam ve tetik

Tetik: `tum[herhangi[odeme_hizmeti_sunma: true, elektronik_para_ihraci: true], degil{sektor: bankacilik}]`; `veri_yeri_etkisi: yurt_ici_zorunlu`; parametre `kayit_saklama_suresi_en_az: 10 yıl`.

**Yükümlülüğün dayanağı Kanundur, yönetmelik değil (koordinatör sorusu).** 6493 m.23/1 birinci cümlesi (6637 s. Kanun m.13 ile 27/3/2015'te değiştirilmiş hâli): "Sistem işleticisi, ödeme kuruluşu ve elektronik para kuruluşu bu Kanunda yer alan hususlar ile ilgili belgeleri ve kayıtları en az on yıl süreyle güvenli ve istenildiği an erişime imkân sağlayacak şekilde yurt içinde saklar." Yani (i) on yıl, (ii) güvenli ve istenildiği an erişilebilir, (iii) **yurt içinde** saklama kanunun kendisinden gelir; yönetmeliğe bırakılan yalnız aynı fıkranın üçüncü cümlesidir ("Ödeme kuruluşu ve elektronik para kuruluşunun faaliyetlerini yürütmede kullandıkları bilgi sistemlerine ilişkin usul ve esaslar Bankaca belirlenir"). İkinci cümle ("Sistem işleticisinin faaliyetlerini yürütmede kullandığı bilgi sistemleri ve bunların yedekleri de yurt içinde tutulur") yalnız **sistem işleticisinin** sistemlerini yurt içine bağlar; ödeme/e-para kuruluşunun bilgi sistemleri için kanun yurt içi emri koymaz. Kural dayanağı doğru kurmuş: `tr://kanun/6493/m23/f1` birinci cümle, birebir; yükümlülük metni yönetmelik/tebliğe iş bırakan kısmı "taslak kural" işaretçisiyle ayırıyor: **doğru ve önemli ayrım** (belge/kayıt = kanun; bilgi sistemi = TCMB usul-esas, taslakta bekliyor).

**Kapsam: "bu Kanunda yer alan hususlar ile ilgili belgeler ve kayıtlar".** Hüküm projenin tüm verisini ya da tüm sistemlerini yurt içine bağlamaz; 6493 kapsamındaki belge ve kayıtları (ödeme işlemi ve hesap kayıtları, müşteri/ödeme hizmeti kullanıcısı sözleşmeleri, izin ve denetim belgeleri, bildirimler, vb.) kapsar. Kuralın `veri_yeri_etkisi: yurt_ici_zorunlu` alanı ise çıktıda **projenin** `veri_yeri` yanıtını `yurt_ici_zorunlu` yapıyor (motor deneyi: `odeme_hizmeti_sunma: true` fintech profilinde `veri_nerede_durabilir` → yurt içi zorunlu, gerekçe `odeme.kayit.yurt_ici_saklama`). Muhafazakâr sonuç kabul edilebilir (kuruluşun tüm verisini yurt dışına koymaması isabetli bir varsayılandır) ama kural metni kapsamı dar yazmalı: bugün "6493 sayılı Kanunda yer alan hususlar ile ilgili belgeleri ve kayıtları ... yurt içinde saklar" yazıyor ve kanun lafzını izliyor; fakat bir bulut/analitik/pazarlama kaydının yurt dışına konması yasak değildir ve bu kural onu yasaklamıyor. Tek cümle ("Bu hüküm projenin tüm verisini değil, 6493 kapsamındaki belge ve kayıtları kapsar; bunların yurt dışında ek kopyasının bulunup bulunamayacağı kanun metninden çıkmaz") eklenmeli. Yurt dışı kopya sorusu: kanun "yurt içinde saklar" der; yurt dışında ek kopya tutmayı ne açıkça yasaklar ne izin verir; bu yoruma açık bir boşluktur ve kural bunu uydurmadan bırakmalı.

**Tetik.** Sistem işleticisi m.23/1'in muhatabı olmasına rağmen tetiğe girmiyor (profilde alan yok; Ş3 reddedildi; kural metni bunu ve "kural dönmemesi yükümlülük olmadığı anlamına gelmez" uyarısını yazıyor): dürüst. Ödeme kuruluşu ve e-para kuruluşu muhataptır; `herhangi[odeme_hizmeti_sunma, elektronik_para_ihraci]` bunları yakalar. **Banka dışlaması doğru ve metinle desteklenir:** m.23/1 muhatap listesinde banka yoktur (sistem işleticisi, ödeme kuruluşu, e-para kuruluşu), yani `degil{sektor: bankacilik}` yalnız bir yapı tercihi değil kanun lafzının sonucudur; bankanın kayıt saklama yükümlülükleri 5411 ve ilgili yönetmeliklerdedir.

**Başlık tutarsızlığı.** Başlık "Ödeme/elektronik para kuruluşu **ve sistem işleticisi**" diyor; sistem işleticisi tetikte yok. Yükümlülük metni açıklıyor, ama başlık tek başına okunduğunda sistem işleticisi projeyi yanıltabilir. Başlıktan "ve sistem işleticisi" çıkar ya da "(sistem işleticisi tetikte yoktur)" ekle.

**Yaptırım eksik (önemli).** m.31/1: "Bu Kanunun 23 üncü maddesinin birinci fıkrasında belirtilen yükümlülüğe uymayanlar bir yıldan üç yıla kadar hapis ve beş yüz günden bin beş yüz güne kadar adli para cezası ile cezalandırılır." Bu hüküm, belge-kayıt saklama **ve** (aynı fıkradaki) sistem işleticisinin bilgi sistemlerini yurt içinde tutma yükümlülüğünün ihlalini suç yapar. Kural, hosting kararlarını (veri yeri) etkileyen bir hüküm olduğu için yaptırım bilgisi karar kalitesi açısından önemlidir ve dayanaklarda ve metinde yoktur. Ayrıca m.27/1 genel idari para cezası (kırk binden dokuz yüz bin TL'ye kadar; "bu Bölümde ayrı bir cezai yaptırım öngörülmeyen hususlara aykırı davranan" ödeme hizmeti sağlayıcısı tüzel kişiler) m.31/1 ile örtüşen hâllerde uygulanmaz (ayrı cezai yaptırım var).

**"Banka" adlandırması.** Yükümlülük metninin parantezindeki "Bankanın belirleyeceği usul ve esaslar" TCMB'yi işaretlemiyor ("Banka (TCMB)" yazılmalı); kuralın başka yerlerindeki "Bankalar (5411 kapsamında ...)" ayrımıyla aynı okuyucu için karışıklık kaynağıdır.

## Özet ve parametreler

Alıntı tohuma karşı birebir (kapısız `kural-dogrula`: DEĞİŞMEDİ; taslağa döndürülmüş scratch kopyada DOĞRULANDI). Parametre `kayit_saklama_suresi_en_az: 10 yıl` "en az on yıl"ın aynısı; `olcum_baslangici: null` dürüst (kanun başlangıcı yazmıyor; belge/kayıt tarihi ya da işlem sonu yorumları vardır, kural seçmemiş). Diğer mevzuatın süreleri (TTK/VUK/MASAK) ile çelişki yok: "en az" taban süredir, daha uzun süre gerektiren hüküm ek bir süre getirir.

**KVKK ile ilişki.** m.23/1 on yıllık saklamayı kanunla öngörür (6698 m.5/2-a "kanunlarda açıkça öngörülmesi"; imha rejiminde de ilgili mevzuatın saklama süresi saklıdır); ödeme/e-para kuruluşu için KVKK imha kuralları (`kvkk.imha.sebeplerin_ortadan_kalkmasi`, `kvkk.imha.saklama_ve_imha_politikasi`, `kvkk.imha.periyodik_imha`) bu on yıllık süre ile birlikte okunmalı; çelişki yok ama `ilgili` bağlantısı ve metne tek cümle (imha, bu süre dolmadan yapılamaz) yararlıdır; bloklamayan.

`m.23/2` (ödeme usulsüzlüklerini önlemek için kişisel bilgilerin "kişisel verilerin korunmasına ilişkin gerekli tedbirleri alarak" kullanılması) kuralda yok; KVKK kuralları ile ayrıca kapsanıyor; bu kuralın konusu değil (kapsam notu).

## Normlar hiyerarşisi

Kanun düzeyinde bir hüküm (m.23/1, 6637/13 ile değişik; ceza: m.31/1). Veri yeri sonucu kanun lafzına dayandığı için `yurt_ici_zorunlu` etiketi doğru. İkinci katman (ödeme/e-para kuruluşunun bilgi sistemleri): TCMB usul ve esasları; ikincil kaynaklara göre "Ödeme ve Elektronik Para Kuruluşlarının Bilgi Sistemleri ile Ödeme Hizmeti Sağlayıcılarının Ödeme Hizmetleri Alanındaki Veri Paylaşım Servislerine İlişkin Tebliğ" (RG 1/12/2021-31676; 7/10/2023-32332 ile değişik, m.21/4 yurt dışı paylaşımda verinin yurt içinde saklanmasına devam şartı); taslak kural `odeme.bilgi_sistemleri.banka_usul_esaslari`; ayrı not.

## İçtihat ve Kurul kararları

Bu oturumda doğrulanmış karar yok; Bedesten/kapı kullanılmadı. m.31/1 ceza davaları için içtihat aranmadı. Çelişki taraması yapılmadı (`yapilmadi`); terfi için `kismi` gerekir (aşağıda).

## Doktrin

Okunmadı (6493 m.23 ve m.31 üzerine doktrin aranmadı).

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6493 m.23, m.27, m.31; `kural-dogrula` kapısız scratch DEĞİŞMEDİ / taslağa döndürülünce DOĞRULANDI (2026-12-21). Önerilen yeni alıntı (m.31/f1) scratch'te DOĞRULANDI.
- Motor deneyi: worktree `kurallar.json` + `uyumDegerlendir` (scratch esbuild paketi; worktree'ye yazılmadı): fintech profilinde `veri_yeri` çıktısı ve gerekçesi.
- İkincil, etiketli (devlet sitesi açılmadı): Tebliğ künyesi alomaliye/turmob arama sonuçlarından; Legal500/Erdem&Erdem özetleri bu kuralı etkilemiyor.

## Önceki karar (surum 2, fc1a841): duzelt

Dayanak ve yönetmelik/kanun ayrımı doğru; tetik ve banka dışlaması kanun lafzıyla örtüşüyor; alıntı birebir. Aşağıdaki **somut değişiklikler** yapılmalı (`surum: 3`):

1. `dayanaklar`a ekle: `tr://kanun/6493/m31/f1`, alıntı: `Bu Kanunun 23 üncü maddesinin birinci fıkrasında belirtilen yükümlülüğe uymayanlar bir yıldan üç yıla kadar hapis ve beş yüz günden bin beş yüz güne kadar adli para cezası ile cezalandırılır.` (tohumda birebir, scratch DOĞRULANDI); `yukumluluk`a: "Bu yükümlülüğe uymamak m.31/1'e göre bir yıldan üç yıla kadar hapis ve beş yüz günden bin beş yüz güne kadar adli para cezası gerektiren suçtur."
2. `yukumluluk`a kapsam cümlesi ekle: "Hüküm projenin tüm verisini ya da tüm sistemlerini değil, 6493 sayılı Kanunda yer alan hususlarla ilgili belge ve kayıtları (ör. ödeme işlemi ve hesap kayıtları, sözleşmeler, izin ve denetim belgeleri) kapsar; bunların yurt dışında ek kopyasının bulunup bulunamayacağı kanun metninden çıkmaz."
3. Başlıktan "ve sistem işleticisi" ifadesini çıkar (ya da "(sistem işleticisi tetikte yoktur)" ekle).
4. Parantezdeki "Bankanın" → "Bankanın (TCMB)".
5. `ilgili`'ye `kvkk.imha.sebeplerin_ortadan_kalkmasi` ve `kvkk.imha.saklama_ve_imha_politikasi` ekle (on yıllık süre imha kurallarının "kanunda öngörülen saklama süresi" istisnasıdır); metne "imha, bu süre dolmadan yapılamaz" cümlesi.
6. `celiski_taramasi: kismi`, `celiski_notu`: "KVKK imha kuralları ve diğer ödeme kuralları ile karşılaştırıldı, çelişki yok; Tebliğ ve yönetmelik metinleri kapıdan doğrulanmadı." (`Kural-ozeti` değişir; `--ozet` ile yenilenip bu nota yazılmalı.)

## Yeniden inceleme (e9fb6e9)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı düzelten: ayrı ajan (`e9fb6e9`; inceleyen bağımsızdır, yazar raporu okunmadı). Kapsam: `git show e9fb6e9` ile yalnız bu kuralı ve ilgili şema açıklamalarını değiştiren hunk'lar.
- Yöntem: kuralın `e9fb6e9` sürümü okundu; `kural-dogrula --siki` (kapısız; scratch kopyası) kaynak_dogrulandi kuralda DEĞİŞMEDİ, taslağa döndürülmüş scratch kopyada DOĞRULANDI (tüm alıntılar, istisna dahil); `e9fb6e9` kuralları scratch'te `kurallar.mjs` ile derlendi (hata yok) ve motor deneyleri bu çıktıyla çalıştırıldı (profiller: PSP kullanan mağaza, yalnız `odeme_alma`, fintech, banka, yalnız e-para, aracılık × B2C); worktree'ye, YAML'lara ve `kurallar.json`'a yazılmadı; devlet sitesi açılmadı.

Önceki turdaki (`fc1a841`) değişiklik isteklerinin durumu:

1. **m.31/1 yaptırımı:** m.31/f1 dayanak olarak eklendi (alıntı birebir; DOĞRULANDI) ve yükümlülüğe "m.31/1'e göre bir yıldan üç yıla kadar hapis ve beş yüz günden bin beş yüz güne kadar adli para cezası gerektiren suçtur" girdi. Uygulandı.
2. **Dayanak = kanun:** metin "Bu yükümlülük doğrudan KANUNDAN doğar; yönetmeliğe ya da Banka düzenlemesine bağlı değildir. Kanunda yalnız ödeme/elektronik para kuruluşlarının bilgi sistemlerine ilişkin usul ve esaslar Bankaya (TCMB) bırakılmıştır (m.23/1 üçüncü cümle); sistem işleticisinin bilgi sistemleri ve yedekleri ise Kanunda doğrudan yurt içinde tutulur (m.23/1 ikinci cümle)": üç cümlenin dağılımı tohum metniyle birebir doğru. Uygulandı.
3. **Kapsam cümlesi:** "Hüküm projenin tüm verisini ya da tüm sistemlerini değil, 6493 sayılı Kanunda yer alan hususlarla ilgili belge ve kayıtları ... kapsar; bunların yurt dışında ek kopyasının bulunup bulunamayacağı kanun metninden çıkmaz": önerdiğim cümle, aynı sözcüklerle. `veri_yeri_etkisi: yurt_ici_zorunlu` korundu ve artık kapsamı metinde yazılı. Uygulandı.
4. **Başlık:** "... (sistem işleticisi tetikte yoktur)" eklendi. "Bankanın" → "Bankaya (TCMB)" yapıldı; yükümlülüğün önceki cümlesinde geçen "Banka düzenlemesine" işaretsiz kaldı ama hemen sonraki cümlede TCMB açıkça yazılı: sorun değil. Uygulandı.
5. **`ilgili` + KVKK imha cümlesi:** `kvkk.imha.saklama_ve_imha_politikasi` ve `kvkk.imha.sebeplerin_ortadan_kalkmasi` `ilgili`ye eklendi; metne "imha bu süre dolmadan yapılamaz" girdi: hukuki sonuç doğru (on yıllık süre kanunla öngörülmüş saklama; süre dolmadan imha m.31/1 kapsamına girebilir). **Küçük atıf sorunu:** cümle KVKK imha kurallarının "kanunda öngörülen saklama süresi" istisnasına gönderme yapıyor; bu ifade o kuralların hiçbirinde yok (`kvkk.imha.sebeplerin_ortadan_kalkmasi` metni "işlenmesini gerektiren sebeplerin ortadan kalkması" ve "silmeye ... ilişkin diğer kanunlarda yer alan hükümler saklıdır" diyor). Tırnaklı ifade, alıntı gibi okunduğu için o kuralların gerçek ifadeleriyle (ya da tırnaksız bir paraphrase ile) değiştirilmeli. *İsteğe bağlı* (içerik doğru, atıf biçimi hatalı; kullanıcı hatalı yönlenmez).
6. **`celiski_taramasi`:** terfide; kabul ("Terfi adımı").

Motor deneyi (`e9fb6e9` derlemesi): fintech profilinde `veri_nerede_durabilir` → `yurt_ici_zorunlu` (gerekçe `odeme.kayit.yurt_ici_saklama`) ve `require_human_review`; yalnız e-para ihracında da döner; banka dönmez; PSP kullanan mağaza görmez. Yeni hukuki hata yok.

**Kalan öneriler.** *Gerekli (onay bunu bekler):* yok. *İsteğe bağlı:* yukarıda 5. maddedeki tırnaklı ifade düzeltmesi.

Terfi adımı (içerik kararı değil): yazar `celiski_taramasi` alanını terfide denetleyiciye bıraktı; `ajan_incelemeli` için `kismi` gerekir ve `celiski_notu: null` yeter (diğer terfi etmiş kurallarda böyle). Bu alan `Kural-ozeti`ne girer: terfi anında `kurallar.mjs --ozet` ile yenilenen özet bu notun `Kural-ozeti:` satırına yazılmalıdır; yalnız bu iki alan (ve `durum`) değişiyorsa bu onay geçerlidir, başka içerik değişirse yeniden inceleme gerekir.

## Karar: onay

Gerekçe: dayanağın kanun olduğu metinde açık, m.31/1 suçu hem dayanakta hem metinde, kapsam cümlesi eklenmiş ve `yurt_ici_zorunlu` etiketi kapsamıyla birlikte dürüst, başlık düzeltilmiş; alıntılar DOĞRULANDI; gerekli kalan öneri yok (tek isteğe bağlı: KVKK imha atfındaki tırnaklı ifade).

## Bağımsız yeniden inceleme (surum 4): düzeltme istendi

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 düzeltmesini yazan ajanlardan bağımsızdır.
- İncelenen özet: `aeb288e37e61cec6281c08e1693b1496d43ea45a5ee03ec46fe606b7d35f5e43`.
- Karar (bu bölüm): **düzelt**. Surum 4 hiç yayımlanmadı; aşağıdaki üç kusur surum 5'te giderildi.

1. «Kanunda yalnız ödeme/elektronik para kuruluşlarının bilgi sistemlerine ilişkin usul ve esaslar Bankaya (TCMB) bırakılmıştır» cümlesi m.23/1 için doğru, Kanunun tamamı için yanlıştı: 6493 aynı kuruluşlar için dış hizmet sağlayıcı kullanımını, iç sistemleri ve bilgi sistemleri yönetimini (m.14/6, m.18/6), kayıt ve belgelerin Bankaya verilmesini (m.21/4) ve bilgi sistemleri denetimini (m.21/6) de Bankaya bırakır.
2. Tırnak içindeki «kanunda öngörülen saklama süresi» ifadesi hiçbir kanun metninde geçmiyordu ama alıntı gibi okunuyordu; «bkz. ilgili kurallar» göndermesi de çözülemiyordu (`ilgili` alanı yanıta girmez).
3. Bankanın düzenlemesi okunmadan sistemlerin yurt dışında barındırılabileceği sonucu kapatılmamıştı.

Doğru bulunanlar: m.23/1'in üç cümlesinin muhataplara dağılımı, m.31/1 yaptırımı, iki dayanağın birebir alıntısı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 5 metninin tamamı, iki dayanağı, parametresi, tetiği ve kardeş kurallarla uyumu; özellikle surum 4 incelemesinin istediği üç düzeltme.
- İncelenen özet: `32446b4a94da4cf4dd0c58b6a241c00878964ae640bca33ddf15e553b332827d` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6493 m.23/1'in üç cümlesi doğru muhataplara dağıtılmıştır: belge ve kayıtların yurt içinde saklanması üç kuruluşa, sistemlerin ve yedeklerin yurt içinde tutulması yalnız sistem işleticisine, bilgi sistemlerine ilişkin usul ve esaslar Bankaya (TCMB). m.31/1'in cezası doğrudur. İki alıntı da tohumda birebir vardır.
2. **Surum 4'te istenen düzeltmeler.** Üçü de yapılmıştır: Kanunun Bankaya yalnız bir konuyu bıraktığını söyleyen cümle ve kaynaksız tırnaklı KVKK göndermesi kalkmış, sistemlerin yurt dışında barındırılabileceği sonucu açıkça kapatılmıştır.
3. **Mimari karar riski.** Yurt dışındaki ek kopya için "kanun metninden çıkmaz" denir, izin verilmez. On yıl dolmadan imha kapalıdır; sürenin başlangıcının Kanunda yazmadığı söylenir ve `olcum_baslangici: null` ile uyumludur. Başlık tek başına kalsa da "en az on yıl yurt içinde" der. Güvensiz yönde bir okuma bulunmadı.
4. **Bankalar.** m.23/1 bankaları saymaz; metin bunu söyler ve bankaların saklama yükümlülüğü bulunmadığı sonucunu kapatır.

Bloklamayan öneri (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir): metin kısaltılsın (değişiklik künyesi, "(birinci cümle)", tetik tekrarı). Kural, yalnız sektör ve `odeme_hizmeti_sunma` bildiren profilde tam kayıttan özete düşmüştür.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3–5, 14, 18, 21, 23, 31; 6698 m.7; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın bilgi sistemlerine ilişkin düzenlemesi okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 6 metnini yazan ajanlardan bağımsızdır. Yazanın raporu okunmadı.
- Kapsam: surum 5'ten sonra değişen dört yer: imha cümlesi, çıkan değişiklik künyesi, çıkan "(birinci cümle)" ve "Sınır:" ile başlayan cümle. Başka alanın değişmediği alan karşılaştırmasıyla görüldü.
- İncelenen özet: `c5b35159030b1046cc634a505668536bda8d8970823a4930ca2f1e6d890dddfc` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İmha cümlesi doğru ve daha belirli.** 6493 m.23/1 belge ve kayıtların "en az on yıl" saklanmasını ister; süre dolmadan imha buna aykırıdır. Eski cümle kişisel veri içeren her kaydı kapsıyor gibi okunabiliyordu, yenisi 6493'e ilişkin belge ve kayıtlarla sınırlıdır. 6698 m.7/2 diğer kanunların silmeye ilişkin hükümlerini saklı tutar.
2. **Çıkan sözler bilgi kaybettirmez.** 6637 künyesi yükümlülüğü değiştirmez. m.23/1'de saklama emri yalnız birinci cümlededir. Tetik tekrarı da gereksizdi: koşullu dönen kayıt tetiği ve netleştirilecek alanları ayrıca taşır.
3. **"Sınır:" cümlesi yerinde.** Sistem işleticisi m.23/1'e göre yükümlüdür ama profilde alanı yoktur; cümle, kuralın dönmemesinin yükümsüzlük sayılmasını önler.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3–5, 23, 31; 6698 m.7; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın bilgi sistemlerine ilişkin düzenlemesi okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Denetim raporu bulguların kaynağı olarak baştan okundu. Yazanın gerekçesi (commit iletisi ve testteki açıklamalar) karardan sonra okundu, karar değişmedi; yazanın bu göreve ait raporu o sırada yoktu.
- Kapsam: surum 6'dan sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): sistemlerin ve bulutun yeri, yurt dışı taraflı işlem ve iki ayrı saklama süresi eklendi; "metni doğrulanmamıştır", "sonucuna dayanak olamaz" ve "yurt dışında ek kopya" sözleri çıktı; ceza cümlesi "Kanundaki saklama yükümlülüğü"ne bağlandı. Kuralın bütünü Kanunla, yeni cümleler dayandıkları maddenin tamamıyla karşılaştırıldı.
- İncelenen özet: `ff6474bbf5422bb0ce97160b7cd124c805d46822f2589ddd28907c3122817040` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yer yükümlülüğünün muhatabı kuruluştur.** Tebliğ m.21/1 kuruluşun birincil ve ikincil sistemleri ile veri yedekleme merkezlerini, m.21/2 ödeme işleminde dış hizmet verenin sistem ve yedeklerini yurt içinde ister. Tebliğde "kuruluş" ödeme ve elektronik para kuruluşudur (m.3/1-öö); metin bunu bankaya yüklemiyor.
2. **Bulut cümlesi Tebliğ m.16/7'nin sınırını taşıyor.** Müşteri verisi ve kişisel veri için yalnız kuruluşa ayrılmış özel bulut; topluluk bulutu ancak fıkradaki koşullarla. Müşteri verisi içermeyen test ve geliştirme ortamı hem fıkranın hem cümlenin dışında.
3. **Çıkan üç sözün yerini hüküm aldı.** Barındırma sorusunu m.21/1–2, yurt dışında ek kopya sorusunu m.21/4 yanıtlıyor: veri yurt içinde kalır, yalnız gereken kadarı müşterinin talep ya da talimatıyla verilir, 6698 m.9 saklıdır.
4. **İki süre ve başlangıçları doğru.** Kimlik tespiti belgesi son işlemden, hesaba ilişkinse hesabın kapanmasından sekiz yıl (`tr://yonetmelik/200713012/m46`, f.1); temsilci belgeleri ilişki bittikten sonra en az on yıl (`tr://yonetmelik/39080/m18`, f.20). "On yıl dolsa da" sözü bu sürelerin 6493 m.23/1'in on yılını kısaltmadığını gösteriyor.
5. **Ceza doğru yükümlülüğe bağlı.** 6493 m.31/1 yalnız m.23/1'deki yükümlülüğe uymamayı suç sayar. "Kanundaki saklama yükümlülüğüne (m.23/1)" sözü, araya giren Tebliğ ve yönetmelik hükümlerini suçun dışında tutuyor.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- Tebliğ m.16/7 "rekabete duyarlı veri"yi de (ücret, komisyon, faiz gibi; 39080 m.3/1-rr) özel buluta bağlar; metin yalnız müşteri verisini ve kişisel veriyi anıyor. Öneri: "müşteri verisi, kişisel veri ya da ücret, komisyon gibi rekabete duyarlı veri için bulut yalnız …" (+46 B).
- Tebliğ m.21/1'in ikinci cümlesi, TCMB izniyle iş birliği yapılan yabancı tüzel kişinin sistemini saklı tutar: işlemler kuruluşun sisteminden geçer ve denetim izini kuruluş tutarsa o sistemin Türkiye'de olması gerekmez (39080 m.19/13). Cümle yanlış değil, çünkü bu kişi ne kuruluş ne dış hizmet verendir; yer varsa adrese "TCMB izinli yabancı iş ortağının sistemi ayrık olabilir: 39080 m.19/13" eklenir (+78 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.4, 5; 6698 m.9; Tebliğ (39081) m.16, 21; 39080 m.18; 200713012 m.46. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.1–3, 12–16, 18–34. 2026-12-22'de kapıdan alınan metinler: Ödeme ve Elektronik Para Kuruluşlarının Bilgi Sistemleri ile Ödeme Hizmeti Sağlayıcılarının Ödeme Hizmetleri Alanındaki Veri Paylaşım Servislerine İlişkin Tebliğ (`tr://teblig/39081`, işlenmiş son değişiklik 28/3/2025-32855): m.1–3, 13, 15, 16, 21, 31–33, geçici m.1; `tr://yonetmelik/39080`: m.3, 18, 19; `tr://yonetmelik/200713012`: m.4, 45–47. Kopyalarda eksik değişiklikler (39081: 4/9/2026, m.3, 10, 22; 39080: m.34, 35, 36/A, 41, 83; 200713012: 7/10/2026, m.5, 16, 24, 24/A, 38) metnin andığı hükümlere dokunmuyor; bu bilgi ikincil kaynaktandır. Kuralın 2 alıntısı anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 10)

- İnceleyen: claude-opus-5-6 (2026-12-22); metni yazan ajandan da, değişiklikleri öneren ajanlardan da ayrıdır. Bu inceleyen kurala cümle önermedi, önceki onaylarını vermedi. surum 8 onaylanmamıştı, surum 9 onaya sunulmadan surum 10 yazıldı; ret raporu baştan okundu. Önce değişiklik ile dayandığı maddeler okundu, karar verildi; yazarın raporu sonra okundu, karar değişmedi.
- Kapsam: surum 7'den sonra değişen yerler: TCMB izinli yabancı iş ortağının sistemi (39080 m.19), bulutun yurt içinde kurulu olması, rekabete duyarlı veri ve test ortamı ayrığı (Tebliğ m.16/7), yurt dışına verilen verinin yurt içinde kalan kaydı (Tebliğ m.21/4) eklendi; 39080 m.18 tam adres yerine numarasıyla anılıyor. Başka alanın değişmediği `b39e44f` ile alan karşılaştırmasıyla görüldü. Kuralın kalanı surum 7 ile onaylanmıştı; bu turda yalnız yeni sözlerle çelişip çelişmediğine bakıldı, çelişki yok.
- İncelenen özet: `98ce8560380b2ecfc58f3d0591b972adf702602962800f40b221c7f76e7a0aad` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Yabancı iş ortağı ayrığı 39080 m.19'un koşullarını taşıyor.** Gönderen ya da alıcıdan en az biri yurt dışında (f.1), ortak TCMB'den izinli (f.7; kendi ülkesindeki yetkisi bu başvuruda aranır), bütün işlemler kuruluşun sisteminden geçiyor ve denetim izini kuruluş tutuyor (f.13). Kayıtların yurt içinde saklanması (f.12) kuralın ana yükümlülüğüdür. Tebliğ m.21/1'in ikinci cümlesi bu ayrığı saklı tutar.
2. **Ayrık, m.21/4'teki "yurt dışı taraflı" sözüyle karışmıyor.** m.21/4 yalnız hizmet sağlayıcısı yurt dışında olan tarafı da kapsar; 39080 m.19/1 ise göndereni ya da alıcıyı arar. Metin iki yerde iki ayrı söz kullanıyor.
3. **Bulut her veri için yurt içinde.** Tebliğ m.16/7'nin ilk cümlesi "her türlü veri" için "yurt içinde tesis edilmiş" bulut arar; metin bu koşulu veri türüne bağlamıyor. Özel bulut sınırı fıkranın saydığı veriler içindir: hassas müşteri verisi ile müşteriyi belirleyen bilgi "müşteri verisi" sözündedir, kişisel veri ve rekabete duyarlı veri ayrıca yazılı. "Ücret, komisyon, faiz gibi" Tebliğ'in kendi tanımıdır (m.3/1-iii); liste orada da açık.
4. **Topluluk bulutu maddeye bağlı.** Fıkradaki koşullar (ör. TCMB'nin uygun gördüğü sağlayıcı, mantıksal ayrım) "Tebliğ m.16/7'deki koşullarla" sözüyle aranıyor; cümle koşulsuz izin gibi okunmuyor.
5. **Test ortamı ayrığının iki koşulu da yazılı.** Ortam müşteri verisi içermez, güvenlik tedbirleri alınır. Fıkra bu hâlde "bu fıkra hükmü uygulanmaz" dediğinden "bu sınırların" sözü hem yurt içi hem özel bulut sınırını karşılar. Birincil ve ikincil sistemlerin yeri m.21'den gelir; ayrık ona dokunmuyor.
6. **Yurt dışına veri Tebliğ m.21/4'ün koşullarıyla.** Kayıt yurt içinde kalır, yalnız gereken veri verilir, müşterinin talep ya da talimatı aranır, 6698 m.9 saklıdır. Alan taraf ("yurt dışındaki ilgili üçüncü kişiler") ayrıca yazılmamış; sınırı "yalnız gereken veri" çiziyor, onaylı surum 7'de de böyleydi.
7. **Ceza Kanundaki yükümlülüğe bağlı kaldı.** 6493 m.31/1 yalnız m.23/1'e uymamayı suç sayar; metin cezayı yine "Kanundaki saklama yükümlülüğüne (m.23/1)" bağlıyor. Tebliğ ve Yönetmelikten gelen yeni cümleleri suça bağlamıyor.

surum 7 notundaki iki öneri (rekabete duyarlı veri; izinli yabancı iş ortağı) böylece kapandı. Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.4, 5; 6698 m.9; Tebliğ (39081) m.16, 21; 39080 m.18, 19; 200713012 m.46. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.23, 31. 2026-12-22'de kapıdan alınan metinler: `tr://teblig/39081` (işlenmiş son değişiklik 28/3/2025-32855): m.3 (ilgili tanımlar), 16, 21, 31–33, geçici m.1; `tr://yonetmelik/39080` (işlenmiş son değişiklik 28/3/2025-32855): m.3 (ilgili tanımlar), 19. Kopyalarda eksik değişiklikler (39081: 4/9/2026, m.3'e yeni bent, m.10, 22; 39080: m.34, 35, 36/A, 41, 83, ekler) yeni cümlelerin dayandığı hükümlere dokunmuyor; bu bilgi ikincil kaynaktandır. Dayanak alıntıları surum 7'den beri değişmedi; `kural-dogrula` ve test bu turda koşulmadı. Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
