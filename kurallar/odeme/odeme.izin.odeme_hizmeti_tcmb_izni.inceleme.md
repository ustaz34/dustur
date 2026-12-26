# İnceleme: odeme.izin.odeme_hizmeti_tcmb_izni

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı yazan: ayrı ajan (inceleyen kuralı yazandan bağımsızdır; yazar raporları okunmadı)
- Bakılan kaynaklar: bkz. `## Bakılan kaynaklar`

Kural-ozeti: 1009390a22f52608da05d940729e24cd7dfda452fc4f91040f5fe55789f69c26

## Kapsam ve tetik

Tetik: `tum[odeme_hizmeti_sunma: true, degil{sektor: bankacilik}]`. Yükümlülük: ödeme hizmeti (6493 m.12/1) yalnız ödeme hizmeti sağlayıcılarınca sunulabilir (m.13/2); ödeme kuruluşu olmak isteyen Bankadan (6493'te "Banka" = TCMB A.Ş., m.3/1-b) izin almak kaydıyla faaliyette bulunur (m.14/1).

**1) Lisanslı bir PSP'yi kullanan sıradan mağaza bu yükümlülüğü almaz: doğru.** Hukuki ölçüt "ödeme hizmetini başkalarına sunmak"tır (m.12/1 hizmetleri + m.13/2 "ödeme hizmeti sunamazlar"). Kendi mallarının bedelini lisanslı bir sağlayıcının altyapısıyla tahsil eden mağaza, hem sağlayıcı olmadığı hem de başkası adına fon tutmadığı için m.13/2'nin hedefi değildir; ayrıca m.12/2-ğ (işlemin hiçbir anında fonun sahibi olmayan teknik hizmet) ve m.12/2-b (ticari temsilci) istisnaları gerektiğinde ek güvence verir. Kuralın metni bunu açıkça yazıyor ve alan açıklaması (`odeme_hizmeti_sunma`: "fonları kendi nam/hesabına alıp tutuyor ya da aktarıyor mu"; `false` = yalnız lisanslı sağlayıcıyı entegre ediyor) aynı ölçütü kullanıyor. Motor deneyi (worktree `kurallar.json`, scratch): profil `{sektor: e_ticaret, odeme_alma: true, odeme_hizmeti_sunma: false, elektronik_para_ihraci: false}` → bu kural ve diğer üç ödeme kuralı **hiç dönmüyor**; yalnız `odeme_alma: true` verilip iki alan boş bırakılırsa dört ödeme kuralı **koşullu** dönüyor (netleştiren: `odeme_hizmeti_sunma`, `elektronik_para_ihraci`): tasarım gereği ("bilinmiyor → koşullu"); yükümlülük olarak dönmüyor. Gürültü maliyeti kabul edilebilir: sıradan mağazaya sorulacak tek şey iki evet/hayır.

**Pazaryeri uç durumu.** Alan açıklaması "pazaryerinin satıcılar adına tahsilatı"nı `true` örneği olarak veriyor. Hukuken doğru yön budur: fonu satıcı adına alıp tutan platform m.12/1 hizmeti sunuyor; ticari temsilci istisnası (m.12/2-b) dar yorumlanır (ikincil kaynak: TCMB'nin 2022 tarihli "Rehber"i, bir Lexpera sayfası üzerinden okundu, özet etiketli; birebir sınanmadı). Bu yüzden Banka m.12/5 uyarınca (b) ve (h) işlemlerini toplam büyüklük/etki alanı eşiğinde kapsama alabilir; (b) istisnasının özeti bu saklı yetkiyi **yazmıyor** (bkz. karar, madde 3).

**2) "Banka = TCMB" adlandırması.** m.3/1-b: "Banka: Türkiye Cumhuriyet Merkez Bankası Anonim Şirketini" (tohumda birebir). m.13/1-a ise 5411 kapsamındaki bankaları (küçük harfle "bankalar") ödeme hizmeti sağlayıcısı sayar. Aynı kanunda iki ayrı "banka" vardır; kuralın başlığı "Bankadan (TCMB)", metni "Kanunda 'Banka': TCMB A.Ş." ve son cümlesi "Bankalar (5411 kapsamında, sektor: bankacilik)" diyerek ayırıyor: yeterli. Kozmetik eksik: yükümlülüğün ikinci cümlesi, m.13/2'yi kopyalarken ("Banka ve ödeme hizmeti sağlayıcısı dışındaki kişiler") ilk geçişte "Banka"yı TCMB diye işaretlemiyor; okuyucu (ya da model) "bankalar ve ödeme hizmeti sağlayıcıları" diye okuyup "bankaya gidin" sonucuna varabilir. İlk geçişte "Banka (TCMB)" yazılmalı.

