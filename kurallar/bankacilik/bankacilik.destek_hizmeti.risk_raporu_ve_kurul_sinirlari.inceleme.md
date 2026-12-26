# İnceleme: bankacilik.destek_hizmeti.risk_raporu_ve_kurul_sinirlari

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazarın raporu ve task-8d dosyaları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`
- Yeniden inceleme: claude-sonnet-5-5 (2026-12-21), `bc2c3ab` sonrası (surum 2); inceleyen yine kuralı yazandan bağımsızdır (yazar raporundan yalnız "Şema istekleri" bölümü okundu); Kural-ozeti aşağıda güncellendi

Kural-ozeti: ee6f3b9325d19242309830ddbf9e0721bc715d528737d80e6ca185584669d3a6

## Kapsam ve tetik

Tetik `sektor: bankacilik`. **Yükümlü banka, hizmet sağlayıcı değil**: m.35/1–3'ün öznesi "Bankalar" (risk raporu hazırlar; münhasıran banka organlarınca/iç sistem birimlerince yürütülecek faaliyetler ile muhasebeleştirme ve finansal raporlama destek hizmetine konu edilemez; alınacak destek hizmeti bankanın yasal yükümlülüklerini, mevzuata uyumunu ve etkin denetimini engelleyemez). Hizmet sağlayıcıya doğrudan yönelen hükümler ayrı: m.35/4 Kurul yetkisi (hizmeti sunacak "destek hizmeti kuruluşları ile diğer hizmet sağlayıcılarının" uyacağı usul ve esasları belirleme, yetkilendirme, izin koşulu — 7420 m.18 ile, 9/11/2022'den beri; 5411 dipnot [4] ve değişiklik tablosu) ve m.36/2 ("Değerleme, derecelendirme ve destek hizmeti kuruluşları, hizmet verdikleri bankalarca talep edilmesi ya da Kurulca gerekli görülmesi halinde sorumluluk sigortası yaptırırlar").

**Bankaya yazılım/bulut hizmeti veren proje bu rolde mi?** Kanun m.3 tanımı iki kollu (tohum): (1) bankanın mevduat/katılım fonu kabulü ve kredi işlemleri dışındaki faaliyetlerini banka adına gerçekleştiren; (2) "reklamının yapılması hariç olmak üzere … faaliyetlerinden herhangi birinin pazarlanması da dâhil gerçekleştirilmesinde bankaya yardımcı nitelikte hizmet veren kuruluşlar". Bankanın faaliyetlerini yürütmede kullandığı bilgi sistemlerini işleten, barındıran ya da bunlar üzerinden hizmet sunan yazılım/bulut sağlayıcısı tipik olarak ikinci kola girer (Destek Hizmeti Yönetmeliği m.4/8 bilgi sistemi hizmeti alımını bu çerçevede düzenler: yönetim, erişim, kontrol ve karar gücü bankada kalır — ikincil özet). Yalnız lisans satıp bankanın kendi işlettiği yazılım ise sınırda kalır; bu ayrım olaya ve Kurum yorumuna bağlıdır (inceleyen yorumu; kaynak bulunamadı).
- "Sen bankasın" denmiyor mu? Metin "Bankalar … hazırlar" diye üçüncü şahıs yazıyor, projeye hitap etmiyor. Ama `sektor: bankacilik` yazan bir yazılım satıcısı bunu kendi yükümlülüğü gibi okuyabilir: kuralın tetik açıklaması ("bankanın fiilen destek hizmeti alıp almadığı profilde yoktur") yalnız banka tarafını düşünmüş; satıcı tarafı hiç ele alınmamış. Karşı yönde, sektörü `saas`/`diger` yazan satıcı bu kuralı hiç görmez (kapsam_disi'ne de girmez: `sektor` tetik alanıdır).
- Satıcıya fiilen yansıyan şeyler (hepsi Yönetmelik düzeyinde, ikincil özet, kapıdan doğrulanmalı): sözleşme zorunlu içeriği (m.7: sır saklama m.7/1-ç ve -d, Kurum denetimine açıklık m.7/1-b ve m.9/1, alt yüklenici devri bankanın iznine bağlı m.5/5, yurt dışı kuruluşun Kurum denetimini engelleyen düzenlemesi olmaması m.5/6), niteliklere ilişkin şartlar (m.6/1: sermaye şirketi, şeffaf ortaklık, iş sürekliliği planı), sorumluluk sigortası (m.9/3 ve Kanun m.36). Bilgi sistemlerinde karar gücü ve sistem mülkiyeti bankada kalır (Destek Hizmeti Yön. m.4/8; Bilgi Sistemleri Yön. m.29/9) ve kritik bilgi sistemi sağlayıcılarının Türkiye'de müdahale ekibinin bulunması şarttır (Bilgi Sistemleri Yön. m.29/10; alomaliye yayım metni özeti).
- Kapsam dışı: son fıkra (Merkez Bankası bünyesindekiler ile SPK denetimindeki takas, saklama ve merkezi kayıt kuruluşları destek hizmeti kuruluşu sayılmaz) yukumluluk'ta yok; küçük eksik.

## Özet ve parametreler

`yukumluluk` m.35/1–4'ü doğru özetliyor; dayanak alıntıları tohumda birebir (kural-dogrula DEĞİŞMEDİ). Sapmalar:
1. Kanun m.35/4: Kurul "bu hizmeti sunacak **destek hizmeti kuruluşları ile diğer hizmet sağlayıcılarının** bu hizmetleri sunarken uymaları gereken usul ve esasları" belirleyebilir; kuralın özeti "hizmeti sunacak kuruluşların" diyor ve "diğer hizmet sağlayıcıları"nı (bulut/yazılım sağlayıcıları dâhil olabilecek en geniş kol) düşürüyor. Dayanak alıntısı (5. dayanak) bunu içeriyor; metin onunla uyumlu hâle gelmeli.
2. İlk cümledeki "Destek hizmeti kuruluşu, … banka adına gerçekleştiren ya da … bankaya yardımcı nitelikte hizmet veren kuruluştur (Kanun m.3)" özeti iki kolludur; ama 6. dayanak alıntısı yalnız birinci kolda bitiyor ("… banka adına gerçekleştiren"), ikinci kol (yardımcı nitelikte) hiçbir alıntıyla desteklenmiyor. kural-dogrula yalnız alıntının metinde geçtiğini sınar; kapsam bakımından önemli kol doğrulanmamış kalıyor.
3. "Gerektiğinde Kuruma ibraz edilmek üzere" ve "yazılı rapor" doğru; "münhasıran … icra edilmesi gereken faaliyetler" doğru. Parametre yok: doğru (rapor için süre/biçim Kanunda yok; Yönetmeliğe bırakılmış).
4. `veri_yeri_etkisi: null` kabul edilebilir; yine de dış hizmetle bilgi sistemi alımı veri yerini etkiler (bkz. `yurt_ici_kurul_yetkisi` notu): `ilgili`ye o kural eklenmeli.

## Normlar hiyerarşisi

Kanun m.35, m.36 → Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik (RG 5/11/2011-28106; 5411 m.35, 36 ve 93'e dayanır; 2013, 2017, 2020 ve 2022'de değişmiş; alomaliye özeti, tek kaynak) → Bilgi Sistemleri Yönetmeliği m.29 (dış hizmet, bulut) → Sır Paylaşımı Yönetmeliği m.5/2-ç ve m.6/5 (destek hizmeti için sır paylaşımı; gizlilik sözleşmesi + amaç sınırı). Kanun ile yönetmelikler arasında çelişki görülmedi (metinler doğrulanmadığı için kesin söylenemez). Başlıktaki "Kurul sınırları" doğru: yasaklama/sınırlandırma/izin Kurul yetkisidir, doğrudan yükümlülük değildir; yukumluluk bunu böyle yazıyor.

## İçtihat ve Kurul kararları

Bu kural için Yargıtay, Danıştay, AYM ya da Kurul kararı bu incelemede bulunamadı; Bedesten/kapı yok, bakılmadı. 5411 değişiklik tablosunda m.35 için AYM iptali yok (m.35: 6111 ile 25/2/2011, 7420 ile 9/11/2022 değişmiş; tohum `mevzuat.parquet`). `celiski_taramasi: yapilmadi` kalmalı.

## Doktrin

Bu kural için özel doktrin bulunamadı (arama sonuçları destek hizmeti denetim raporlarına ve bankacılık sırrına gitti, alıntılanabilir künye çıkmadı). Dolaylı: Okumuş – Bada, 18/9/2020 (muhasebenews; dış hizmet ve bulut hükümleri özeti): https://www.muhasebenews.com/bankacilik-mevzuatinda-veri-aktarimi-ve-saklanmasina-dair-yeni-duzenlemeler/

## Bakılan kaynaklar

- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 5411 m.2, m.3, m.35, m.36; kural-dogrula DEĞİŞMEDİ (2026-12-21). `mevzuat.parquet` (`dipnotlar`, `degisiklik_tablosu`, `tertip: 5`): https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- alomaliye, Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik (WebFetch özeti; madde numaraları özetleyici modelden geçti, birebir sınanmadı): https://alomaliye.com/2011/11/05/bankalarin-destek-hizmeti-almalarina-iliskin-yonetmelik/ (erişim 2026-12-21)
- alomaliye, Bilgi Sistemleri ve Elektronik Bankacılık Hizmetleri Hakkında Yönetmelik (WebFetch özeti; m.29/9–11): https://www.alomaliye.com/2020/03/15/bankalarin-bilgi-sistemleri-ve-elektronik-bankacilik
- alomaliye, Sır Niteliğindeki Bilgilerin Paylaşılması Hakkında Yönetmelik (WebFetch özeti): https://www.alomaliye.com/2021/06/04/sir-niteligindeki-bilgilerin-paylasilmasi-hakkinda-yonetmelik/
- Scratch kopyada (`git archive HEAD`) yeni alıntılar `kural-dogrula` ile birebir doğrulandı (aşağıda).

## Önceki karar (28e524b, surum 1): duzelt

Gerekçe: Kural m.35'in metnine sadık, yükümlünün banka olduğunu doğru yansıtıyor ve Kurul yetkilerini yükümlülük gibi sunmuyor. Eksikler: (1) satıcının rolü ve ona yansıyan yükümlülükler hiç yok (kural "Bankalar …" diyor; bankaya hizmet veren proje için asıl pratik sonuç bankadan gelen sözleşme/denetim/sigorta talepleridir); (2) "diğer hizmet sağlayıcıları" düşmüş; (3) destek hizmeti kuruluşu tanımının ikinci kolu alıntısız.

Somut değişiklik (`surum: 2`):

1. `yukumluluk`, "Bankalar destek hizmeti almadan önce …" cümlesinden önce şu cümle eklenir: "Bu yükümlülükler bankanındır; destek hizmeti kuruluşu (bankanın faaliyetlerini banka adına yürüten ya da bankaya yardımcı nitelikte hizmet veren proje) bunların karşı tarafıdır: risk raporu, sözleşme koşulları ve Kurum denetimi bankadan ona yansır ve sorumluluk sigortası bankanın talebiyle ya da Kurulun kararıyla zorunlu olabilir (m.36). Proje bankanın kendisi değilse aşağıdaki 'Bankalar …' cümleleri müşterisi olan bankanın yükümlülüğünü anlatır."
2. "hizmeti sunacak kuruluşların uymaları gereken usul ve esasları" → "hizmeti sunacak destek hizmeti kuruluşları ile diğer hizmet sağlayıcılarının uymaları gereken usul ve esasları".
3. `yukumluluk` sonuna: "Kurul bu alanda 'Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik' (Resmî Gazete, 5/11/2011, sayı 28106) ve bilgi sistemleri için dış hizmet/bulut hükümleriyle düzenleme yapmıştır; metinleri bu katalogda doğrulanmamıştır, kapıdan alınmadan somut bir koşul çıkarılamaz."
4. `dayanaklar` eklenir (ikisi scratch kopyada `kural-dogrula` ile DOĞRULANDI, `tertip: "5"`):
   ```yaml
   - tr_uri: tr://kanun/5411/m3
     alinti: "ya da reklamının yapılması hariç olmak üzere mevduat veya katılım fonu kabulü dışındaki faaliyetlerinden herhangi birinin pazarlanması da dâhil gerçekleştirilmesinde bankaya yardımcı nitelikte hizmet veren kuruluşları,"
   - tr_uri: tr://kanun/5411/m36
     alinti: "Değerleme, derecelendirme ve destek hizmeti kuruluşları, hizmet verdikleri bankalarca talep edilmesi ya da Kurulca gerekli görülmesi halinde sorumluluk sigortası yaptırırlar."
   ```
   İsteğe bağlı: m.35 son fıkra (Merkez Bankası/SPK takas-saklama-MKK kuruluşları destek hizmeti kuruluşu sayılmaz), alıntı "Merkez Bankası tarafından kurulmuş ya da Merkez Bankası bünyesinde faaliyet gösterenler ile Sermaye Piyasası Kurulunun denetiminde bulunan takas, saklama ve merkezi kayıt hizmeti kuruluşları bu Kanunun uygulamasında destek hizmeti kuruluşu olarak değerlendirilmez." (`tr://kanun/5411/m35`, DOĞRULANDI).
