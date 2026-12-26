# İnceleme: kvkk.isleme.isleme_sartlari

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: e4968b3cae8807d0a18bb0f30831a7460a0f836855cb699655605b7f59b284db

## Kapsam ve tetik

Tetik `kisisel_veri: true` geniş ama doğru bir giriş tetiğidir. Üç sorun:

1. **Özel nitelikli veri.** `yukumluluk` "Açık rıza aranmaksızın işleme ancak 5 inci maddenin ikinci fıkrasındaki şartlardan birinin varlığı hâlinde mümkündür" diyor. Bu cümle özel nitelikli veri için yanlıştır: m.6/3 kapalı bir listedir (açık rıza dışında b–g bentleri); sözleşme (m.5/2-c) ve meşru menfaat (m.5/2-f) şartları m.6/3'te yoktur ve özel nitelikli veriye dayanak olamaz. Profilde `ozel_nitelikli_veri: true` olan bir projeye kural "meşru menfaat yeter" izlenimi verir. Sınırlama kural metninde belirtilmeli.
2. **m.28/1 kapsam dışı hâlleri** (ev/aile faaliyeti, resmî istatistik/anonim, sanat-bilim-ifade, istihbari, yargı) `istisnalar`da yok. Bu kural genel_ilkelerle birlikte giriş kuralıdır; istisnalar burada da taşınmalıdır.
3. **Rol.** m.5/2-ç ve -f "veri sorumlusu" için yazılmıştır; yalnız veri işleyen rolündeki proje bu şartlara kendi adına dayanmaz (veri sorumlusunun adına işler). Kuralın `veri_isleme_rolu: isleyen` için de dönmesi güvenli yöndeki fazla kapsamadır; zorunlu düzeltme değil, tasarım önerisi (özet dosyasında "rol" notu).

## Özet ve parametreler

Seed m.5 ile karşılaştırıldı. (a), (ç), (d), (e) bentleri birebir; (c) ve (f) bentleri kardeş kurallarda (sozlesme_sarti, mesru_menfaat_sarti) alıntılı, bu kuralın dayanaklarında yok: `yukumluluk` altı bendi de saydığı için dayanak listesi eksik kalıyor. **Hata:** (b) bendinde "Fiili imkânsızlık nedeniyle" ibaresi düşmüş. Kanun metni: "Fiili imkânsızlık nedeniyle rızasını açıklayamayacak durumda bulunan veya rızasına hukuki geçerlilik tanınmayan kişinin kendisinin ya da bir başkasının hayatı veya beden bütünlüğünün korunması için zorunlu olması." Özet "rızasını açıklayamayacak durumda bulunan" demekle niteleyiciyi atıyor. Esasa etkisi küçük ama özet resmî metne sadık olmalı. Parametre yok; doğru.

## Normlar hiyerarşisi

m.5 kanun düzeyinde ve tek kaynaktır. Kurul rehberleri (işleme şartları rehberi) m.5/2 şartlarının sayma yoluyla belirlendiğini, genişletilemeyeceğini söyler (arama özeti; rehberin kendisi açılmadı). 7499 m.5'e dokunmadı (seed'de "Değişik" kaydı yok); ama m.6 değişti ve m.5/2 ile m.6/3 arasındaki ilişki bugün daha önemli: m.6/3 artık hem açık rıza hem b–g hâllerini taşıyan kapalı bir listedir. Aydınlatma Tebliği m.5: aydınlatma, açık rızaya "veya Kanundaki diğer işleme şartlarına bağlı" her işlemede yapılır ve açık rıza alınmasından ayrı yerine getirilir (ilgili kural: aydınlatma).

## İçtihat ve Kurul kararları