**3) Banka dışlaması doğru.** m.13/1-a bankaları sağlayıcı sayar; m.14/1'in izni yalnız "ödeme kuruluşu" içindir; bankanın faaliyet yetkisi 5411'den gelir. `degil{sektor: bankacilik}` bu yüzden hukuken yerinde (fikstür p16 beklentisi). Risk: `sektor` enum'unda `fintech_odeme` var ve `bankacilik` açıklaması "projenin KENDİSİ bir banka" diyor; fintech'in yanlışlıkla `bankacilik` seçmesi olasılığı düşük.

**4) Eksik olan: yaptırım.** m.28/1: izin almaksızın "sistem işleticisi, ödeme kuruluşu veya elektronik para kuruluşu gibi faaliyet gösteren gerçek kişiler ile tüzel kişilerin görevlileri" bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezası; m.28/2: izin almaksızın unvan, belge, ilan, reklam ya da kamuoyu açıklamasında ödeme kuruluşu gibi faaliyet gösterdiği **izlenimini** yaratan söz ve deyimleri kullananlar için aynı ceza; m.28/3 işyerinin kapatılması; m.28/4 izin iptalinden sonra devam hâli. Kural "izin al" diyor ama izinsiz faaliyetin **suç** olduğunu söylemiyor; ayrıca "ödeme kuruluşu" ibaresini izinsiz kullanan (örneğin pazarlamada "ödeme kuruluşu" ya da "lisanslı" diyen) lisanssız bir fintech'in m.28/2'ye düşebileceğini de. Dayanaklarda m.28 yok.

**5) Dayanaksız cümle.** Yükümlülüğün ilk cümlesi sağlayıcıları sayıyor (bankalar, e-para kuruluşları, ödeme kuruluşları, PTT) ama bu sayım m.13/1'dedir ve dayanaklarda m.13/f1 yok (yalnız m.13/f2 var). Eklenmeli (aşağıdaki alıntı tohumda birebir sınandı).

## Özet ve parametreler

Dayanak alıntıları (m.13/f2, m.14/f1, m.3 iki alıntı) ve üç istisna alıntısı (m.12/f2-b, -ğ, -h) tohuma karşı `kural-dogrula` ile (kapısız) DEĞİŞMEDİ; parametre yok (doğru: kanun süre/tutar yazmıyor; sermaye ve iç organizasyon şartları m.14/2-3 ve yönetmeliktedir, kural bunları söylemiyor: kapsam dışı bırakılmış, kabul). Üç `istisnalar` kaydının özetleri alıntılarla uyumlu; **tek fark**: (h) özeti Bankanın m.12/5 yetkisini anıyor, (b) özeti anmıyor, oysa m.12/5 hem (b) hem (h) için geçerlidir ("ikinci fıkranın (b) ve (h) bentlerinde yer alan işlemlerin toplam büyüklük ve etki alanı açısından Bankaca belirlenecek seviyeye ulaşması durumunda ... ödeme hizmeti olarak değerlendirilmesine karar verebilir"). m.12/2'nin kapsamı da kapalı değildir: m.12/1-ğ ve m.12/2-l "Bankaca belirlenecek diğer işlem ve hizmetler" ile listeyi Banka genişletip daraltabilir; kural metni listeyi örnekleyici sayıyor ("ör."): doğru.

İzinli kuruluş için ikinci bir sorun: `odeme_hizmeti_sunma: true` beyanı izin sahibi bir ödeme kuruluşunda da doğrudur ve kural ona "izin alın" der; izni zaten almış bir kuruluş için bu yükümlülük karşılanmıştır. Metinde bu cümle yok; `lisans_gerektirir: true` ile birlikte "insan incelemesi" ipucu çıkıyor (iyi), ama kuralın metni "izniniz varsa bu yükümlülük sağlanmıştır; izin şartlarının sürdürülmesi (m.16/1-ç) ve Banka denetimi (m.21) sürer" demeli.

## Normlar hiyerarşisi

Kanun düzeyi: m.13/2, m.14/1 (izin), m.28 (ceza). Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik (TCMB; RG 1/12/2021-31676; ikincil kaynaklardan, açılmadı) izin başvurusu, sermaye, işlem eşikleri ve (b)/(h) istisnalarının raporlamasını ayrıntılandırır; kuralın kanun düzeyinde kalması doğru. **Çözümlenmemiş boşluk (yeni kural adayı, ikincil kaynak):** TCMB Rehber özetine göre m.12/2-b ve -h istisnasından yararlanan işletmeler, 12 aylık işlem tutarı 50 milyon TL'yi aşıyorsa her Ocak ayında TCMB'ye bildirim yapar (Yönetmelik m.82; pazaryerinde işlem tutarı komisyon dâhil toplam satış bedelidir). Bu rejim hiçbir kuralda ve profilde modellenmemiştir (alan: istisnadan yararlanıyor mu); kural `odeme_hizmeti_sunma: false` diyen bu işletmeyi görmüyor. Rakam ve madde ikincil kaynaktandır; kapı ile doğrulanmadan kurala yazılmamalıdır.