5. `ilgili` eklenir: `bankacilik.bilgi_sistemleri.yurt_ici_kurul_yetkisi`.
6. Kalıcı öneri: `sektor: bankacilik` tanımına "bankaya bilgi sistemi, yazılım ya da destek hizmeti sunan proje" eklenmesi (bkz. `musteri_sirri` notu).

## Yeniden inceleme (bc2c3ab, surum 2)

**Önceki bulguların durumu**

1. Rol cümlesi: UYGULANDI ("Bu yükümlülükler bankanındır; destek hizmeti kuruluşu … bunların karşı tarafıdır"; proje bankanın kendisi değilse "Bankalar …" cümleleri müşterisi olan bankanın yükümlülüğünü anlatır). Yansımalar (risk raporu, sözleşme koşulları, Kurum denetimi) için "ayrıntısı Yönetmelikte olup bu katalogda doğrulanmamıştır" denmesi doğru.
2. "Diğer hizmet sağlayıcıları": UYGULANDI. Kurulun usul/esas yetkisi artık "destek hizmeti kuruluşları ile diğer hizmet sağlayıcılarının bu hizmetleri sunarken uymaları gereken" diye yazılı (7420/18 ile değişen m.35).
3. m.3 ikinci kol: UYGULANDI. Tanım iki koluyla (banka adına gerçekleştiren; faaliyetlerin gerçekleştirilmesinde yardımcı nitelikte hizmet veren, pazarlama dâhil, reklam hariç) yazılı; ikinci kol alıntısı tohumla birebir.
4. m.36 sorumluluk sigortası: UYGULANDI (alıntı tohumla birebir; metin "talep edilmesi ya da Kurulca gerekli görülmesi hâlinde" koşulunu koruyor).
5. m.35 son fıkra (Merkez Bankası, SPK denetimindeki takas/saklama/merkezi kayıt kuruluşları destek hizmeti kuruluşu sayılmaz): UYGULANDI (alıntı birebir).
6. Yönetmelik işaretçisi (Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik, RG 5/11/2011, sayı 28106) ve `ilgili` (+ bilgi sistemleri kuralı): UYGULANDI; metin doğrulanmadığını açıkça söylüyor.