- tr://kurul/kvkk/2019-78: meşru menfaat (m.5/2-f) için denge testi, işlemenin zorunluluğu (aynı sonuca kişisel veri işlemeden ulaşılamıyorsa), somut ve açık menfaat; yeni amaç ayrıca değerlendirilir (ikincil özet). Kuralı destekler.
- tr://aym/bireysel/2020-32193 (Viennalife, Genel Kurul, 27/1/2026; RG 16/6/2026-33282; tek ikincil kaynak, doğrulanmadı): idari para cezasının m.5/2-d "alenileştirme amacı" sınırına, kanun metninde değil yalnız Kurum rehberinde yer alan bir ölçüte dayandırılmasında Anayasa m.38 (kanunilik) ihlali bulundu. Kural (d) bendini metne sadık yazdığı için çelişmez; alenileştirme amacı sınırı için kanun metni dışı ek bir yükümlülük yazılmaması doğrudur.
- tr://aym/norm/2016-125: m.6/3 ve m.28/1 iptal talebi reddi (bkz. genel_ilkeler).
- Kurul 2026/2035 sayılı ilke kararı (16/9/2026; RG 8/10/2026-33394; kurumsal e-posta denetimi): ikincil özetlere göre iş ilişkisindeki güç dengesizliği nedeniyle açık rıza öncelikli dayanak sayılmıyor, denetim m.5/2-ç/e/f'ye dayandırılıyor. Doğrulanmadı; kuralla çelişmez, açık rıza kuralının "özgür irade" unsuruyla ilgilidir.

## Doktrin

- Yıldız, K., "Veri Sorumlusunun Meşru Menfaati (5/2-f)", Medeni Hukuk Dergisi, 2024, 1(2), 214–237. https://dergipark.org.tr/tr/pub/mhd/article/1453286 — meşru menfaatin üç aşamalı denge testiyle belirlendiği.
- Evren (2023), KVKD 5(2), 39–64: https://dergipark.org.tr/tr/pub/kvkd/article/1406457 — GDPR/KVKK hukuki dayanak karşılaştırması.
- Turan Başara, G., "KVK Kanunu'nun 6. Maddesinde Yapılan Değişiklik Bağlamında Özel Nitelikli Kişisel Verilerin İşlenmesi", AHBVÜ Hukuk Fakültesi Dergisi, 2024, 28(4), 51–80. https://dergipark.org.tr/en/pub/ahbvuhfd/issue/87908/1497257 — m.6/3'ün kapalı liste niteliği.

## Bakılan kaynaklar

- `tertip: "5"` doğrulaması (koordinatör sorusu 3): 6698'in Düstur 5. tertipte olduğu, iki bağımsız üçüncü taraf sayfanın (Hacı Bayram Veli Üniversitesi https://esps.hacibayram.edu.tr/kvkk ; Bilkent Hazırlık Okulu https://prep.bilkent.edu.tr/en/rules-and-regulations/) resmî bağlantıyı `https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5` biçiminde vermesiyle teyit edildi (erişim 2026-12-21). mevzuat.gov.tr canlı sitesine gidilmedi; tertip değeri canlı sayfada ayrıca elle doğrulanabilir.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6698 m.5, m.6, m.28; `kural-dogrula` 23/23 DEĞİŞMEDİ (2026-12-21).
- https://www.lexpera.com.tr/resmi-gazete/metin/aydinlatma-yukumlulugunun-yerine-getirilmesinde-uyulacak-usul-ve-esaslar-hakkinda-teblig-30356 (Tebliğ m.5)
- https://www.legal500.com/intelligence/turkey/privacy/ki%C5%9Fisel-verileri-koruma-kurulu'nun-me%C5%9Fru-menfaat-karar%C4%B1
- https://www.hukukihaber.net/kisisel-verileri-koruma-kurulunun-16-nisan-2019-tarihinde-yayinlamis-oldugu-karari-baglaminda-veri-sorumlusunun-mesru-menfaati-kavrami-makale,6765.html
- https://www.alomaliye.com/2026/06/16/kvkk-cezasinda-anayasa-mahkemesinden-onemli-iptal-karari/
- https://www.hukukihaber.net/anayasa-mahkemesinin-kisisel-verilerin-korunmasi-kanununun-konu-edildigi-iptal-davasi-kararina-iliskin-bir-degerlendirme
- https://dergipark.org.tr/tr/pub/mhd/article/1453286 ; https://dergipark.org.tr/tr/pub/kvkd/article/1406457 ; https://dergipark.org.tr/en/pub/ahbvuhfd/issue/87908/1497257
- Arama sonucu özeti (sayfa açılmadı): https://kvkkrehberi.com/blog/kurumsal-e-posta-denetimi-ilke-karari/ (Kurul 2026/2035), https://kalemci.av.tr/ozel-nitelikli-kisisel-veriler/ , https://www.nesilteknoloji.com/kisisel-veri-isleme-sartlari-kvkk-5-6-madde-rehberi/