## İçtihat ve Kurul kararları

Bu oturumda doğrulanabilir tek bir TCMB/yargı kararı yok; Bedesten/kapıya bakılmadı. Ödeme hizmetinde izinsiz faaliyet ceza davaları (m.28) için Yargıtay kararı aranmadı. Çelişki taraması: katalogda aynı ödeme alanındaki üç kural ile e-ticaret/KVKK kuralları arasında çelişen sonuç görülmedi; ancak `celiski_taramasi: yapilmadi` olduğu için terfi edemez (karar listesine bakın).

## Doktrin

Doğrudan doktrin okunmadı. İkincil: TCMB'nin 6493 m.12/2-b/-h Rehberi (Lexpera sayfası, tarih 24/1/2022, değişiklik 10/1/2023; özetleyici model çıktısı, birebir sınanmamış). Hukukihaber vb. sitelerde m.28/1'in "izinsiz ödeme kuruluşu gibi faaliyet" suçu üzerine arama sonucu özetleri görüldü; açılmadı.

## Bakılan kaynaklar

- Yerel CC0 tohum (parquet, commit 2dc6169aeac1fa82ed39763c928c92f166ce2233): 6493 m.3, m.12, m.13, m.14, m.16, m.18, m.27, m.28; `kural-dogrula` (kapısız, scratch kopyası) DEĞİŞMEDİ; taslak durumuna döndürülmüş scratch kopyasında DOĞRULANDI (2026-12-21). Aşağıda önerilen dokuz yeni/ek alıntı da scratch'te DOĞRULANDI (m.13/f1; m.28/f1; m.28/f2; m.12/f5; m.31/f1; m.29/f2; m.16/f1-d; m.18/f5 ikinci cümle; m.27/f1).
- Motor deneyleri: worktree `gateway/src/uretilen/kurallar.json` + `uyumDegerlendir` (scratch esbuild paketi; worktree'ye yazılmadı).
- İkincil (etiketli; devlet sitesi açılmadı): TCMB Rehber özeti (Lexpera); Yönetmelik/Tebliğ künyeleri alomaliye/turmob arama sonuçlarından.

## Önceki karar (surum 2, fc1a841): duzelt

Kural hukuken yönünü doğru çiziyor (sıradan PSP kullanıcısı kapsam dışı, banka dışlaması yerinde, "Banka = TCMB" ayrımı metinde var; alıntılar birebir). Terfi için aşağıdaki **somut değişiklikler** gerekir (`surum: 3`):

1. `dayanaklar`a ekle (tohumda birebir, scratch `kural-dogrula` DOĞRULANDI):
   - `tr://kanun/6493/m13/f1`, alıntı: `a) 5411 sayılı Kanun kapsamındaki bankalar, b) Elektronik para kuruluşları, c) Ödeme kuruluşları,` (PTT (ç) bendi, araya giren değişiklik dipnotu yüzünden alıntıya sığmaz; metinde "ve PTT" kalır, `ozet`/yükümlülükte m.13/1-ç anılır).
   - `tr://kanun/6493/m28/f1`, alıntı: `Bu Kanuna göre alınması gereken izinleri almaksızın sistem işleticisi, ödeme kuruluşu veya elektronik para kuruluşu gibi faaliyet gösteren gerçek kişiler ile tüzel kişilerin görevlileri bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezası ile cezalandırılır.`
   - `tr://kanun/6493/m28/f2`, alıntı (kısaltılmış, birebir): `Bu Kanuna göre alınması gereken izinleri almaksızın ticaret unvanlarında, her türlü belgelerde, ilan ve reklamlarda veya kamuoyuna yaptıkları açıklamalarda sistem işleticisi, ödeme kuruluşu veya elektronik para kuruluşu gibi faaliyet gösterdiği izlenimini yaratacak söz ve deyimleri kullanan`
   - `tr://kanun/6493/m12/f5` (Banka (b)/(h) bentlerini kapsama alabilir), alıntı: `Banka, ikinci fıkranın (b) ve (h) bentlerinde yer alan işlemlerin toplam büyüklük ve etki alanı açısından Bankaca belirlenecek seviyeye ulaşması durumunda, bu Kanun kapsamında ödeme hizmeti olarak değerlendirilmesine karar verebilir.`
2. `yukumluluk`a ekle: (a) "İzin almaksızın ödeme kuruluşu gibi faaliyet göstermek m.28/1'e göre bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezasını gerektiren suçtur; izin almadan unvan, belge, ilan, reklam ya da açıklamalarda ödeme kuruluşu gibi faaliyet gösterdiği izlenimini yaratan ifadeler kullanmak da m.28/2 kapsamındadır." (b) "İzin sahibiyseniz bu yükümlülük karşılanmıştır; izin şartlarının sürdürülmesi (m.16/1-ç) ve Banka denetimi (m.21) devam eder." (c) ikinci cümlede ilk geçişi "Banka (TCMB) ve ödeme hizmeti sağlayıcısı dışındaki kişiler" yaz.
3. `istisnalar[0]` (ticari temsilci) `ozet`ine "Banka, (b) ve (h) bentlerindeki işlemlerin toplam büyüklük ve etki alanı belirlediği seviyeye ulaşması hâlinde bunları ödeme hizmeti sayabilir (m.12/5)" ekle; yukumluluktaki istisna cümlesine de aynı saklı yetkiyi ekle (bugün yalnız (h) özetinde var).
4. `celiski_taramasi: kismi`, `celiski_notu`: "Aynı alandaki üç ödeme kuralı ile e-ticaret/KVKK kuralları karşılaştırıldı, çelişki yok; Yönetmelik/Tebliğ ve TCMB Rehberi kapıdan doğrulanmadı." (terfi için `yapildi`/`kismi` gerekir; bu değişiklik `Kural-ozeti`ni değiştirir, `--ozet` ile yeniden hesaplanıp bu nota yazılmalıdır.)
5. Kural dışı iş (koordinatöre): m.12/2-b/-h istisnasından yararlanan işletmeler için TCMB'ye yıllık eşik bildirimi (ikincil kaynak: Yönetmelik m.82, 50 milyon TL, Ocak) yeni kural + yeni profil alanı adayıdır; kapıdan doğrulanmadan yazılmamalı.

## Yeniden inceleme (e9fb6e9)

- İnceleyen: claude-sonnet-5-5 (2026-12-21); kuralı düzelten: ayrı ajan (`e9fb6e9`; inceleyen bağımsızdır, yazar raporu okunmadı). Kapsam: `git show e9fb6e9` ile yalnız bu kuralı ve ilgili şema açıklamalarını değiştiren hunk'lar.
- Yöntem: kuralın `e9fb6e9` sürümü okundu; `kural-dogrula --siki` (kapısız; scratch kopyası) kaynak_dogrulandi kuralda DEĞİŞMEDİ, taslağa döndürülmüş scratch kopyada DOĞRULANDI (tüm alıntılar, istisna dahil); `e9fb6e9` kuralları scratch'te `kurallar.mjs` ile derlendi (hata yok) ve motor deneyleri bu çıktıyla çalıştırıldı (profiller: PSP kullanan mağaza, yalnız `odeme_alma`, fintech, banka, yalnız e-para, aracılık × B2C); worktree'ye, YAML'lara ve `kurallar.json`'a yazılmadı; devlet sitesi açılmadı.

Önceki turdaki (`fc1a841`) değişiklik isteklerinin durumu:

1. **Dayanaklar (m.13/f1, m.28/f1, m.28/f2, m.12/f5):** eklendi; dört alıntı benim önerdiğim metinle birebir aynı ve taslağa döndürülmüş scratch kopyada `kural-dogrula` ile DOĞRULANDI. Uygulandı.
2. **Yükümlülük metni:** (a) m.28/1 suç cümlesi ("bir yıldan üç yıla kadar hapis ve beş bin güne kadar adli para cezası") ve m.28/2 izlenim cümlesi (unvan, belge, ilan, reklam, kamuoyu açıklaması) kanun lafzıyla uyumlu; (b) "İzin sahibiyseniz bu yükümlülük karşılanmıştır; izin şartlarının sürdürülmesi (m.16/1-ç) ve Banka denetimi (m.21) devam eder" doğru (m.16/1-ç: m.14 şartlarının kaybı izin iptali sebebi); (c) ilk geçişte "Banka (TCMB) ve ödeme hizmeti sağlayıcısı (m.13/1)" yazıldı. Uygulandı.
3. **m.12/5 saklı yetkisi:** (b) istisnasının özetine ve yükümlülüğün istisna cümlesine eklendi; metin saklı yetkiyi yalnız (b) ve (h) için söylüyor ("ticari temsilci (b) ve sınırlı ağ (h)"), (ğ) için söylemiyor: kanun lafzıyla birebir doğru (m.12/5 yalnız bu iki bent). Uygulandı.
4. **`celiski_taramasi`:** terfide yapılacak (yazarın kararı); kabul, aşağıdaki "Terfi adımı".
5. **TCMB'ye yıllık 50 milyon TL raporlama (kural dışı boşluk):** bu kuralın konusu değil; koordinatörde ayrı iş olarak duruyor (ikincil kaynak; kapıdan doğrulanmadan yazılmamalı).

Yeni sorun arandı: motor deneyi (`e9fb6e9` derlemesi) önceki sonuçla aynı: PSP kullanan mağaza (`odeme_hizmeti_sunma: false`, `elektronik_para_ihraci: false`) hiçbir ödeme kuralı görmüyor; yalnız `odeme_alma: true` verilirse dört ödeme kuralı koşullu (netleştiren alanlarla); fintech (`odeme_hizmeti_sunma: true`) izin, bildirim ve saklama yükümlülüğü + `require_human_review` ipucu + `veri_yeri: yurt_ici_zorunlu`; banka (`sektor: bankacilik`) hiçbir ödeme kuralı görmüyor. Yeni hukuki hata yok; metindeki suç cümleleri alıntılarla birebir örtüşüyor.

**Kalan öneriler.** *Gerekli (onay bunu bekler):* yok. *İsteğe bağlı:* m.28/3 (suçun işyeri bünyesinde işlenmesi hâlinde iki aydan altı aya kadar kapatma) ve m.28/4 (izin iptalinden sonra devam hâli) cümlesi; karar kalitesine küçük katkı.

Terfi adımı (içerik kararı değil): yazar `celiski_taramasi` alanını terfide denetleyiciye bıraktı; `ajan_incelemeli` için `kismi` gerekir ve `celiski_notu: null` yeter (diğer terfi etmiş kurallarda böyle). Bu alan `Kural-ozeti`ne girer: terfi anında `kurallar.mjs --ozet` ile yenilenen özet bu notun `Kural-ozeti:` satırına yazılmalıdır; yalnız bu iki alan (ve `durum`) değişiyorsa bu onay geçerlidir, başka içerik değişirse yeniden inceleme gerekir.

## Karar: onay

Gerekçe: `fc1a841`'deki üç içerik düzeltmesi (m.28 yaptırımı + m.13/1 dayanağı + m.12/5 saklı yetkisi) ve kozmetik/"izin sahibi" cümleleri kanun lafzıyla birebir uygulanmış; alıntılar DOĞRULANDI; yeni hata yok; gerekli kalan öneri yok (terfide `celiski_taramasi: kismi` ve `Kural-ozeti` yenilemesi mekanik adımdır).

## Bağımsız yeniden inceleme (surum 4)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 4 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: kuralın surum 4 metninin tamamı, sekiz dayanağı, üç istisnası ve tetiği; özellikle yeniden yazılan istisna ve banka cümleleri.
- İncelenen özet: `27c7f8f643f9e3ed9a99b49ccff30dee48cc85763baa0f2f2906104c47bec19d` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** 6493 m.13/1'in sağlayıcı listesi, m.13/2'nin yasağı, m.14/1'in izni, m.16/1-ç, m.21/1 ve m.28/1–2'nin cezası doğrudur. On bir alıntının onu tohumda birebir vardır; m.13/1 alıntısı liste satırlarını birleştirdiği için yalnız boşlukta ayrılır.
2. **İstisna cümlesi.** m.12/2'deki işlemler ödeme hizmeti olarak değerlendirilmez, bu yüzden m.14/1 izni aranmaz; surum 3'ün "yükümlülüğü kaldırmaz" ifadesi bununla uyuşmuyordu. Yeni cümle istisnayı somut olgulara, sonraki cümle Bankanın m.12/5 yetkisine bağlar; koşulsuz bir muafiyet gibi okunmaz.
3. **Banka cümlesi.** Bankalar m.13/1-a'ya göre ödeme hizmeti sağlayıcısıdır, m.14/1 izni ödeme kuruluşları içindir. m.21/1 hatırlatması, bankalara 6493 uygulanmazmış okumasını önler.
4. **Mimari karar riski.** Başlık tek başına yasağı ve izni söyler; kural kesin doğduğunda yanıt `require_human_review` der. PSP kullanan mağaza için kural doğmaz.

Bloklamayan öneriler (uygulanırsa `surum` artar, özet değişir, inceleme yenilenir):

- "İzin sahibiyseniz bu yükümlülük karşılanmıştır" yerine "İzniniz sunduğunuz hizmeti kapsıyorsa bu yükümlülük karşılanmıştır" yazılsın. Kanun bazı şartları hizmet türüne göre ayırır (m.14/2-ç, 14/A); iznin türle sınırlı olup olmadığı Kanunda yazmaz ve yönetmelik okunmamıştır.
- m.12/2-h istisnasının özetine ticari anlaşma koşulu eklensin (alıntıda var, özette yok).

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 12–16, 14/A, 21, 28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 5)