**Yeni hukuki hata bulunamadı.**

**Ş4 bu kuralda en gerekli olanıdır.** Kuralın tek DOĞRUDAN satıcı yükümlülüğü m.36'dır ("Değerleme, derecelendirme ve destek hizmeti kuruluşları, hizmet verdikleri bankalarca talep edilmesi ya da Kurulca gerekli görülmesi halinde sorumluluk sigortası yaptırırlar"); bunun muhatabı satıcının kendisidir, ama kural `sektor: bankacilik` ile tetiklendiği için satıcıya görünmez. v2'nin "sektörünü başka biçimde bildiren ama bankaya hizmet veren bir projede kural dönmez, bu yükümlülük bulunmadığı anlamına gelmez" cümlesi yine yalnız bankaya görünür. `herhangi: [sektor: bankacilik, banka_hizmet_saglayicisi: true]` (Ş4) bu kuralda hukuken yeterlidir; alan tanımı için müşteri sırrı kuralının notundaki ölçüt geçerlidir (5411 m.3 destek hizmeti kuruluşunun iki kolu). Tetik değişikliği (surum 3) yeniden inceleme gerektirir.

### Yeniden incelemede bakılan kaynaklar

- `git show bc2c3ab` (7 YAML, hepsi `surum: 2`) ve HEAD'in `git archive` kopyası (scratch): `kural-dogrula` (bankacılık + kamu): 5 kural DEĞİŞMEDİ (alıntılar tohumla birebir), 2 taslak BAŞARISIZ (`parametre_alintida_yok`; taslak için beklenen); `kurallar.mjs --ozet` ile güncel Kural-ozeti.
- Yerel CC0 tohum (commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): `maddeler.parquet` ve `mevzuat.parquet` `tam_metin`: 7545 m.2–9, m.16, Geçici m.1; 6493 m.3, 4, 5, 12–14, 18, 23, 27–29; CBK 1 geçici m.1 ve 183 sayılı CBK dipnotları. https://huggingface.co/datasets/Deniz1923/turk-hukuku-endeksi
- Yazar raporundan yalnız "Şema istekleri" bölümü okundu (görev gereği); raporun başka bölümleri ve diğer `task-8d-*` dosyaları okunmadı. Hiçbir `*.gov.tr` adresi açılmadı (arama sonucu olarak çıkanlar dâhil).