## Karar: onay

İlk turda karar `duzelt` idi; aşağıdaki gerekçe ve somut değişiklik listesi o turun kaydıdır, `a78e916` ile uygulanmıştır (uygulanışın denetimi için bkz. `## Yeniden inceleme (2026-12-21)`).

Somut değişiklikler (`surum: 2`):

1. `yukumluluk` (b): "(b) fiili imkânsızlık nedeniyle rızasını açıklayamayacak durumda bulunan veya rızasına hukuki geçerlilik tanınmayan kişinin kendisinin ya da bir başkasının hayatı veya beden bütünlüğünün korunması için zorunlu olması;"
2. `yukumluluk` sonuna ekle: "Bu şartlar özel nitelikli olmayan kişisel veriler içindir; özel nitelikli kişisel veriler bakımından 6 ncı maddenin üçüncü fıkrasındaki şartlar uygulanır (sözleşme ve meşru menfaat şartları o listede yoktur, özel nitelikli veriye dayanak olamaz)." Dayanak olarak `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` kuralındaki m6/f3 alıntısı (aynı alıntı, aynı metin_sha256 `c35557a6…`) eklenir: "Özel nitelikli kişisel verilerin işlenmesi yasaktır. Ancak bu verilerin işlenmesi; a) İlgili kişinin açık rızasının olması, b) Kanunlarda açıkça öngörülmesi,".
3. `dayanaklar`a (c) ve (f) bentlerinin alıntıları eklenir (kardeş kurallardaki alıntıların aynısı: `c) Bir sözleşmenin kurulması veya ifasıyla doğrudan doğruya ilgili olması kaydıyla, sözleşmenin taraflarına ait kişisel verilerin işlenmesinin gerekli olması.` ve `f) İlgili kişinin temel hak ve özgürlüklerine zarar vermemek kaydıyla, veri sorumlusunun meşru menfaatleri için veri işlenmesinin zorunlu olması.`).
4. `istisnalar`: `kvkk.isleme.genel_ilkeler.inceleme.md`'deki m.28/1 paketi (a, b, c, ç, d) aynen eklenir.
5. `ilgili`'ye `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` eklenir.

Önerilen `celiski_notu`: `{ not: "Kurul 2019/78 meşru menfaati (denge testi, zorunluluk) ve AYM bireysel başvuru 2020/32193 (alenileştirme amacı sınırı kanunda yazılı değil) kuralla çelişmez. İkincil kaynaklardan; kapı/Bedesten taraması yapılmadı.", tr_uri: [tr://kurul/kvkk/2019-78, tr://aym/bireysel/2020-32193] }`.

## Yeniden inceleme (2026-12-21)