- İnceleyen: claude-opus-5-6 (2026-12-22); kuralı, önceki inceleme notlarını ve surum 5 düzeltmesini yazan ajanlardan bağımsızdır.
- Kapsam: surum 4'ten sonra değişen yerler (ilk üç cümle, "bu izin aranmaz", "İzniniz sunduğunuz hizmeti kapsıyorsa …", m.12/2-h özeti, çıkarılan iki ayraç) ve bunların kuralın bütünüyle tutarlılığı.
- İncelenen özet: `ccb8d888c0765b54d17d630ca8cb8e6113c3c663b0d0d57e87aaa0772ee13b70` (`kurallar.mjs --ozet` çıktısı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kanun metnine sadakat.** İlk üç cümle sırayla 6493 m.13/2, m.13/1 ve m.14/1'i aktarır; sağlayıcı listesi eksiksizdir. m.12/2-h özeti ticari anlaşma koşulunu da taşır. On bir alıntının onu tohumda birebir vardır; m.13/1 alıntısı yalnız boşlukta ayrılır.
2. **İzin cümlesi.** "İzniniz sunduğunuz hizmeti kapsıyorsa" koşulludur: iznin hizmet türüyle sınırlı olduğunu iddia etmez, sınırlıysa da ajanı yanıltmaz. Kanun bazı şartları türe göre ayırır (m.14/2-ç, 14/A); yönetmelik okunmamıştır.
3. **"Banka" sözü.** TCMB olduğu başlıkta, ilk cümlede ve m.3 alıntısında yazar; 5411'deki bankalar ayrı cümlede anlatılır. Çıkarılan ayraç boşluk bırakmaz.
4. **Mimari karar riski.** "bu izin aranmaz" yalnız m.14/1 iznini söyler; istisna somut olgulara ve m.12/5 yetkisine bağlı kalır. PSP kullanan mağaza için kural doğmaz.

Bloklamayan öneri (kural metninde değil, tetiği besleyen `odeme_hizmeti_sunma` açıklamasında): açıklama, fonların tutulmasını ya da aktarılmasını da şart koşar. Ödeme emri başlatma ve hesap bilgisi hizmeti ise fon tutulmasa da ödeme hizmetidir (m.12/1-f, g; 14/A). Bu hizmeti sunan proje `false` yazarsa kural dönmez.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 12–16, 14/A, 21, 28; `kural-dogrula` ağsız koşu: DEĞİŞMEDİ. Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ve Bankanın yönetmeliği okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 6)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 6 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Karar, yazanın raporu ve denetim raporu okunmadan verildi; ikisi sonra okundu, karar değişmedi.
- Kapsam: surum 5'ten sonra yalnız `yukumluluk` ve bir istisna özeti değişti (alan karşılaştırmasıyla görüldü): banka ve kredi kartı ayrığı, tüzel kişide ceza ve iş yerinin kapatılması eklendi; m.14/1, istisna, m.12/5 ve m.28/2 cümleleri kısaldı, "bu kural onun için doğmaz" sözü çıktı. Kuralın bütünü yerel Kanun metniyle cümle cümle karşılaştırıldı.
- İncelenen özet: `4f6eb01c4a964a1c664f76186adb2159e21e0c0b7d5b3ca72fc0e31ceb5638d2` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Karar (bu bölüm): **onay**. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kart cümlesi Kanuna uyuyor.** 6493 m.24/1, banka ve kredi kartlarında 5464 sayılı Kanunda ve düzenlemelerinde yer alan hususlara 6493'ü uygulamaz. 5464 m.4 kart çıkarma ve üye işyeri anlaşması için Bankacılık Düzenleme ve Denetleme Kurulunun iznini arar. m.38 izinsiz kredi kartı çıkarmayı ve üye işyeri anlaşması yapmayı suç sayar, banka kartını saymaz; metnin "kredi kartı" demesi bu yüzden yerindedir.
2. **TCMB izni gözden kaçmıyor.** "Öteki ödeme hizmetlerinde (ör. para transferi) TCMB izni yine aranır" cümlesi, kartla topladığı parayı satıcılara aktaran projenin m.14/1 iznini atlamasını önler (m.12/1-b).
3. **5464'ün kendi istisnası sonucu değiştirmiyor.** 5464 m.2/2, kendi işyerleriyle sınırlı vadeli satış kartını ve önceden belirlenen tutarla sınırlı kartı kapsam dışı tutar. İlki 6493 m.12/2-h istisnasına girer, o projede kural doğmaz; ikincisi kredi kartı değildir.
4. **Kısaltmalar unsur düşürmedi.** İstisnaya giren hizmette izin aranmaz. (b) ve (h) işlemleri Bankanın belirleyeceği seviyeye ulaşırsa ödeme hizmeti sayılabilir (m.12/5). Cezanın görevlilere verilmesi m.28/1–2'de, iş yerinin kapatılması m.28/3'tedir.