## Önceki karar (`sektor: bankacilik` tetiği, surum 2): onay

Gerekçe: Önceki turdaki bulguların hepsi uygulandı (rol cümlesi, "diğer hizmet sağlayıcıları", m.3 ikinci kol, m.36, m.35 son fıkra, yönetmelik işaretçisi); yeni alıntılar tohumla birebir. Ş4 bu kuralın satıcı için tek doğrudan yükümlülüğünü (m.36) görünür kılacağından özellikle gereklidir; surum 3 yeniden incelenecektir. `celiski_taramasi: yapilmadi` olduğundan bu onay tek başına `ajan_incelemeli`ye terfi sağlamaz; terfi için çelişki taraması ayrıca gerekir.

## Tetik geçişi (2026-12-21, iniş hazırlığı)

Tetik değişti (surum 2 → 3; sema-istekleri.md Ş4): `sektor: bankacilik` → `herhangi[{sektor: bankacilik}, {banka_hizmet_saglayicisi: true}]`. Bu notun yukarısındaki `Kural-ozeti` satırı, `## Karar: onay` ve gerekçeler ESKİ tetiğe aittir (kuralın bugünkü özeti farklıdır); bu yüzden kural `kaynak_dogrulandi`ye indirildi (derleyici bayat özeti reddeder). Bağımsız yeniden inceleme sonrası `node gateway/scripts/kurallar.mjs --ozet <yaml>` ile özet yenilenir ve `ajan_incelemeli`ye terfi edilir; terfi edilirken tetik değişikliğinin etkisi (hangi profillerde kural artık dönmüyor/koşullu dönüyor) yeniden değerlendirilmelidir.