Sonuç: onay (ilk turdaki karar: duzelt; kapsam: yalnız `a78e916`'in bu kurala getirdiği değişiklik).

Yöntem: `a78e916` farkı ve HEAD (`a15905f`) sürümündeki kural dosyası okundu; `git -c core.autocrlf=false archive HEAD` ile geçici kopya çıkarıldı ve orada `node gateway/scripts/kural-dogrula.mjs kurallar/kvkk` kapısız (`--kapi` yok) çalıştırıldı: 23 kural, 0 doğrulandı, 23 değişmedi, 0 başarısız. Betik artık `istisnalar[].dayanak` kayıtlarını da denetliyor; geçici kopyada bir istisna alıntısı kasten bozulunca `alinti_bulunamadi` ile düştü (sonra geri alındı), yani istisna denetimi gerçek. Devlet sitelerine gidilmedi; yaml, `kurallar.json` ve başka not değiştirilmedi.

Karşılaştırma (istenen değişiklik → uygulanış):

1. (b) bendine "fiili imkânsızlık nedeniyle" eklensin → UYGULANDI: `yukumluluk` (b) bendi kanun metniyle aynı ("fiili imkânsızlık nedeniyle rızasını açıklayamayacak durumda bulunan veya rızasına hukuki geçerlilik tanınmayan kişinin kendisinin ya da bir başkasının hayatı veya beden bütünlüğünün korunması için zorunlu olması"); dayanakta (b) bendi tam alıntıyla var.
2. Özel nitelikli veride 6/3 uygulanır, sözleşme ve meşru menfaat dayanak olamaz → UYGULANDI: `yukumluluk` sonunda cümle var ve hukuken doğru (7499 sonrası m.6/3 listesinde sözleşme ve meşru menfaat bendi yoktur); dayanak olarak `tr://kanun/6698/m6/f3` (giriş + a, b bentleri) eklendi, tohumla doğrulandı.
3. (c) ve (f) bentlerinin alıntıları dayanaklarda olsun → UYGULANDI: (c) ayrı dayanak, (f) `tr://kanun/6698/m5/f2/b-f` olarak; (ç)–(e) toplu alıntı da var.
4. m.28/1 istisnaları (Paket-A) → UYGULANDI: m.28/1-a, b, c, ç, d için beş `istisnalar` kaydı (Paket-A): her birinde `tr_uri: tr://kanun/6698/m28/f1`, `tertip: "5"`, `alinti` bent metninin kendisi (tohumla birebir), madde düzeyi `metin_sha256` (`f5a31be6…`, ilk turda verdiğim değerle aynı), `dogrulama_kaynagi: arsiv_tohum`; `ozet` alanları bent kayıtlarını eksiksiz taşıyor ((a) üçüncü kişilere verilmeme ve veri güvenliği kaydı; (c) ihlal etmeme/suç teşkil etmeme kaydı; (ç) kanunla görev ve yetki verilmiş kamu kurumları) ve sonucu doğru veriyor ("Kanun hükümleri uygulanmaz").
5. `ilgili`'ye `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` → UYGULANDI.
- Rol tetiği: bu kuralın tetiği benim rol tablomla (ilk tur, koordinatör sorusu 1) uyumlu: `tum: [kisisel_veri: true, degil: {veri_isleme_rolu: isleyen}]` (5/2 şartları veri sorumlusuna özgü; saf işleyen için dönmez, rol bilinmiyorsa koşullu döner; `her_ikisi` için döner).
- Yeni bir hata: yok. Küçük not (engelleyici değil): dayanaklarda (c) bendi (ç)–(e) toplu alıntısından sonra geliyor; sıra anlam taşımaz. Doğrulanamayan öğe: yok.

Özet satırı: `node gateway/scripts/kurallar.mjs --ozet` (HEAD kopyası) ile yeniden hesaplandı: `33a03c6925132e0a5a92d5720c9646c38e72387a249b11d9f1f0941afd48183a`; nottaki satırla aynı (`a78e916`'da yenilenmişti), değişiklik gerekmedi.

Uyarı (terfi sırası): `celiski_taramasi` ve `celiski_notu` Kural-ozeti'ne dâhildir (yalnız `durum` ve dayanak doğrulama alanları dışarıda). Derleyici `ajan_incelemeli` için `celiski_taramasi: yapildi` ya da `kismi` ister; bu alan değişince özet değişir ve nottaki satır yeniden yazılmalıdır (önce `celiski_*`, sonra özet, sonra `durum`).

Bu turda ek dış kaynak kullanılmadı (yalnız repo ve HEAD kopyasındaki araçlar).

## İnceleyen

Model: claude-sonnet-5-5 · Tarih: 2026-12-21

Yeniden inceleme: Model: claude-sonnet-5-5 · Tarih: 2026-12-21

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 4 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu ve karar değişmedi. İnceleyen, denetim raporunun ilk bölümünü daha önce başka bir iş için görmüştü.
- Kapsam: surum 3'ten sonra değişen yerler: özel nitelikli veri parantezine eklenen söz (hukuki yükümlülük şartının sınırı) ve eklenen suç cümlesi. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `9e92e362bfbd91d760721cf955e589a35aa9fd8bc022bd422dc6f2edd769ae57` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Hukuki yükümlülük şartının sınırı doğru.** m.5/2-ç her hukuki yükümlülüğü kapsar; m.6/3-f yalnız istihdam, iş sağlığı ve güvenliği, sosyal güvenlik, sosyal hizmetler ve sosyal yardım alanlarındakini. Metin beş alanın beşini de sayar.
2. **Suç doğru.** 5237 m.135/1 kişisel verileri hukuka aykırı olarak kaydedene bir yıldan üç yıla kadar hapis öngörür; 6698 m.17/1 bu maddeye gönderir. m.135/2'nin artırımı yazılmamıştır; yazılan temel ceza bununla yanlış olmaz.
3. **Kuralın kalanı** m.5/1, m.5/2'nin yedi bendi ve m.28/1'in beş hâliyle uyuşur.

Bloklamayan öneri: parantez, m.5/2 ile m.6/3 arasındaki dört farktan üçünü yazar (sözleşme, meşru menfaat, hukuki yükümlülük). Dördüncüsü alenileştirmedir: m.5/2-d verinin alenileştirilmiş olmasıyla yetinir, m.6/3-ç işlemenin "alenileştirme iradesine uygun olması"nı da arar. Parantezin sonuna eklenebilir: "; alenileştirilen verinin işlenmesi alenileştirme iradesine de uygun olmalıdır, m.6/3-ç" (+93 B). Metin özel nitelikli veride m.6/3'e gönderdiği ve `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` bu şartı yazdığı için onayı engellemez.

Metinde anılan ama dayanaklarda olmayan maddeler: m.17/1 ve 5237 m.135. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.5, 6, 17, 28; 5237 m.135. Kuralın 12 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` bu turda koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurul kararları ve rehberleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan da, öneriyi yazan denetçiden de ayrıdır. Karar, yazanın raporu okunmadan verildi; rapor sonra okundu, karar değişmedi. İnceleyen, öneriyi yazan denetçinin raporundaki küçük bulguları daha önce başka bir iş için görmüştü.
- Kapsam: surum 4'ten sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): özel nitelikli veri parantezine alenileştirme farkı eklendi; cümle önerilenden farklı yazıldı. Değişen sözler yerel Kanun metniyle karşılaştırıldı, sonra kuralın bütünü yeniden okundu.
- İncelenen özet: `e4968b3cae8807d0a18bb0f30831a7460a0f836855cb699655605b7f59b284db` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Eklenen söz doğru fıkraya bağlı.** m.6/3-ç işlemenin "alenileştirme iradesine uygun olması"nı arar; m.5/2-d'de bu kayıt yoktur. "Orada" sözü şartı m.6/3'e bağlar, sıradan veriye taşımaz. Önerilen cümle bu bağı açıkça kurmuyordu; yazanın ondan ayrılması yerindedir.
2. **Parantez artık tam.** m.5/2'nin yedi şartı m.6/3 ile tek tek karşılaştırıldı: sözleşme ve meşru menfaat orada yoktur; hukuki yükümlülük beş alanla, alenileştirme iradeyle sınırlıdır; öbür üçü (kanunda öngörülme, fiili imkânsızlık, bir hakkın tesisi) iki maddede de vardır. m.6/3'ün kendine özgü iki şartı (e ve g) `kvkk.ozel_nitelikli.isleme_yasagi_ve_sartlar` kuralındadır.
3. **Metnin kalanıyla çelişmez.** (d) bendinin sıradan veri için yazılışı değişmedi. Metin, sıradan veride alenileştirme iradesinin önemsiz olduğunu söylemez, yalnız iki madde arasındaki farkı yazar. Amaca bağlılık ilkesi (m.4/2-c, ç) `ilgili` listesindeki `kvkk.isleme.genel_ilkeler` kuralındadır.

Metinde anılan ama dayanaklarda olmayan maddeler: 6698 m.17; 5237 m.135. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6698 m.2–6, 17, 28; 5237 m.135, 137. Kuralın 12 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile Kurul kararları ve rehberleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22