Doğrulanamayan nokta: iki iznin uygulamadaki sınırı (ör. ödeme kuruluşunun alt üye işyeriyle yaptığı sözleşme) TCMB ve BDDK düzenlemelerindedir, metinleri yerelde yoktur. Kural `lisans_gerektirir: true` taşıdığı için yanıt insan incelemesi ister.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.16, 21, 24; 5464 m.4, 38. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde ayrıca izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.1–3, 12–17, 14/A, 21, 24, 27, 28, 37, geçici m.1–3; 5464 m.1–7, 35–42. Kuralın 11 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; m.13/1 alıntısı liste satırlarını birleştirir, yalnız boşlukta ayrılır; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi; 2026-12-15 sonrası değişiklikler ile TCMB ve BDDK düzenlemeleri okunmadı.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 7)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 7 metnini yazan ajandan da, denetimde öneriyi yazan ajandan da ayrıdır. Denetim raporu bulguların kaynağı olarak baştan okundu. Yazanın gerekçesi (commit iletisi ve testteki açıklamalar) karardan sonra okundu, karar değişmedi; yazanın bu göreve ait raporu o sırada yoktu.
- Kapsam: surum 6'dan sonra yalnız `yukumluluk` ve iki istisna özeti değişti (alan karşılaştırmasıyla görüldü): ödeme aracının kabulü, (b) ve (h) istisnalarında yıllık rapor, dijital cüzdan ve sınırlı ağ ölçütü eklendi; çıkan söz yok. Kuralın bütünü Kanunla, yeni cümleler dayandıkları yönetmelik maddesinin tamamıyla karşılaştırıldı.
- İncelenen özet: `08b8da9af481b08c42b5ce359eedbdd4e835f60ea4ae9666ec4055d3ed9b8048` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **Kabul cümlesi olasılık bildiriyor, kesin hüküm vermiyor.** 6493 m.12/1-c ödeme aracının kabulünü ödeme hizmeti sayar; Yönetmelik m.3/1-ğğ onu iş yerine fon transferiyle sonuçlanan ve iş yeriyle anlaşmayı da içeren hizmet diye tanımlar. 5464'te ve düzenlemelerinde yer alan hususlarda ne Kanun (m.24/1) ne Yönetmelik (m.83/4) uygulanır. surum 6 notunda doğrulanamayan nokta diye yazılan sınırın TCMB yanı artık okundu, BDDK yanı hâlâ yerelde yok; "olabilir" sözü bu yüzden yerindedir. Cümle izni yüklemiyor, projenin yalnız BDDK'ya bakıp TCMB'yi atlamasını önlüyor.
2. **Yıllık raporun yükümlüsü, eşiği ve zamanı doğru.** Yönetmelik m.82/1 yalnız m.12/2'nin (b) ve (h) bentlerindeki faaliyeti yürüten hizmet sağlayıcıyı yükümlü tutar: son on iki ayın işlem tutarı elli milyon Türk lirasını aşarsa, her yıl ocak ayında. Teknik hizmet gibi öbür istisnalara rapor yüklenmiyor.
3. **Dijital cüzdanın öznesi ödeme hizmeti sağlayıcısıdır.** Yönetmelik m.4/A-1 hizmeti ona açar ve yalnız sağlayıcının kendi hesabının ve aracının tanımlandığı uygulamayı cüzdan saymaz; metindeki "başka sağlayıcıların" sözü bunu karşılıyor. "Kural olarak" sözü, hassas veriyi iş yeri ya da sağlayıcı adına saklayanı (m.4/A-6) ve saklı tutulan istisnaları (m.4/A-7) dışarıda bırakıyor.
4. **Sınırlı ağ ölçütü Yönetmelik m.4/14'ün sözüdür:** sözleşmeyle eklenen bütün iş yerlerinde geçerli olacak biçimde tasarlanan araç (h) istisnasına girmez.
5. **Ceza Kanuna bağlı kaldı.** 6493 m.28/1–3 ve 5464 m.38 izinsiz faaliyeti cezalandırır; yeni yönetmelik cümlelerinin hiçbiri ceza cümlesine bağlanmadı.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.16, 21, 24; 5464 m.4, 38; Yönetmelik m.3, 4, 4/A, 82. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.1–3, 12–16, 18–34; 5464 m.1–4, 37, 38. Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik (`tr://yonetmelik/39080`, 2026-12-22'de kapıdan alınan metin, işlenmiş son değişiklik 28/3/2025-32855): m.1–5, 4/A, 10, 18, 19, 82, 83. Kopyada eksik üç değişiklik (31/12/2025, 19/3/2026, 4/9/2026: m.34, 35, 36/A, 41, m.83'e altıncı fıkra) metnin andığı maddelere dokunmuyor; bu bilgi ikincil kaynaktandır. Kuralın 11 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22