## Yeniden inceleme (tetik geçişi)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan ve tetik geçişini uygulayan: ayrı ajan (inceleyen bağımsızdır; yazar raporları okunmadı; gerekçe kaynağı: `sema-istekleri.md` Ş4/Ş5 ve `task-9-kararlar.md` "İniş ekleri" #2).
- Kapsam: yalnız `surum: 2 → 3` tetik geçişi (`sektor: bankacilik` → `herhangi[sektor: bankacilik, banka_hizmet_saglayicisi: true]`) ve `yukumluluk`un tetik cümlesi; dayanaklar değişmedi.
- Yöntem: kuralın bugünkü sürümü (worktree `145b601`) okundu; `node gateway/scripts/kural-dogrula.mjs --siki` (kapısız; scratch kopyası) bu kural için DEĞİŞMEDİ verdi (alıntılar ve parmak izi güncel). Motor deneyi: worktree'deki derlenmiş `kurallar.json` ile `uyumDegerlendir` scratch'te esbuild paketiyle çalıştırıldı (profiller aşağıda; worktree'ye yazılmadı). Devlet sitelerine gidilmedi; yalnız arama motorları ve üçüncü taraf siteler kullanıldı (WebFetch çıktıları özetleyici modelden geçer: 'özet' etiketliler birebir sınanmış değildir).

Sonuç: **onay**.

1. **Uygulama alanıyla örtüşme.** 5411 m.35 (önceden yazılı risk raporu, devredilemeyen faaliyetler, Kurul'un konu sınırlama/yasaklama/sigorta/izin yetkisi) **bankaya** yöneliktir; destek hizmeti kuruluşuna doğrudan yönelen hüküm m.36'dır ("değerleme, derecelendirme ve destek hizmeti kuruluşları, hizmet verdikleri bankalarca talep edilmesi ya da Kurulca gerekli görülmesi halinde sorumluluk sigortası yaptırırlar") ve m.35/4'ün "destek hizmeti kuruluşları ile diğer hizmet sağlayıcıları"na usul/esas belirleme yetkisidir. Eski tetik satıcıyı hiç görmüyordu (kendi metnindeki "sektörünü başka biçimde bildiren … kural dönmez" itirafı); yeni kol satıcıya, müşterisi olan bankanın yükümlülüklerini ve kendi m.36 yükümlülüğünü gösterir: uygun.
2. **Fazla geniş mi? Metin tetiği doğru taşıyor.** Kural satıcıya bankanın yükümlülüğünü "yükümlülük" başlığıyla döndürebilir; ancak `yukumluluk` ilk cümleyle düzeltiyor ("Bu yükümlülükler bankanındır; destek hizmeti kuruluşu bunların karşı tarafıdır … m.36"; "Proje bankanın kendisi değilse aşağıdaki 'Bankalar …' cümleleri müşterisi olan bankanın yükümlülüğünü anlatır"), tetik cümlesini yeni biçime göre güncelliyor ("sektörü ya da `banka_hizmet_saglayicisi` alanını kapsar; bankanın fiilen destek hizmeti alıp almadığı profilde yoktur") ve destek hizmeti kuruluşu tanımını (m.3, iki kol) ile m.35 son fıkra dışlamalarını (Merkez Bankası, SPK denetimindeki takas/saklama/MKK) veriyor: satıcı kendi durumunu tartabilir. Fark: `banka_hizmet_saglayicisi` alanı (veriye/sisteme erişim ya da faaliyet yürütme/yardım) "destek hizmeti kuruluşu"ndan (faaliyeti banka adına yürüten ya da yardımcı hizmet veren) biraz geniştir; yalnız yazılım lisansı satan bir satıcı kanun anlamında destek hizmeti kuruluşu olmayabilir. Kural metni bu ayrımı bırakıyor; kabul.
3. **Bilinmiyor → koşullu doğru** (diğer iki banka kuralıyla aynı: saas + bilinmiyor → koşullu [banka_hizmet_saglayicisi]; true → yükümlülük; `sektor: bankacilik` → yükümlülük). Çıktıda taslak yönetmelik işaretçisi yok; "Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik" (RG 5/11/2011-28106) ve bilgi sistemleri dış hizmet hükümleri doğrulanmadığı için kuraldaki "kapıdan alınmadan somut koşul çıkarılamaz" cümlesi yerinde.
4. Alıntılar DEĞİŞMEDİ (m.35 beş alıntı, m.3 iki kol, m.36). Çelişki taraması `kismi`; bu turda yeni içtihat aranmadı.

Üstteki `Kural-ozeti` satırı bu sürüme göre yenilendi; "Tetik geçişi" bölümündeki "özet eski tetiğe aittir" uyarısı bununla giderilmiştir. Dosyada tek `## Karar:` satırı vardır (en altta).

## Karar: onay

Gerekçe: Satıcının doğrudan yükümlülüğü m.36 ve m.35/4 yetkisidir; yeni kol onu görünür kılıyor, kural metni bankanın yükümlülüğü olduğunu ve satıcının karşı taraf olduğunu baştan söylüyor; bilinmiyor → koşullu doğru; alıntılar DEĞİŞMEDİ. Not: `banka_hizmet_saglayicisi` alanı "destek hizmeti kuruluşu"ndan biraz geniş, metin ayrımı bırakıyor.

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 5 metnini yazan ajandan bağımsızdır, yazanın raporu okunmadı. Değişiklik bu inceleyenin önceki turdaki bulgu ve önerisinden doğdu; metni yazan başka ajandır.
- Bağımsızlık sınırı: şu söz inceleyenin önerisinden aynen alındı: "mevduat veya katılım fonu kabulü dışındaki herhangi bir faaliyetinin (kredi işlemleri ve pazarlama dâhil, reklam hariç) gerçekleştirilmesinde bankaya yardımcı nitelikte hizmet veren kuruluş". Bu sözde öneren ile onaylayan aynıdır.
- Kapsam: surum 3'ten sonra değişen alanlar: başlık, metin ve dayanaklar (m.95'ten iki, m.96'dan bir alıntı eklendi). surum 4 bu inceleyence onaylanmamıştı. Başka alanın değişmediği alan karşılaştırmasıyla görüldü. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `18cefd3acf96ffe8e3fe262e33b7b5774959f62cf77fbb350ef74b3067871fb1` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **surum 4'ün onaylanmama nedeni giderildi.** 5411 m.3'teki tanımın iki kolu ayrıldı. Kredi yalnız faaliyeti banka adına yapanlarda dışarıdadır; yardımcı hizmette Kanun yalnız mevduat ve katılım fonu kabulünü ve reklamı dışarıda bırakır. Kredi vermenin banka faaliyeti olduğu m.4/1-c'den de okunur.
2. **Doğrudan yükümlülükler Kanundadır.** m.95'in sekizinci fıkrası destek hizmeti kuruluşunu adıyla sayar: istenen bilgiyi verir, defter, kayıt ve belgeyi incelemeye hazır tutar, bilgi işlem sistemini açar, erişim için gereken sistem ve şifreleri sunar. m.96/1 belge vermeyi, m.96/3 süreyi Kurumun belirlediğini söyler. Bu notun önceki bölümlerindeki "tek doğrudan satıcı yükümlülüğü m.36'dır" sözü bu nedenle eksiktir.
3. **Görev tanımında olmayan ekler de doğru.** m.24 son fıkra: denetim komitesi anlaşmalı destek hizmeti kuruluşundan bilgi ve belge alabilir. m.147/1-b: m.36'ya aykırılığa idari para cezası. m.148/1-b: Kurulun karar ve düzenlemelerine uymayan kuruluşa ve ilgili kişilere idari para cezası. m.153: bilgi ve belge vermeyene bir yıldan üç yıla, denetim görevlisine engel olana iki yıldan beş yıla kadar hapis. m.96/2: öbür kişilerde Devletin güvenliği, meslek sırrı, aile hayatının gizliliği ve savunma hakkı saklıdır.
4. **Yeni üç alıntı ham metinde birebir geçer;** parmak izleri `kural-dogrula` hesabıyla aynıdır.

Bloklamayan öneri: m.24, 147, 148 ve 153 metinde anılır ama dayanaklarda yoktur; bu maddeler değişirse parmak izi bunu göstermez. Dayanak eklemek yerine haftalık kaynak nöbetine alınmaları yeterlidir (o zaman kural değişmez).

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.2, 3, 4, 24, 35, 36, 95, 96, 147, 148, 153; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve iki yönetmelik okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Denetim raporu bulguların kaynağı olarak baştan okundu. Yazanın gerekçesi (commit iletisi ve testteki açıklamalar) karardan sonra okundu, karar değişmedi; yazanın bu göreve ait raporu o sırada yoktu.
- Kapsam: surum 5'ten sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): hizmet verenin niteliği, alt yüklenici, desteğe kapalı işler, bilgi sistemi ölçütü ve bilgi sistemleri yönetmeliğinin adresi eklendi; künye ve "metinleri bu katalogda doğrulanmamıştır" sözleri çıktı. Kuralın bütünü Kanunla, yeni cümleler Yönetmeliğin bütünüyle karşılaştırıldı.
- İncelenen özet: `9a389e7440e96a9399bd66528524df7e93889f9a7327561bb404279d792c3ee2` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Hizmet verenin niteliği doğru.** Yönetmelik m.6/1-a sermaye şirketi ister; "kural olarak" sözü m.6/2'nin ayrığını (pazarlama, bilgi ve belge toplama, sözleşme imzalatma) içeriyor.
2. **Alt yüklenici cümlesi üç koşulu da taşıyor.** m.5/5: alt yüklenicinin m.6'daki nitelikleri, bankanın izni, devirden önce risk analizi ve teknik yeterlilik raporu.
3. **m.4/1'in kapalı işler listesi tam.** Kanun cümlesi (5411 m.35) m.4/1'in (a) ve (c) bentlerini zaten söylüyordu; eklenenler (b), (ç), (d) ve (e) bentleridir. "Yönetmelik m.4 şunları da kapatır" sözü iki kaynağı ayırıyor.
4. **Bilgi sistemi ölçütü doğru.** m.4/8, karar alma gücü ve sorumluluk bankada kalırsa bilgi sisteminin destek hizmetine konu edilebileceğini söyler. Kredi kararını kendisi veren yazılım ile karar veren bankaya araç sunan yazılım böylece ayrılıyor.
5. **Ceza cümleleri değişmedi ve Kanuna bağlı:** m.147/1-b sigorta (m.36), m.148/1-b Kurulun karar ve düzenlemeleri, m.153 bilgi vermeme ve denetimi engelleme.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- Yönetmelik m.4/1-d, kredi riskini izleme yasağından "istihbari nitelikte bilgilerin toplanması"nı ayırır. Öneri: "kredi riskini izleme (istihbarat toplama hariç)" (+28 B). Yazılım projesinde doğru sonuç bugün de m.4/8 cümlesinden çıkıyor.
- Yönetmelik m.1/2 avukatlık, danışmanlık, eğitim ile ekipman temini, bakım ve onarımını kapsamı dışında bırakır; m.5/5 ve m.6'ya dayanan iki cümle bu hizmetlerde uygulanmaz. Öneri, m.5/5 cümlesinin sonuna: "avukatlık, danışmanlık, eğitim ve ekipman bakımı Yönetmeliğin dışındadır (m.1/2)" (+95 B). Kanundaki rapor yükümlülüğünün (m.35) bu hizmetlerde aranıp aranmadığı metinden çıkmaz; "Bankalar destek hizmeti almadan önce" cümlesine dokunulmamalı.
- Yönetmelik m.4/7, pazarlama desteğini bireysel, KOBİ, taşınmaz, taşıt ve kredi kartı ürünleriyle sınırlar; metin tanımda "pazarlama dâhil" deyip bu sınırı söylemiyor. Büyük şirkete kredi pazarlayan proje için önemli, yer varsa: "pazarlama yalnız bireysel, KOBİ, taşınmaz, taşıt ve kredi kartı ürünlerinde alınabilir (m.4/7)" (+106 B).

Metinde anılan ama dayanaklarda olmayan maddeler: 5411 m.24, 147, 148, 153; 15481 m.4, 5, 6; 34360 m.29. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.3, 24, 35, 36, 73, 93, 95, 96, 146–148, 153. 2026-12-22'de kapıdan alınan metinler: Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik (`tr://yonetmelik/15481`, işlenmiş son değişiklik 8/11/2022-32007): tamamı; `tr://yonetmelik/34360` m.29. İkisi de tazelik taramasında güncel çıktı (ikincil kaynak). Kuralın 12 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, iki eki öneren denetçiden de ayrıdır. Surum 6'da giren cümleleri ise inceleyenin kendisi önermişti; m.1/2'yi de denetim raporunda, Kanundaki raporla ilgili bir soru olarak anmıştı. O cümleleri surum 6 bölümünde başka bir denetçi onayladı. Bu bölüm yalnız surum 7'nin farkını onaylar. Önce kural ile Yönetmelik, sonra öneren denetçinin raporu okundu. Yazarın gerekçesi karardan sonra okundu, karar değişmedi.
- Kapsam: surum 6'dan sonra yalnız `yukumluluk` değişti (alan karşılaştırmasıyla görüldü): Yönetmeliğin uygulanmadığı hizmetleri söyleyen cümle ile "kredi riskini izleme" sözünün yanındaki "(istihbarat toplama hariç)" ayracı eklendi.
- İncelenen özet: `56a3bf0c526bd19ee27e4001008d9da7621fd2408c19a3943d69b915110ee1ee` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kapsam cümlesi Yönetmeliğin listesine gönderiyor, onu genişletmiyor.** m.1/2 şunları sayar: (a) yemek, ulaşım ve temizlik gibi hizmetler, bankanın kendi ya da kullandığı teknik ekipman ve demirbaşın temini, bakımı ve onarımı, eğitim; (b) avukatlık, danışmanlık ve reklam; (c) yalnız (a)'daki işlerde çalıştırılacak personel. Kural "m.1/2'de sayılan hizmetlere" diyor, dört hizmeti yalnız örnek veriyor.
2. **Ayrık yalnız Yönetmelik için.** Kanundan gelen cümleler (5411 m.35'teki rapor; m.95, 96 ve 153) yerinde duruyor. Kanundaki raporun bu hizmetlerde aranıp aranmadığı metinden çıkmaz; kural da çıkıyormuş gibi yazmıyor.
3. **"İstihbarat toplama hariç" sözü m.4/1-d'nindir:** "İstihbari nitelikte bilgilerin toplanması hariç olmak üzere". Yalnız kredi riskini izleme yasağına bağlı, listedeki öbür işlere yayılmıyor.

Surum 6 bölümündeki üç öneriden ikisi bununla kapandı. Pazarlama sınırı (m.4/7) sonraki dalgaya bırakıldı, hâlâ açık. Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 5411 m.24, 147, 148, 153; 15481 m.1, 4, 5, 6; 34360 m.29. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 5411 m.35. 2026-12-22'de kapıdan alınan metin: Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik (`tr://yonetmelik/15481`, işlenmiş son değişiklik 8/11/2022-32007) m.1–6; tazelik taramasında güncel çıktı (ikincil kaynak). Kuralın 12 alıntısının hepsi 5411 m.3, 35, 36, 95 ve 96'da birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 8 metnini yazan ajandan ayrıdır. Örneğin daraltılması yazarın kendi bulgusudur. Yönetmelik m.1/2 cümlesinin eklenmesini ise surum 6 bölümünde inceleyen önermişti: örneği "ekipman bakımı" diye yazmış, ekipmanın bankaya ait ya da bankanın kullanımında olması kaydını anmamıştı. O cümleyi surum 7 bölümünde başka bir denetçi onayladı. Bu bölüm yalnız surum 8'in farkını onaylar. Karar, yazarın raporları okunmadan verildi; sonra okundular, karar değişmedi.
- Kapsam: surum 7'den sonra yalnız bir örnek değişti (alan karşılaştırmasıyla görüldü): "teknik ekipman bakımı" yerine "bankanın teknik ekipmanının bakımı" yazıldı. Cümle Yönetmelik m.1–4 ile karşılaştırıldı.
- İncelenen özet: `ee6f3b9325d19242309830ddbf9e0721bc715d528737d80e6ca185584669d3a6` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Örnek bendin sınırını aşmıyor.** m.1/2-a, "bankaların mülkiyetine veya kullanma hakkına sahip olduğu her türlü teknik ekipman ve demirbaşın temini, bakım ve onarımı"nı Yönetmeliğin dışında tutar. Eski örnek, hizmet verenin kendi ekipmanının bakımına da uzanabiliyordu; yenisi uzanmıyor.
2. **Örnek bendi daraltmıyor da.** Bankanın yalnız kullandığı ekipman da bende girer. Kural "m.1/2'de sayılan hizmetlere" dediği ve örnekleri "ör." ile verdiği için bu hizmet Yönetmeliğin dışında kalmayı sürdürüyor.
3. **Ayrık yalnız Yönetmelik için.** Kanundan gelen rapor, bilgi verme ve denetim cümleleri ile bilgi sistemlerindeki dış hizmet düzenlemesini (34360 m.29) anan cümle değişmedi; bakım örneği onları kaldırmıyor.

Pazarlama sınırı (m.4/7) önerisi sonraki dalgaya bırakılmıştı, hâlâ açık. Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 5411 m.24, 147, 148, 153; 15481 m.1, 4, 5, 6; 34360 m.29. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: 2026-12-22'de kapıdan alınan metin: Bankaların Destek Hizmeti Almalarına İlişkin Yönetmelik (`tr://yonetmelik/15481`, işlenmiş son değişiklik 8/11/2022-32007) m.1–4; tazelik taramasında güncel çıktı (ikincil kaynak). Kuralın 12 alıntısının hepsi 5411 m.3, 35, 36, 95 ve 96'da birebir bulundu (yerel CC0 tohum `Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15; salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