## Bağımsız yeniden inceleme (surum 8)

- İnceleyen: claude-opus-5-6 (2026-12-22); surum 8 metnini yazan ajandan ayrıdır. Bulgu da öneri de yazarın kendi taramasındandır, inceleyenin payı yoktur. Surum 7'yi onaylayan da bu inceleyendir: listeyi açık bırakan "vb." sözünü o turda bulgu yazmamıştı. Karar, yazarın raporları okunmadan verildi; sonra okundular, karar değişmedi.
- Kapsam: surum 7'den sonra yalnız teknik hizmet istisnasının özeti değişti (alan karşılaştırmasıyla görüldü): hizmetler m.12/2-ğ'de sayılanlara bağlandı, fon koşulu açık yazıldı, ödeme emri başlatma ile hesap bilgisi hizmetinin ödeme hizmeti olduğu eklendi. Yeni cümleler 6493 m.12'nin tamamıyla ve Yönetmelikle karşılaştırıldı.
- İncelenen özet: `1009390a22f52608da05d940729e24cd7dfda452fc4f91040f5fe55789f69c26` (`kurallar.mjs --ozet` çıktısı; README'deki tarifle ayrıca hesaplandı).
- Sonuç: onay. Durum en çok `ajan_incelemeli` kalır; bu not hukuki görüş değildir ve hukukçu onayı yerine geçmez.

Gerekçe:

1. **İstisnanın bütün koşulları metinde.** m.12/2-ğ üç şey arar: hizmeti teknik hizmet sağlayan sunacak, hizmet bentte sayılan türden olacak, sağlayan işlemin hiçbir anında fonun sahibi olmayacak. Eski metindeki "vb." listeyi açık bırakıyordu; yeni metin "m.12/2-ğ'de sayılan" diyor ve örnekleri "ör." ile veriyor. Örneklerin hepsi bentte var.
2. **Fon tutmamak tek başına istisna değil.** Kanun ödeme emri başlatmayı (m.12/1-f) ve hesap bilgilerinin toplu sunulmasını (m.12/1-g) ödeme hizmeti sayar, ikisinde de fon tutma koşulu aramaz. Yönetmelik iki terimi bu bentlere göndererek tanımlar (m.3/1-ıı, r); ödeme emri başlatma sağlayıcısına gönderenin fonunu kendi nezdinde tutmayı ayrıca yasaklar (m.60/3-a). "Fon tutulmasa da ödeme hizmetidir" sözü bu yüzden doğru.
3. **Söz istisnayı gereğinden çok daraltmıyor.** Lisanslı sağlayıcıya yalnız bentte sayılan teknik hizmeti veren proje istisnada kalıyor, çünkü ödeme hizmetini sunan o değil. Hangi işlemin ödeme emri başlatma sayılmadığını Yönetmelik m.4/16 söyler; kural terimi kullanıyor, kendi tanımını yazmıyor.
4. **Kalan metin değişmedi;** surum 7 bölümünde Kanun ve Yönetmelikle karşılaştırılmıştı. Yeni cümleler onunla, dijital cüzdan cümlesiyle de çelişmiyor.

Yeni öneri yok.

Metinde anılan ama dayanaklarda olmayan maddeler: 6493 m.16, 21, 24; 5464 m.4, 38; Yönetmelik m.3, 4, 4/A, 82. Bunlar değişirse kuralın parmak izi bunu göstermez; kaynak nöbetinde izlenmeleri gerekir. Yeni anılan m.12/1-f ve g bu listede değil: parmak izi maddenin bütününden hesaplanır, m.12 de dayanaklardadır.

Bakılan kaynaklar: yerel CC0 tohum (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169aeac1`, görüntü tarihi 2026-12-15): 6493 m.3, 12–14, 24. 2026-12-22'de kapıdan alınan metin: Ödeme Hizmetleri ve Elektronik Para İhracı ile Ödeme Hizmeti Sağlayıcıları Hakkında Yönetmelik (`tr://yonetmelik/39080`, işlenmiş son değişiklik 28/3/2025-32855) m.3, 4, 4/A, 59–61. Kopyada eksik üç değişiklik (31/12/2025, 19/3/2026, 4/9/2026) bu maddelere dokunmuyor; bu bilgi ikincil kaynaktandır. Kuralın 11 alıntısının hepsi anılan maddede birebir bulundu (salt okunur karşılaştırma; `kural-dogrula` ve test koşulmadı). Hiçbir siteye gidilmedi.

Model: claude-opus-5-6 · Tarih: 2026-12-22
