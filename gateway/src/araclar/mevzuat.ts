// `mevzuat_ara` ve `mevzuat_getir` (Task 15).
//
// --- mevzuat_ara (federasyon) ------------------------------------------------------------------------------------------------
// Bedesten `mevzuat_ara` çağrılır; mevzuat.gov.tr `ara` YEDEKTİR (`yedekAra`): yalnız Bedesten de (hata ya da boş) arşiv de sonuç vermediyse bir kez sorulur, yanıt verirse `zarflariBirlestir` ile birleşir. Kovası Resmî
// Gazete ile ortaktır ve 3 saniyede bir istek alır: Bedesten ya da arşiv sonuç verdiyse hiç beklenmez. Yedek yanıt vermezse yanıt, kaynak kapalıykenkiyle aynıdır (yalnız `yedek:` notu eklenir).
//   - mevzuat.gov.tr türü: `tur` verilmezse `tur=1` (Kanun) ve `sorgu_yorumu`na not düşer. `tur` verilirse manifestin `tur_esleme` alanından (anahtar: tür adı
//     slug'ı → 1–99 kod) okunur; eşleme yoksa yalnız Kanun (`kanun` → 1) eşlenir, başka tür için mevzuat.gov.tr SORGULANMAZ (yanlış türün sonuçları dönmesin)
//     ve bu notlanır. Bedesten'e `tur`, ölçülen tür sözlüğüyle (`mevzuat-turleri.ts`; docs/olcum/2026-12-mevzuat-turleri.json) kodlara çevrilerek gider (`Kanun` → `KANUN`,
//     `Yönetmelik` → dört yönetmelik kodu); sözlükte olmayan ad olduğu gibi iletilir ve notlanır.
//   - Yalnız `mevzuat_no`: mevzuat.gov.tr numarayla aranamaz, yalnız Bedesten sorgulanır. `ifade` ile birlikte verilirse mevzuat.gov.tr sonuçları numarayla
//     istemcide süzülür (`istemci_tarafi_suzme`: yalnız getirilen sayfa süzülür; boş kalırsa "yok" değil `indeks_yok`).
//   - Tekilleştirme (`mevzuatTekillestir`): anahtar `(mevzuat_no, tür)`. İki kaynağın tür sözlüğü farklı olduğundan (Bedesten metin, mevzuat.gov.tr kod) tür
//     Kanun ise ortak "kanun"dur (`tr://kanun/` adresi ya da `Kanun`/`1` türü); Kanun dışında yalnız tür metni (Türkçe küçük harf) eşitse birleşir; tür okunamadıysa
//     (`""`) birleşmez. YALNIZ farklı kaynaklar birleşir. RG tarihi eşit (ya da biri boş) ise tek kayıt: ilk kayıt (plan sırası: Bedesten) kalır, boş alanlar diğerinden
//     tamamlanır. RG tarihleri FARKLI ise iki kayıt da döner ve `kaynaklar_celisiyor` uyarısı eklenir (`ajanIpucu` → `require_human_review`).
//   - Bedesten'de sıra numara → ad → belge metnidir (`canliAra`): çoğu çağrı tek istekte biter, en çok üç istek gider (kurum kısaltması taşıyan ifadede açık ad için bir istek daha, yalnız kısaltmayla ad araması boş dönünce) ve nerede arandığını `arama_yolu:` notu söyler. İfadeden numarayı ve adı `mevzuat-adi.ts` okur.
//     `mevzuat_no` ile `ifade` birlikteyse numara aranır, bulunan belgenin adı ifadeyle karşılaştırılır; ifade işleçliyse ya da `icerik: true` ise numara süzgeçtir, ifade o belgede aranır.
//   - Tebliğin kendi numarası `mevzuat_no` değildir, adında yazar (`(SERİ NO:310)`): `phrase`te adla birlikte aranır (`seriyle`). Kararınki adında ya da Cumhurbaşkanı kararının `mevzuat_no`sundadır, ikisi de denenir
//     (`yoluylaAra`).
//   - Adı kaynakta şapkalı kayıtlı mevzuat (`CEZAÎ KONULARDA…`) şapkasız ifadeyle gelmez: metin araması, şapka taşıyabilecek sözcükler olmadan bir kez yinelenir (`metindeAra`). 0 sonuç dar ifadeden gelmiş
//     olabilecekse `sorgu_dar_olabilir` düşer. Bulunamayan ifade açılmamış bir kısaltma taşıyor ya da hiç Türkçe karakter taşımıyorsa `yazim:` notu ne yazılacağını söyler.
//   - Konu aramasının 1. sayfasında, bitmiş zarfa en sonda `yakin_maddeler` eklenir (`yakin-maddeler.ts`): kanunların öbür eşleşen maddeleri arşivin aynı sorgusundan gelir (`kanunIci`), `kanun_dili` verildiyse asıl
//     arşiv araması bittikten sonra ikinci bir arama yapılır: D1 sorguları sıraya koyar, koşut başlasaydı asıl aramanın süresini yerdi. `sonuclar`, `uyari` ve ipucu bunlardan etkilenmez; alan yazılmayan yanıt, alan hiç yokmuş gibidir.
//   - Bilinmeyen söylenir: konu maddelerde aranamadıysa (arşiv kapalı, aranan türden metin yok ya da az, okuma hakkı dolu) `konu_aranmadi` (`konuAranmadi`); kanun araması boş döndüyse `mevzuat_getir`in sözü ve `eslesme_belirsiz`
//     (`bosKanunNotlari`); canlı arama künye vermeyip arşiv başka belgeler verdiyse `eslesme_belirsiz` (`arananGelmedi`); arşivdeki kayıt kısmiyse, gece takibi bekleyen değişiklik gördüyse ya da bakamadıysa `bayat_veri`
//     (`arsivinTazeligi`, `alinti-tazeligi.ts`). Metnin yaşı ölçüt değildir: takip yalnız değiştiğini gördüğü mevzuatı yeniler.
//
// --- mevzuat_getir (zincir) --------------------------------------------------------------------------------------------------
// Hedef tür: `tr://kanun/…` (ve `mevzuat_no` girdisi) Kanun'dur; `tr://yonetmelik|teblig|cbk|khk/<mevzuat_no>[/m<madde>]` Task 6'da eklendi. Kanun dışı türlerde adım 1 numarayı tür
// kodlarıyla (`mevzuat-turleri.ts` `HEDEF_TUR_KODLARI`; `yonetmelik` dört Bedesten türüdür) birlikte arar (aynı numara farklı türlerde bulunabilir: KHK 375 / Kanun 375).
// mevzuat.gov.tr yedeği kanun dışı türlerde BAŞLIK ARAMASI YAPMAZ: Bedesten künyesinin kendi koordinatları (tür kodunun
// sayısal karşılığı, tertip, numara; mevzuat.gov.tr `MevzuatTur`/`MevzuatTertip`/`MevzuatNo` ile aynıdır) doğrudan `metin`e verilir. Bu yol canlıda yalnız yönetmelikte (`KKY`) ölçüldü
// (28 Aralık 2026, `guncel-metin.ts`); tertip yoksa ya da numara `GOV_METIN_NO_AZAMI_HANE` (9) haneyi aşarsa denenmez ve sonuç `kaynak_erisilemedi` olur (`govYedekKoordinati`). 9 hane, ölçülen en uzun yönetmelik numarasıdır (200915478) ve
// BU PROJENİN `metin` istek sözleşmesinin sınırıdır (mevzuat.gov.tr'nin ölçülmüş sınırı değil; bkz. `GOV_METIN_NO_AZAMI_HANE`); ölçülen 8 haneli (20112226) ve 9 haneli numaralar için yedek denenir.
// Dört yönetmelik kodunun (`YONETMELIK`, `CB_YONETMELIK`, `KKY`, `UY`) TEK `mevzuatTurList` isteğinde birlikte gönderilmesi de ölçülmedi (en çok iki kod birlikte ölçüldü):
// docs/olcum/2026-12-mevzuat-turleri.json `dogrulanmadi`; canlı denemede (plan Task 10 Adım 2) dört koddan birer numara sınanır.
//
// Yürürlükten kaldırılmış mevzuat (`tr://mulga/<no>`). ÖLÇÜLDÜ (canlı, 2026-12-22): `MULGA` 124, `MULGA_KHK` 21, `MULGA_CBK` 23 kayıt, aralarında yinelenen numara yok; 124 `MULGA` kaydının 61'inin yürürlükte Kanun
// kaydı yoktur (818, 765, 743 …), 63'ününki ayrı bir kayıttır (506). Süzgeçsiz Kanun araması aynı numaranın bütün türlerini tek yanıtta getirir: Kanun kaydı yoksa o yanıttaki mülga KANUN kaydı döner, ek arama
// yapılmaz (KHK ve CBK isteğinde de kendi türünün mülga kaydı). Başka türün mülga kaydı cevap değildir, yalnız adresi söylenir. Mülga belge `mulga_mevzuat` uyarısı taşır (`auto_proceed` olmaz); arşive gitmez ve
// arşivden sunulmaz: orada aynı numaralı yürürlükteki kanunla karışırdı.
// Mülga belgede tek madde, belgedeki BÜTÜN eski metinleriyle döner (`mulga-metin.ts`; 765 m.448'in üç metni var), en yenisi önce. Madde ağacı sorulmaz: düğümü komşusunun numarasını taşıyabilir (1412'de 394/a),
// 1086'nınki boştur. Bulunamayan madde hiçbir koşulda `sonuc_yok` değildir. Aynı aramada o kanunun mülga kaydı da geldiyse notta adresi söylenir: yürürlükteki kanunda yalnız kaldırıldığı yazan maddede (506 m.26)
// ve orada hiç bulunamayan maddede (2004 m.179/B). Metin de hüküm de değişmez.
//
// Numarası ortak kayıtlar. ÖLÇÜLDÜ (yerel tohum, 2026-12-22): kanun numaraları 1960'ta baştan başladı, 14 numarayı iki ayrı Kanun kaydı taşıyor (657, 3201, 4483 …). `tr://` adresi olan (yeni seri) önce, öbürü sonra
// okunur; "yok" ancak hepsine bakılınca denir (`kayitlardaAra`). Not kayıtların adını ve dönen metnin hangisinin olduğunu yazar. Yanıt `eslesme_belirsiz` taşır; yalnız `tr://` adresiyle istenip o adresin tek başına gösterdiği kanunda
// bulunan metinde taşımaz. İki yönetmelik türünün aynı numarası için de aynısı geçerlidir (adres türü ayırmaz: uyarı hep düşer).
//   - 14 numarada ikinci kanun kaynakta hiç yok (`KAYNAKTA_OLMAYAN_ADAS`): bulunmayan maddeye "yok" denmez. Kaynakta yalnız eski kanunun kaldırılmış hükümleri varsa (6763, 7163) o belge istenen kanunmuş gibi verilmez.
//   - Kaldırılmış hükümlerin belgesi başka bir kanununsa (6570: bugün İstanbul Tahkim Merkezi, eskiden Gayrimenkul Kiraları Kanunu) o da adaştır.
//
// Metnin tarihi. ÖLÇÜLDÜ (2026-12-22): kaynağın madde listesi (ağaç) ile tam metni aynı gün yazılmıyor. 1512'nin listesi 10/5/2023'te kalmış: 2025'te kaldırılan m.157 orada 2008 metniyle duruyor, tam metinde 16/7/2026 değişikliği
// bile var. 177 sayılı CBK'nın listesi ise kök tarihinden (7/5/2026) sonraki 31/10/2026 değişikliğini taşıyor. Kök tarihi düğümün tazeliğini iki yönde de göstermez: tek madde ÖNCE TAM METİNDEN alınır, listeden dönen metin her
// türde `metin_eski_olabilir` taşır.
// Kaynak kurum yönetmeliklerini ve tebliğleri hiç güncel tutmuyor (listelerinin kök tarihi yalnız toplu yükleme günleri: 2/3/2023, 6/4/2023, 13/5/2025), Cumhurbaşkanı yönetmeliğinde de değişiklik eksik kalabiliyor (200713012):
// bunların metni her yolda `metin_eski_olabilir` taşır. Not, metne işlenmiş son değişikliğin gününü söyler (`metin-tarihi.ts`).
// Bu yüzden yönetmelik ve tebliğde mevzuat.gov.tr'nin metni Bedesten'inkiyle BİRLİKTE istenir (`govMetniIste`; en çok `YEDEK_AZAMI_MS` beklenir, geç gelen yanıt da 12 saat saklanır) ve `guncel-metin.ts` seçer (`metniSec`). ÖLÇÜLDÜ
// (28 Aralık 2026): 20237 Bedesten'de 10/8/2024-32628'de kalmış, mevzuat.gov.tr'de 24/5/2025-32909 da işlenmiş.
//   - mevzuat.gov.tr seçilirse madde, `sorgu`, `depth`, imleç ve arşive yazma o metinle yürür; künye Bedesten'indir. Metnin kaynağını «metin mevzuat.gov.tr'den alındı» notu söyler, `bedesten_metin_servisi_yok` düşmez.
//   - Bedesten'inki kalırsa nedeni nottadır. mevzuat.gov.tr okunamadıysa o metin arşivdeki kaydın yerine geçmez (kayıt mevzuat.gov.tr'den alınmış daha yeni metin olabilir) ve onda bulunmayan maddeye «yok» denmez.
//   - Sayfanın başlığı aranan mevzuatın adı değilse (`ayniMevzuatMi`) metin kullanılmaz. Başında «yürürlükten kaldırılmıştır» yazıyorsa söz nota geçer, hangi metin dönerse dönsün.
//   - Kanun, KHK, CBK ve mülga mevzuatta ek istek gitmez.
//
// Tek 50 sn bütçesi altında ardışık adımlar; her adım `kaynaklar_durumu`na yazılır (`bedesten`/`mevzuat_gov` girişleri adım sırasıyla; adımın adı
// `sorgu_yorumu.notlar`ta `adim: <kaynak>.<islem> …`). Bedesten adımları aynı gün okunmuş yanıtı önbellekten alır (`kaynak-onbellek.ts`; not alınma anını taşır) ve önbellekle yalnız BULUNAN verilir: sonuç `sonuc_var`
// değilse zincir, önbellekten gelen parçalar canlıdan alınarak bir kez daha yürür (`mevzuatGetirZarfi`). Aşağıdaki yokluk ve hata kuralları bu yüzden hep canlı yanıta uygulanır.
//   1. Bedesten `mevzuat_ara(mevzuat_no)` → numarası eşleşen KANUN kayıtları (`mevzuat_id`, `ad`, `gerekce_id`); 2–4. adımlar kayıt başına yürür. Parça `parcaKarari` ile (zarflariBirlestir kuralı)
//      değerlendirilir: engel sonrası boş, bozuk kanarya, tavan ve `toplam > 0` ama öğe yok HATADIR. Kanun yoksa `sonuc_yok` YALNIZ sağlıklı ve tam sayfada
//      (toplam = öğe sayısı, kanarya bozuk değil, yakın engel yok); kesik sayfada ya da bozuk kanaryada `kaynak_erisilemedi(indeks_yok)`, yakın engelde `kaynak_erisilemedi(hiz_siniri)`, ikisi de + `eslesme_belirsiz`.
//      Kanunun yerine yürürlükten kaldırılmış kaydı da ancak sağlıklı ve tam sayfada verilir. Listede duran kayıt her durumda kullanılır.
//      Kanun dışı türlerde numarası eşleşen kaydın türü okunamadıysa (`tur: ""`) da aynı sonuç verilir (not: "türleri okunamadı"): o kayıt hedef türde olabilir, yokluk söylenmez.
//      Kanun isteğinde `sonuc_yok` da kesin değildir: kaynak bazı kaldırılmış kanunları hiç taşımaz (3182, 4389, 5680). Yanıt `eslesme_belirsiz` taşır (`auto_proceed` olmaz), not nedenini söyler. Öbür türlerin "yok"u uyarı
//      taşımaz.
//      Tür değeri kod (büyük/küçük harf fark etmez) ya da sayısal kod (`7`) olabilir (`hedefTuruMu`).
//      Arama hatalıysa: `kaynak_erisilemedi`; mevzuat.gov.tr denenmez (tertip aramadan gelir ve arama için kanun adı gerekir).
//   2. Bedesten `mevzuat_metni`: mevzuatın tam metni. `madde` varsa ondan ayıklanır (`tamMetindenAyikla`; not düşer): metin maddenin kenar başlığıyla başlar, sonda kalan sonraki kenar ve bölüm başlıkları atılır
//      (`kenar-basligi.ts`). Madde bulundu ve kanunun madde sırasına oturuyorsa cevap odur, başka istek atılmaz. Metin alındıysa madde bulunamasa da 4. adıma geçilmez.
//      Maddenin dipnotları (`[40]` imlerinin kanunun sonundaki tanımları, `dipnot.ts`) her yolda metnin sonuna eklenir: bir fıkranın iptal edildiğini yalnız dipnot söyleyebilir (HMK m.326/2). Kenar başlığındaki im de
//      maddenindir: 5015 m.19'un cezası bugün kaç liradır, onu başlığın dipnotu söyler. Önceki maddede ayraçlı geçen dipnotun satır sonundaki ayraçsız numarası da imdir
//      (TBK m.344: `II. Belirlenmesi2[3][4]`; 1136 m.29: `… md.)13`). İptal bildiren ya da açıklaması alınamayan dipnot notta söylenir, ipucu en az `proceed_with_caveat` olur (`dipnotluMadde`).
//      Bulunan maddenin notları her yolda (tam metin, liste, arşiv) aynıdır: kanundaki yazımı (41/I istendi, 41/İ bulundu), ortak başlığın maddeleri, yürütme maddesinden ayrılan cetvelin boyu ve
//      `tr://` adresi (yalnız yine bu maddeyi açıyorsa).
//   3. Madde tam metinden alınamadıysa (metin gelmedi; madde bulunamadı; metinde başlık tanınmadı; bulunan madde kanunun sırasına oturmuyor): Bedesten `madde_agaci` → düğüm (`madde_no` normalleştirilerek) → `madde_getir`
//      (`agactanMadde`). Liste yalnız yedektir: eski olabilir (yukarıda); harfli maddenin genellikle düğümü yoktur, olduğunda da harfsiz numarayı taşır (HMK 183/A → 183); metin komşu maddeyi de içerebilir (ÖLÇÜLDÜ:
//      docs/olcum/2026-12-22-bedesten-madde-agaci.md). Düğüm ancak numarayı tek başına taşıyorsa (`dugumSec`) ve metni istenen maddenin başlığıyla başlıyorsa kullanılır; metin maddenin bittiği yerde kesilir (`dugumdenMadde`).
//      Eski baskıları adaptör eler. Ağaç madde sırasıyla gelmez: sıradan sonuç çıkarılmaz. Düğüm dipnot tanımlarının bir bölümünü sessizce atlar: eksikler notta söylenir, tam metnin tanımları ona yazılmaz (dipnot numaraları iki
//      belgede farklı olabilir, 213 m.353: 122–125 ve 123–126).
//      Liste de vermiyorsa tam metinde bulunan ama kanunun sırasına oturmayan madde (alıntı ya da eklenmiş başka düzenleme) `eslesme_belirsiz` ile döner.
//      Önekli maddenin (ek, geçici, muvakkat, mükerrer) listede düğümü yoktur: liste sorulmaz, yalnız tam metinden alınır (`onekli-madde.ts`).
//   4. Bedesten'in tam metni alınamadıysa ve liste de maddeyi vermiyorsa: mevzuat.gov.tr `ara(ifade=kanun adı, tur=1)` → kayıt (`tur`, `tertip`) → `metin` → (madde varsa) aynı ayıklama. `bedesten_metin_servisi_yok` uyarısı YALNIZ
//      burada eklenir (künye hep Bedesten'indir; `scripts/kural-dogrula/kapi.mjs` metnin kaynağını bu uyarıdan ya da «metin mevzuat.gov.tr'den alındı» notundan anlar). Yönetmelik ve tebliğde metin 2. adımda istenmiştir,
//      ikinci kez istenmez; adı doğrulanırsa listeden önce gelir, doğrulanmazsa (`ayniMevzuatMi`) listeden sonra ve `eslesme_belirsiz` ile döner.
//   5. `fikra` (ya da tr_uri'deki fıkra/bent): madde metninin tamamı döner, not istenen fıkranın (bendin) metnini verir (`fikra.ts`). Numaralı maddede o fıkra yoksa `fikra_yok` + son fıkranın numarası; fıkralar kesin
//      ayrılamıyorsa (numarasız madde, bozuk sıra, mülga belge) `fikra_duzeyi_desteklenmiyor` + nedeni. Metin eski olabiliyorsa (`metin_eski_olabilir`, önbellek, arşiv) olmayan fıkranın sonradan eklenmiş olabileceği söylenir.
//   6. `gerekce=true`: `gerekce_id` doluysa Bedesten `gerekce_getir` ayrı `Belge` (rol `gerekce`); boşsa nota "gerekçe kaydı yok". Gerekçe hatalıysa ana belge kalır
//      (hata `kaynaklar_durumu`nda). Gerekçe de aynı `depth`/`sorgu`/`max_tokens` ile indirgenir (bir kanunun gerekçesi yüzlerce KB olabilir); `depth` yazılmadıysa
//      gerekçede yalnız `sorgu`ya bakılır: tek madde istemek gerekçenin tamamını istemek değildir (not düşer).
//      `gerekce=true` ile `devam_imleci` verilirse imleç GEREKÇEYE aittir: ana belge yeniden getirilmez, yalnız gerekçe döner (bir çağrıda tek imleç var).
//   7. Metin alınamadıysa (yürürlükteki mevzuat): bir adım hatalıysa `kaynak_erisilemedi` (sebep: son hatalı adımın sebebi). `sonuc_yok` YALNIZ KANITLI yokluktur: tam metin (Bedesten; o alınamadıysa mevzuat.gov.tr) taranmış ve
//      istenen harfsiz numara, sağlıklı madde ağacındaki (tavanlı/bozuk değil; yalnız boşsa kendi yürütme maddesiyle biten metin yeter) ve metindeki en büyük madde numarasından büyüktür (`tamMetindenMadde`; `eslesme_belirsiz` yine eklenir) ve numarayı taşıyan her kayıtta böyledir. Kanunun içinde kalan
//      numara, harfli madde ya da önekli madde (son maddeden büyük `mükerrer N` dışında) bulunamazsa, mevzuat.gov.tr başlık araması kaydı bulamazsa (başlık, numarayla aranamaz; sayfa da kesik olabilir) ya da kanıt eksikse (boş ağaç, bozuk kanarya) hatalı adım yoksa
//      bile `kaynak_erisilemedi(indeks_yok)` + `eslesme_belirsiz` (Task 14 `kunyeAra` kuralı). Ayıklayıcı sınırı aşıldıysa ya da metinde hiç madde başlığı tanınmadıysa `kaynak_erisilemedi(ayristirma)`.
//   8. Başarılı her belgenin ORİJİNALİ (ayıklanmamış tam metin dahil) `hamYaz` ile arka planda arşive gider (manifest izin veriyorsa); hata yutulur, günlüğe
//      yalnız sabit satır düşer. Künyeler `kunyeKaydet` ile arka planda önbelleğe yazılır. Ham yazma başarılıysa belge arşiv kuyruğuna da gider (Görev 10, `hamYazVeKuyrukla`):
//      Bedesten `mevzuat_metni` ve mevzuat.gov.tr `metin` (madde istenmiş olsa da) `tam`; gerekçe ve madde listesinden alınan madde kuyruğa GİRMEZ (yalnız ham): liste eski olabilir, arşivden bugünün tarihiyle dönerdi.
//      Yani her madde isteği kanunun tamamını kuyruğa verir; özeti aynı kalan metin D1'e yeniden yazılmaz (`arsiv/sicak-depo.ts` `belgeYaz`).
//   9. Tek madde döndüyse (ilk sayfa) ana belgeye `karar_dagilimi` eklenir: arşivde o maddeyi anan kararların sayımı (`dagilimEkle`). Yanıt bittikten sonra okunur (sayılacak kanun ve maddenin yazımı ancak metin gelince bilinir); süresi dolar ya da okunamazsa madde olduğu gibi döner,
//      alan `null` kalır ve not nedenini söyler. `uyari` ve ipucu değişmez: sayımın yokluğu maddenin kendisini kuşkulu yapmaz.
// Gösterilen her belgenin `ham_sha256`sı dönen METNİN (tek maddede dipnotlarıyla) özetidir (`metinOzetli`): devam imleci belge kimliğine (`sha`) bağlıdır. Tam kanunun özeti kullanılsaydı farklı maddelerin imleçleri
// birbirine karışırdı, düğümünki kullanılsaydı dipnotları eksik gelen sayfa sessizce kayardı, ham baytlarınki kullanılsaydı metni aynı kalan sayfanın baytı oynayınca (sayfadaki saat, oturum anahtarı) imleç reddedilirdi.
// Arşive giden ham belge kendi baytlarının özetini taşır.

import { veriKaynaklari } from "../resmi-veri/kaynaklar";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { adYazimi, aramaIfadesi, arananSozcukler, dislananlarsiz, hukumetNotu, ifadeNotu, type AramaIfadesi } from "../arama-ifadesi";
import type { ArsivBaglami } from "../arsiv/baglam";
import { hamYazVeKuyrukla, type ArsivNiyeti } from "../arsiv/kuyruk";
import { butceyle, IMLEC_NOTU } from "../arsiv/karar-kolu";
import type { KolUyarisi } from "../arsiv/kol-uyarilari";
import { normalMetin } from "../arsiv/normal";
import { adiniSoyledigi } from "../arsiv/kanun-numarasi";
import { eskiSeriKanunuMu, guncelKanunTertibiMi } from "../arsiv/kanun-seri";
import { cagrisiYaniltir, kanunNoNormal as numaraNormal, maddeAlani } from "../arsiv/madde-yazimi";
import type { ArsivKoluUyarisi } from "../arsiv/ara";
import { rgAdresiCoz, rgAdresiGecerliMi, RG_MAX_TOKEN, rgKalemZarfi, type ResimIstegi, type RgKalemiAdresi } from "./resmi-gazete";
import { arsivMevzuatAra, arsivMevzuatGetir, ayniMevzuat, eksikBelgeSayisi, eksikKanunSayisi, KISMI_KANUN_NOTU, MEVZUAT_ARA_BUTCESI_MS, MEVZUAT_SAYFA_NOTU, type ArsivMevzuatAraGirdisi, type MevzuatKolu } from "../arsiv/mevzuat-kolu";
import { OKUMA_KOTASI_UYARISI } from "../arsiv/okuma-kotasi";
import { maddeDagilimi, sayimBilgisi, sayimHatasi } from "../arsiv/sayim/oku";
import { KAPSAM_SINIRLARI } from "../arsiv/sayim/toplama";
import { gunluk } from "../arsiv/sicak-depo";
import { imlecShasi, type MaddeSecimi } from "../derinlik";
import {
  arkaPlanda,
  ARSIV_DISLAMA_NOTU,
  arsivAl,
  girdiDogrula,
  GirdiHatasi,
  hamYazilabilir,
  parcalariCalistir,
  saatAl,
  sabitHataGunlugu,
  tekCagri,
  yeniButce,
  type Butce,
  type FederasyonBaglami,
  type FederasyonManifesti,
  type ParcaSonuclari,
  type PlanOgesi,
  type TekSonuc,
} from "../federasyon";
import { adliKonu, kanununAdiMi, type AdliKonu, type OburKanun } from "../adli-konu";
import { belgeTamligi, GOVDE_RESIM_NOTU, GOVDE_RESIM_UYARISI, govdeEksikMi } from "../govde-resim";
import { bekciReddi, yanitsizlikNotu } from "../bekci-reddi";
import { ayniMevzuatMi, govMetinGovdesi, guncelTutulmuyorMu, imsizAd, kaldirilmaSozu, metinSec, type MetinSecimi } from "../guncel-metin";
import { KANUN_ADLARI, ONCEKI_KANUNLAR } from "../kanun-adlari";
import { alinmaYaz, canlidan, yanitOnbellegi } from "../kaynak-onbellek";
import { kunyeKaydet } from "../kunye-onbellek";
import { adiAyni, adiGecen, adindanSozVar, adiniTasiyor, adiTutuyor, adiylaKanun, KANUN_NOSU_COZUMU, kanunNosuHatasi, kisaltmadanNo, adOku, type AdOkumasi, aranmayanNumaralar, type Atif, ayriKanunlar, basHarfleriyle, ikinciArama, islecli, kalkmisKaydi, kanunNosuOlabilir, karsilanmayanKanunlar, type KendiNo, kendiNosuTutuyor, type KurumAcilimi, kurumAcilimi, type Numara, numaraAdinda, numarasiylaKanun, numarayiDenetle, onundekiAdi, ortakKisaltmalar, rakamlari, seriIfadeleri, turuTutuyor, turuYeter, yalnizSayi, yazimOnerisi } from "../mevzuat-adi";
import { girdiCevirici } from "../girdi-donustur";
import { adindaGecer, ifadeTuru } from "../mevzuat-konusu";
import { adasUyarisi, ilkSozcuk, KAYNAKTA_OLMAYAN_ADAS, KAYNAKTA_ORTAK_NOLAR, kisaAd, ortakNumaraSozu } from "../ortak-numarali-kanunlar";
import { ARSIV_OKUNAMADI, ARSIVDEN_GELMEDI, Nereden } from "../nereden";
import { sha256Hex } from "../ozet";
import { istanbulZamani, type Belge, type KararDagilimi, type KaynakSonucu, type MevzuatKunye, type Sebep, type Sonuc, type YakinMadde } from "../tipler";
import { bedestenTurId, bedestenTurKodlari, HEDEF_TUR_ADLARI, HEDEF_TUR_KODLARI, hedefTuruMu, MEVZUAT_TUR_ADLARI, mulgaAsilTuru, turOkunamadi, type MevzuatHedefTuru, type MulgaAsilTuru } from "../mevzuat-turleri";
import { ASAMA2_TURLERI, ayristir, DIGER_MEVZUAT_TURLERI, KANUN_NO_AZAMI_HANE, kanunUri, katla, mevzuatUri, mulgaTuruMu, slug, type DigerMevzuatTuru } from "../tr-uri";
import { trKucuk } from "../turkce";
import { ajanIpucu, anlamBildirimi, ARSIV_KAYNAGI, arsivToplamNotu, engelYakin, zarflariBirlestir, Zarf, type ArsivKolu, type BelgeGorunumu, type Sayfalama } from "../zarf";
import type { AracBaglami } from "./baglam";
import { gecmisModulu } from "./gecmis-modulu";
import type { Alinti } from "./alinti-tazeligi";
import type { TakipDurumu } from "./mevzuat-takip-govde";
import { dipnotBlogu, dipnotlariBul, dipnotluMetin, type DipnotSonucu } from "./dipnot";
import { fikraNotu } from "./fikra";
import { baslikOlabilir, duzImleriAyracla, kenarBasligi, sonrakiBasliklariAt } from "./kenar-basligi";
import {
  adresMaddesi,
  ayniOnek,
  MADDE_GIRDI_HATASI,
  MADDE_GIRDI_KALIBI,
  maddeGirdiHatasi,
  MADDE_NO_AZAMI_KARAKTER,
  maddeAyiklaDetay,
  maddeDizini,
  maddeNoAyni,
  maddeNoCoz,
  maddeNoTam,
  maddeNoYaz,
  maddeSiniri,
  pyKirp,
  type BulunanMadde,
  type MaddeAraligi,
  type MaddeAyiklamaSonucu,
  type MaddeBasligi,
  type MaddeNo,
} from "./madde-ayikla";
import { rgDurumu, type RgDurumu } from "../arsiv/rg-dizini";
import { bekleyenMaddeAdi, bekleyenleriOku, bekleyenNotlari, tamMetinBekleyenleri, type Bekleyen, type MaddeliBekleyen } from "./bekleyen";
import { arsivTarihiNotu, GOV_METNI_SOZU, guncelMetinNotu, gunYaz, kanunSonDegisikligi, metinTarihiNotu, sayilmayanSozu, sonDegisiklik, yonlendirmesiz } from "./metin-tarihi";
import { mulgaMaddesi, yalnizMulga } from "./mulga-metin";
import { neredenli } from "./nereden-zarfi";
import { kanundakiNo, onekliNotlari, onekliYokNotu, yanittakiNo, yazimFarki, yokluguKanitlanabilir } from "./onekli-madde";
import {
  aktifDegilZarfi,
  type BelgeCiktisi,
  aracKaydet,
  belgeGorunumu,
  benzersiz,
  derinlikSec,
  DerinlikAlanlari,
  guvenli,
  jsonBayt,
  METIN_AZAMI,
  parcaKarari,
  TAM_METIN_IPUCU,
  YANIT_BAYT_HEDEFI,
  zarfKur,
  zarfSonucu,
  type KaynakDurumuGirdisi,
  type ParcaKarari,
} from "./ortak";
import { aramayiSigdir, metniSigdir } from "../yanit-boyu";
import { YAKIN_NOTU, yakinMaddeler, YENIDEN_ARAMA_NOTU } from "./yakin-maddeler";

// --- girdi şemaları -----------------------------------------------------------------------------------------------------------

const NUMARA_KALIBI = /^[0-9]{1,12}$/;
const bosDegil = (s: string): boolean => s.trim() !== "";
const BEDESTEN_AZAMI_BOYUT = 20;
const VARSAYILAN_BOYUT = 10;
const KANUN_KODU = 1;

export const MevzuatAraGirdisi = z
  .strictObject({
    ifade: z
      .string()
      .max(METIN_AZAMI)
      .refine((s) => s.trim().length >= 2, "ifade en az 2 karakter olmalı")
      .optional()
      .describe(
        "Aranacak mevzuatın numarası, adı ya da yaygın kısaltması (2–250 karakter; örn. 6098 sayılı Türk Borçlar Kanunu, İş Kanunu, KVKK, TCK 141/2) ya da bir konu (örn. kıdem tazminatı, mesafeli sözleşmede cayma hakkı): konuda eşleşen kanun maddeleri de gelir; kanunla konu birlikte (örn. TBK kira bedelinin tespiti, İş Kanunu kıdem tazminatı) yazılırsa o kanun ve maddeleri önce gelir. Adın ardındaki madde atfı aranmaz, maddeyi getirecek çağrı notta verilir. " +
          "Önce numara, sonra mevzuat adları aranır: adın bir parçası yeter, sözcükler addaki sırayla ve yan yana olmalıdır. " +
          "Ad bulunamazsa belge metinleri aranır: her sözcük zorunludur, sonuçlar ifadeyi yalnız anan belgeler olabilir. İşleçli ya da tırnaklı ifade ad ve metinde birlikte aranır; -sözcük dışlar (örn. İskan Kanunu -yönetmelik).",
      ),
    mevzuat_no: z
      .string()
      .regex(NUMARA_KALIBI, { error: (s) => kanunNosuHatasi("mevzuat_no", s.input) })
      .optional()
      .describe(
        "Mevzuat (kanun) numarası, örn. 6098; aynı numaralı bütün türler gelir. ifade de verilirse yine numara aranır ve bulunan ad ifadeyle karşılaştırılır (uymuyorsa ad ayrıca aranır, uyari=eslesme_belirsiz). Yalnız mevzuat_no verilirse yalnız Bedesten sorgulanır.",
      ),
    tur: z
      .string()
      .max(40)
      .refine(bosDegil, "tur boş olamaz")
      .optional()
      .describe(`Mevzuat türü: ${MEVZUAT_TUR_ADLARI.join(", ")} (Genelge: yalnız Cumhurbaşkanlığı genelgesi). ` + 'Verilmezse mevzuat.gov.tr yalnız Kanun (tur=1) için sorgulanır; diğer türler yalnız Bedesten\'den gelir.'),
    sayfa: z.number().int().min(1).max(100).optional().describe("Sayfa numarası (1 tabanlı)."),
    boyut: z.number().int().min(1).max(BEDESTEN_AZAMI_BOYUT).optional().describe("Sayfa başına sonuç (1–20; varsayılan 10)."),
    icerik: z
      .boolean()
      .optional()
      .describe(
        "true ise ifade, mevzuat adlarına ek olarak belge metinlerinde (mevzuat_no verildiyse yalnız o belgede) ve arşivin madde (içerik) aramasında da aranır; eşleşen maddeler sonuçlara eslesen_maddeler olarak eklenir (madde araması yalnız 1. sayfa; ifade zorunlu). " +
          "Verilmezse madde araması yalnız ifadede bir konu varsa ya da canlı arama hiç sonuç vermediyse çalışır; konuda canlı sonuç da varsa arşivden en çok 5 kanun gelir, daha çoğu için icerik: true ya da boyut yazın.",
      ),
    kanun_dili: z
      .string()
      .max(METIN_AZAMI)
      .refine((s) => s.trim().length >= 2, "kanun_dili en az 2 karakter olmalı")
      .optional()
      .describe("Aynı konunun kanundaki adı (ör. boşanmada mal paylaşımı için: mal rejiminin tasfiyesi). Bilmiyorsanız yazmayın."),
    nereden: Nereden,
  })
  .superRefine((g, ctx) => {
    if (g.ifade === undefined && g.mevzuat_no === undefined) {
      ctx.addIssue({ code: "custom", message: "ifade ya da mevzuat_no verilmeli", path: ["ifade"] });
    }
    if (g.icerik === true && g.ifade === undefined) {
      ctx.addIssue({ code: "custom", message: "icerik: true için ifade verilmeli (madde araması metinle yapılır)", path: ["icerik"] });
    }
    if (g.kanun_dili !== undefined && g.ifade === undefined) {
      ctx.addIssue({ code: "custom", message: "kanun_dili için ifade verilmeli (konu ifade'ye, kanundaki adı kanun_dili'ne yazılır)", path: ["kanun_dili"] });
    }
  });
export type MevzuatAraGirdisi = z.infer<typeof MevzuatAraGirdisi>;
girdiCevirici(MevzuatAraGirdisi.shape.mevzuat_no.unwrap(), kisaltmadanNo);

const KANUN_NOSU_HATASI = `mevzuat_no 1–12 haneli rakam dizisi ya da tek bir kanunun kısaltması olmalı (örn. 6698, TBK); ${KANUN_NOSU_COZUMU}`;

export const MevzuatGetirGirdisi = z
  .strictObject({
    tr_uri: z
      .string()
      .max(512)
      .refine(bosDegil, "tr_uri boş olamaz")
      .optional()
      .describe(
        "Mevzuat adresi, örn. tr://kanun/6698, tr://kanun/6698/m5 ya da tr://kanun/6100/gecici-m3 (ek-m4, mukerrer-m20-b). Yönetmelik, tebliğ, Cumhurbaşkanlığı kararnamesi ve KHK için tr://yonetmelik|teblig|cbk|khk/<mevzuat_no>[/m<madde>], " +
          "örn. tr://yonetmelik/46293/m3 (mevzuat_no mevzuat_ara sonucundaki mevzuat_no'dur; yönetmelik Bakanlar Kurulu, Cumhurbaşkanlığı, kurum ve üniversiteninkileri kapsar). Yürürlükten kaldırılmış mevzuat için tr://mulga/<mevzuat_no>[/m<madde>], örn. tr://mulga/818/m125. " +
          "Resmî Gazete kalemi için tr://rg/<gün>[/M<n>]/<sıra>[/ek<k>][/b<k>], örn. tr://rg/2026-11-24/3 (madde, fikra verilmez; ek adreslerini kalemin notu söyler).",
      ),
    mevzuat_no: z
      .string()
      .max(METIN_AZAMI)
      .refine((s) => NUMARA_KALIBI.test(s) || adiylaKanun(s) !== undefined, { error: ({ input }) => [KANUN_NOSU_HATASI, ...ortakKisaltmalar(String(input))].join("; ") })
      .optional()
      .describe(
        "Kanun numarası, örn. 6698; tek bir kanunun kısaltması da olur: TBK, KVKK (yalnız Kanun; yönetmelik, tebliğ, cbk ve khk için tr_uri kullanın: tr://yonetmelik|teblig|cbk|khk/<mevzuat_no>). Yürürlükte kaydı yoksa kanunun yürürlükten kaldırılmış metni döner " +
          "(mulga_mevzuat uyarısı).",
      ),
    madde: z
      .string()
      .normalize("NFC") // ayrık yazılmış harf (`C` + U+0327) da `Ç`dir
      .max(MADDE_NO_AZAMI_KARAKTER)
      .regex(MADDE_GIRDI_KALIBI, { error: (s) => maddeGirdiHatasi(s.input), abort: true }) // `abort`: ileti iki kez yazılmasın
      .refine((s) => maddeNoCoz(s) !== null, MADDE_GIRDI_HATASI)
      .optional()
      .describe(
        'Madde numarası, örn. "5", "5/A" ya da "53/Ç" (53/C başka maddedir). Ek, geçici ve mükerrer madde adıyla yazılır: "ek 4", "geçici 3", "mükerrer 20/B"; yalnız "3" yazılırsa Madde 3 döner. ' +
          "Verilirse maddenin tamamı döner; verilmezse sorguyla ilgili maddeler ya da içindekiler (bkz. depth).",
      ),
    fikra: z.number().int().min(1).max(99).optional().describe("Fıkra numarası. Maddenin tamamı döner, not o fıkranın metnini verir; numaralı maddede yoksa fikra_yok uyarısı gelir. Fıkraları numarasız maddede (ör. 6098) sayım kesin değildir: fikra_duzeyi_desteklenmiyor."),
    gerekce: z.boolean().optional().describe("true ise (ve gerekçe kaydı varsa) gerekçe ayrı belge olarak eklenir. devam_imleci ile birlikte verilirse imleç gerekçeye uygulanır."),
    ...DerinlikAlanlari,
    resim: z.number().int().min(1).max(999).optional().describe("Resmî Gazete'nin taranmış sayfaları yanıta resim olarak eklenir (en çok 3); kaçıncı resimden süreceğini yalnız not isterse yazın."),
    nereden: Nereden,
  })
  .superRefine((g, ctx) => {
    if (g.mevzuat_no === undefined && g.tr_uri === undefined) {
      ctx.addIssue({ code: "custom", message: "mevzuat_no ya da tr_uri verilmeli", path: ["mevzuat_no"] });
    }
  });
export type MevzuatGetirGirdisi = z.infer<typeof MevzuatGetirGirdisi>;

// --- ortak yardımcılar ----------------------------------------------------------------------------------------------------------

const GECERLI_KIMLIK = /^[A-Za-z0-9_-]{1,64}$/;
const BEDESTEN_MEVZUAT_ONEKI = "bedesten_mevzuat:";
/**
 * mevzuat.gov.tr `metin` isteğinin numara sınırı (9 hane): BU PROJENİN `metin` istek sözleşmesidir (`contract/schemas/isci.schema.json` `islemler.mevzuat_gov.metin.no`, adaptörde
 * `METIN_NO_KALIBI`; Python eşlik testi şema desenini adaptörle karşılaştırır), mevzuat.gov.tr'nin ölçülmüş bir sınırı DEĞİLDİR. 9 hane, ölçülen en uzun numaradır (Bedesten'de
 * yönetmelik `200915478`; mevzuat.gov.tr bağlantılarında 8 haneli `MevzuatNo=20112226`) ve `KANUN_NO_AZAMI_HANE` (tr:// numara sınırı) ile aynıdır: `tr://` adresinden gelen numara
 * zaten bu sınırın içindedir; `govYedekKoordinati` denetimi iki sınır ayrışırsa yedeğin sözleşmeyi aşan numarayla denenmemesi içindir. (Künyedeki `mevzuat_no` sınırı, `NO_KALIBI`, 6'da kalır.)
 */
const GOV_METIN_NO_AZAMI_HANE = 9;
const GOV_METIN_NO_KALIBI = new RegExp(`^[0-9]{1,${GOV_METIN_NO_AZAMI_HANE}}$`);
const GOV_KIMLIK_KALIBI = new RegExp(`^mevzuat_gov:([0-9]{1,2})\\.([0-9]{1,2})\\.([0-9]{1,${GOV_METIN_NO_AZAMI_HANE}})$`);

/** Künye bir Kanun mu? `tr://kanun/` adresi (iki adaptör de yalnız Kanun için üretir), yoksa tür metni `Kanun` ya da kod `1`. */
function kanunMu(k: Pick<MevzuatKunye, "tur" | "tr_uri">): boolean {
  return (k.tr_uri !== null && k.tr_uri.startsWith("tr://kanun/")) || trKucuk(k.tur.trim()) === "kanun" || k.tur.trim() === "1";
}

function mevzuatKunyesiMi(o: Sonuc): o is MevzuatKunye {
  return o.tip === "mevzuat";
}

// --- mevzuat_ara ----------------------------------------------------------------------------------------------------------------

/** mevzuat.gov.tr tür kodu: `null` ise bu tür için sorgulanmaz. Dönen `not` `sorgu_yorumu`na yazılır. */
function govTurKodu(manifest: FederasyonManifesti | undefined, tur: string | undefined): { kod: number | null; not: string } {
  if (tur === undefined) return { kod: KANUN_KODU, not: "tur verilmedi: mevzuat.gov.tr yalnız Kanun (tur=1) için sorgulandı; diğer türler yalnız Bedesten'den gelir" };
  const anahtar = slug(tur);
  const esleme = manifest?.tur_esleme;
  if (esleme !== null && esleme !== undefined && typeof esleme === "object") {
    for (const [ad, kod] of Object.entries(esleme)) {
      if (slug(ad) === anahtar && typeof kod === "number" && Number.isInteger(kod) && kod >= 1 && kod <= 99) {
        return { kod, not: `mevzuat.gov.tr türü manifestin tur_esleme alanından alındı (${ad} → ${kod})` };
      }
    }
  }
  if (anahtar === "kanun") return { kod: KANUN_KODU, not: "mevzuat.gov.tr Kanun (tur=1) için sorgulandı" };
  return { kod: null, not: "tur_esleme yok: mevzuat.gov.tr bu tür için sorgulanmadı (yalnız Kanun eşlenir); sonuçlar yalnız Bedesten'den" };
}

/** Tekilleştirme anahtarı `(mevzuat_no, tür)`; tür okunamadıysa `null` (birleştirilmez). */
function tekillestirmeAnahtari(k: MevzuatKunye): string | null {
  const tur = kanunMu(k) ? "kanun" : trKucuk(k.tur.trim());
  return tur === "" ? null : JSON.stringify([numaraNormal(k.mevzuat_no), tur]);
}

/**
 * Aynı `(mevzuat_no, tür)` kayıtlarını FARKLI kaynaklar arasında birleştirir (bkz. dosya başı). Dönen `celiski` ise RG tarihi çelişen kayıt çifti var demektir.
 */
export function mevzuatTekillestir(ogeler: readonly Sonuc[]): { ogeler: Sonuc[]; uyarilar: string[]; notlar: string[] } {
  const cikti: Sonuc[] = [];
  const gruplar = new Map<string, number[]>(); // anahtar → çıktıdaki konumlar
  const uyarilar: string[] = [];
  const notlar: string[] = [];
  for (const oge of ogeler) {
    const anahtar = mevzuatKunyesiMi(oge) ? tekillestirmeAnahtari(oge) : null;
    if (anahtar === null || !mevzuatKunyesiMi(oge)) {
      cikti.push(oge);
      continue;
    }
    const konumlar = gruplar.get(anahtar) ?? [];
    gruplar.set(anahtar, konumlar);
    const digerKaynaklar = konumlar.filter((i) => (cikti[i] as MevzuatKunye).kaynak !== oge.kaynak);
    const uyumlu = digerKaynaklar.find((i) => {
      const k = cikti[i] as MevzuatKunye;
      return k.rg_tarihi === null || oge.rg_tarihi === null || k.rg_tarihi === oge.rg_tarihi;
    });
    if (uyumlu !== undefined) {
      const k = cikti[uyumlu] as MevzuatKunye;
      cikti[uyumlu] = { ...k, tertip: k.tertip ?? oge.tertip, rg_tarihi: k.rg_tarihi ?? oge.rg_tarihi, rg_sayisi: k.rg_sayisi ?? oge.rg_sayisi, gerekce_id: k.gerekce_id ?? oge.gerekce_id };
      notlar.push(`birlestirildi: ${k.kimlik} = ${oge.kimlik} (mevzuat_no=${k.mevzuat_no}, aynı tür ve RG tarihi)`);
      continue;
    }
    if (digerKaynaklar.length > 0) {
      const k = cikti[digerKaynaklar[0]!] as MevzuatKunye;
      if (!uyarilar.includes("kaynaklar_celisiyor")) uyarilar.push("kaynaklar_celisiyor");
      notlar.push(`celiski: mevzuat_no=${oge.mevzuat_no}: ${k.kimlik} rg_tarihi=${k.rg_tarihi ?? "yok"} ≠ ${oge.kimlik} rg_tarihi=${oge.rg_tarihi ?? "yok"}; iki kayıt da döndü`);
    }
    konumlar.push(cikti.length);
    cikti.push(oge);
  }
  return { ogeler: cikti, uyarilar, notlar };
}

/** `tur` girdisinin arşiv künyelerine süzgeci: tür adı (slug), Bedesten tür kodları ya da Kanun için `kanunMu`. `tur` verilmezse süzgeç yok. */
function arsivTurSuzgeci(tur: string | undefined): ((k: Pick<MevzuatKunye, "tur" | "tr_uri">) => boolean) | undefined {
  if (tur === undefined) return undefined;
  const ad = slug(tur);
  const kodlar = (bedestenTurKodlari(tur) ?? []).map((k) => slug(k));
  return (k) => {
    if (ad === "kanun" && kanunMu(k)) return true;
    const t = slug(k.tur.trim());
    return t !== "" && (t === ad || kodlar.includes(t));
  };
}

/**
 * `eslesen_maddeler` alıntılarının nereden geldiği ve ilk eşleşen maddenin yürürlükteki metnini getirecek çağrı (adresi kurulamıyorsa yalnız aracın adı; 1960 öncesi kanunda `mevzuat_no` ile). Künyenin `kaynak_kolu` değeri künyeyi anlatır, alıntı canlı
 * künyede de arşiv kopyasındandır. Alıntı yoksa not da yoktur.
 */
function alintiNotu(sonuclar: readonly Sonuc[]): string[] {
  const kunyeler = sonuclar.filter(mevzuatKunyesiMi).filter((k) => (k.eslesen_maddeler ?? []).length > 0);
  if (kunyeler.length === 0) return [];
  const gunler = [...new Set(kunyeler.map((k) => k.alinma_zamani?.slice(0, 10) ?? "bilinmiyor"))].sort();
  const [ilk] = kunyeler as [MevzuatKunye];
  const { tr_uri, madde_no } = ilk.eslesen_maddeler![0]!;
  const cagri = tr_uri !== null ? `(tr_uri: ${tr_uri}, depth: full)` : eskiSeriKanunuMu(ilk) && !cagrisiYaniltir(ilk) ? `(mevzuat_no: ${numaraNormal(ilk.mevzuat_no)}, madde: ${maddeAlani(madde_no)})` : "";
  return [`eslesen_maddeler alıntıları arşiv kopyasındandır (alınma tarihi ${gunler.length === 1 ? gunler[0] : `${gunler[0]} – ${gunler[gunler.length - 1]}`}); yürürlükteki metin için mevzuat_getir${cagri}`,
    ...kunyeler.filter(cagrisiYaniltir).map((k) => `${k.mevzuat_no} numarasını güncel seriden başka bir kanun da taşıyor, mevzuat_getir önce onu getirir: ${kisaAd(k.ad)} için künyesindeki resmi_link'i açın`),
  ];
}

const alintisiVar = (a: MevzuatKunye): boolean => (a.eslesen_maddeler ?? []).length > 0;

/** Arama bittikten sonra gece takibinin durumu en çok bu kadar beklenir. */
const TAKIP_DURUMU_BUTCESI_MS = 1_000;
type Tazelik = { eski: boolean; not: string };
/** Gece takibi kanunu, KHK'yı ve Cumhurbaşkanlığı kararnamesini izler. */
const takibi = (k: MevzuatKunye): Pick<Alinti, "izlenir" | "g"> => {
  if (kanunMu(k)) return { izlenir: true };
  const g = (["khk", "cbk"] as const).find((t) => hedefTuruMu(k.tur, t));
  return g === undefined ? { izlenir: false } : { izlenir: true, g };
};
/**
 * Yanıtın arşivden aldığı metinler (canlı künyeye eklenen alıntı, `canlilar`da olmayan kayıt) bugün de geçerli mi; öyle metin yoksa `null`. Kısmi kayıtta maddenin ne zamanki metin olduğu bilinmez: takibe sorulmaz, canlı künye
 * de kaydın `tamlik`ını taşımaz. Öbürlerine gece takibinin bakıp bakmadığını `alinti-tazeligi.ts` söyler; `okuma` aramayla birlikte başlatılmıştır.
 */
async function arsivinTazeligi(ab: ArsivBaglami, okuma: Promise<TakipDurumu>, kol: ArsivKolu, canlilar: readonly Sonuc[], simdi: number): Promise<Tazelik | null> {
  const okunanlar = kol.ogeler.filter(mevzuatKunyesiMi).filter((k) => alintisiVar(k) || !canlilar.some((s) => mevzuatKunyesiMi(s) && ayniMevzuat(s, k)));
  if (okunanlar.length === 0) return null;
  const kismiler = okunanlar.filter((k) => k.tamlik === "kismi").map((k) => k.mevzuat_no);
  const kismi = kismiler.length === 0 ? [] : [`arşivdeki kayıt kısmi, gösterilen madde eksik ya da eski olabilir, eşleşen başka maddeler de olabilir: ${benzersiz(kismiler).join(", ")}`];
  const yaz = (eski: boolean, sozler: readonly string[]): Tazelik => ({ eski: eski || kismi.length > 0, not: `arşiv metinlerinin güncelliği: ${[...kismi, ...sozler].join("; ")}` });
  const alintilar = okunanlar.filter((k) => k.tamlik !== "kismi").map((k) => ({ no: numaraNormal(k.mevzuat_no), ad: k.ad, kimlik: k.kimlik, gun: k.alinma_zamani?.slice(0, 10) ?? null, ...takibi(k) }));
  if (alintilar.length === 0) return yaz(true, []);
  try {
    const durum = await butceyle<TakipDurumu | null>(ab, () => okuma, TAKIP_DURUMU_BUTCESI_MS, () => null);
    if (durum !== null) {
      const { eski, sozler } = await (await gecmisModulu()).alintiTazeligi(ab, durum, alintilar, istanbulZamani(new Date(simdi)).slice(0, 10), kismi.length > 0);
      return yaz(eski, sozler);
    }
  } catch {
    // D1 yanıt vermedi ya da kayıt bozuk: aşağıdaki söz
  }
  return yaz(true, ["Resmî Gazete takibinin durumu okunamadı, metinler sonradan değişmiş olabilir"]);
}

/** Eşleşen maddelerden önce duran canlı kayıtların en çoğu. */
const ONDEKI_AZAMI = 3;

/** `boyut` ve `icerik` yazılmamış konu aramasında, canlı künye de varken arşivden kalan kanunların en çoğu. Ölçüldü (tur 6, 164 konu): 10 yerine 5 ile doğru madde ilk 5 kayıtta aynı kalır, yanıt üçte bir kısalır. */
const KONU_KANUN_AZAMI = 5;

const konuyaKisalt = (kol: MevzuatKolu): MevzuatKolu => {
  const kesilen = kol.ogeler.length - KONU_KANUN_AZAMI;
  if (kesilen <= 0) return kol;
  const { kesim, ...kalan } = kol; // iki kesim tek notta
  return { ...kalan, ogeler: kol.ogeler.slice(0, KONU_KANUN_AZAMI), notlar: [...kol.notlar, `arşivden ${kesim === undefined ? "" : "en az "}${kesilen} mevzuatın eşleşen maddeleri gösterilmedi; hepsi için icerik: true ya da boyut yazın`] };
};

/** Eşleşen bölümü madde dışında olan mevzuatın notu. Kesimden sonraki kola bakar: yanıtta kalmayan mevzuat anılmaz. */
function maddeDisiNotu(kol: ArsivKolu): string[] {
  const nolar = (kol.maddeDisi ?? []).filter((k) => kol.ogeler.includes(k)).map((k) => k.mevzuat_no);
  return nolar.length === 0 ? [] : [`eşleşen bölüm madde dışı (cetvel, ek): ${nolar.join(", ")}; tamamı için mevzuat_getir'i madde vermeden çağırın`];
}

/**
 * Eşleşen maddelerden önce duracak canlı kayıtların sıraları: adında ifadedeki ad yan yana geçenler ile ifadenin ya da `mevzuat_no`nun numarasıyla andığı mevzuat (`icerik: true` ile `TBK 344`). Aynı numaralı öbür
 * türler geriye kalır: numaranın ilk kaydı anılandır (`anilanBasta`). Kendi numarasıyla anılan tebliğin kendisi ve kurumun kısaltmasıyla yazılan adın açık hâlini taşıyan belge de öndedir.
 */
function ondeDuranlar(canlilar: readonly Sonuc[], ifade: string, mevzuatNo: string | undefined): number[] {
  const acik = ifadeTuru(ifade) === "konu" ? null : acikOku(ifade, undefined); // konunun (`SGK prim borcu`) kurumu aranan ad değildir
  const okumalar = [adOku(ifade), ...ayriKanunlar(ifade), ...(acik === null ? [] : [acik.o])];
  const nolar = new Set([...(mevzuatNo === undefined ? [] : [mevzuatNo]), ...okumalar.flatMap((o) => o.numaralar.map((n) => n.no))].map(numaraNormal));
  return canlilar
    .flatMap((k, i) => (mevzuatKunyesiMi(k) && (nolar.delete(numaraNormal(k.mevzuat_no)) || okumalar.some((o) => adindaGecer(k.ad, o.ad ?? ifade) || (o.kendi !== null && kendisiMi(k, o.kendi)))) ? [i] : []))
    .slice(0, ONDEKI_AZAMI);
}

/** Belge adıyla da bu konunun belgesi mi: sözcükler adında yan yana ya da dağınık geçiyor. */
const adiylaDa = (k: Sonuc, ifade: string): boolean => mevzuatKunyesiMi(k) && (adindaGecer(k.ad, ifade) || adiTutuyor(k.ad, adIfadesi(ifade)));

/**
 * Konu aramasında ifade hiçbir sonucun adında geçmiyor ve onu taşıyan madde de yoksa gelenler konuyu yalnız anıyor olabilir: ajan ilk belgeyi dayanak sanmasın. Yalnız anlam yakınlığıyla bulunan madde ifadeyi taşımaz.
 */
function konuUyarisi(zarf: Zarf, ifade: string, kol: ArsivKolu | null): Zarf {
  const kunyeler = zarf.sonuclar.filter(mevzuatKunyesiMi);
  const yalnizAnlamla = (k: MevzuatKunye): boolean => kol?.yalnizAnlam?.ogeler.some((a) => mevzuatKunyesiMi(a) && ayniMevzuat(k, a)) === true;
  if (kunyeler.length === 0 || kunyeler.some((k) => adiylaDa(k, ifade) || ((k.eslesen_maddeler ?? []).length > 0 && !yalnizAnlamla(k)))) return zarf;
  return arsivBilgisiEkle(zarf, {
    uyarilar: ["eslesme_belirsiz"],
    notlar: [`eslesme_belirsiz: «${ifade}» hiçbir sonucun adında geçmiyor ve bu yanıtta ifadenin geçtiği madde yok; sonuçlar konuyu düzenleyen değil yalnız metninde anan belgeler olabilir. Konunun kanununu biliyorsanız adıyla ya da numarasıyla arayın`],
  });
}

/**
 * Arşiv kolunun mevzuat künyelerini canlı `mevzuat_ara` zarfına katar (içerik araması; bkz. `arsiv/mevzuat-kolu.ts`). CANLI KAZANIR: aynı mevzuat (`ayniMevzuat`: aynı künye kimliği ya da aynı numara ve
 * tür; Kanun'da iki künyenin de tertibi güncel seride olmalı) canlıda varsa o künyeye `eslesen_maddeler`, `alinma_zamani` ve `arsiv_skoru` yazılır ve `kaynak_kolu: "canli"` kalır. `bayat_veri`: arşivden okunan
 * bir metin kısmi kayıttansa ya da gece takibi ona güncel diyemiyorsa (`tazelik`), canlıda olmayan kayıt varken canlı kaynak okunamadıysa veya hiç sorulmadıysa (`nereden: "arsiv"`) düşer. SIRA: `onde` (`ondeDuranlar`), eşleşen maddesi olanlar arşivin isabet sırasıyla, öbür canlı kayıtlar, eşleşen maddesi olmayan arşiv kayıtları (cetvel,
 * kanunun adı); hiçbir kayıt düşmez. `onde` `null` ise (mevzuatı anan ifade, canlıda hiç künyesi yok) ya da eşleşen madde yoksa kaynakların kendi sırası kalır. `zarf.ts` `arsivleBirlestir` kullanılmaz: o yalnız kimlik/adrese bakar; burada eşleşme (tür, numara) ile de yapılır ve arşivin
 * `eslesen_maddeler`i canlı künyeye yazılır. Canlı künyenin `tr_uri`si eski seri (tertip 1–3) ya da tertipsiz Kanun için artık `null`dur (adres yalnız güncel seriyi gösterir; `contract/tr-uri.md`), bu yüzden
 * seri riski adres eşitliğinde değil numara eşitliğindedir: `ayniMevzuat` Kanun'da iki tertibi de denetler. Arşiv hiçbir şey vermediyse ve hata yoksa zarf DEĞİŞMEZ.
 */
function arsivliAraZarfi(zarf: Zarf, kol: MevzuatKolu, onde: readonly number[] | null, tazelik: Tazelik | null): Zarf {
  const arsivKunyeleri = kol.ogeler.filter(mevzuatKunyesiMi);
  if (arsivKunyeleri.length === 0 && kol.basarisiz === null && kol.uyarilar.length === 0 && kol.notlar.length === 0) return zarf;

  const canlilar: Sonuc[] = [...zarf.sonuclar];
  const eklenen: MevzuatKunye[] = [];
  const maddeli: (number | MevzuatKunye)[] = []; // canlıda da olan, canlıdaki yeriyle
  const yeri = new Map<unknown, number>(); // canlıyla birleşen arşiv kaydının canlıdaki yeri
  for (const a of arsivKunyeleri) {
    const i = canlilar.findIndex((s) => mevzuatKunyesiMi(s) && ayniMevzuat(s, a));
    if ((a.eslesen_maddeler ?? []).length > 0) maddeli.push(i < 0 ? a : i);
    if (i < 0) {
      eklenen.push(a);
      continue;
    }
    const c = canlilar[i] as MevzuatKunye;
    canlilar[i] = {
      ...c,
      kaynak_kolu: "canli",
      ...(a.alinma_zamani === undefined || a.alinma_zamani === null ? {} : { alinma_zamani: a.alinma_zamani }),
      ...(a.arsiv_skoru === undefined || a.arsiv_skoru === null ? {} : { arsiv_skoru: a.arsiv_skoru }),
      ...(a.eslesen_maddeler === undefined || a.eslesen_maddeler === null || a.eslesen_maddeler.length === 0 ? {} : { eslesen_maddeler: a.eslesen_maddeler }),
    };
    yeri.set(a, i);
  }
  const sonuclar = [...new Set([...(onde === null || maddeli.length === 0 ? [] : [...onde, ...maddeli]), ...canlilar.keys(), ...eklenen])].map((x) => (typeof x === "number" ? canlilar[x]! : x));
  // Birleşen kayıt yeni bir nesnedir: yalnız anlam yakınlığıyla bulunan mevzuat canlıda da varsa bildirim onun canlı künyesine bakar. Canlının adıyla ya da numarasıyla bulduğu (`onde`) bildirilmez.
  const sonHali = (o: Sonuc): MevzuatKunye => (yeri.has(o) && onde?.includes(yeri.get(o)!) !== true ? canlilar[yeri.get(o)!] : o) as MevzuatKunye;
  const anlam = anlamBildirimi(kol.yalnizAnlam === undefined ? kol : { ...kol, ogeler: kol.ogeler.map(sonHali), yalnizAnlam: { ...kol.yalnizAnlam, ogeler: kol.yalnizAnlam.ogeler.map(sonHali) } }, sonuclar);

  const durum: Zarf["durum"] = sonuclar.length > 0 ? "sonuc_var" : zarf.durum;
  const dogrulanmadi = eklenen.length > 0 && (zarf.durum === "kaynak_erisilemedi" || zarf.kaynaklar_durumu.some((k) => k.durum === "erisilemedi"));
  const kaynaklarDurumu = [...zarf.kaynaklar_durumu];
  if (arsivKunyeleri.length > 0) kaynaklarDurumu.push({ kaynak: ARSIV_KAYNAGI, durum: "tamam", sebep: null, toplam: arsivKunyeleri.length });
  else if (kol.basarisiz !== null) kaynaklarDurumu.push({ kaynak: ARSIV_KAYNAGI, durum: "erisilemedi", sebep: kol.basarisiz, toplam: null });
  const uyari = benzersiz([...zarf.uyari, ...kol.uyarilar, ...(dogrulanmadi || tazelik?.eski === true ? ["bayat_veri"] : []), ...anlam.uyarilar]);
  const notlar = benzersiz([
    ...zarf.sorgu_yorumu.notlar,
    ...kol.notlar,
    ...maddeDisiNotu(kol),
    ...alintiNotu(sonuclar),
    ...(tazelik === null ? [] : [tazelik.not]),
    ...(arsivKunyeleri.length === 0
      ? []
      : [`arşiv içerik araması: ${arsivKunyeleri.length} mevzuat (${yeri.size} canlı kayıtla eşleşti, ${eklenen.length} yalnız arşivde${eklenen.length === 0 ? "" : dogrulanmadi ? "; yalnız arşivdekiler canlı kaynakça doğrulanmadı" : "; yalnız arşivdekileri canlı arama getirmedi"}${kol.kesim === undefined ? "" : `; daha çok mevzuat eşleşti, ${kol.kesim === "boyut" ? "boyut ile isteyin" : "ifadeyi daraltın"}`})`]),
    ...anlam.notlar,
    ...(eklenen.length > 0 ? [arsivToplamNotu(eklenen.length)] : []),
  ]);
  return Zarf.parse({
    ...zarf,
    durum,
    sebep: durum === "kaynak_erisilemedi" ? zarf.sebep : null,
    uyari,
    kaynak: benzersiz([...zarf.kaynak.split(",").filter((k) => k !== ""), ...kaynaklarDurumu.filter((k) => k.kaynak === ARSIV_KAYNAGI).map((k) => k.kaynak)]).join(","),
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar },
    toplam: durum === "kaynak_erisilemedi" ? null : (zarf.toplam ?? 0) + eklenen.length,
    sonuclar,
    agent_action_hint: ajanIpucu({ durum, uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: zarf.kapsam_notu }),
  });
}

/** `numarayla`: aranan tür `mevzuat_no`suyla anılır; tebliğin, kararın, yönetmeliğin bilinen numarası `mevzuat_no` değildir, önerilmez. */
const darSorguNotu = (numarayla: boolean): string =>
  "sorgu_dar_olabilir: kaynakta sonuç çıkmadı, ama bu «mevzuat yok» demek değildir: kaynak her sözcüğü zorunlu tutar, şapkalı (â, î, û) ve Türkçe harfi ayrı harf sayar; ifade yazdığınızdan farklı gitti, " +
  "şapkalı kayıtlı olabilecek bir sözcük ya da tanınmayan bir kısaltma taşıyor, Türkçe karaktersiz yazılmış ya da belge metinlerinde aranamadı (sorgu_dili, yazim ve arama_yolu notları). " +
  `Adda yan yana geçen 2–3 ayırt edici sözcükle${numarayla ? " ya da yalnız mevzuat_no ile" : ""} yeniden arayın`;

// Canlı arama yolu. Bedesten'in üç arama alanı vardır (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md): `mevzuat_no` o numaralı bütün türleri, `ad` adı ifadeyi yan yana taşıyanları, `phrase` ifadeyi adında ya da
// METNİNDE taşıyanları getirir. Kanunu anan belge çoktur ve `phrase`te öne geçer: sıra bu yüzden numara → ad → metindir. İlk sonuç veren alan yanıttır; bir sonrakini yalnız kanıtlı 0 sonuç açar, hata açmaz.

/** Bir çağrıda Bedesten'e en çok bu kadar istek gider (ortak kova: 1 istek / 3,5 sn); kurumun açık adıyla ad araması bunun dışındadır (`acikAdla`). */
const AZAMI_ISTEK = 3;
/** Yedek mevzuat.gov.tr araması en çok bu kadar beklenir (kovanın 3 sn aralığı + ölçülen 0,7 sn yanıt sığar). */
const YEDEK_AZAMI_MS = 10_000;
/**
 * Yönetmelik ve tebliğin mevzuat.gov.tr isteği yanıttan sonra da sürer, geç gelen metin saklanır: sonraki okuma onu istek göndermeden bulur. En çok bu kadar yaşar: yanıt en erken 10. saniyede döner, `waitUntil` işi
 * yanıttan sonra 30 saniye yaşatır (belgelenen sınır, burada ölçülmedi).
 */
const GOV_ISTEK_AZAMI_MS = 40_000;
/** Bekçinin sırasında bundan çok bekleyecek istek hiç gitmez: yanıtı saklanamadan süresi dolardı, siteye boşuna istek olurdu. */
const GOV_SIRA_AZAMI_MS = 30_000;
/** Numara isteği hep ilk sayfayı en büyük boyutla ister: ad denetimi ve sıra aynı numaralı bütün türleri görmelidir. Ajanın sayfası yerelde dilimlenir. */
const NUMARA_SAYFASI: Sayfalama = { sayfa: 1, boyut: BEDESTEN_AZAMI_BOYUT };
/** Kendi numarasıyla anılan türler (mülga kaydın eski türü bilinmez). `tur` süzgeci hiçbirini içermiyorsa ifadedeki numara dayanak kanunundur. */
const NUMARAYLA_ANILAN_TURLER: readonly string[] = ["KANUN", "KHK", "CB_KARARNAME", "MULGA"];
/** Karar sayısı bu türün `mevzuat_no`sudur; aynı numaralı kanun ya da tebliğ kararın yerine geçmez. */
const KARAR_TURU = "CB_KARAR";

/** Kaynakta binlercesi olan türler: arşivdeki birkaçı aranınca konu aranmış sayılmaz. */
const COK_BELGELI_TURLER: ReadonlySet<string> = new Set([...HEDEF_TUR_KODLARI.yonetmelik, ...HEDEF_TUR_KODLARI.teblig]);

type TamamParca = Extract<KaynakSonucu, { tamam: true }>;
/** Tek Bedesten isteğinin sonucu (`parcaKarari`): `bos` kanıtlı 0'dır, `sayfa_otesi` ajanın sayfası toplamın ötesinde demektir. */
type Adim = { durum: "dolu" | "bos" | "sayfa_otesi"; parca: TamamParca } | { durum: "hata"; parca: KaynakSonucu };

const ogeleri = (p: KaynakSonucu): Sonuc[] => (p.tamam ? p.ogeler : []);
/** `parcalariCalistir`; künyelerin adı ayraçsız yapışmış dipnot numarasını taşımaz (`imsizAd`). */
async function kunyeleriIste(...istek: Parameters<typeof parcalariCalistir>): ReturnType<typeof parcalariCalistir> {
  const s = await parcalariCalistir(...istek);
  return { ...s, parcalar: s.parcalar.map((p) => (p.tamam ? { ...p, ogeler: p.ogeler.map((o) => (mevzuatKunyesiMi(o) ? { ...o, ad: imsizAd(o.ad) } : o)) } : p)) };
}
/** Yirmilik `NUMARA_SAYFASI`ndan ajanın sayfası. */
function dilimle(parca: TamamParca, ogeler: readonly Sonuc[], { sayfa, boyut }: Sayfalama): Adim {
  const sayfadaki = ogeler.slice((sayfa - 1) * boyut, sayfa * boyut);
  return { durum: sayfadaki.length > 0 ? "dolu" : ogeler.length > 0 ? "sayfa_otesi" : "bos", parca: { ...parca, ogeler: sayfadaki } };
}
const basaAl = <T>(ogeler: readonly T[], secim: (oge: T) => boolean): T[] => [...ogeler.filter(secim), ...ogeler.filter((o) => !secim(o))];

/** `b`nin öğeleri `a`nınkilerin ardına, yinelenmeden. `toplam` büyük olandır: adında geçen belge metin aramasında da sayılır. */
function birlestir(a: TamamParca, b: TamamParca): TamamParca {
  const kimlikler = new Set(a.ogeler.filter(mevzuatKunyesiMi).map((o) => o.kimlik));
  const ogeler = [...a.ogeler, ...b.ogeler.filter((o) => !(mevzuatKunyesiMi(o) && kimlikler.has(o.kimlik)))];
  return { ...a, ogeler, toplam: Math.max(a.toplam, b.toplam, ogeler.length), uyarilar: benzersiz([...a.uyarilar, ...b.uyarilar]) };
}

/** Tek `mevzuat_ara` çağrısının canlı istekleri ve biriken notları; hepsi aynı araç bütçesindedir. */
class CanliArama {
  readonly notlar: string[] = [];
  readonly uyarilar: string[] = [];
  readonly engeller: ParcaSonuclari["engeller"] = {};
  readonly bozukKanaryalar: ParcaSonuclari["bozukKanaryalar"] = new Set();
  kalanIstek = AZAMI_ISTEK;
  /** Bir istek yanıtsız kaldı (hata, zaman aşımı, sınır): arananın olmadığı söylenemez. */
  yanitsiz = false;
  /** Aynı istek bir çağrıda iki kez gitmez: `5520 sayılı Kanun ile mülga 5520 sayılı Kanun`. */
  private readonly yanitlar = new Map<string, Adim>();

  constructor(
    readonly ctx: FederasyonBaglami,
    readonly butce: Butce,
    readonly bedesten: PlanOgesi,
    readonly sayfalama: Sayfalama,
  ) {}

  /** Planın Bedesten öğesini verilen arama alanlarıyla çalıştırır. */
  async iste(alanlar: Record<string, string | string[]>, sayfalama = this.sayfalama): Promise<Adim> {
    const anahtar = JSON.stringify([alanlar, sayfalama]);
    const onceki = this.yanitlar.get(anahtar) ?? (await this.gonder(alanlar, sayfalama));
    this.yanitlar.set(anahtar, onceki);
    return { ...onceki }; // çağıran `parca`yı değiştirir
  }

  private async gonder(alanlar: Record<string, string | string[]>, sayfalama: Sayfalama): Promise<Adim> {
    this.kalanIstek--;
    const s = await kunyeleriIste(this.ctx, [{ ...this.bedesten, parametreler: { ...this.bedesten.parametreler, ...alanlar, ...sayfalama } }], this.butce);
    Object.assign(this.engeller, s.engeller);
    for (const k of s.bozukKanaryalar) this.bozukKanaryalar.add(k);
    const parca = s.parcalar[0]!;
    const karar = parcaKarari(parca, this.engeller, this.bozukKanaryalar, saatAl(this.ctx).simdi(), sayfalama);
    if (parca.tamam && karar.tur !== "hata") return { durum: karar.tur, parca };
    if (parca.tamam && karar.tur === "hata" && karar.ayrinti === "sayfa_toplamin_otesinde") return { durum: "sayfa_otesi", parca };
    this.yanitsiz = true;
    return { durum: "hata", parca };
  }

  uyar(uyari: string, not: string): void {
    if (!this.uyarilar.includes(uyari)) this.uyarilar.push(uyari);
    this.notlar.push(not);
  }

  /** Yanıt veren adımlar tek parça olur (kaynak `kaynaklar_durumu`nda bir kez görünür); hatalı adım ayrı parça kalır, sessizce düşmez. */
  bitir(adimlar: readonly Adim[]): ParcaSonuclari & { yanitsiz: boolean } {
    const parcalar: KaynakSonucu[] = [];
    let birlesik = -1;
    for (const adim of adimlar) {
      if (adim.durum === "hata") parcalar.push(adim.parca);
      else if (birlesik < 0) birlesik = parcalar.push(adim.parca) - 1;
      else parcalar[birlesik] = birlestir(parcalar[birlesik] as TamamParca, adim.parca);
    }
    return { parcalar, engeller: this.engeller, bozukKanaryalar: this.bozukKanaryalar, yanitsiz: this.yanitsiz };
  }
}

/** Belgenin adı ifadedeki `ad`ın kendisi mi, türüyle birlikte? */
const adiBu = (k: MevzuatKunye, ad: string, o: AdOkumasi): boolean => adiAyni(k.ad, ad, o) && adiTutuyor(k.ad, adIfadesi(ad));

/** Numara kaynakta yok ya da belgesinin adı ifadeye uymuyor. `kosullu`: sayı içte anılan kanunun ya da adın parçası olabilirdi, ad bulunursa belirsizlik kalmaz. */
type Belirsizlik = { no: string; adim: Adim; not: string; kosullu: boolean };
type NumaraSonucu = {
  /** `null`: aranan mevzuat numarayla bulunamadı. */
  yanit: Adim | null;
  belirsizlikler: Belirsizlik[];
  /** Denenen ama aranan mevzuatı getirmeyen numaralar. */
  elenen: Numara[];
  /** `yanit`ın numarası ve o numaralı bütün belgeler (sayfadan bağımsız). */
  numara?: Numara;
  belgeler?: readonly MevzuatKunye[];
  /** Belgenin adı ifadedekinden farklı ve o adın başka bir mevzuatın olup olmadığına bakılamadı: kaynak yanıt vermedi. */
  adDenetlenemedi?: boolean;
  /** Tebliğin numaralı aramasında gelen, ama o tebliğ olmayan belgeler: ifadeyi metninde anıyorlar. */
  ananlar?: Adim;
};

type NumaraYolu = {
  /** Ad denetiminin dokunamayacağı istek sayısı. */
  ayrilan: number;
  /** Numarayla bulunamayan ad ayrıca aranacak mı? */
  adAranir: boolean;
  sayfalama: Sayfalama;
};

/** Numaraları `mevzuat_no` alanında sırayla dener. */
async function numarayla(a: CanliArama, o: AdOkumasi, g: MevzuatAraGirdisi, numaralar: readonly Numara[], yol: Partial<NumaraYolu> = {}): Promise<NumaraSonucu> {
  const { ayrilan, adAranir, sayfalama }: NumaraYolu = { ayrilan: g.icerik === true ? 1 : 0, adAranir: o.ad !== null, sayfalama: a.sayfalama, ...yol };
  const belirsizlikler: Belirsizlik[] = [];
  const elenen: Numara[] = [];
  for (const [i, n] of numaralar.entries()) {
    const kararSayisi = n.olasi === "karar";
    const adim = await a.iste({ mevzuat_no: n.no, ...(kararSayisi ? { turler: [KARAR_TURU] } : {}) }, NUMARA_SAYFASI);
    if (adim.durum === "hata") return { yanit: adim, belirsizlikler, elenen, numara: n };
    const nasil = n.no === g.mevzuat_no ? "mevzuat_no ile" : "ifadedeki numarayla";
    const { ogeler, uyum, eksik, kanunDegil } = numarayiDenetle(adim.parca.ogeler.filter(mevzuatKunyesiMi), n, o);
    const ilk = ogeler[0];
    const adindaOlabilir = n.olasi === "adda" || kararSayisi;
    const kosullu = (n.tamAd && ilk !== undefined && adiGecen(ilk.ad, o)) || adindaOlabilir;
    if (uyum !== "tutuyor" && (n.olasi === "madde" || (n.olasi === "adda" && o.yedekAd === null))) {
      if (n.olasi === "adda") a.notlar.push(`arama_yolu: ${n.no} numaralı, bu adda mevzuat bulunamadı; ${n.no} adın parçası sayıldı`); // maddeninkini `atifNotu` söyler
      elenen.push(n);
      continue;
    }
    if (n.olasi === "arada" && (ilk === undefined || !onundekiAdi(ilk.ad, n.onunde!))) {
      a.notlar.push(`arama_yolu: ${n.no} numaralı, adı «${n.onunde}» ile tutan mevzuat bulunamadı; ${n.no} ifadenin parçası sayıldı`);
      elenen.push(n);
      continue;
    }
    const kalkmis = n.karsilik?.guncel === undefined ? null : `eslesme_belirsiz: «${n.karsilik.yazilan}» ${n.no} sayılı ${n.karsilik.ad} sayıldı`;
    if (kalkmis !== null && (ilk === undefined || uyum === "tutmuyor")) {
      // Numarayı taşıyan başka türden belge (`KARAR SAYISI: 5421`) kalkmış kanun değildir, sonuçlara girmez
      belirsizlikler.push({ no: n.no, adim: { ...adim, durum: "bos", parca: { ...adim.parca, ogeler: [], toplam: 0 } }, kosullu: false, not: `${kalkmis}, kaynakta yok; yürürlükteki ${n.karsilik!.guncel} sayılı kanundur` });
      elenen.push(n);
      continue;
    }
    if (ilk === undefined && kararSayisi) {
      elenen.push(n); // notunu `yoluylaAra` söyler: numara adda da çıkabilir
      continue;
    }
    if (ilk === undefined) {
      if (o.ad === null && g.icerik !== true && i === numaralar.length - 1) {
        a.notlar.push(`arama_yolu: ${nasil} arandı (${n.no})`);
        return { yanit: adim, belirsizlikler, elenen, numara: n };
      }
      belirsizlikler.push({ no: n.no, adim, kosullu, not: `eslesme_belirsiz: ${n.no} numaralı mevzuat kaynakta${g.tur === undefined ? "" : ` (tur: ${g.tur})`} bulunamadı${adAranir ? ", ad ile arandı" : ""}` });
      elenen.push(n);
      continue;
    }
    const yanit = dilimle(adim.parca, ogeler, sayfalama);
    const bulunan = `${n.no} = ${kisaAd(ilk.ad)}`;
    if (uyum === "tutmuyor" || (adindaOlabilir && uyum !== "tutuyor")) {
      belirsizlikler.push({ no: n.no, adim: yanit, kosullu, not: `eslesme_belirsiz: ${bulunan}; ifadedeki ad buna uymuyor` });
      elenen.push(n);
      continue;
    }
    if (n.karsilik !== undefined) a.notlar.push(`arama_yolu: ${n.karsilik.yazilan} = ${n.no} sayılı ${n.karsilik.ad}; numarayla arandı`);
    else if (uyum === "kismi") a.notlar.push(`arama_yolu: ${nasil} arandı (${bulunan}); bu adda geçmeyen sözcük: ${eksik.join(", ")}`);
    else if (n.no !== g.mevzuat_no) a.notlar.push(`arama_yolu: ${nasil} arandı (${n.no})`);
    if (uyum === "tur_yok") a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${n.no} numaralı ${o.tur!.ad} kaynakta bulunamadı; sonuçlar aynı numaralı başka türden belgelerdir`);
    else if (kanunDegil) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${bulunan}; ifade kanun diyor, bu belge kanun değil (tür: ${ilk.tur})`);
    // Ad yazılmamışsa numara başka bir kanunun da olabilir: `7/3/1954 tarihli ve 6326 sayılı Kanun` Petrol Kanunu'dur, kaynaktaki 6326 değil.
    const adsiz = o.aranan.length === 0 && !adindanSozVar(ilk.ad, o) && !basHarfleriyle(ilk.ad, o);
    const hangisi = o.kalkmis !== null && kalkmisKaydi(ilk, o); // `mülga 6570 sayılı Kanun`: kalkmış kayıt
    const adas = adsiz && !hangisi && n.no !== g.mevzuat_no && (o.tur === null || o.tur.kodlar.includes("KANUN")) ? adasUyarisi(n.no, ogeler, o.yil) : null;
    if (adas !== null) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${adas}`);
    if (kalkmis !== null) a.uyar("eslesme_belirsiz", `${kalkmis} (yürürlükteki: ${n.karsilik!.guncel}); aranan başka bir kalkmış kanunsa numarasını yazın`);
    const guncel = o.tablo?.girdi.no;
    if (n.olasi === "eski" && guncel) a.notlar.push(`arama_yolu: ${n.no} eski kanunun numarası sayıldı; madde ${n.no} aranıyorsa: mevzuat_getir(mevzuat_no: ${guncel}, madde: ${n.no})`);
    // Belge ifadedeki adı taşıyor ama adı o değilse o ad başka bir mevzuatın olabilir: `4735 sayılı Kamu İhale Kanunu` (4735 Kamu İhale Sözleşmeleri Kanunu, 4734 Kamu İhale Kanunu). Birden çok türlü adı
    // (`… Kanunlarda Değişiklik … Kanun`) numara ayırt eder; tablodaki ad ve kısaltma (`borçlar 6098` de) zaten numarasıyla denetlendi.
    const ad = kararSayisi ? o.kendi!.ad : n.olasi === "adda" ? (o.ad ?? "").replace(/^[0-9]+ /u, "") : (o.ad ?? "");
    const adiBelli = n.tamAd || n.onunde !== undefined || o.tablo !== undefined || o.aranan.length === 0 || adiAyni(ilk.ad, ad, o) || numarasiylaKanun(`${n.no} ${ad}`) !== undefined;
    const adDenetlenir = !adiBelli && a.sayfalama.sayfa === 1;
    let adDenetlenemedi = false;
    if (adDenetlenir && a.kalanIstek <= ayrilan) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${bulunan}; numara ile adın aynı mevzuata ait olduğu denetlenmedi (istek sınırı)`);
    else if (adDenetlenir) {
      const adla = await a.iste({ ad }, NUMARA_SAYFASI);
      adDenetlenemedi = adla.durum === "hata";
      if (adla.durum === "hata") a.notlar.push(`arama_yolu: ifadedeki ad ayrıca aranamadı${adla.parca.tamam ? "" : ` (${adla.parca.sebep})`}; numara ile adın aynı mevzuata ait olduğu denetlenmedi`);
      const obur = ogeleri(adla.parca).filter(mevzuatKunyesiMi).filter((k) => adiBu(k, ad, o));
      if (adla.durum !== "hata" && obur.length > 0) {
        a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${bulunan}; ifadedeki ad başka bir mevzuatın adı: ${obur[0]!.mevzuat_no} = ${kisaAd(obur[0]!.ad)}`);
        yanit.parca = birlestir(yanit.parca as TamamParca, { ...adla.parca, ogeler: obur, toplam: obur.length });
      }
    }
    return { yanit, belirsizlikler, elenen, numara: n, belgeler: ogeler, adDenetlenemedi };
  }
  return { yanit: null, belirsizlikler, elenen };
}

/**
 * İfade kalkmış mevzuat diyor, gelen ilk belge yürürlükte: `mülga Kurumlar Vergisi Kanunu` (öncekinin numarası bilinmiyor), `mülga 6085 sayılı Kanun` (1953'te Karayolları Trafik Kanunu, bugün Sayıştay Kanunu).
 * Numaranın yanında ad da yazılmışsa ikisi zaten birlikte denetlendi. `null`: ifade öyle demiyor ya da gelen söylenen belge.
 */
function kalkmisUyarisi(o: AdOkumasi, ilk: MevzuatKunye | undefined): string | null {
  if (o.kalkmis === null || ilk === undefined) return null;
  const kalktigiBilinen = [...ONCEKI_KANUNLAR.values()].some((k) => k.no === ilk.mevzuat_no); // 1475 kaynakta Kanun kaydıyla da duruyor: 14. maddesi yürürlükte
  if (kalkmisKaydi(ilk, o)) {
    // `mülga FSEK`: numara (5846) tablodan, yürürlükteki kanundan geldi. `mülga HUMK`: tablodaki kanunun (1086) kendisi kalkmış
    const tablodan = o.numaralar.some((n) => n.no === ilk.mevzuat_no && n.karsilik !== undefined && n.karsilik.guncel === undefined);
    if (!tablodan || kalktigiBilinen) return null;
    return `eslesme_belirsiz: ifade kalkmış bir mevzuatı söylüyor («${o.kalkmis}»), gelen kayıt yürürlükteki ${ilk.mevzuat_no} sayılı kanunun kaldırılmış hükümleri; daha eski bir kanun aranıyorsa numarasını yazın`;
  }
  const bulunan = `${ilk.mevzuat_no} = ${kisaAd(ilk.ad)}`;
  if (o.numaralar.some((n) => n.olasi === undefined && (n.karsilik === undefined || n.karsilik.guncel !== undefined))) {
    if (o.ad !== null || !turuTutuyor(ilk, o) || kalktigiBilinen || !o.numaralar.some((n) => n.no === ilk.mevzuat_no)) return null;
    if (!kanunMu(ilk)) return `eslesme_belirsiz: ifade kalkmış bir mevzuatı söylüyor («${o.kalkmis}»), ${bulunan} kaynakta kalkmış görünmüyor`; // KHK ve kararname numarası yinelenmez
    return `eslesme_belirsiz: ifade kalkmış bir kanunu söylüyor («${o.kalkmis}»), ${bulunan} kaynakta kalkmış görünmüyor; aynı numaralı eski bir kanun aranıyor olabilir`;
  }
  if (adiTutuyor(ilk.ad, adIfadesi(o.kalkmis))) return null; // niteleyici belgenin adında yazıyor: `Eski Yugoslavya`da İşlenen …`
  return `eslesme_belirsiz: ifade kalkmış bir mevzuatı söylüyor («${o.kalkmis}»), ilk sonuç kaynakta kalkmış görünmüyor: ${bulunan}; aranan o değilse kalkmış olanın numarasını yazın`;
}

/**
 * Tür yazılıysa yazılan numaranın o türden belgesi ile yazılan adın kendisi öbürlerinin önüne geçer: `4735 sayılı Kamu İhale Kanunu`nda 4734, 4735 numaralı karar ve yönetmelikten öncedir;
 * `Yatırımlarda Devlet Yardımları Hakkında Karar` da adı onunla başlayan tebliğden (adın sondaki `(KARAR SAYISI: 9903)`ü sayılmaz). İfadenin türünden kalkmış kayıt (`kalkmisKaydi`) ve türü okunamayan belge başka türden sayılmaz;
 * yazılan sözleri adında taşıyan aynı numaralı belge başka türden de olsa geriye düşmez (`351 sayılı Çeşitli Kanun …` 351 sayılı KHK'dir). Ardından aynı numaralı öbür kalkmış kayıtlar gelir: `190 sayılı Kanun`da
 * kalkmış KHK, aynı numaralı ilgisiz karardan öncedir.
 */
function anilanBasta(ogeler: readonly Sonuc[], o: AdOkumasi, ad: string | null, kendi: KendiNo | null): Sonuc[] {
  if (o.tur === null && o.oburTur === null) return [...ogeler];
  const turdes = (k: MevzuatKunye): boolean => turuTutuyor(k, o) || kalkmisKaydi(k, o) || turOkunamadi(k.tur);
  const kendisi = (k: Sonuc): boolean => mevzuatKunyesiMi(k) && ((o.numaralar.some((n) => n.no === k.mevzuat_no) && (turdes(k) || adiniTasiyor(k.ad, o))) || (ad !== null && adiBu(k, ad, o)));
  const onde = (k: Sonuc): boolean => (kendi === null ? kendisi(k) : kendisiMi(k, kendi));
  const kalkmisAdas = (k: Sonuc): boolean => mevzuatKunyesiMi(k) && mulgaAsilTuru(k) !== null && o.numaralar.some((n) => n.no === k.mevzuat_no);
  const sirali = [...ogeler.filter(onde), ...basaAl(ogeler.filter((k) => !onde(k)), kalkmisAdas)];
  return o.kalkmis === null ? sirali : basaAl(sirali, (k) => mevzuatKunyesiMi(k) && kalkmisKaydi(k, o) && kendisi(k)); // `mülga Kurumlar Vergisi Kanunu`: aynı adlı kalkmış kayıt
}

/**
 * Ayrı ayrı anılan kanunlar (`ayriKanunlar`): her biri kendi numarasıyla, numarası bilinmiyorsa adıyla aranır; ifadenin bütünü aranmaz, çünkü iki adı birlikte taşıyan belge yalnız onları anan bir belgedir. Sonuçlar
 * ifadedeki sıradadır; kanunların kendisi, aynı numaralı öbür türlerden önce gelir. Adıyla aranan kanun, tek başına arandığında gelen belgeleri aynı sırayla ve aynı uyarıyla verir; yalnız bulunamayan ad, istek
 * sınırı yüzünden belge metinlerinde aranmaz.
 */
async function ayriAyriAra(a: CanliArama, g: MevzuatAraGirdisi, ifade: string, kanunlar: readonly AdOkumasi[]): Promise<ParcaSonuclari> {
  const metnin = g.icerik === true ? 1 : 0; // son istek belge metnindir
  const kimligi = (o: AdOkumasi): string => o.numaralar[0]?.no ?? `«${o.ad!}»`;
  /** Aynı kanunun kalkmış diye anılışı ayrı kanundur: `Kurumlar Vergisi Kanunu m. 5 ile eski Kurumlar Vergisi Kanunu m. 3`. */
  const anahtari = (o: AdOkumasi): string => `${o.kalkmis === null ? "" : "mülga "}${kimligi(o)}`;
  const hepsi = new Map(kanunlar.map((o) => [anahtari(o), o] as const).reverse()); // yinelenen anılışın ilki kalır
  const anilan = benzersiz(kanunlar.map(kimligi)); // her kimlik tek istek
  const istenen = anilan.slice(0, AZAMI_ISTEK - metnin);
  const aranan = benzersiz(kanunlar.filter((o) => istenen.includes(kimligi(o))).map(anahtari));
  /** `maddeli`: ifadedeki madde atfının kanunu olabilecek belgeler. */
  const gelen = new Map<string, { ilk: MevzuatKunye | undefined; maddeli: readonly MevzuatKunye[]; belgeler: readonly MevzuatKunye[] }>();
  const adimlar: Adim[] = [];
  const kalanlar = new Set(istenen);
  for (const anahtar of aranan) {
    let o = hepsi.get(anahtar)!;
    const kimlik = kimligi(o);
    kalanlar.delete(kimlik);
    const once = a.notlar.length;
    const ayrilan = kalanlar.size + metnin; // sonraki kanunların ve metnin isteği
    let adim: Adim;
    if (o.numaralar.length > 0) {
      const { yanit, belirsizlikler } = await numarayla(a, o, g, o.numaralar.slice(0, 1), { ayrilan, adAranir: false, sayfalama: NUMARA_SAYFASI });
      for (const b of belirsizlikler) a.uyar("eslesme_belirsiz", b.not);
      if (yanit?.durum === "bos") a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${kimlik} numaralı mevzuat kaynakta${g.tur === undefined ? "" : ` (tur: ${g.tur})`} bulunamadı`);
      adim = yanit ?? belirsizlikler[0]!.adim;
    } else {
      adim = await a.iste({ ad: o.ad! }, NUMARA_SAYFASI);
      if (adim.durum === "bos" && o.niteliksiz !== null && a.kalanIstek > ayrilan) {
        o = o.niteliksiz;
        adim = await a.iste({ ad: o.ad! }, NUMARA_SAYFASI);
      }
      if (adim.durum !== "hata") {
        const { ogeler, toplam } = adim.parca;
        const ad = adIfadesi(o.ad!);
        const sonu = (belgeAdi: string): string => adIfadesi(belgeAdi).split(" ").slice(-ad.split(" ").length).join(" ");
        const odur = (k: MevzuatKunye): boolean => adiTutuyor(k.ad, ad) || (turuTutuyor(k, o) && adiTutuyor(sonu(k.ad), ad)); // adı `ad`la biten kanun, onu içinde anan yönetmelik ya da değişiklik kanunu değil
        if (!ogeler.some((k) => mevzuatKunyesiMi(k) && odur(k))) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: adı ${kimlik} olan mevzuat bulunamadı; ayrı çağrıda belge metinlerinde de aranır`);
        if (toplam > ogeler.length) a.notlar.push(`arama_yolu: adında «${o.ad!}» geçen ${toplam} mevzuattan ilk ${ogeler.length} tanesi alındı; hepsi için adı ayrı çağrıda arayın`);
        adim.parca = { ...adim.parca, toplam: ogeler.length };
      }
    }
    if (adim.durum === "hata") a.notlar.push(`arama_yolu: ifadede anılan ${kimlik} aranamadı${adim.parca.tamam ? "" : ` (${adim.parca.sebep})`}; ayrı çağrıda arayın`);
    else adim.parca = { ...adim.parca, ogeler: anilanBasta(adim.parca.ogeler, o, o.ad, o.kendi) };
    const belgeler = ogeleri(adim.parca).filter(mevzuatKunyesiMi);
    const kalkmis = kalkmisUyarisi(o, belgeler[0]);
    if (kalkmis !== null) a.uyar("eslesme_belirsiz", kalkmis);
    adimlar.push(adim);
    const kuskulu = a.notlar.slice(once).some((n) => n.startsWith("eslesme_belirsiz"));
    gelen.set(anahtar, { ilk: belgeler[0], maddeli: kuskulu ? [] : atifAdaylari(belgeler.filter((k) => o.numaralar.length > 0 || adiBu(k, o.ad!, o)), o), belgeler });
  }
  const kendileri = [...gelen.values()].flatMap((x) => x.ilk ?? []);
  const hepsiArandi = istenen.length === anilan.length && adimlar.every((x) => x.durum !== "hata");
  if (kendileri.length > 0) a.notlar.push(`arama_yolu: ifadede birden çok kanun anılıyor, ${hepsiArandi ? "her biri" : "aranabilenler"} ayrı arandı (${benzersiz(kendileri.map((k) => `${k.mevzuat_no} = ${kisaAd(k.ad)}`)).join(", ")}); sonuçlar ifadedeki sırayla`);
  if (anilan.length > istenen.length) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ifadede anılan ${anilan.slice(istenen.length).join(", ")} aranmadı (istek sınırı); ayrı çağrıda arayın`);
  for (const o of kanunlar) {
    const g = gelen.get(anahtari(o));
    if (o.atif !== null) a.notlar.push(atifNotu(o.atif, false, g?.maddeli ?? [], g?.belgeler));
  }

  const sonuc: Adim[] = adimlar.filter((x, i) => x.durum === "hata" && adimlar.findIndex((y) => y.parca === x.parca) === i); // iki anılışın ortak isteği tek hatadır
  const [ilk, ...oburleri] = adimlar.flatMap((x) => (x.durum === "hata" ? [] : [x.parca]));
  if (ilk !== undefined) {
    const kimlikler = new Set(kendileri.map((k) => k.kimlik));
    const parca = oburleri.reduce(birlestir, ilk);
    sonuc.unshift(dilimle(parca, basaAl(parca.ogeler, (k) => mevzuatKunyesiMi(k) && kimlikler.has(k.kimlik)), a.sayfalama));
  }
  if (metnin > 0 && a.kalanIstek > 0) {
    const temiz = temizle(ifade);
    const { adim } = await metindeAra(a, { mevzuatNo: undefined, metin: ifade, temiz, ad: temiz.ifade, onde: sonuc.flatMap((x) => ogeleri(x.parca)) });
    a.notlar.push(...dilNotu(temiz), `arama_yolu: ${METIN_NOTU[adim.durum]}`);
    sonuc.push(adim);
  }
  return a.bitir(sonuc);
}

const KENDISININ: Readonly<Record<NonNullable<AdOkumasi["oburTur"]>, string>> = { tebliğ: "tebliğin", karar: "kararın", belge: "belgenin" };
/** Kendi numarasıyla anılan belge bu mu? */
const kendisiMi = (k: Sonuc, { no, ad }: KendiNo): boolean => mevzuatKunyesiMi(k) && kendiNosuTutuyor(k.ad, no, adIfadesi(ad));

/**
 * Tebliğin numarası `mevzuat_no` değildir, adında yazar (`(SERİ NO:310)`, `(SERİ: B SIRA NO: 16)`): `phrase`te adla birlikte aranır, yalnız adı ve numarası tutan belge yanıttır. Adı şapkalı kayıtlı olabilir:
 * `ikinciDe` ise şapka taşıyabilecek sözcükler olmadan bir kez daha aranır. Yazıldığı gibi bulunamamış ad (`yerinde`) doğrudan öyle aranır. `acikKendi`: kurum kısaltması açılmış okunuş; gelen ad kısaltmayı
 * değil açık adı taşıyabilir.
 */
async function seriyle(a: CanliArama, o: AdOkumasi, kendi: KendiNo, ikinciDe: () => boolean, acikKendi: KendiNo | null): Promise<NumaraSonucu> {
  const { tam, sapkasiz } = seriIfadeleri(kendi, METIN_AZAMI);
  const yok = { yanit: null, belirsizlikler: [], elenen: [] };
  let adim = await a.iste({ phrase: kendi.yerinde ? (sapkasiz ?? tam) : tam }, NUMARA_SAYFASI);
  const bulunan = (): MevzuatKunye[] => ogeleri(adim.parca).filter(mevzuatKunyesiMi).filter((k) => kendisiMi(k, kendi) || (acikKendi !== null && kendisiMi(k, acikKendi)));
  if (adim.durum !== "hata" && bulunan().length === 0 && sapkasiz !== null && ikinciDe()) adim = await a.iste({ phrase: sapkasiz }, NUMARA_SAYFASI);
  if (adim.durum === "hata") return { ...yok, yanit: adim };
  const belgeler = bulunan();
  if (belgeler.length === 0) return { ...yok, ananlar: dilimle(adim.parca, adim.parca.ogeler, a.sayfalama) };
  a.notlar.push(`arama_yolu: ${kendi.no} ${KENDISININ[o.oburTur ?? "belge"]} kendi numarası sayıldı, adla birlikte arandı`);
  return { ...yok, yanit: dilimle({ ...adim.parca, toplam: belgeler.length }, belgeler, a.sayfalama), belgeler };
}

type MetinIstegi = {
  /** Kaynakta süzgeç olarak birlikte gidecek numara (işleçli ifade ya da `icerik`). */
  mevzuatNo: string | undefined;
  /** Ajanın sözcükleri ve kaynağa giden hâli. */
  metin: string;
  temiz: AramaIfadesi;
  /** Aranan ad, `aramaIfadesi` yazımıyla: belgenin adı buna göre eşlenir. */
  ad: string;
  /** Numara ya da ad aramasının bulduğu belgeler; `null`: ifade işleçlidir, kaynağın sırası korunur. */
  onde: readonly Sonuc[] | null;
};
type MetinSonucu = {
  adim: Adim;
  /** Bir belgenin adı aranan adın bütün sözcüklerini taşıyor. */
  tutan: boolean;
  /** 0 sonuç dar ifadeden gelmiş olabilir: ifade değişti ya da adı şapkalı kayıtlı belge denenemedi. */
  dar: boolean;
  /** Metinde ad yalnız istenen numarayla birlikte arandı (`3 no MASAK tebliği`): adı numarasız anan belge gelmez. */
  numarayla?: true;
};

/**
 * Ad ve belge metni araması (`phrase`). Adı şapkalı kayıtlı mevzuat şapkasız ifadeyle gelmez: adı tutan belge yoksa Bedesten, şapka taşıyabilecek sözcükler olmadan bir kez daha aranır. O yanıttan yalnız adı tutan
 * belgeler alınır ve başa konur; hatası ilk sonucu bozmaz.
 */
async function metindeAra(a: CanliArama, m: MetinIstegi): Promise<MetinSonucu> {
  const adiTutan = (o: Sonuc): boolean => mevzuatKunyesiMi(o) && adiTutuyor(o.ad, m.ad);
  const adim = await a.iste({ ...(m.mevzuatNo === undefined ? {} : { mevzuat_no: m.mevzuatNo }), phrase: m.temiz.ifade });
  if (adim.durum === "dolu" && m.onde !== null) adim.parca = { ...adim.parca, ogeler: basaAl(adim.parca.ogeler, adiTutan) };
  const tutan = [...(m.onde ?? []), ...ogeleri(adim.parca)].some(adiTutan);

  const ikinci = ikinciArama(m.metin, m.temiz.ifade);
  if (ikinci === null) return { adim, tutan, dar: m.temiz.degisti };
  if (ikinci.ifade === null || a.sayfalama.sayfa > 1 || m.mevzuatNo !== undefined || adim.durum === "hata" || tutan || a.kalanIstek === 0) return { adim, tutan, dar: true };

  const ek = await a.iste({ phrase: ikinci.ifade });
  const nota = `sapka: kaynak şapkalı harfi (â, î, û) ayrı harf sayar; ${ikinci.cikan.join(", ")} çıkarılarak yeniden`;
  if (ek.durum === "hata") {
    a.notlar.push(`${nota} aranamadı${ek.parca.tamam ? "" : ` (${ek.parca.sebep})`}`);
    return { adim, tutan, dar: true };
  }
  const bulunan = ek.parca.ogeler.filter(adiTutan);
  a.notlar.push(`${nota} arandı: ${bulunan.length === 0 ? "adı tutan belge bulunamadı" : `adı tutan ${bulunan.length} belge başa eklendi`}`);
  if (bulunan.length === 0) return { adim, tutan, dar: m.temiz.degisti };
  return { adim: { durum: "dolu", parca: birlestir({ ...ek.parca, ogeler: bulunan, toplam: bulunan.length }, adim.parca) }, tutan: true, dar: false };
}

const temizle = (metin: string, alan = "ifade"): AramaIfadesi => aramaIfadesi(metin, { kip: "temizle", alan, azami: METIN_AZAMI });
/** `adOku`nun okuduğu ad, aynı yazımla. İşleç taşımaz: noktalaması silinmiş `(NOT)` dışlama sanılmasın. */
const adIfadesi = (ad: string): string => aramaIfadesi(ad, { kip: "temizle", islecsiz: true }).ifade;
const dilNotu = (temiz: AramaIfadesi): string[] => [ifadeNotu(temiz, "mevzuat adı araması") ?? []].flat();
const yazimNotu = (ifade: string): string[] => [hukumetNotu(ifade, "û") ?? []].flat();

/** Bulunamayan ifade için ne yazılacağını, uyarıda söylenmemişse, notlara ekler; `false`: söylenecek bir şey yok. */
function yazimiOner(a: CanliArama, metin: string, numarayla: boolean): boolean {
  const oneriler = yazimOnerisi(metin, numarayla);
  a.notlar.push(...oneriler.filter((o) => !a.notlar.some((n) => n.endsWith(o))).map((o) => `yazim: ${o}`));
  return oneriler.length > 0;
}

const ANAN_BELGELER = "ifadeyi metninde anan belgeler olabilir";
/** Metin aramasının `arama_yolu` notundaki karşılığı. */
const METIN_NOTU: Readonly<Record<Adim["durum"], string>> = {
  dolu: "belge metinlerinde de arandı, adı tutanlar başta",
  sayfa_otesi: "belge metinlerinde de arandı",
  bos: "belge metinlerinde yok",
  hata: "belge metinlerinde arama yanıt vermedi",
};

const metinNotu = ({ adim, numarayla }: MetinSonucu): string => (numarayla === true && adim.durum === "bos" ? "belge metinlerinde adıyla numarası birlikte bulunmadı" : METIN_NOTU[adim.durum]);

/** Ad aramasının tek notu: nerede arandı, sonuç neyi gösterir. */
function adNotu(ad: string, { durum }: Adim, metin: MetinSonucu | null, metinIstendi: boolean): string {
  if (durum === "bos") {
    const metinde = metin === null ? "belge metinlerinde aranmadı (istek sınırı)" : metin.adim.durum === "dolu" ? `${metin.tutan && !yalnizSayi(adIfadesi(ad)) ? "adı bütün sözcükleri taşıyan belge başta, öbür sonuçlar" : "sonuçlar"} ${ANAN_BELGELER}` : metinNotu(metin);
    return `arama_yolu: adında «${ad}» geçen mevzuat bulunamadı; ${metinde}`;
  }
  const sapkali = (ikinciArama(ad, adIfadesi(ad))?.cikan ?? []).filter((s) => yazimNotu(s).length === 0); // `hükümet`inki ayrı nottur
  const yazimlar = sapkali.length === 0 ? "" : `; kaynak şapkalı ve şapkasız yazımı ayrı sayar: ${sapkali.join(", ")}`;
  const adlarda = durum === "hata" ? `mevzuat adlarında arama yanıt vermedi («${ad}»)` : `mevzuat adlarında arandı («${ad}»${yazimlar})`;
  const metinde = metin !== null ? `; ${metinNotu(metin)}` : durum === "hata" ? "" : `; belge metinlerinde ${metinIstendi ? "arama tamamlanamadı" : "aramak için icerik: true"}`;
  return `arama_yolu: ${adlarda}${metinde}`;
}

/** Maddeyi getirecek çağrı. Kararın ve tüzüğün madde adresi yoktur: `null`. */
function maddeCagrisi(k: MevzuatKunye, madde: string): string | null {
  const no = numaraNormal(k.mevzuat_no);
  if (no === madde) return null; // `Gelir Vergisi Kanunu 193/40`: ilk sayı kanunun kendisi
  if (cagrisiYaniltir(k)) return null;
  if (kanunMu(k) && k.tr_uri === null) return `mevzuat_getir(mevzuat_no: ${no}, madde: ${madde})`; // eski seri
  const tur = DIGER_MEVZUAT_TURLERI.find((t) => hedefTuruMu(k.tur, t));
  const adres = kanunMu(k) ? kanunUri(no, madde) : tur === undefined ? null : mevzuatUri(tur, no, madde);
  if (adres === null) return null;
  const [sayi, harf] = madde.split("/");
  return `mevzuat_getir(tr_uri: ${adres})${harf === undefined ? "" : `; «${harf}» bent ise m${sayi}`}`; // `8/A` madde de olabilir, `125/E` bent de
}

/** Atfın mevzuatı olabilecek belgeler: ifade `mülga` diyorsa kalkmış kayıt, öyle kayıt yoksa ve ifade demiyorsa söylenen türden belgeler. */
const atifAdaylari = (belgeler: readonly MevzuatKunye[], o: AdOkumasi): readonly MevzuatKunye[] => {
  const kalkmis = o.kalkmis === null ? [] : belgeler.filter((k) => kalkmisKaydi(k, o));
  return kalkmis.length > 0 ? kalkmis : belgeler.filter((k) => turuTutuyor(k, o));
};

/**
 * Aramaya girmeyen madde atfının notu. `adaylar`: ifadedeki mevzuat olabilecek belgeler; çağrı ancak tek mevzuata indirgenebiliyorsa yazılır. Kalkmış kaydın yürürlükteki eşi `belgeler`deyse onun çağrısı da yazılır: 506'nın
 * kaldırılmış maddeleri ayrı belgededir, 1475'in 14. maddesi ise yürürlüktedir.
 */
function atifNotu({ yazilan, madde }: Atif, denendi: boolean, adaylar: readonly MevzuatKunye[], belgeler: readonly MevzuatKunye[] = []): string {
  const ne = /^(?:19|20)[0-9]{2}$/u.test(yazilan) ? "madde ya da yıl" : "madde atfı";
  const cagrilar = madde === null ? [] : benzersiz(adaylar.flatMap((k) => maddeCagrisi(k, madde) ?? []));
  const sayildi = denendi ? `${yazilan} numaralı, bu adda mevzuat bulunamadı; ${yazilan} ${ne} sayıldı, ad aramasına girmedi` : `«${yazilan}» ${ne} sayıldı, numara ve ad aramasına girmedi`;
  if (cagrilar.length !== 1) return `arama_yolu: ${sayildi}`;
  if (!adaylar.some((k) => mulgaAsilTuru(k) !== null)) return `arama_yolu: ${sayildi}; maddenin metni: ${cagrilar[0]}`;
  const kalan = belgeler.find((k) => kanunMu(k) && k.mevzuat_no === adaylar[0]!.mevzuat_no);
  const yururlukteki = kalan === undefined ? null : maddeCagrisi(kalan, madde!);
  return `arama_yolu: ${sayildi}; maddenin kaldırılmış metni: ${cagrilar[0]}${yururlukteki === null ? "" : `; madde hâlâ yürürlükteyse: ${yururlukteki}`}`;
}

/** Kurum kısaltması açılmış ifade ve okunuşu. `ad`: ad aramasına giden söz; tebliğin numarası ona girmez, gelen adlarda aranır. */
type AcikOkuma = KurumAcilimi & { o: AdOkumasi; ad: string | null };
/** `null`: ifadede kurum kısaltması yok ya da açılmış ifade kaynağın sınırını aşıyor. */
function acikOku(ifade: string, secenek: Parameters<typeof adOku>[1]): AcikOkuma | null {
  const acilim = kurumAcilimi(ifade);
  if (acilim === null || [...acilim.ifade].length > METIN_AZAMI) return null;
  const o = adOku(acilim.ifade, secenek);
  return { ...acilim, o, ad: o.kendi?.ad ?? o.ad };
}
const acikNotu = ({ acilan }: AcikOkuma, arama: "ad" | "belge metni", { durum }: Adim): string =>
  `arama_yolu: ${acilan}; ${durum === "bos" ? `açık adıyla ${arama} araması da boş döndü` : `kısaltmayla ${arama} araması boş döndü, açık adıyla ${durum === "hata" ? "aramaya yanıt gelmedi" : "arandı"}`}`;
/**
 * Açık adın tek ad isteği; `null`: açık ad da boş. İstek öbür adımların payından düşmez: boşsa arama kısaltma hiç açılmamış gibi sürer. `buldu`: başka arama gerekmez; numaralı tebliğde istenen numara da gelmiş olmalıdır (o
 * başa alınır), gelmediyse ya da istek yanıtsız kaldıysa kısaltmayla numaralı arama yine yapılır; o da bulamazsa gelen öbür tebliğler sunulur. `numaraGeldi`: istenen numara bu yanıtta, hangi sayfada olursa olsun, var.
 * «Genel»i yazılmamış numaralı tebliğ önce `Genel Tebliği` adıyla aranır (kaynak sözcükleri yan yana arar), numara gelmezse ve `sakla`dan çok istek kaldıysa yazıldığı adla. `aranan`: yanıtı getiren ad.
 */
async function acikAdla(a: CanliArama, acik: AcikOkuma, ad: string, sakla: number): Promise<{ adim: Adim; aranan: string; buldu: boolean; numaraGeldi: boolean } | null> {
  const { kendi } = acik.o;
  a.kalanIstek++;
  const odur = (k: Sonuc): boolean => kendi !== null && kendisiMi(k, kendi);
  const iste = (aranacak: string): Promise<Adim> => a.iste({ ad: aranacak }, kendi === null ? a.sayfalama : NUMARA_SAYFASI);
  const sozler = ad.split(" ");
  const genelsiz = kendi !== null && acik.o.oburTur === "tebliğ" && /^tebliğ/u.test(trKucuk(sozler.at(-1)!)) && trKucuk(sozler.at(-2) ?? "") !== "genel";
  let aranan = genelsiz ? [...sozler.slice(0, -1), "Genel", sozler.at(-1)!].join(" ") : ad;
  let adim = await iste(aranan);
  if (genelsiz && !ogeleri(adim.parca).some(odur) && a.kalanIstek > sakla) {
    const duz = await iste(ad);
    if (duz.durum === "dolu" ? adim.durum !== "dolu" || ogeleri(duz.parca).some(odur) : adim.durum === "bos") [adim, aranan] = [duz, ad];
  }
  a.notlar.push(acikNotu(acik, "ad", adim));
  if (adim.durum === "bos") return null;
  if (adim.durum === "hata" || kendi === null) return { adim, aranan, buldu: kendi === null, numaraGeldi: false };
  const numaraGeldi = adim.parca.ogeler.some(odur);
  return { adim: dilimle(adim.parca, basaAl(adim.parca.ogeler, odur), a.sayfalama), aranan, buldu: numaraGeldi, numaraGeldi };
}

/** Tebliğin adının sonundaki kendi numarası: `(SIRA NO: 593)`, `(SERİ NO:311)`, `(SIRA NO: 594)*`. */
const TEBLIG_NOSU = /no[ :]{0,3}([0-9]{1,6})[ )*]{0,3}$/u;
/** Adın ilk numarası dizi türüyle (`sıra no 5`, `seri: b sıra no: 16`): dizinin adı bunun önündedir (`… (SERİ NO: 4)'DE DEĞİŞİKLİK …`). */
const DIZI_NOSU = /(?:(?:seri|sıra)(?:[ :]{1,3}[a-zçğıöşü])?[ :]{1,3}){0,2}no[ :.]{0,3}[0-9]/u;
/** İfade tebliğ numarasını yazıyor ama `KendiNo` okunmadı: `… Genel Tebliği 599`, `599 No'lu Tebliğ`. Dört haneli sayı (kanun numarası, yıl) tebliğ numarası sayılmaz. */
const YALIN_TEBLIG_NOSU = /genel tebliği? ([0-9]{1,3})$/u;
const NOLU_TEBLIG_NOSU = /(?:^| )([0-9]{1,3}) (?:(?:sıra|seri) )?no(?:[.'’]?lu)? (?:genel )?tebliği?$/u;

/** İfadede tebliğden ve numarasından önce anılan kanun: `Gelir Vergisi`, `VUK`, `KDV` (tabloda `KDVK`). Çok anlamlı (`KVK`) ya da tanınmayan adda `undefined`. */
function tebliginKanunu(ifade: string): { no: string; ad: string } | undefined {
  const onu = trKucuk(ifade).split(/[0-9]|genel tebliğ|tebliğ/u, 1)[0]!.trim();
  if (onu === "" || ortakKisaltmalar(onu.toLocaleUpperCase("tr")).length > 0) return undefined; // `KVK` + `k` = KVKK olmasın
  return [onu, `${onu} kanunu`, `${onu}k`].map((ad) => adiylaKanun(ad)).find((k) => k !== undefined);
}

const yaziliTebligNosu = (ifade: string): string | null => {
  const metin = trKucuk(ifade).trim();
  const yalin = YALIN_TEBLIG_NOSU.exec(metin)?.[1];
  if (yalin !== undefined) {
    // Yalın sayı anılan kanunun kendi numarasıysa (`Gelir Vergisi Genel Tebliği 193`) kanun anılıyordur; kanun tanınmıyorsa her kanun numarası öyle sayılır
    const kanun = tebliginKanunu(ifade);
    return (kanun === undefined ? kanunNosuOlabilir(yalin) : kanun.no === yalin) ? null : yalin;
  }
  return NOLU_TEBLIG_NOSU.exec(metin)?.[1] ?? null;
};

/** `4734 sayılı …`: numara kanunun da olabilir; dört hanelisi gibi onda da karşılaştırmasız not yazılmaz. */
const sayiliIleMi = (ifade: string, no: string): boolean => new RegExp(`(?:^| )${no} (?:sayılı|numaralı)(?: |$)`, "u").test(trKucuk(ifade));

/** Kaynağın bildirdiği kayıtların hepsi gelmedi mi? */
const kesikMi = ({ parca }: Adim): boolean => parca.tamam && parca.toplam > parca.ogeler.length;

/**
 * Gelenlerde `no` numaralı ve aranan olabilecek tebliğ var mı? Ancak ifadenin kanunu tanınıyor ve gelen ad onu taşımıyorsa başka tebliğdir; kuşkuda (`SGK`, `KVK`, konu adı) var sayılır: yanlış «yok» demek susmaktan kötüdür.
 * Tebliğin adında «Kanunu» yazmayabilir (`GELİR VERGİSİ GENEL TEBLİĞİ`): kanunun adı onsuz aranır.
 */
function tebligGeldiMi(adimlar: readonly Adim[], no: string, ifadeler: readonly string[]): boolean {
  const gelen = adimlar.flatMap(({ parca }) => ogeleri(parca).filter(mevzuatKunyesiMi)).filter((k) => TEBLIG_NOSU.exec(trKucuk(k.ad).trim())?.[1] === no);
  const kanunlar = ifadeler.flatMap((i) => tebliginKanunu(i) ?? []);
  if (kanunlar.length === 0) return gelen.length > 0;
  return kanunlar.some((kanun) => {
    const adlar = [adIfadesi(trKucuk(kanun.ad).replace(/ kanunu$/u, "")), ...(kanun.no === TAHSIL_KANUNU ? ["tahsilat"] : [])];
    return gelen.some((k) => adlar.some((ad) => kendiNosuTutuyor(k.ad, no, ad)));
  });
}

/** Bu kanunun genel tebliği kanunun adıyla değil «Tahsilat Genel Tebliği» adıyla yayımlanır. */
const TAHSIL_KANUNU = "6183";

/** Numarası ayırt edilemeyen ya da karşılaştırılacak kaydı olmayan tebliğin notu: «en yeni» demez. */
const dizisizNot = (no: string, gorulmeyen: boolean): string =>
  `resmi_gazete: ${no} bu aramada gelenlerde yok${gorulmeyen ? " ve görülmeyen kayıtlar var (öbür sayfalara bakın); orada da yoksa ve" : ";"} daha yeni bir numaraysa Resmî Gazete'de olabilir, günü biliniyorsa resmi_gazete_ara. «Bulunamadı», ${no} yok demek değildir`;

/**
 * Aranan numaralı tebliğ gelmediyse not: yeni tebliğ Resmî Gazete'de çıkmış, kaynağa henüz girmemiş olabilir. Ek istek göndermez. «En yeni» yalnız tek dizide (aynı alt konu, aynı sıra/seri) ve numarası en büyük kaydın
 * günü de en yeniyse denir; dizinin daha büyük numarası geldiyse not yoktur. Görülmeyen kayıt varken (kesik liste, sonraki sayfa) «yalnız Resmî Gazete'de» denmez.
 */
function yeniTebligNotu(adimlar: readonly Adim[], { no, ad }: KendiNo, ifade: string, sayfa: number): string | null {
  if (!/^[0-9]+$/u.test(no)) return null;
  const adi = adIfadesi(ad);
  const adaslar = adimlar.flatMap(({ parca }) => {
    const bulunan = ogeleri(parca).filter(mevzuatKunyesiMi).flatMap((k) => {
      const kucuk = trKucuk(k.ad).trim();
      const sayi = TEBLIG_NOSU.exec(kucuk)?.[1];
      const dizi = DIZI_NOSU.exec(kucuk);
      if (sayi === undefined || dizi === null || !kendiNosuTutuyor(k.ad, sayi, adi)) return []; // sondaki numara: değişiklik tebliği de dizisindendir
      return [{ sayi: Number(sayi), gun: k.rg_tarihi, kok: kucuk.slice(0, dizi.index), tur: dizi[0].replace(/[^a-zçğıöşü]/gu, "") }];
    });
    return bulunan;
  });
  const kesik = adimlar.some((x) => kesikMi(x) && ogeleri(x.parca).length > 0);
  const dizisiz = (gorulmeyen: boolean): string | null => (no.length > 3 || sayiliIleMi(ifade, no) ? null : dizisizNot(no, gorulmeyen));
  if (sayfa > 1) return dizisiz(true);
  const sozler = trKucuk(ifade).split(/[^0-9a-zçğıöşüâîû]+/u);
  const istenen = /(?:^| )(sıra|seri) (?:no|numara)/u.exec(sozler.join(" "))?.[1];
  const dizide = istenen === undefined ? adaslar : adaslar.filter((x) => x.tur === `${istenen}no`);
  const diziler = new Set(dizide.map((x) => `${x.kok.replace(/[^0-9a-zçğıöşüâîû]/gu, "")}|${x.tur}`));
  // Ayraçtaki alt konu (`(TRANSİT REJİMİ)`) ifadede yazmıyorsa gelen dizinin aranan dizi olduğu bilinmez
  const altKonu = (dizide[0]?.kok.match(/\([^()]*\)/gu) ?? []).flatMap((a) => a.split(/[^0-9a-zçğıöşüâîû]+/u)).filter((s) => s !== "");
  const enYeni = [...dizide].sort((x, y) => y.sayi - x.sayi)[0];
  if (enYeni === undefined || diziler.size > 1 || altKonu.some((s) => !sozler.includes(s))) return dizisiz(kesik);
  if (enYeni.sayi >= Number(no)) return null;
  if (enYeni.gun !== null && dizide.some((x) => x.gun !== null && x.gun > enYeni.gun!)) return dizisiz(kesik);
  const gun = enYeni.gun === null ? "" : ` ve ${enYeni.gun} günlü`;
  const nerede = kesik ? "bu aramada gelenlerin en yenisi" : "kaynaktaki en yeni";
  const sonrasi = kesik ? "görülmeyen kayıtlar var, daha yeni numara onlarda ya da Resmî Gazete'de olabilir" : "daha yeni numara yalnız Resmî Gazete'de olabilir";
  return `resmi_gazete: ${nerede} ${enYeni.sayi} numaralı${gun}; ${sonrasi}, günü biliniyorsa resmi_gazete_ara. «Bulunamadı», ${no} yok demek değildir`;
}

/** İşleçsiz ifade: numara → ad → belge metni. `icerik: true` ise metin araması ad sonucundan bağımsız yapılır. */
async function yoluylaAra(a: CanliArama, g: MevzuatAraGirdisi, ifade: string): Promise<ParcaSonuclari> {
  const icerik = g.icerik === true;
  const icerikNo = icerik ? g.mevzuat_no : undefined; // numarası verilmiş belgenin içeriği aranıyor: ifade ad değildir
  const turKodlari = g.tur === undefined ? null : bedestenTurKodlari(g.tur);
  const turAranir = (kodlar: readonly string[]): boolean => turKodlari === null || turKodlari.some((k) => kodlar.includes(k));
  const secenek = { mevzuatNo: g.mevzuat_no, numaraYolu: turAranir(NUMARAYLA_ANILAN_TURLER), kararYolu: turAranir([KARAR_TURU]) };
  const kanunlar = g.mevzuat_no === undefined && secenek.numaraYolu ? ayriKanunlar(ifade, secenek) : [];
  if (kanunlar.length > 0) return ayriAyriAra(a, g, ifade, kanunlar);
  let o = adOku(icerikNo === undefined ? ifade : "", secenek);
  let { kendi } = o;
  const acik = acikOku(ifade, secenek); // istek göndermez
  const yazilanIfade = ifade; // `icerik`te belge metni ajanın yazdığıyla aranır

  let s = await numarayla(a, o, g, o.numaralar.slice(0, AZAMI_ISTEK - 1)); // son istek ada kalır
  const istekVar = (sonraki = 0): boolean => a.kalanIstek > sonraki + (icerik ? 1 : 0); // `icerik`te son istek metnindir
  const kendiNosuyla = async (k: KendiNo): Promise<void> => {
    const y = await (o.oburTur === "karar" ? numarayla(a, o, g, [{ no: rakamlari(k.no), tamAd: o.turSayisi > 1, olasi: "karar" }]) : seriyle(a, o, k, () => istekVar(1), acik?.o.kendi ?? null));
    s = { ...y, belirsizlikler: [...s.belirsizlikler, ...y.belirsizlikler] };
  };
  // Ajanın `mevzuat_no`su belgeyi getirdi, ifadede başka numara yazıyor. Öbürünün künyesi görülmedi: adresi yazılmaz, `tr://kanun/818` eski serinin 818'i olmayabilir.
  const numaraninki = s.numara?.no === g.mevzuat_no ? s.belgeler : undefined;
  const yazili = kendi?.no ?? o.numaralar.find((n) => n.no !== g.mevzuat_no && !n.tamAd && n.olasi === undefined && n.karsilik === undefined)?.no;
  const geldi = (k: Sonuc): boolean => (kendi === null ? mevzuatKunyesiMi(k) && k.mevzuat_no === yazili : kendisiMi(k, kendi));
  if (numaraninki !== undefined && yazili !== undefined && ![...numaraninki, ...ogeleri(s.yanit!.parca)].some(geldi)) {
    const { ad: bulunan, tr_uri } = numaraninki[0]!;
    a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ifadede ${yazili} numarası yazıyor, arama ${g.mevzuat_no} ile yapıldı (${[kisaAd(bulunan), tr_uri ?? []].flat().join(", ")}); ${yazili} denenmedi${kendi === null ? `, aranan oysa mevzuat_no: ${yazili} yazın` : ""}`);
  }
  let ad = o.ad;
  let adAdimi: Adim | null = null;
  if (s.yanit === null && kendi?.yerinde === false) await kendiNosuyla(kendi);
  if (s.yanit === null && ad !== null) adAdimi = await a.iste({ ad });
  // Kurumun kısaltması (`MASAK Genel Tebliği`): yazıldığı gibi aranan ad boşsa bir kez de açık adıyla. Konunun (`SGK prim borcu`) adı aranmaz, belge metni aranır (aşağıda).
  const acikAdim = adAdimi?.durum !== "bos" || (icerik && kendi === null) || acik?.ad == null || ifadeTuru(ifade) === "konu" ? null : await acikAdla(a, acik, acik.ad, kendi?.yerinde === true ? 1 : 0); // sırası gelmemiş numaralı arama bir istek saklar; o da metinde arar, `icerik`e ayrı istek saklanmaz
  if (adAdimi?.durum === "bos" && kendi?.yerinde === true && acikAdim?.buldu !== true) await kendiNosuyla(kendi);
  const numaraBuldu = s.yanit !== null && s.yanit.durum !== "hata"; // yanıtsız kalan numara isteği açık adın bulduklarını düşürmez
  const acikOkundu = !numaraBuldu && acik !== null && acikAdim !== null; // yanıt açık adla okunanındır
  if (!numaraBuldu && acik !== null && acikAdim !== null) {
    ({ ifade, ad, o } = acik);
    ({ kendi } = o);
    adAdimi = acikAdim.adim;
  }
  if (s.yanit === null && adAdimi?.durum === "bos" && o.yedekAd !== null && istekVar()) adAdimi = await a.iste({ ad: (ad = o.yedekAd) });
  if (s.yanit === null && adAdimi?.durum === "bos" && o.niteliksiz !== null && istekVar()) {
    o = o.niteliksiz;
    adAdimi = await a.iste({ ad: (ad = o.ad!) });
  }
  const { yanit, belirsizlikler, elenen, numara, belgeler, ananlar } = s;
  if (yanit !== null && (yanit.durum !== "hata" || adAdimi?.durum === "bos")) adAdimi = null; // numara, yazıldığı gibi aranan addan sonra buldu
  const ilk = yanit ?? adAdimi;

  let metin: MetinSonucu | null = null;
  const metinGerekli = icerik || adAdimi?.durum === "bos";
  if (metinGerekli && a.kalanIstek > 0) {
    const aranan = icerik ? yazilanIfade : o.metin.trim();
    const temiz = temizle(aranan);
    temiz.degisti ||= aranan !== (icerik ? yazilanIfade : ifade).normalize("NFC");
    a.notlar.push(...dilNotu(temiz));
    const onde = [...belirsizlikler.map((b) => b.adim), ...(ilk === null ? [] : [ilk])].flatMap((x) => ogeleri(x.parca));
    metin = await metindeAra(a, { mevzuatNo: icerikNo, metin: aranan, temiz, ad: ad === null ? temiz.ifade : adIfadesi(ad), onde });
    if (!icerik && metin.adim.durum === "dolu" && yalnizSayi(temiz.ifade))
      a.uyar("eslesme_belirsiz", "eslesme_belirsiz: ifadede ad yok, yalnız sayı var; sonuçlar bu sayıları metninde anan ilgisiz belgeler olabilir. Numarayla aramak için «N sayılı Kanun» ya da mevzuat_no yazın");
    if (metin.adim.durum === "bos" && acik !== null && a.kalanIstek > 0) {
      const acikMetin = icerik ? acik.ifade : acik.o.metin.trim();
      const acikTemiz = temizle(acikMetin);
      metin = await metindeAra(a, { mevzuatNo: icerikNo, metin: acikMetin, temiz: acikTemiz, ad: acik.ad === null ? acikTemiz.ifade : adIfadesi(acik.ad), onde: [] });
      a.notlar.push(acikNotu(acik, "belge metni", metin.adim));
    }
  } else if (ananlar !== undefined && (metinGerekli || (adAdimi?.durum === "hata" && ananlar.durum === "dolu"))) metin = { adim: ananlar, tutan: false, dar: true, numarayla: true };

  const gelenler = metin === null ? [] : ogeleri(metin.adim.parca).filter(mevzuatKunyesiMi);
  let cozuldu = (ilk?.durum === "dolu" && ad === o.ad) || gelenler.some((k) => adiTutuyor(k.ad, adIfadesi(ad ?? ifade)) && turuYeter(k.ad, o));
  if (kendi !== null) {
    const adlaGelen = [adAdimi, metin?.adim ?? null].filter((x) => x !== null);
    for (const x of adlaGelen) if (x.durum === "dolu") x.parca = { ...x.parca, ogeler: basaAl(x.parca.ogeler, (k) => kendisiMi(k, kendi)) };
    cozuldu = (yanit !== null && yanit.durum !== "hata") || (acikOkundu && acikAdim!.numaraGeldi) || adlaGelen.some((x) => ogeleri(x.parca).some((k) => kendisiMi(k, kendi)));
  }
  const adlaBulunan = ad === null ? [] : [adAdimi, metin?.adim].flatMap((x) => (x ? ogeleri(x.parca) : [])).filter(mevzuatKunyesiMi).filter((k) => adiTutuyor(k.ad, adIfadesi(ad)));
  const gecerli = belirsizlikler.filter((b) => !(b.kosullu && cozuldu) && !adlaBulunan.some((k) => numaraAdinda(k.ad, b.no)));
  const adimlar = [...gecerli.map((b) => b.adim), ...(ilk === null ? [] : [ilk]), ...(yanit !== null && adAdimi !== null ? [adAdimi] : []), ...(metin === null ? [] : [metin.adim])];
  for (const b of gecerli) a.uyar("eslesme_belirsiz", adAdimi?.durum === "hata" ? b.not.replace(", ad ile arandı", "; ad araması yanıt vermedi, biraz sonra yineleyin") : b.not);
  // Elenen aradaki sayı kanunun numarası değildir: `Bireysel Emeklilik … Kanunu 193 istisna`da 193 sayılı kanun öne geçmez
  const siralanan = { ...o, numaralar: o.numaralar.filter((n) => n.olasi !== "arada" || !elenen.some((e) => e.no === n.no)) };
  const sirala = (ogeler: readonly Sonuc[]): Sonuc[] => anilanBasta(ogeler, siralanan, ad, kendi);
  // `4734 kamu ihale`: sayı numarayla aranmadı, ilk sonuç başka bir kanun olabilir. Sonraki sayfada ilk sonuç bilinmez; `tur` numarayla anılan türleri dışlıyorsa sayı aranan belgenin olamaz; yalnız sayının notu yukarıda.
  if (a.sayfalama.sayfa === 1 && icerikNo === undefined && turAranir(NUMARAYLA_ANILAN_TURLER) && adimlar.some((x) => x.durum !== "hata") && !yalnizSayi(temizle(ifade).ifade)) {
    const sayfadaki = sirala(adimlar.flatMap((x) => ogeleri(x.parca))).filter(mevzuatKunyesiMi);
    const ilkSonuc = sayfadaki[0];
    const kalkmis = kalkmisUyarisi(o, ilkSonuc);
    if (kalkmis !== null) a.uyar("eslesme_belirsiz", kalkmis);
    for (const no of aranmayanNumaralar(ifade, o, ilkSonuc)) {
      const not = `${no} numarayla aranmadı; kanun numarasıysa mevzuat_no: "${no}" yazın`;
      if (kanunNosuOlabilir(no) || sayfadaki.some((k) => k.mevzuat_no === no)) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${not}`);
      else a.notlar.push(`arama_yolu: ${not}`);
    }
    if (ilkSonuc !== undefined && o.oburTur === null && yanit === null) for (const soz of ortakKisaltmalar(ifade)) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${soz}`);
    const anilan = ilkSonuc === undefined || o.oburTur !== null ? [] : karsilanmayanKanunlar(ifade, ilkSonuc);
    const ne = anilan.some((k) => /\D/u.test(k)) ? "kanun anılıyor" : "numara var"; // `4857, TBK = 6098`
    if (anilan.length > 0) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ifadede birden çok ${ne} (${anilan.join(", ")}), ilk sonuç hepsini karşılamıyor; her kanunu ayrı çağrıda mevzuat_no ile arayın`);
  }
  if (ad !== null && adAdimi !== null) a.notlar.push(adNotu(acikOkundu && adAdimi === acikAdim!.adim ? acikAdim!.aranan : ad, adAdimi, metin, icerik));
  else if (metin !== null) a.notlar.push(`arama_yolu: ${metinNotu(metin)}`);
  if (kendi !== null && !cozuldu && a.yanitsiz) {
    // Bakılamayan «yok» değildir
    const neyi = `${kendi.no} numaralı ${o.oburTur}`;
    if (adimlar.some((x) => ogeleri(x.parca).length > 0)) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: gelenler istenen numara değildir; ${kendi.no} numaralı ${KENDISININ[o.oburTur!]} araması tamamlanamadı (kaynak yanıt vermedi). Biraz sonra yineleyin`);
    else a.notlar.push(`arama_yolu: ${neyi} aranamadı: kaynak yanıt vermedi. «Yok» demek değildir; biraz sonra yineleyin`);
  } else if (kendi !== null && !cozuldu) {
    const numarasiz = kendi.adli && (ad === kendi.ad ? adAdimi : icerik ? null : metin?.adim); // tebliğ adıyla, karar belge metninde
    const not = `${kendi.no} numaralı${kendi.adli ? ", bu adda" : ""} ${o.oburTur} bulunamadı${numarasiz && numarasiz.durum !== "hata" ? "; ad numarasız arandı" : ""}`;
    const obur = acikOkundu ? "; gelenler istenen numara değildir" : ""; // açık adla gelen öbür tebliğler
    if (adimlar.some((x) => ogeleri(x.parca).length > 0)) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${not}${obur}`);
    else a.notlar.push(`arama_yolu: ${not}`);
    const yeni = o.oburTur === "tebliğ" && kendi.adli ? yeniTebligNotu(adimlar, kendi, yazilanIfade, a.sayfalama.sayfa) : null;
    if (yeni !== null && !tebligGeldiMi(adimlar, kendi.no, [yazilanIfade, ...(acik === null ? [] : [acik.ifade])])) a.notlar.push(yeni);
  }
  const yaziliNo = kendi === null && o.oburTur === "tebliğ" && !a.yanitsiz ? yaziliTebligNosu(yazilanIfade) : null;
  if (yaziliNo !== null && !tebligGeldiMi(adimlar, yaziliNo, [yazilanIfade, ...(acik === null ? [] : [acik.ifade])])) {
    a.notlar.push(dizisizNot(yaziliNo, a.sayfalama.sayfa > 1 || adimlar.some(kesikMi)));
    if (tebliginKanunu(yazilanIfade)?.no === TAHSIL_KANUNU) a.notlar.push(`arama_yolu: ${TAHSIL_KANUNU} sayılı Kanunun genel tebliği «Tahsilat Genel Tebliği» adıyla yayımlanır: «Tahsilat Genel Tebliği ${yaziliNo}» yazın`);
  }
  if (o.atlanan !== null && adAdimi !== null) {
    const oneri = kendi !== null || o.oburTur === null || o.oburTur === "belge" ? "" : `; ${KENDISININ[o.oburTur]} kendi numarasıysa «${o.atlanan} no'lu …» yazın`;
    a.notlar.push(`arama_yolu: ifadedeki ${o.atlanan} numarası aranmadı, adı geçen ya da dayanak kanunun sayıldı${oneri}`);
  }
  if (adAdimi !== null || metin !== null) a.notlar.push(...yazimNotu(ad ?? temizle(ifade).ifade)); // numara isteği sözcük taşımaz
  const numaraylaAnilir = o.oburTur === null;
  const yazimdan = metin?.tutan !== true && [adAdimi, metin?.adim].some((x) => x?.durum === "bos") && yazimiOner(a, acik?.kalan ?? ifade, numaraylaAnilir);
  const maddeOlabilir = (n: Numara | undefined): boolean => n?.olasi === "madde" || n?.olasi === "eski";
  if (o.atif !== null && !maddeOlabilir(numara)) {
    const adaylar = a.uyarilar.includes("eslesme_belirsiz") ? [] : atifAdaylari(belgeler ?? adlaBulunan.filter((k) => adiBu(k, ad ?? "", o)), o);
    const guncel = adaylar.filter((k) => numaraNormal(k.mevzuat_no) === o.tablo?.girdi.no); // `İş Kanunu m. 17`: 4857, adı aynı 1475 değil
    a.notlar.push(atifNotu(o.atif, elenen.some(maddeOlabilir), guncel.length > 0 ? guncel : adaylar, belgeler));
  }

  const bos = adimlar.every((x) => x.durum === "bos");
  const cevrildi = o.ad !== null && o.ad !== adYazimi(o.metin); // `Yasa` ad aramasına `Kanun` diye gitti
  const sayiAdda = o.numaralar.some((n) => n.olasi === "adda") || (o.oburTur !== null && /[0-9]/u.test(ad ?? "")); // `Cumhurbaşkanı Kararı 6833`
  if (bos && metinGerekli && (metin === null || metin.dar || cevrildi || sayiAdda || kendi !== null || acik !== null || yazimdan)) a.uyar("sorgu_dar_olabilir", darSorguNotu(numaraylaAnilir));
  const { parcalar, ...kalan } = a.bitir(adimlar);
  return { ...kalan, parcalar: parcalar.map((p) => (p.tamam ? { ...p, ogeler: sirala(p.ogeler) } : p)) };
}

/** İşleçli ya da tırnaklı ifade kaynağın kendi diliyle süzer: işleçleri yalnız `phrase` tanır, `mevzuat_no` onunla birleşir. */
async function islecliAra(a: CanliArama, g: MevzuatAraGirdisi, ifade: string): Promise<ParcaSonuclari> {
  const temiz = temizle(ifade);
  a.notlar.push(...dilNotu(temiz), ...yazimNotu(temiz.ifade));
  const { adim, dar } = await metindeAra(a, { mevzuatNo: g.mevzuat_no, metin: ifade, temiz, ad: temiz.ifade, onde: null });
  const aranan = arananSozcukler(temiz.ifade).join(" "); // dışlananlar girmez
  const numaraylaAnilir = adOku(aranan).oburTur === null;
  if (adim.durum === "dolu" || adim.durum === "bos") {
    const soylenecek = [
      ...(adim.durum === "dolu" ? [`sonuçlar ${ANAN_BELGELER}`] : []),
      ...(g.mevzuat_no === undefined ? [`mevzuatın kendisi için adını tırnaksız ve işleçsiz${numaraylaAnilir ? " ya da mevzuat_no" : ""} yazın`] : []),
    ];
    if (soylenecek.length > 0) a.notlar.push(["arama_yolu: işleçli ya da tırnaklı ifade mevzuat adlarında ve belge metinlerinde birlikte arandı", ...soylenecek].join("; "));
  }
  const yazimdan = adim.durum === "bos" && yazimiOner(a, aranan, numaraylaAnilir);
  if (adim.durum === "bos" && (dar || yazimdan)) a.uyar("sorgu_dar_olabilir", darSorguNotu(numaraylaAnilir));
  return a.bitir([adim]);
}

/** `adliKonu`nun konusu; yazılmışsa madde konunun başındadır (`madde 344 kira bedeli`). */
function maddeyiAyir({ konu }: AdliKonu): { madde: string | undefined; soz: string } {
  const [, madde, soz = konu] = /^madde ([0-9]+(?:\/\p{L})?) (.+)$/su.exec(konu) ?? [];
  return { madde, soz };
}

/**
 * `kanun`: ifadede anılan, canlı kaynaktaki kanun; `null`: kaynak yanıt vermedi. `kendisi`: konu sanılan söz kanunun adıdır (`5393 belediye`), madde aranmaz. `basta`: yanıtın başında duracak canlı künye sayısı (ortak kısaltmada iki
 * kanun da); verilmezse 1.
 */
type AdliSonuc = ParcaSonuclari & { kanun: MevzuatKunye | null; kendisi?: boolean; basta?: number };

/**
 * `TMK`: 4721 Türk Medeni Kanunu ve 3713 Terörle Mücadele Kanunu. Hangisinin arandığını konunun arşivdeki eşleşmesi söyler (`ortakTart`). Tablodaki kanun kesin değilse öbürü de canlıda aranır (tek istek) ve ikisi birlikte gelir.
 * Dönüş: yanıtın başına konacak künyeler, aranan önce.
 */
async function ortakKisaltma(a: CanliArama, kanun: MevzuatKunye, { no, kisaltma }: OburKanun, soz: string, arsivSozu: Promise<MevzuatKolu> | null): Promise<{ kunyeler: MevzuatKunye[]; not: string | null }> {
  const { oburOnde, kesin } = (await arsivSozu)?.ortak ?? { oburOnde: false, kesin: false };
  if (kesin && !oburOnde) return { kunyeler: [kanun], not: null };
  const adim = await a.iste({ mevzuat_no: no }, NUMARA_SAYFASI);
  const kanunlari = adim.durum === "hata" ? [] : ogeleri(adim.parca).filter(mevzuatKunyesiMi).filter(kanunMu);
  const obur = kanunlari.find((k) => k.tr_uri !== null) ?? kanunlari[0];
  const iki = `${kanun.mevzuat_no} = ${kisaAd(kanun.ad)}, ${no}${obur === undefined ? "" : ` = ${kisaAd(obur.ad)}`}`;
  if (oburOnde && obur === undefined) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: «${kisaltma}» iki kanunun kısaltması (${iki}); konu («${soz}») arşivde ${no} sayılı kanunun maddeleriyle daha iyi eşleşti ama künyesi canlı kaynaktan alınamadı: onu mevzuat_no ile arayın`);
  else if (!kesin) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: «${kisaltma}» iki kanunun kısaltması (${iki}), konu hangisinin arandığını kesin söylemiyor; ilk sonuç aradığınız değilse öbürünü mevzuat_no ile arayın`);
  if (!oburOnde || obur === undefined) return { kunyeler: obur === undefined ? [kanun] : [kanun, obur], not: null };
  return { kunyeler: [obur, kanun], not: `«${kisaltma}» iki kanunun kısaltması: ${iki}; konu («${soz}») arşivde ${no} sayılı kanunun maddeleriyle daha iyi eşleşti, ilk sonuç odur` };
}

/**
 * Kanunun adıyla birlikte yazılan konu (`TBK kira bedelinin tespiti`): canlı kaynakta yalnız kanun aranır. Kaynak ifadenin bütününü onu metninde anan ilgisiz belgelerle yanıtlar; konu arşivin madde aramasınındır. `null`: kanun
 * bulunamadı (ya da adı tek kanunu göstermiyor), ifade öbür yoldan aranır.
 */
async function adliAra(a: CanliArama, g: MevzuatAraGirdisi, adli: AdliKonu, arsivSozu: Promise<MevzuatKolu> | null): Promise<AdliSonuc | null> {
  if (adli.adOlabilir && (await a.iste({ ad: temizle(g.ifade!.trim()).ifade })).durum === "dolu") return null; // ifadenin bütünü bir belgenin adında geçiyor
  const o = adOku(adli.no === null ? adli.ad! : `${adli.no} sayılı ${adli.ad ?? "Kanun"}`);
  const { madde, soz } = maddeyiAyir(adli);
  const { notlar, uyarilar } = a;
  const [notSayisi, uyariSayisi] = [notlar.length, uyarilar.length];
  let adim: Adim;
  let kanun: MevzuatKunye | undefined;
  let oburleri: Sonuc[] = [];
  const ad = o.ad ?? adli.ad!;
  const adinKanunu = (): MevzuatKunye | undefined => {
    const adlar = ogeleri(adim.parca).filter(mevzuatKunyesiMi).filter((k) => kanunMu(k) && adiBu(k, ad, o));
    return new Set(adlar.map((k) => numaraNormal(k.mevzuat_no))).size === 1 ? adlar[0] : undefined;
  };
  let adiyla = adli.no === null;
  if (adli.no === null) {
    adim = await a.iste({ ad }, NUMARA_SAYFASI);
    kanun = adinKanunu();
  } else {
    const { yanit, belirsizlikler, belgeler = [], adDenetlenemedi } = await numarayla(a, o, g, o.numaralar.slice(0, 1), { adAranir: false, sayfalama: NUMARA_SAYFASI });
    if (yanit === null && adli.yalinNo !== true) return null;
    for (const b of belirsizlikler) a.uyar("eslesme_belirsiz", b.not);
    adim = yanit ?? (await a.iste({ ad }, NUMARA_SAYFASI)); // numaranın belgesi adı hiç tutmuyor: `İmar Kanunu 1475`
    // Yalın sayıdan güçlü olan tam addır: ad başka bir kanununsa aranan odur (`İş Mahkemeleri Kanunu 1475`: 7036). `sayılı` ile yazılan numara önde kalır.
    const sahibi = adli.yalinNo === true ? adinKanunu() : undefined;
    adiyla = sahibi !== undefined && numaraNormal(sahibi.mevzuat_no) !== adli.no;
    kanun = adiyla ? sahibi : belgeler.slice(0, 1).find(kanunMu);
    if (adli.yalinNo === true && adDenetlenemedi === true && kanun !== undefined) a.uyar("eslesme_belirsiz", `eslesme_belirsiz: ${kanun.mevzuat_no} = ${kisaAd(kanun.ad)}; ifadedeki ad («${ad}») başka bir kanunun olabilir, kaynaktan denetlenemedi: onu adıyla arayın`);
    const bulunan = [...ogeleri(adim.parca), ...belirsizlikler.flatMap((b) => ogeleri(b.adim.parca))];
    oburleri = bulunan.filter((k) => mevzuatKunyesiMi(k) && k.mevzuat_no !== kanun?.mevzuat_no); // ifadedeki adın gerçek sahibi: `4735 sayılı Kamu İhale Kanunu`nda 4734; ad öndeyse numaranınki
    if (kanun !== undefined && !adiyla && !adiylaDa(kanun, soz)) {
      const { ad } = kanun;
      const ayniNo = await a.iste({ mevzuat_no: adli.no }, NUMARA_SAYFASI); // aynı istek: yanıtı eldedir
      // Numara, adı konuyu taşıyan başka bir belgenin: `3350 ithalat rejimi` (karar), `657 harita genel müdürlüğü` (öbür 657). Tablodaki numara kararın değildir.
      if (ogeleri(ayniNo.parca).some((k) => mevzuatKunyesiMi(k) && k.ad !== ad && (adli.ad === null || kanunMu(k)) && adiylaDa(k, soz))) kanun = undefined;
    }
  }
  if (adim.durum === "hata") return { ...a.bitir([adim]), kanun: null };
  if (kanun === undefined) {
    notlar.length = notSayisi;
    uyarilar.length = uyariSayisi;
    return null;
  }

  if (madde === undefined && kanununAdiMi(kanun.mevzuat_no, kanun.ad, soz)) return { ...a.bitir([adim]), kanun, kendisi: true };

  const { kunyeler, not } = adli.obur === undefined ? { kunyeler: [kanun], not: null } : await ortakKisaltma(a, kanun, adli.obur, soz, arsivSozu);
  const aranan = kunyeler[0]!;
  const genelNot = notlar.indexOf(`arama_yolu: ifadedeki numarayla arandı (${adli.no})`, notSayisi); // aşağıdaki not aynısını söyler
  if (genelNot >= 0) notlar.splice(genelNot, 1);
  const anilis = `ifadede anılan kanun ${adiyla ? "adıyla" : "numarayla"} arandı (${kanun.mevzuat_no} = ${kisaAd(kanun.ad)}), konusu arşivin kanun maddelerinde («${soz}»)`;
  notlar.push(`arama_yolu: ${not ?? `${anilis}${madde === undefined ? "; ilk sonuç anılan kanundur, öbürleri aynı konuyu düzenleyen kanunlar" : ""}`}`);
  const ogeler = [...kunyeler, ...oburleri];
  const adimlar: Adim[] = [{ durum: "dolu", parca: { ...(adim.parca as TamamParca), ogeler, toplam: ogeler.length } }];
  if (g.icerik === true) {
    const temiz = temizle(soz);
    notlar.push(...dilNotu(temiz));
    adimlar.push((await metindeAra(a, { mevzuatNo: undefined, metin: soz, temiz, ad: temiz.ifade, onde: [] })).adim);
  }
  return { ...a.bitir(adimlar), kanun: aranan, basta: kunyeler.length };
}

/** İstenen maddenin ardına yazılacak söz: arşivin söylediğinden fazlası söylenmez. `tutuyor` burada yoktur, çağrı yanıtın kendisidir. */
const MADDE_NOTU: Readonly<Record<"zayif" | "tasimiyor" | "yok", (madde: string, soz: string, cagri: string) => string>> = {
  tasimiyor: (madde, soz, cagri) => ` madde ${madde}: arşivdeki metni «${soz}» sözünü taşımıyor; maddeyi açıp doğrulayın: ${cagri}`,
  zayif: (madde, soz, cagri) => ` madde ${madde}: arşivdeki metni «${soz}» konusuyla zayıf eşleşiyor; maddeyi açıp doğrulayın: ${cagri}`,
  yok: (madde, _, cagri) => `: arşivdeki metinde madde ${madde} yok; numara eski kanunun olabilir, doğrulamak için ${cagri}`,
};
const KISMIDE_YOK = (madde: string, _: string, cagri: string): string => `: arşivdeki kayıt kısmi ve onda madde ${madde} yok; madde kayıtta eksik ya da numara eski kanunun olabilir, doğrulamak için ${cagri}`;
/**
 * Anılan kanunda konuyla eşleşen madde gelmediyse ilk sonuç yanıtın kendisi değil yalnız kanundur: ajan aradığı maddeyi kanunun metninde arasın. `madde` de yazılmışsa metnini getirecek çağrı ancak madde konuyu tutuyorsa yanıt diye
 * yazılır; tutmuyorsa numara başka kanunun ya da yanlış olabilir (`İş Kanunu m. 14 kıdem tazminatı`), kenar başlığı metinde olmayan doğru madde de olabilir (`TCK 141 hırsızlık`): çağrı doğrulamak içindir. Arşivin `istenen` için
 * söylediği başka bir kanunun maddesiyse (`TMK 7/2`de 3713; künyesi canlıdan gelmedi) `kanun` için geçmez.
 */
function adliBildirimi(zarf: Zarf, kanun: MevzuatKunye, madde: string | undefined, soz: string, istenen: MevzuatKolu["istenenMadde"]): Zarf {
  const eslesme = istenen?.no === numaraNormal(kanun.mevzuat_no) ? istenen.eslesme : undefined;
  const adi = `${kanun.mevzuat_no} = ${kisaAd(kanun.ad)}`;
  const adres = kanun.tr_uri === null ? `mevzuat_no: ${kanun.mevzuat_no}` : `tr_uri: ${kanun.tr_uri}`;
  const yaniltir = cagrisiYaniltir(kanun);
  const baglanti = "künyedeki resmi_link (bu numarayla mevzuat_getir önce güncel seriden başka bir kanunu getirir)";
  const cagri = madde === undefined ? "" : (maddeCagrisi(kanun, madde) ?? (yaniltir ? baglanti : `mevzuat_getir(${adres})`));
  if (madde !== undefined && eslesme === "tutuyor") return arsivBilgisiEkle(zarf, { uyarilar: [], notlar: [`arama_yolu: maddenin metni: ${cagri}`] });
  const maddeli = zarf.sonuclar.some((k) => mevzuatKunyesiMi(k) && k.kimlik === kanun.kimlik && (k.eslesen_maddeler ?? []).length > 0);
  const dogrulama = madde === undefined || eslesme !== undefined ? "" : `madde ${madde} doğrulanmadı, doğrulamak için ${cagri}`; // kanun arşivde yok, arşiv aranamadı ya da eşleşme başka kanunun
  const notlar = [
    ...(madde === undefined || eslesme === undefined || eslesme === "tutuyor" ? [] : [`${adi}${(istenen!.kismi === true ? KISMIDE_YOK : MADDE_NOTU[eslesme])(madde, soz, cagri)}`]),
    ...(!maddeli ? [`${adi} içinde «${soz}» ile eşleşen madde gelmedi (arşivde bu kanunun metni olmayabilir); kanunun ${yaniltir ? `metni için ${baglanti}` : `metninde aramak için mevzuat_getir(${adres}, depth: extract, sorgu: ${soz})`}${dogrulama === "" ? "" : `; ${dogrulama}`}`] : dogrulama === "" ? [] : [`${adi}: ${dogrulama}`]),
  ];
  return notlar.length === 0 ? zarf : arsivBilgisiEkle(zarf, { uyarilar: ["eslesme_belirsiz"], notlar: notlar.map((n) => `eslesme_belirsiz: ${n}`) });
}

async function canliAra(
  ctx: FederasyonBaglami,
  g: MevzuatAraGirdisi,
  bedesten: PlanOgesi,
  sayfalama: Sayfalama,
  adli: AdliKonu | null,
  arsivSozu: Promise<MevzuatKolu> | null,
  butce: Butce,
): Promise<ParcaSonuclari & Partial<AdliSonuc> & { notlar: string[]; uyarilar: string[]; yanitsiz: boolean }> {
  const a = new CanliArama(ctx, butce, bedesten, sayfalama);
  const ifade = g.ifade?.trim();
  const kanunuyla = adli === null ? null : await adliAra(a, g, adli, arsivSozu);
  if (kanunuyla !== null) return { ...kanunuyla, notlar: a.notlar, uyarilar: a.uyarilar, yanitsiz: a.yanitsiz };
  const sonuc = ifade === undefined ? a.bitir([await a.iste({ mevzuat_no: g.mevzuat_no! })]) : islecli(ifade) ? await islecliAra(a, g, ifade) : await yoluylaAra(a, g, ifade);
  return { ...sonuc, notlar: a.notlar, uyarilar: a.uyarilar, yanitsiz: a.yanitsiz };
}

/** mevzuat.gov.tr'ye sorulacak yedek arama ve yanıt gelirse yazılacak notlar. */
type Yedek = { oge: PlanOgesi; notlar: readonly string[] };

/**
 * mevzuat.gov.tr yalnız YEDEKTİR: Bedesten de (hata ya da boş) arşiv de sonuç vermediyse bir kez sorulur (`mevzuatAraZarfi`). Bedesten'le birlikte sorulsaydı her arama, Resmî Gazete ile
 * ortak ve 3 saniyede bir istek alan kovayı beklerdi. En çok `YEDEK_AZAMI_MS` beklenir (ölçülen yanıt 0,7 sn), çağrının 50 sn bütçesi de geçerlidir. Yanıt vermezse `null`: yanıt yedek hiç yokmuş gibi kalır, yalnız not düşer.
 */
async function yedekAra(ctx: FederasyonBaglami, { oge }: Yedek, butce: Butce): Promise<ParcaSonuclari | string> {
  const iptal = new AbortController();
  try {
    const sure = saatAl(ctx).bekle(YEDEK_AZAMI_MS, iptal.signal).then(() => (iptal.signal.aborted ? new Promise<never>(() => undefined) : null));
    const s = await Promise.race([kunyeleriIste(ctx, [oge], butce), sure]);
    const parca = s?.parcalar[0];
    return s == null || parca === undefined ? "zaman_asimi" : parca.tamam ? s : parca.sebep;
  } finally {
    iptal.abort();
  }
}

/**
 * Numarayı iki seri taşıyorsa (`KAYNAKTA_ORTAK_NOLAR`) ve ikisi de yanıttaysa ilk sıradaki, ifadenin andığı kanun olmayabilir. Yalnız ilk sıradaki güncel kanunsa ve ifade onu adıyla yazıyorsa ya da adsız yazılan numara
 * tablodaysa (657; `adasUyarisi` ile aynı) söylenmez. Adaşı kaynakta hiç olmayan numarayı (7338) canlı arama denetler (`numarayla`); `canliYok` ise burada denetlenir.
 */
function ortakNumaraUyarisi(zarf: Zarf, ifade: string, canliYok: boolean, oburununAdi: boolean): Zarf {
  const [ilk, ...oburleri] = zarf.sonuclar.filter(mevzuatKunyesiMi).filter(kanunMu);
  if (ilk === undefined || (zarf.uyari.includes("eslesme_belirsiz") && !oburununAdi)) return zarf; // canlı kol adın uymadığını söylemiş olabilir, kimin adı olduğunu söylemez
  const adasiKaynaktaYok = canliYok && KAYNAKTA_OLMAYAN_ADAS.has(ilk.mevzuat_no);
  if (!adasiKaynaktaYok && !KAYNAKTA_ORTAK_NOLAR.has(ilk.mevzuat_no)) return zarf; // kalıptan önce: kaynağın numarası bozuk olabilir (`123(`), kümedekiler rakamdır
  if (!new RegExp(`(?<![0-9])${ilk.mevzuat_no}(?![0-9])`, "u").test(ifade)) return zarf;
  if (adasiKaynaktaYok) {
    const neden = adiniSoyledigi(ifade, { guncel: ilk, eski: null }) === null ? adasUyarisi(ilk.mevzuat_no, [ilk], adOku(ifade).yil) : null;
    return neden === null ? zarf : arsivBilgisiEkle(zarf, { uyarilar: ["eslesme_belirsiz"], notlar: [`eslesme_belirsiz: ${neden}`] });
  }
  const adas = oburleri.find((k) => k.mevzuat_no === ilk.mevzuat_no && !ayniMevzuat(k, ilk));
  if (adas === undefined) return zarf;
  const [guncel, eski] = eskiSeriKanunuMu(ilk) ? [adas, ilk] : [ilk, adas];
  const adli = adiniSoyledigi(ifade, { guncel, eski });
  if (ilk === guncel && (adli === guncel || (adli === null && KANUN_ADLARI.some((g) => g.no === ilk.mevzuat_no)))) return zarf;
  const neden = adli === null ? "ifade hangisi olduğunu söylemiyor" : `ifadedeki ad ${kisaAd(adli.ad)} kanununa uyuyor${adli === ilk ? "" : ", ilk sonuç o değildir"}`;
  return arsivBilgisiEkle(zarf, { uyarilar: ["eslesme_belirsiz"], notlar: [`eslesme_belirsiz: ${ilk.mevzuat_no} numarasını iki kanun taşıyor (${kisaAd(ilk.ad)}; ${kisaAd(adas.ad)}), ${neden}`] });
}

/** mevzuat.gov.tr numarayla aranamaz: istenen numara getirilen sayfada istemcide süzülür. */
function numaraylaSuz(p: KaynakSonucu, no: string | undefined, notlar: string[]): KaynakSonucu {
  if (no === undefined || !p.tamam) return p;
  notlar.push("mevzuat.gov.tr sonuçları mevzuat_no ile istemcide süzüldü (yalnız getirilen sayfa)");
  const suzulen = p.ogeler.filter((o) => mevzuatKunyesiMi(o) && numaraNormal(o.mevzuat_no) === numaraNormal(no));
  return { ...p, ogeler: suzulen, toplam: suzulen.length, uyarilar: benzersiz([...p.uyarilar, "istemci_tarafi_suzme"]) };
}

/** Arşive bildirilen kanun; madde ve ortak kısaltma `arsivBaslat`ta eklenir. */
type AnilanKanun = Pick<NonNullable<ArsivMevzuatAraGirdisi["kanun"]>, "no" | "ad" | "kimlik">;

/** `kanun_dili` araması çağrının son bu kadar süresine girmez (yanıt kurulur); kendisine de en az bu kadar kalmıyorsa başlamaz. */
const DIL_SURE_PAYI_MS = 1_000;
/** Başlamış `kanun_dili` araması ya da başlamama nedeni. */
type DilAramasi = { arama: Promise<MevzuatKolu> } | { neden: string };
/**
 * Arşivin her uyarısında: asıl aramanın kelime araması yapılmış, D1 işi de süresi içinde ve hatasız bitmiş midir? Yeni bir uyarı buraya yazılmadan derlenmez. Soğuk katman ve atıf araması mevzuat aramasında koşmaz; küme
 * ortak olduğundan onlar da buradadır.
 */
const ARAMA_BITTI: Readonly<Record<ArsivKoluUyarisi | KolUyarisi, boolean>> = {
  // Yalnız anlam araması koşamadı: günlük tavan, gömme bütçesi, Vectorize.
  "arsiv_kolu_hata/kota": true,
  "arsiv_kolu_hata/embed": true,
  "arsiv_kolu_hata/vektor": true,
  // Soğuk katman bilerek atlandı ya da sonucu kesildi.
  "arsiv_kolu_atlandi/soguk_desteklenmiyor": true,
  "arsiv_kolu_atlandi/soguk_tur": true,
  "arsiv_kolu_kesildi/soguk": true,
  // Kelime araması yapılmadı ya da bitmedi.
  "arsiv_kolu_atlandi/okuma_kotasi": false,
  "arsiv_kolu_hata/fts": false,
  "arsiv_kolu_hata/fts_zaman_asimi": false,
  "arsiv_kolu_hata/zaman_asimi": false,
  "arsiv_kolu_hata/beklenmeyen": false,
  // Kelime araması bitti, ama süre doldu ya da D1 hata verdi.
  "arsiv_kolu_hata/vektor_zaman_asimi": false,
  "arsiv_kolu_hata/d1": false,
  "arsiv_kolu_hata/kunye": false,
  "arsiv_kolu_hata/atif": false,
  "arsiv_kolu_hata/atif_zaman_asimi": false,
  "arsiv_kolu_hata/soguk": false,
  "arsiv_kolu_hata/soguk_zaman_asimi": false,
};
const aramaTamamlandi = (kol: MevzuatKolu): boolean => kol.uyarilar.every((u) => !u.startsWith("arsiv_kolu_") || (ARAMA_BITTI as Readonly<Record<string, boolean>>)[u] === true);

const SAPKASIZ: Readonly<Record<string, string>> = { â: "a", î: "i", û: "u", Â: "A", Î: "İ", Û: "U" };
/**
 * `kanun_dili` bir kanunu ya da maddeyi mi anıyor (`TMK 236`, `madde 236`, `TMK mal rejimi`)? Kural `ifadeTuru`nunkidir; ayrığı, tür sözcüğü sayılan ama kanunların kendi sözlerinde de geçen «tebliğ» ve «yönetmelik»tir
 * (`ödeme emrinin tebliği`): yanında kanun anılmıyorsa sözdür. Şapkasız okunur: tanıyıcı `kanuni`yi ayırır, kanunların yazdığı `kanunî`yi «kanun» sayardı.
 */
function kanunuAniyor(yazilan: string): boolean {
  const ifade = yazilan.normalize("NFC").replace(/[âîûÂÎÛ]/g, (c) => SAPKASIZ[c]!);
  return ifadeTuru(ifade) === "ad" && (adOku(ifade).oburTur === null || adliKonu(ifade) !== null);
}

/** Açılamayan belgelerin nottaki resmî bağlantısı en çok bu kadardır; kalanınki künyededir. */
const ACILMAYAN_AZAMI = 5;
/** Kanun dışı künyenin `mevzuat_getir` adresi; `null`: türün adresi yok (tüzük, Cumhurbaşkanı kararı, genelge) ya da numara adrese yazılamıyor. */
function acmaAdresi(k: MevzuatKunye): string | null {
  const tur = DIGER_MEVZUAT_TURLERI.find((t) => hedefTuruMu(k.tur, t));
  return tur === undefined ? null : mevzuatUri(tur, numaraNormal(k.mevzuat_no));
}
/** Künyesinde `tr_uri` olmayan kanun dışı mevzuat. Mülga belge adresini künyesinde taşır; türü okunamayan kayıt için bir şey söylenmez. */
const adresiSoylenir = (k: Sonuc): k is MevzuatKunye => mevzuatKunyesiMi(k) && k.tr_uri === null && !kanunMu(k) && !mulgaTuruMu(k.tur) && !turOkunamadi(k.tur);
/**
 * Kanun dışı sonuçlar nasıl açılır? Künyelerinin `tr_uri`si sözleşme gereği `null`dur (`contract/tr-uri.md`, Python eşliği: `kunyeler.json`), adres bu yüzden notta yazar. Canlıda (28 Aralık 2026) ajan bulduğu tebliğin numarasını
 * `mevzuat_no` ile istedi ve «kanun bulunamadı» yanıtını aldı.
 */
function adresNotlari(sonuclar: readonly Sonuc[]): string[] {
  const belgeler = sonuclar.filter(adresiSoylenir);
  const adresler = benzersiz(belgeler.flatMap((k) => acmaAdresi(k) ?? []));
  const acilmayan = belgeler.filter((k) => acmaAdresi(k) === null);
  const kalan = acilmayan.length - ACILMAYAN_AZAMI;
  return [
    ...(adresler.length === 0 ? [] : [`adres: mevzuat_getir(tr_uri) ile açılır, mevzuat_no yalnız kanunu açar: ${adresler.join(", ")}`]),
    ...(acilmayan.length === 0
      ? []
      : [`adres: mevzuat_getir ile açılamaz (tr:// adresi yok), metni resmî bağlantısında: ${acilmayan.slice(0, ACILMAYAN_AZAMI).map((k) => `${k.mevzuat_no} (${k.resmi_link})`).join(", ")}${kalan > 0 ? `; öbür ${kalan} belgeninki künyesindeki resmi_link` : ""}`]),
  ];
}

/** Zarfa yalnız not ekler; uyarı, ipucu ve kaynak durumu aynı kalır. */
const notluZarf = (zarf: Zarf, notlar: readonly string[]): Zarf => ({ ...zarf, sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: [...zarf.sorgu_yorumu.notlar, ...notlar] } });

/** Arandığı hâlde yeni madde eklemeyen, eksik koşan ya da dışlaması uygulanmayan `kanun_dili` söylenir. */
function kanunDiliNotlari(kol: MevzuatKolu, ekledi: boolean, dislamali: boolean): string[] {
  const kodlar = kol.uyarilar.length === 0 ? "" : ` (${kol.uyarilar.join(", ")})`;
  if (!ekledi) return [`kanun_dili yeni madde eklemedi${kodlar}`];
  return [
    ...(kodlar === "" ? [] : [`kanun_dili araması eksik koştu${kodlar}`]),
    ...(dislamali ? ["kanun_dili araması dışlamayı (-) uygulamaz: eklediği maddede dışlanan sözcük geçebilir"] : []),
  ];
}
const dilKullanilmadi = (neden: string): string => `kanun_dili kullanılmadı: ${neden}`;
const sigmadi = (sonuc: string): string => `yakin_maddeler yanıt boyut sınırına (${YANIT_BAYT_HEDEFI / 1024} KiB) sığmadı, ${sonuc} boyut'u küçültün`;

/**
 * Konu aramasının bitmiş zarfına `yakin_maddeler` ve notları. `sonuclar`, uyarılar ve ipucu değişmez; liste boşsa alan yazılmaz. Üretim hatası aramayı düşürmez. Asıl yanıt boyut hedefine sığıyor da alan onu
 * aşırıyorsa liste sondan kısalır, hiç sığmıyorsa yazılmaz; bunu söyleyen not, asıl yanıt sınıra dayanmışsa onu biraz aşırabilir. `dil.kol`: `kanun_dili` araması, verilmediyse ya da kullanılmadıysa `null`; `dil.neden`: arama başlayacakken başlamadıysa nedeni.
 */
function yakinMaddeleriEkle(zarf: Zarf, ifade: string, kol: MevzuatKolu | null, dil: { verildi: boolean; kol: MevzuatKolu | null; neden: string | null; dislamali: boolean }): Zarf {
  let maddeler: YakinMadde[] = [];
  let ekli = zarf;
  try {
    maddeler = yakinMaddeler({ ifade, sonuclar: zarf.sonuclar, kol, dilKolu: dil.kol });
    if (maddeler.length > 0) ekli = Zarf.parse({ ...zarf, yakin_maddeler: maddeler });
  } catch {
    maddeler = [];
    sabitHataGunlugu("yakin_madde_hatasi");
  }
  const dildenMi = (m: YakinMadde): boolean => m.neden === "kanun_dili";
  /** Dışlama notu eklenen maddeyi anlatır: `yazilan` listede öyle bir madde kalmadıysa yazılmaz. */
  const dilNotlari = (yazilan: readonly YakinMadde[]): string[] =>
    dil.neden !== null ? [dilKullanilmadi(dil.neden)] : dil.kol === null ? [] : kanunDiliNotlari(dil.kol, maddeler.some(dildenMi), dil.dislamali && yazilan.some(dildenMi));
  if (maddeler.length === 0) return notluZarf(zarf, dilNotlari([]));
  const notlar = (yazilan: readonly YakinMadde[]): string[] => [YAKIN_NOTU, ...(dil.verildi ? [] : [YENIDEN_ARAMA_NOTU]), ...dilNotlari(yazilan)];
  const tam = notluZarf(ekli, notlar(maddeler));
  if (jsonBayt(tam) <= YANIT_BAYT_HEDEFI || jsonBayt(zarf) > YANIT_BAYT_HEDEFI) return tam;
  for (let n = maddeler.length - 1; n > 0; n--) {
    const yazilan = maddeler.slice(0, n);
    const kisa = notluZarf({ ...ekli, yakin_maddeler: yazilan }, [...notlar(yazilan), sigmadi("kısaltıldı; hepsi için")]);
    if (jsonBayt(kisa) <= YANIT_BAYT_HEDEFI) return kisa;
  }
  return notluZarf(zarf, [...dilNotlari([]), sigmadi("yazılmadı; görmek için")]);
}

/** `yakinMaddeler: false`: `yakin_maddeler` üretilmez ve onun için ek okuma yapılmaz (künyeleri başka yanıta taşıyan çağıranlar). */
export const mevzuatAraZarfi = neredenli(async (ctx, girdi, secenek: { yakinMaddeler?: boolean } = {}) => {
  const g = girdiDogrula(MevzuatAraGirdisi, girdi);
  const temiz = g.ifade === undefined ? null : temizle(g.ifade.trim()); // okunamayan ifade girdi hatasıdır: bütçe kurulmadan
  if (g.kanun_dili !== undefined) temizle(g.kanun_dili.trim(), "kanun_dili");
  const butce = yeniButce(ctx);
  try {
    return await araZarfi(ctx, g, temiz, butce, secenek.yakinMaddeler !== false);
  } finally {
    butce.birak();
  }
});


/**
 * `nereden: "arsiv"`da adıyla ya da numarasıyla istenen mevzuat (canlı kolda onu kaynak bulur). Madde araması (`kol`) konuya yakın başka kanunu da verir: istenen arşivde yoksa onlar sunulmaz. Varsa ve maddesi de
 * bulunduysa künye maddesiyle kalır, bulunmadıysa maddeyi açan çağrı yazılır. İfade mevzuat adı değil de içinde sayı geçen bir konuysa (`hırsızlık 141 şikayet`) arama olduğu gibi kalır.
 */
async function arsivdekiIstenen(ab: ArsivBaglami, g: MevzuatAraGirdisi, ifade: string | undefined, adli: AdliKonu | null, kol: MevzuatKolu | null): Promise<MevzuatKolu | null> {
  const [ilk] = kol?.ogeler ?? [];
  const maddeli = (k: Sonuc): k is MevzuatKunye => mevzuatKunyesiMi(k) && (k.eslesen_maddeler ?? []).length > 0;
  if (adli !== null && ilk !== undefined && maddeli(ilk) && [adli.no, adli.obur?.no].includes(numaraNormal(ilk.mevzuat_no))) return kol;
  const ayri = g.mevzuat_no === undefined ? ayriKanunlar(ifade!) : [];
  const ogeler: MevzuatKunye[] = [];
  const notlar: string[] = [];
  const eksik: string[] = [];
  const okunamayan: string[] = [];
  let basarisiz = kol?.basarisiz ?? null;
  for (const o of ayri.length > 0 ? ayri.slice(0, AZAMI_ISTEK) : [g.mevzuat_no === undefined ? adOku(ifade!) : null]) {
    const ad = (ayri.length > 0 ? null : adli?.ad) ?? o?.ad ?? "";
    const [n] = o?.numaralar ?? [];
    // `Türk Medeni Kanunu 166`: sayı madde de olabilir, önce adın kanununa bakılır
    const kesin = g.mevzuat_no ?? (n?.olasi === undefined ? n?.no : undefined) ?? (ayri.length > 0 ? null : adli?.no) ?? adiylaKanun(ad)?.no;
    const no = kesin ?? n?.no;
    const s = no === undefined ? null : await arsivMevzuatGetir(ab, { no });
    if (s?.tur === "hata") basarisiz = s.sebep;
    if (s?.tur === "bulundu" && arsivTurSuzgeci(g.tur)?.(s.kunye) !== false && (kesin !== undefined || numarayiDenetle([s.kunye], n!, o!).uyum !== "tutmuyor")) {
      const bulunan = kol?.ogeler.filter(maddeli).find((k) => ayniMevzuat(k, s.kunye));
      ogeler.push(bulunan ?? s.kunye);
      if (bulunan === undefined && o?.atif) notlar.push(atifNotu(o.atif, false, [s.kunye]));
    } else if (kesin === undefined && o!.tur === null && o!.oburTur === null) return kol;
    else {
      const kalan = (kol?.ogeler ?? []).filter(mevzuatKunyesiMi).filter((k) => (kesin === undefined ? adiylaDa(k, ad) : numaraNormal(k.mevzuat_no) === numaraNormal(kesin)));
      if (kalan.length === 0) (s?.tur === "hata" ? okunamayan : eksik).push(ad || kesin!);
      ogeler.push(...kalan);
    }
  }
  if (ogeler.length > 0 && eksik.length > 0) notlar.push(`${eksik.join(", ")}: ${ARSIVDEN_GELMEDI}`);
  if (ogeler.length > 0 && okunamayan.length > 0) notlar.push(`${okunamayan.join(", ")}: ${ARSIV_OKUNAMADI}`);
  if (ayri.length > AZAMI_ISTEK) notlar.push(`yalnız ilk ${AZAMI_ISTEK} mevzuata bakıldı`);
  return { ogeler: [...new Map(ogeler.map((k) => [k.kimlik, k])).values()], uyarilar: [], notlar, basarisiz: ogeler.length > 0 ? null : basarisiz };
}

/** Konunun kanun maddelerinde neden aranamadığı ya da eksik arandığı; arandıysa boş. `eksikSayi`: `eksikKanunSayisi`, süzgeç kanunu dışlıyorsa (`kanunda` değil) `eksikBelgeSayisi`. Anılan kanunun maddesi geldiyse arşivin eksiği bu aramayı etkilemez. */
function konuAranmadi(kol: ArsivKolu | null, eksikSayi: number | null, anilanNo: string | null, kanunda: boolean): string[] {
  const kota = kol !== null && kol.ogeler.length === 0 && kol.uyarilar.includes(OKUMA_KOTASI_UYARISI);
  if (!kota && (eksikSayi === null || (anilanNo !== null && kol?.ogeler.some((k) => mevzuatKunyesiMi(k) && numaraNormal(k.mevzuat_no) === anilanNo) === true))) return [];
  if (!kota && !kanunda) {
    const neden = eksikSayi === 0 ? "arşivde bu türden belge metni yok, konu aranamadı" : `arşivde bu türden yalnız ${eksikSayi} belgenin metni var, konu öbürlerinde aranmadı`;
    return [`konu_aranmadi: ${neden}; aradığınız belgeyi biliyorsanız adıyla arayın`];
  }
  const neden = kota
    ? "arşivin okuma hakkı doldu, konu kanun maddelerinde aranamadı"
    : eksikSayi === 0
      ? "arşivde kanun metni yok, konu kanun maddelerinde aranamadı"
      : `arşivde yalnız ${eksikSayi} kanunun metni var, konu öbür kanunların maddelerinde aranmadı`;
  return [`konu_aranmadi: ${neden}; konunun kanununu biliyorsanız adıyla ya da numarasıyla arayın`];
}

/** İfadenin okunan mevzuatının kesin numarası; bilinmiyorsa `null`. */
const okunanNo = (o: AdOkumasi, adli: AdliKonu | null): string | null => o.numaralar.find((n) => n.olasi === undefined)?.no ?? (o.kalkmis === null ? o.tablo?.girdi.no : null) ?? adli?.no ?? null;

/**
 * Boş dönen aramada her aranan kanun için `mevzuat_getir`in sözü; kanun aranmıyorsa boş. İşleçli ifadede ve tek belgenin içinde aramada (`icerik` + `mevzuat_no`) boşluk kanunu değil sözcükleri anlatır.
 */
function bosKanunNotlari({ ifade, mevzuat_no: verilen, icerik }: MevzuatAraGirdisi, adli: AdliKonu | null): string[] {
  if (ifade !== undefined && (islecli(ifade) || (verilen !== undefined && icerik === true))) return [];
  if (verilen !== undefined) return numaraNormal(verilen).length > 4 ? [] : [kanunYokNotu(verilen)]; // beş haneli numara yönetmeliğin ya da tebliğindir
  const ayri = ayriKanunlar(ifade!);
  return benzersiz(
    (ayri.length > 0 ? ayri : [adOku(ifade!)]).flatMap((o) => {
      if (o.oburTur !== null || (o.tur !== null && !o.tur.kodlar.includes("KANUN"))) return [];
      const no = okunanNo(o, adli);
      if (no !== null) return [kanunYokNotu(no)];
      return o.tur !== null && o.ad !== null && ifadeTuru(ifade!) === "ad" ? [ADIYLA_YOK_NOTU] : [];
    }),
  );
}

/**
 * Canlı arama hiç künye vermedi, arşivin madde araması ise başka belgeler verdi: ajan ilk sonucu aradığı mevzuat sanmasın. Aranan (numarasıyla ve türüyle, numarası bilinmiyorsa adıyla) gelenlerin arasındaysa `null`. `yanitsiz`: canlı
 * kaynak yanıt vermedi, orada olup olmadığı bilinmiyor.
 */
function arananGelmedi(gelenler: readonly MevzuatKunye[], ifade: string, adli: AdliKonu | null, kanunKapsamda: boolean, yanitsiz: boolean): string | null {
  const ayri = ayriKanunlar(ifade);
  const arananlar = (ayri.length > 0 ? ayri : [adOku(ifade)]).map((o) => {
    const no = okunanNo(o, adli);
    return { o, no, kanun: o.oburTur === null && (o.tur === null ? no !== null : o.tur.kodlar.includes("KANUN")) };
  });
  const odur = (k: MevzuatKunye, { o, no }: (typeof arananlar)[number]): boolean =>
    no === null ? adiylaDa(k, o.ad ?? ifade) : numaraNormal(k.mevzuat_no) === numaraNormal(no) && (bedestenTurId(k.tur) === undefined || turuTutuyor(k, o) || kalkmisKaydi(k, o));
  if (arananlar.some((a) => (a.kanun && !kanunKapsamda) || gelenler.some((k) => odur(k, a)))) return null;
  const kanun = arananlar.every((a) => a.kanun);
  const ne = kanun ? "kanun" : arananlar.every((a) => a.o.tur?.kodlar.includes("KHK")) ? HEDEF_TUR_ADLARI.khk : "mevzuat";
  const nedenler = yanitsiz
    ? ["canlı kaynak yanıt vermedi, biraz sonra yeniden deneyin"]
    : arananlar.map((a) => (!a.kanun ? "kaynak bu aramada döndürmedi, olmadığı anlamına gelmez" : a.no === null ? ADIYLA_YOK_NOTU : kanunYokNotu(a.no)));
  return `eslesme_belirsiz: aradığınız ${ne} ${yanitsiz ? "bu yanıtta yok" : "bulunamadı"}, gelenler başka ${kanun && gelenler.every(kanunMu) ? "kanunlardır" : "mevzuattır"}; ${benzersiz(nedenler).join("; ")}`;
}

async function araZarfi(ctx: FederasyonBaglami, g: MevzuatAraGirdisi, temiz: AramaIfadesi | null, butce: Butce, yakinIstenir: boolean): Promise<Zarf> {
  const sayfa = g.sayfa ?? 1;
  const boyut = g.boyut ?? VARSAYILAN_BOYUT;
  const ifade = g.ifade?.trim();
  // Kaynak noktalamalı ifadeyi reddeder: canlı kaynaklara temiz ifade gider. Arşivin madde araması özgün metni alır (`m.347` orada madde belirtecidir), yalnız dışlanan (`-`) terimler çıkarılır.
  const arsivIfadesi = ifade === undefined ? undefined : dislananlarsiz(ifade).trim();
  const notlar: string[] = [];

  const turKodlari = g.tur === undefined ? null : bedestenTurKodlari(g.tur);
  const bedesten: PlanOgesi = {
    kaynak: "bedesten",
    islem: "mevzuat_ara",
    parametreler: g.tur === undefined ? {} : { turler: turKodlari === null ? [g.tur] : [...turKodlari] }, // arama alanları ve sayfa: `canliAra`
  };
  if (g.tur !== undefined) {
    notlar.push(
      turKodlari === null
        ? "tur: Bedesten tür sözlüğünde (KANUN, YONETMELIK, CB_YONETMELIK, KKY, UY, TEBLIGLER, CB_KARARNAME, KHK ...) tanınmadı; ad olduğu gibi iletildi, boş sonuç verebilir"
        : `tur: Bedesten tür kodlarına çevrildi (${turKodlari.join(", ")})`,
    );
  }
  if (turKodlari?.join() === "CB_GENELGE") notlar.push("tur: yalnız Cumhurbaşkanlığı genelgeleri arandı; Adalet Bakanlığı genelgeleri için kurum_karari_ara (kurum: cigm, higm), öbür kurumlarınki için kurumun kendi sitesi");
  let yedek: Yedek | null = null;
  if (temiz === null) {
    notlar.push("mevzuat.gov.tr mevzuat numarasıyla aranamaz: yalnız Bedesten sorgulandı");
  } else {
    const govManifesti = Object.hasOwn(ctx.manifestler.kaynaklar, "mevzuat_gov") ? ctx.manifestler.kaynaklar["mevzuat_gov"] : undefined;
    const gov = govTurKodu(govManifesti, g.tur);
    if (govManifesti !== undefined && govManifesti.durum !== "aktif") {
      // R3 M-4: aktif olmayan kaynak plana alınmaz (kalıcı `kaynak_aktif_degil` satırı ve caveat gürültüsü üretmez); tek "kapsam dışı" notu.
      notlar.push(`kapsam_disi: mevzuat_gov (${govManifesti.durum}): kaynak aktif olmadığı için sorgulanmadı`);
    } else {
      if (gov.kod === null) notlar.push(gov.not);
      else yedek = { oge: { kaynak: "mevzuat_gov", islem: "ara", parametreler: { ifade: temiz.ifade, tur: gov.kod, sayfa: sayfa - 1, boyut } }, notlar: [gov.not, ...dilNotu(temiz)] };
    }
  }

  // Arşiv içerik (madde düzeyi) araması canlı kolla EŞZAMANLI: ifade bir mevzuatı değil konuyu anlatıyorsa (`ifadeTuru`) ya da `icerik: true` ise. Yoksa yalnız canlı arama hiç künye vermediyse (aşağıda). Yalnız 1. sayfa.
  const ab = arsivAl(ctx);
  const okunan = arsivIfadesi === undefined || g.mevzuat_no !== undefined ? "ad" : ifadeTuru(arsivIfadesi);
  const okunanAdli = ifade === undefined || g.mevzuat_no !== undefined || g.tur !== undefined ? null : adliKonu(ifade);
  const adli = sayfa === 1 ? okunanAdli : null;
  if (okunanAdli !== null && adli === null) notlar.push(`arama_yolu: ${sayfa}. sayfa 1. sayfanın devamı değildir: 1. sayfada anılan kanun ve konu ayrı aranır, burada ifadenin bütünü arandı; daha çok kayıt için 1. sayfayı boyut ile isteyin`);
  const { madde, soz } = adli === null ? { madde: undefined, soz: "" } : maddeyiAyir(adli);
  // `yakin_maddeler` yalnız Kanun maddesi önerir ve yalnız konu aramasının 1. sayfasında yazılır (konu olduğu canlı yanıttan sonra kesinleşir: `konu`).
  const kanunKapsamda = g.tur === undefined || turKodlari?.includes("KANUN") === true;
  const uretilir = yakinIstenir && sayfa === 1 && kanunKapsamda;
  const dilIfadesi = g.kanun_dili === undefined ? null : dislananlarsiz(g.kanun_dili).trim();
  /** `kanun_dili`nin kendisi yüzünden aranmaması: asıl aramayla aynı okuma ya da konusuz bir atıf, okuma kotasını boşuna harcardı. */
  const dilKusuru =
    dilIfadesi === null ? null : kanunuAniyor(dilIfadesi) ? "kanun adı, numarası ya da madde okundu; konuyu bunlar olmadan yazın, madde biliniyorsa mevzuat_getir" : normalMetin(dilIfadesi) === normalMetin(arsivIfadesi!) ? "ifade ile aynı" : null;
  /**
   * Konunun kanundaki adıyla ikinci arama; `asil` (konunun kendi araması) bitince, canlı kaynak beklenmeden başlar. Asıl arama tamamlanmadıysa ya da çağrının süresi yetmiyorsa hiç başlamaz. Yalnız `yakin_maddeler`e gider:
   * uyarıları asıl yanıtın uyarısı, kaynak durumu ve ipucu olmaz.
   */
  const dilAra = (asil: Promise<MevzuatKolu> | null): Promise<DilAramasi> | null => {
    if (dilIfadesi === null || dilKusuru !== null || !uretilir || ab === null || asil === null) return null;
    const istek = { ifade: dilIfadesi, boyut: VARSAYILAN_BOYUT, turSuzgeci: arsivTurSuzgeci(g.tur) };
    return asil.then((asilKol) => {
      if (!aramaTamamlandi(asilKol)) return { neden: "arşiv araması tamamlanmadı" };
      const sure = Math.min(MEVZUAT_ARA_BUTCESI_MS, butce.bitis - saatAl(ctx).simdi() - DIL_SURE_PAYI_MS);
      return sure < DIL_SURE_PAYI_MS ? { neden: "süre yetmedi" } : { arama: arsivMevzuatAra(ab, istek, sure) };
    });
  };
  let takipDurumu: Promise<TakipDurumu> | null = null;
  const takibiOku = (): Promise<TakipDurumu> => {
    if (takipDurumu === null) {
      takipDurumu = gecmisModulu().then((m) => m.takipDurumuOku(ab!));
      takipDurumu.catch(() => undefined); // alıntı çıkmazsa hiç beklenmez
    }
    return takipDurumu;
  };
  const arsivBaslat = (azami = boyut, kanun?: AnilanKanun): Promise<MevzuatKolu> => {
    if (saatAl(ctx).simdi() < butce.bitis) void takibiOku(); // ön okuma: süre bittiyse arşive gidilmez
    return arsivMevzuatAra(ab!, {
      ifade: kanun === undefined ? arsivIfadesi! : soz, // maddenin numarası ayrıca bildirilir: her maddenin metninde kendi numarası yazar, sorguya girerse konuyla ilgisiz madde de eşleşir
      mevzuat_no: g.mevzuat_no,
      boyut: azami,
      turSuzgeci: arsivTurSuzgeci(g.tur),
      ...(kanun === undefined ? {} : { kanun: { ...kanun, ...(madde === undefined ? {} : { madde }), ...(adli!.obur === undefined ? {} : { obur: adli!.obur.no }) } }),
      ...(uretilir && kanun === undefined && okunan !== "ad" ? { kanunIci: true } : {}),
    });
  };
  let maddeIstendi = false;
  let eksikSayi: Promise<number | null> | null = null;
  const maddeAra = (neden: "icerik" | "konu", kanun?: AnilanKanun): Promise<MevzuatKolu> | null => {
    maddeIstendi = true;
    if (ab !== null && sayfa === 1) eksikSayi ??= kanunKapsamda ? eksikKanunSayisi(ab) : eksikBelgeSayisi(ab, arsivTurSuzgeci(g.tur)!, turKodlari?.some((k) => COK_BELGELI_TURLER.has(k)) === true ? "cok" : "az");
    if (ab !== null && sayfa === 1) return arsivBaslat(kanun !== undefined && neden === "konu" && g.boyut === undefined ? KONU_KANUN_AZAMI : boyut, kanun); // kanun anılmadan aranan konuyu canlı yanıttan sonra `konuyaKisalt` kısaltır
    notlar.push(ab === null ? `${neden}: arşiv bu ortamda kapalı; madde araması yapılamadı` : MEVZUAT_SAYFA_NOTU);
    return null;
  };
  const butunuyle = (): Promise<MevzuatKolu> | null => (g.icerik === true ? maddeAra("icerik") : okunan === "konu" ? maddeAra("konu") : null);
  const tablodakiAd = adli === null ? undefined : KANUN_ADLARI.find((k) => k.no === adli.no)?.ad;
  /** `657 sayılı Harita Genel Müdürlüğü Hakkında Kanun`: numarayı iki kanun taşıyor, yazılan ad tablodakinin değil. Öbürü yalnız arşivde olabilir. */
  const oburununAdi = adli !== null && adli.no !== null && adli.ad !== null && KAYNAKTA_ORTAK_NOLAR.has(adli.no) && tablodakiAd !== undefined && tablodakiAd !== adli.ad;
  /** Numara tek başına öbür kanunu gösterebiliyorsa canlının bulduğu kanunun kimliği de bildirilir (adresi yoksa ya da numara ortaksa), daha bulunmadıysa ad: numaranın tablodaki adı, yoksa ifadedeki. */
  const kanunuyla = (no: string, bulunan?: MevzuatKunye | null): Promise<MevzuatKolu> | null => {
    const ortak = KAYNAKTA_ORTAK_NOLAR.has(no);
    const hangisi = bulunan && (ortak || bulunan.tr_uri === null) ? { kimlik: bulunan.tr_uri ?? bulunan.kimlik } : ortak && adli!.ad !== null ? { ad: tablodakiAd ?? adli!.ad } : {};
    return maddeAra(g.icerik === true ? "icerik" : "konu", { no, ...hangisi });
  };
  // Kanunun numarası ya da adı bilinmiyorsa canlı yanıt beklenir: numaranın yanındaki söz kanunun adı olabilir (`5393 belediye`)
  const beklenir = adli !== null && (adli.adOlabilir === true || adli.no === null || adli.ad === null || adli.yalinNo === true || (madde === undefined && kanununAdiMi(adli.no, adli.ad, soz)));
  let arsivSozu = adli === null ? butunuyle() : beklenir ? null : kanunuyla(adli.no!);
  let dilSozu = adli === null && okunan === "konu" ? dilAra(arsivSozu) : null;

  const sayfalama: Sayfalama = { sayfa, boyut };
  const { parcalar: ham, engeller, bozukKanaryalar, notlar: aramaNotlari, uyarilar, kanun, kendisi = false, basta = 1, yanitsiz } = await canliAra(ctx, g, bedesten, sayfalama, adli, arsivSozu, butce);
  if (adli !== null && kanun === undefined) {
    if (beklenir || !oburununAdi) arsivSozu = butunuyle(); // anılan kanun kaynakta yok
  } else if (beklenir && !kendisi) {
    const no = kanun ? numaraNormal(kanun.mevzuat_no) : adli.no;
    if (no !== null) arsivSozu = kanunuyla(no, kanun);
  } else if (kanun && !kendisi && cagrisiYaniltir(kanun)) arsivSozu = kanunuyla(numaraNormal(kanun.mevzuat_no), kanun); // canlıyla eşzamanlı arama güncel adaşına bakmış olabilir
  notlar.push(...aramaNotlari);
  let ogeler = ham.flatMap((p) => (p.tamam ? p.ogeler : []));
  const konu = kanun === undefined && (okunan === "konu" || (okunan === "karar" && !ogeler.some((k) => adiylaDa(k, arsivIfadesi!))));
  if (okunan === "karar" && konu && g.icerik !== true) arsivSozu = maddeAra("konu");
  if (konu) dilSozu ??= dilAra(arsivSozu);
  if (dilIfadesi !== null) {
    const neden = ab === null ? "arşiv bu ortamda kapalı" : !yakinIstenir ? "bu araçta yakın madde verilmez, mevzuat_ara ile sorun" : sayfa !== 1 ? "yalnız 1. sayfada kullanılır" : !kanunKapsamda ? "tur Kanun'u kapsamıyor" : !konu ? "yalnız konu aramasında kullanılır" : dilKusuru;
    if (neden !== null) notlar.push(dilKullanilmadi(neden));
  }

  const zarfla = (parcalar: readonly KaynakSonucu[], engel: ParcaSonuclari["engeller"], bozuk: ParcaSonuclari["bozukKanaryalar"]): Zarf =>
    zarflariBirlestir(parcalar, engel, bozuk, { simdi: saatAl(ctx).simdi(), sorgu: { ...g }, notlar, uyarilar, kapsamNotu: null, sayfalama: parcalar.map(() => sayfalama) });
  let zarf = zarfla(ham, engeller, bozukKanaryalar);

  // Ad araması hiç mevzuat künyesi vermediyse (kaynak düşük olsa da) arşivin madde araması çalışır (spec §5.7). Arşiv hatası canlıyı bozmaz (`arsivMevzuatAra` fırlatmaz).
  if (arsivSozu === null && ab !== null && g.icerik !== true && ifade !== undefined && sayfa === 1 && !ogeler.some(mevzuatKunyesiMi)) arsivSozu = arsivBaslat();
  let kol = arsivSozu === null ? null : await arsivSozu;
  if (g.nereden === "arsiv" && ab !== null && okunan === "ad" && sayfa === 1 && g.icerik !== true) kol = await arsivdekiIstenen(ab, g, arsivIfadesi, adli, kol);

  if (yedek !== null && zarf.durum !== "sonuc_var" && (kol === null || kol.ogeler.length === 0)) {
    const y = await yedekAra(ctx, yedek, butce);
    if (typeof y === "string") {
      notlar.push(`yedek: mevzuat.gov.tr'den yanıt alınamadı (${y})`); // istek hiç gitmemiş de olabilir (açık devre, dolu sıra ya da bütçe)
      zarf = zarfla(ham, engeller, bozukKanaryalar);
    } else {
      notlar.push(...yedek.notlar);
      const parcalar = y.parcalar.map((p) => numaraylaSuz(p, g.mevzuat_no, notlar));
      if (parcalar.some((p) => p.tamam && p.ogeler.length > 0)) {
        // «sonuç çıkmadı» uyarısı artık doğru değil
        uyarilar.splice(0, uyarilar.length, ...uyarilar.filter((u) => u !== "sorgu_dar_olabilir"));
        notlar.splice(0, notlar.length, ...notlar.filter((n) => !n.startsWith("sorgu_dar_olabilir:")));
      }
      zarf = zarfla([...ham, ...parcalar], { ...engeller, ...y.engeller }, new Set([...bozukKanaryalar, ...y.bozukKanaryalar]));
      ogeler = [...ogeler, ...parcalar.flatMap((p) => (p.tamam ? p.ogeler : []))];
    }
  }
  if (ogeler.length > 0) await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, ogeler), "onbellek_hatasi");
  if (kol !== null && konu && g.icerik !== true && g.boyut === undefined && ogeler.some(mevzuatKunyesiMi)) kol = konuyaKisalt(kol);

  let canli = zarf;
  if (zarf.durum === "sonuc_var") {
    const tekil = mevzuatTekillestir(zarf.sonuclar);
    const uyari = benzersiz([...zarf.uyari, ...tekil.uyarilar]);
    canli = Zarf.parse({
      ...zarf,
      sonuclar: tekil.ogeler,
      uyari,
      sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: benzersiz([...zarf.sorgu_yorumu.notlar, ...tekil.notlar]) },
      agent_action_hint: ajanIpucu({ durum: zarf.durum, uyari, kaynaklar_durumu: zarf.kaynaklar_durumu, kapsam_notu: zarf.kapsam_notu }),
    });
  }
  if (kol !== null) {
    const dislamaUygulanamadi = arsivIfadesi !== ifade && kol.ogeler.length > 0;
    const uyarili = dislamaUygulanamadi ? { ...kol, uyarilar: [...kol.uyarilar, "filtre_yok_sayildi"], notlar: [...kol.notlar, ARSIV_DISLAMA_NOTU] } : kol;
    // Eski seri kanunun arşivdeki güncel adaşı (3201: Emniyet Teşkilat Kanunu, öbürü yurt dışı borçlanma) anılan kanun değildir.
    const adasMi = (k: Sonuc): boolean => kanun?.tr_uri === null && mevzuatKunyesiMi(k) && numaraNormal(k.mevzuat_no) === numaraNormal(kanun.mevzuat_no) && !ayniMevzuat(k, kanun);
    const onde = kanun !== undefined ? (kanun === null ? [] : Array.from({ length: basta }, (_, i) => i)) : konu || g.icerik === true ? ondeDuranlar(canli.sonuclar, arsivIfadesi!, g.mevzuat_no) : null;
    const sunulan = { ...uyarili, ogeler: uyarili.ogeler.filter((k) => !adasMi(k)) };
    canli = arsivliAraZarfi(canli, sunulan, onde, sunulan.ogeler.length === 0 ? null : await arsivinTazeligi(ab!, takibiOku(), sunulan, canli.sonuclar, saatAl(ctx).simdi()));
    if (ifade !== undefined) canli = ortakNumaraUyarisi(canli, ifade, !ogeler.some(mevzuatKunyesiMi), oburununAdi);
  }
  if (kol?.ortakNumara === true && !kanun && !canli.uyari.includes("eslesme_belirsiz")) {
    canli = arsivBilgisiEkle(canli, { uyarilar: ["eslesme_belirsiz"], notlar: [`eslesme_belirsiz: ${adli?.no} numarasını iki kanun taşıyor (1960 öncesi ve sonrası), canlı kaynaktan ayırt edilemedi; ilk sonuç aradığınız değilse kanunu adıyla arayın`] });
  }
  if (maddeIstendi) {
    const aranmadi = konuAranmadi(kol, await eksikSayi, adli?.no ?? null, kanunKapsamda);
    if (ab === null || aranmadi.length > 0) canli = arsivBilgisiEkle(canli, { uyarilar: ["konu_aranmadi"], notlar: aranmadi }); // arşiv kapalıysa nedeni `maddeAra` yazdı
  }
  const adiyla = ifade !== undefined && g.mevzuat_no === undefined && (!konu || adli !== null) && !islecli(ifade);
  if (adiyla && canli.durum === "sonuc_var" && sayfa === 1 && g.nereden !== "arsiv" && !ogeler.some(mevzuatKunyesiMi) && !canli.sorgu_yorumu.notlar.some((n) => n.startsWith("eslesme_belirsiz"))) {
    const not = arananGelmedi(canli.sonuclar.filter(mevzuatKunyesiMi), ifade, adli, kanunKapsamda, zarf.kaynaklar_durumu.some((k) => k.durum === "erisilemedi"));
    if (not !== null) canli = arsivBilgisiEkle(canli, { uyarilar: ["eslesme_belirsiz"], notlar: [not] });
  }
  // Boş ikinci sayfa ilk sayfadaki kanunu yok saymaz; süzgeç kanunu dışlıyorsa kanun aranmamıştır.
  if (canli.durum === "sonuc_yok" && yanitsiz) {
    // Yinelenen istek yanıtsız kaldıysa parçalar boş görünür: yokluk yine söylenmez
    canli = arsivBilgisiEkle(canli, { uyarilar: ["eslesme_belirsiz"], notlar: ["arama_yolu: arama tamamlanamadı (kaynak yanıt vermedi); «yok» demek değildir, biraz sonra yineleyin"] });
  } else if (canli.durum === "sonuc_yok" && sayfa === 1 && kanunKapsamda) {
    const yok = bosKanunNotlari(g, adli);
    if (yok.length > 0) canli = arsivBilgisiEkle(canli, { uyarilar: ["eslesme_belirsiz"], notlar: yok });
  }
  // Açma adresi ve boşluğun nedeni olabilecek tür adı ilk notlardır: uzun not listesinin sonunda kayboluyordu. `yakin_maddeler`den önce: boyut hesabına girer.
  const turBilinmiyor = g.tur !== undefined && turKodlari === null && canli.durum === "sonuc_yok";
  const ilkNotlar = [...(turBilinmiyor ? [`tur: tanınmayan tür adı kaynağa olduğu gibi gitti; boş sonucun nedeni bu olabilir, «mevzuat yok» demeden tur'u düzeltin ya da kaldırın. Tanınan adlar: ${MEVZUAT_TUR_ADLARI.join(", ")}`] : []), ...adresNotlari(canli.sonuclar)];
  if (ilkNotlar.length > 0) canli = { ...canli, sorgu_yorumu: { ...canli.sorgu_yorumu, notlar: [...ilkNotlar, ...canli.sorgu_yorumu.notlar] } };
  // Adresi olmayan kanunda arşivin baktığı madde aynı numaralı güncel kanunundur (tertibi okunamayan künye) ya da olabilir (1960 öncesi): kimlik de tutmalıdır
  const istenen = kol?.istenenMadde;
  if (kanun) return kendisi ? canli : adliBildirimi(canli, kanun, madde, soz, kanun.tr_uri === null && istenen?.kimlik !== kanun.kimlik ? undefined : istenen);
  if (kanun === null && madde !== undefined) {
    const [ilk] = canli.sonuclar; // kaynak yanıt vermedi: künye arşivindir
    return ilk !== undefined && mevzuatKunyesiMi(ilk) && [adli?.no, adli?.obur?.no].includes(numaraNormal(ilk.mevzuat_no)) ? adliBildirimi(canli, ilk, madde, soz, kol?.istenenMadde) : canli;
  }
  if (!konu) return canli;
  const zarfi = konuUyarisi(canli, arsivIfadesi!, kol);
  if (!uretilir) return zarfi;
  const dil = await dilSozu; // yalnız başlayıp başlamadığı: asıl arama bitmiştir, ikincisi burada beklenmez
  const baslamadi = dil !== null && "neden" in dil ? dil.neden : null;
  if (zarfi.durum === "kaynak_erisilemedi") return dil === null ? zarfi : notluZarf(zarfi, [dilKullanilmadi(baslamadi ?? "kaynak yanıt vermedi")]);
  return yakinMaddeleriEkle(zarfi, arsivIfadesi!, kol, {
    verildi: dilIfadesi !== null,
    kol: dil !== null && "arama" in dil ? await dil.arama : null,
    neden: baslamadi,
    dislamali: dilIfadesi !== g.kanun_dili?.trim(),
  });
}

// --- mevzuat_getir --------------------------------------------------------------------------------------------------------------

/**
 * Aynı adrese katlanan maddeler mi? `tr://` adresi harfi katlar (`53/Ç` da `m53-c` yazılır), yalnız muvakkat maddesi olan kanunda önek de `gecici`dir: `madde` alanı adresten kesindir, ikisi birlikte verilince o
 * geçerlidir.
 */
const adresteAyni = (a: MaddeNo, b: MaddeNo): boolean => ayniOnek(a, b) && a.sayi === b.sayi && katla(a.harf) === katla(b.harf);

/** `adressiz`: numarasını başka bir kanunla (kaynakta olmasa da) paylaşan, `tr://` adresi olmayan kanun (1960 öncesi): `tr://kanun/<no>` öbürünü gösterir. */
type MaddeHedefi = { tur: MevzuatHedefTuru; no: string; madde: string; adressiz?: boolean };
/** Bir kayıttan istenen metin; `madde` yoksa metnin tamamı. */
type MetinHedefi = Omit<MaddeHedefi, "madde"> & { madde: string | undefined };

/**
 * Maddenin adres notu (`null`: adres kurulamadı). `tr://` adresi harfi katlar (`53/Ç` → `m53-c`, `41/I` → `m41-i`): adres ancak yine bu maddeyi açıyorsa yazılır, açmıyorsa nedeni yazılır.
 * `ayniMaddeMi`: verilen numara aynı kaynakta istenince yine bu madde mi bulunur?
 */
function maddeAdresNotu(hedef: MaddeHedefi, ayniMaddeMi: (no: MaddeNo) => boolean): string | null {
  const a = hedef.adressiz === true ? null : maddeAdresi(hedef);
  if (a === null) return null;
  return a.birebir || ayniMaddeMi(a.acilan) ? `madde_tr_uri: ${a.adres}` : `madde ${a.yazim} için tr:// adresi yazılmadı: adres harfi katlar (${a.parca} bu maddeyi açmaz); madde alanını kullanın`;
}

/** Maddenin `tr://` adresi, adresteki parçası (`m53-c`) ve o adresin açtığı madde numarası (`acilan`; `birebir`: istenenle harfi harfine aynı); adres kurulamıyorsa `null`. */
function maddeAdresi({ tur, no, madde }: MaddeHedefi): { adres: string; parca: string; yazim: string; acilan: MaddeNo; birebir: boolean } | null {
  const m = maddeNoCoz(madde);
  if (m === null) return null;
  const yazim = maddeNoYaz(m);
  const adres = tur === "kanun" ? kanunUri(no, yazim) : mevzuatUri(tur, no, yazim);
  const acilan = maddeNoCoz(adresMaddesi(ayristir(adres ?? "")?.parcalar ?? {}));
  return adres === null || acilan === null ? null : { adres, parca: adres.slice(adres.lastIndexOf("/") + 1), yazim, acilan, birebir: maddeNoTam(acilan, m) };
}

/** Maddenin kaldırılmış hükümler belgesindeki adresi. Adres harfi katlayıp başka maddeyi açacaksa (`98/Ç` → `m98-c`) madde alanı söylenir. */
function mulgaAdresi(no: string, madde: string): string {
  const a = maddeAdresi({ tur: "mulga", no, madde });
  return a?.birebir === true ? a.adres : `tr://mulga/${no} (madde: ${a?.yazim ?? madde})`;
}
/** Yürürlükteki kanunda yalnız kaldırıldığı yazan maddenin kaldırılmış metni nerede? */
const kaldirilmisMetinNotu = (no: string, madde: string): string => `madde yürürlükten kaldırılmış; kaldırılmış metni: ${mulgaAdresi(no, madde)}`;
/** Yürürlükteki metinde bulunamayan madde kaldırılmış hükümlerin belgesinde olabilir (ÖLÇÜLDÜ: 2004'ün dokuz harfli maddesi yalnız orada). */
const mulgaBelgesiNotu = (tur: MevzuatHedefTuru, no: string, madde: string): string => `bu ${tur === "kanun" ? "kanunun" : "mevzuatın"} kaldırılmış hükümleri ayrı belgede: ${mulgaAdresi(no, madde)}`;

/** Kanundaki yazımı ayrılan (`I`/`İ`, muvakkat/geçici) madde. */
function yazimNotlari(tur: MevzuatHedefTuru, istenen: MaddeNo, kanundaki: MaddeNo, oburYazim: MaddeNo | null): string[] {
  const fark = yazimFarki(istenen, kanundaki, oburYazim);
  return fark === null ? [] : [`madde ${maddeNoYaz(fark[0])} ${tur === "kanun" ? "kanunda" : "mevzuatta"} ${maddeNoYaz(fark[1])} olarak yazılı`];
}
/** Bulunan maddenin yanıtta yazılan adı (`onekli-madde.ts` `yanittakiNo`); istenenden ayrılmıyorsa istendiği gibi. */
function yanittakiAd(madde: string, oburYazim: MaddeNo | null): string {
  const istenen = maddeNoCoz(madde)!;
  const ad = yanittakiNo(istenen, oburYazim);
  return maddeNoTam(ad, istenen) ? madde : maddeNoYaz(ad);
}
const ekNotu = (karakter: number): string => `yürütme maddesinden sonra gelen ${karakter} karakterlik bölüm (cetvel, liste, işlenemeyen hüküm) metne alınmadı; tamamı için madde vermeden isteyin`;

const ortakNotu = (araliklar: readonly MaddeAraligi[]): string => `ortak başlık (${baslikAdi({ onek: araliklar[0]!.ilk.onek, araliklar })}): metin bu maddelerin hepsi için aynıdır`;

const oneksiz = (no: MaddeNo): string => maddeNoYaz({ ...no, onek: "" });
const numaralariYaz = (araliklar: readonly MaddeAraligi[]): string => araliklar.map((a) => (maddeNoTam(a.ilk, a.son) ? oneksiz(a.ilk) : `${oneksiz(a.ilk)}–${oneksiz(a.son)}`)).join(", ");
/** `madde 8/A`, `Geçici madde 1`, `madde 9–12`. */
const baslikAdi = (b: { onek: string; araliklar: readonly MaddeAraligi[] }): string => [b.onek, "madde", numaralariYaz(b.araliklar)].filter((x) => x !== "").join(" ");

/** `tam` metinde (canlı ya da arşiv) verilen numara istenince de `s` mi bulunur? (bkz. `maddeAdresNotu`) */
const metindeAyni = (tam: string, s: BulunanMadde) => (no: MaddeNo): boolean => {
  const a = maddeAyiklaDetay(tam, maddeNoYaz(no));
  return a.tur === "bulundu" && a.baslik.ofset === s.baslik.ofset;
};

const SIRA_DISI_NOTU = "kanunun kendi madde sırasına oturmuyor: metne eklenmiş başka bir düzenlemeye ait olabilir";
/** Notta alıntılanan başlık satırlarının en çok kaçı yazılır. */
const ALINTI_AZAMI = 3;
const alintila = (satirlar: readonly string[]): string => satirlar.slice(0, ALINTI_AZAMI).map((s) => `«${s}»`).join("; ") + (satirlar.length > ALINTI_AZAMI ? ` ve ${satirlar.length - ALINTI_AZAMI} satır daha` : "");
/** Kaynak, dipnotun numarasını başlığa ayraçsız da yazıyor: `Kapsam1`, `II. Belirlenmesi2[3]`. */
const BASLIKTAKI_NUMARA = /(?<=\p{L}{3})[1-9][0-9]?(?=(?: ?\[[0-9]{1,3}\]){0,5}$)/u;
const kalanBaslikNotu = (satirlar: readonly string[]): string => `ardından gelen maddenin kenar başlığı olabilir: ${alintila(satirlar.map((s) => s.replace(BASLIKTAKI_NUMARA, "")))}`;

/** Ayıklanan madde hakkında söylenecekler. `siraDisi` ve `belirsiz` maddede çağıran ayrıca `eslesme_belirsiz` ekler. `ayniMaddeMi`: bkz. `maddeAdresNotu`. */
function ayiklamaNotlari(hedef: MaddeHedefi, s: BulunanMadde & { kalan?: string | null }, ayniMaddeMi: (no: MaddeNo) => boolean): string[] {
  const istenen = maddeNoCoz(hedef.madde)!;
  const { araliklar } = s.baslik;
  const adres = maddeAdresNotu({ ...hedef, madde: yanittakiAd(hedef.madde, s.oburYazim) }, ayniMaddeMi);
  return [
    ...yazimNotlari(hedef.tur, istenen, kanundakiNo(istenen, s), s.oburYazim),
    ...(s.ortak ? [ortakNotu(araliklar)] : []),
    ...(s.ayrilan > 0 ? [ekNotu(s.ayrilan)] : []),
    ...(s.siraDisi && istenen.onek === "" ? [`madde ${SIRA_DISI_NOTU}`] : []),
    ...onekliNotlari(istenen, s),
    ...(s.kalan == null ? [] : [kalanBaslikNotu([s.kalan])]),
    ...(adres === null ? [] : [adres]),
  ];
}

type MevzuatHedefi = { tur: MevzuatHedefTuru; no: string; madde?: string; fikra?: number; bent?: string };
type Hedef = MevzuatHedefi | { asama2: string };

const KANUN_DISI_ADRES = new RegExp(`^tr://(${DIGER_MEVZUAT_TURLERI.join("|")})/`);
/**
 * Kanun dışı mevzuatın adresi `tr://` dilbilgisinde maddede biter; ardına kanundaki gibi yazılan fıkra ve bent (`tr://yonetmelik/20480/m4/f1/b-c`) yalnız bu girdide kabul edilir. Numara, madde, fıkra ve bent
 * yazımı kanununkidir. Dilbilgisi değişmez: yanıttaki adresler, `tr://` kaynağı ve toplu araç maddede kalır.
 */
function fikraEkliAdres(adres: string): ReturnType<typeof ayristir> {
  const tur = KANUN_DISI_ADRES.exec(adres)?.[1];
  const u = tur === undefined ? null : ayristir(adres.replace(KANUN_DISI_ADRES, "tr://kanun/"));
  return u?.parcalar["fikra"] === undefined ? null : { ...u, tur: tur as DigerMevzuatTuru };
}

/** Girdiden (mevzuat_no ve/veya tr_uri) hedefi çözer; çelişki ve yanlış tür `GirdiHatasi`dir. `mevzuat_no` tek başına Kanun numarasıdır. */
export function hedefCoz(g: MevzuatGetirGirdisi): Hedef {
  let no: string | undefined;
  let tur: MevzuatHedefTuru = "kanun";
  if (g.mevzuat_no !== undefined) no = noDogrula(g.mevzuat_no);
  let madde = g.madde;
  let fikra = g.fikra;
  let bent: string | undefined;

  if (g.tr_uri !== undefined) {
    // `…/m5/f1/b-ç`: adresin yazımı harfi katlar (`b-c`), (c) ile (ç) bendini ayırmaz; Türkçe harfle yazılan bent kendi harfiyle aranır.
    const adres = g.tr_uri.trim();
    const ozgunBent = /\/f[0-9]+\/b-([a-zçğıöşü]{1,3})$/u.exec(adres)?.[1];
    const katli = ozgunBent === undefined ? adres : adres.slice(0, -ozgunBent.length) + katla(ozgunBent);
    const u = ayristir(katli) ?? fikraEkliAdres(katli);
    if (u === null) throw new GirdiHatasi(["tr_uri: geçerli bir tr:// adresi değil (küçük harf, sondaki / ve sorgu olmadan; örn. tr://kanun/6698/m5 ya da tr://yonetmelik/46293/m3; Resmî Gazete kalemi tr://rg/<gün>/<sıra> (mükerrerde tr://rg/<gün>/M1/<sıra>))"]);
    if (u.tur === "rg") throw new GirdiHatasi(["tr_uri: rg adresi bu araçta mevzuat sayılmaz; Resmî Gazete kaleminin metnini mevzuat_getir(tr_uri) açar"]);
    if ((ASAMA2_TURLERI as readonly string[]).includes(u.tur)) return { asama2: u.tur };
    const kanunDisi = (DIGER_MEVZUAT_TURLERI as readonly string[]).includes(u.tur);
    if (u.tur !== "kanun" && !kanunDisi) throw new GirdiHatasi([`tr_uri: ${u.tur} adresi bir karardır; karar_getir kullanın`]);
    if (kanunDisi) tur = u.tur as DigerMevzuatTuru;

    const uNo = noDogrula(u.parcalar["no"] ?? "");
    if (no !== undefined && no !== uNo) throw new GirdiHatasi(["mevzuat_no ile tr_uri çelişiyor"]);
    no = uNo;
    const uMadde = adresMaddesi(u.parcalar);
    if (uMadde !== undefined) {
      const a = maddeNoCoz(uMadde);
      const b = madde === undefined ? null : maddeNoCoz(madde);
      if (madde !== undefined && (a === null || b === null || !adresteAyni(a, b))) throw new GirdiHatasi(["madde ile tr_uri çelişiyor"]);
      madde ??= uMadde;
    }
    const uFikra = u.parcalar["fikra"];
    if (uFikra !== undefined) {
      if (fikra !== undefined && fikra !== Number(uFikra)) throw new GirdiHatasi(["fikra ile tr_uri çelişiyor"]);
      fikra ??= Number(uFikra);
    }
    bent = ozgunBent ?? u.parcalar["bent"];
  }
  if (no === undefined) throw new GirdiHatasi(["mevzuat_no: mevzuat_no ya da tr_uri verilmeli"]);
  const maddeNo = madde === undefined ? null : maddeNoCoz(madde);
  if (madde !== undefined && maddeNo === null) throw new GirdiHatasi(['tr_uri: madde numarası geçersiz ("…/m5", "…/m53-c", "…/gecici-m3" biçiminde olmalı)']); // `madde` alanını şeması süzer; dilbilgisi `m0`ı ve yedi haneliyi de tanır
  if (maddeNo !== null && maddeNo.onek !== "") madde = maddeNoYaz(maddeNo); // `Geçici Madde 3` de `gecici 3` de yanıtta `geçici 3`tür
  if (fikra !== undefined && madde === undefined) throw new GirdiHatasi(["fikra: madde olmadan verilemez"]);
  return { tur, no, ...(madde === undefined ? {} : { madde }), ...(fikra === undefined ? {} : { fikra }), ...(bent === undefined ? {} : { bent }) };
}

/**
 * `"06698"` → `"6698"`; rakam dizisi değilse ya da sıfırsa `GirdiHatasi`. Baştaki sıfırlar atıldıktan sonra `KANUN_NO_AZAMI_HANE` (9) haneden uzun
 * numara da girdi hatasıdır (`mevzuat_no` alanının şeması 12 haneye kadar rakam kabul eder; tr_uri ise numarayı hiç sınırlamaz: sınır burada tek yerde uygulanır) (adaptörle aynı sınır: `tr://kanun/<no>` adresi ve künye alanı sınırsız uzunlukta olmaz; gerçek kanun numaraları 5 haneyi geçmez).
 */
function noDogrula(ham: string): string {
  const no = numaraNormal(ham);
  if (!/^[0-9]+$/.test(no)) throw new GirdiHatasi(["mevzuat_no: rakam dizisi olmalı"]);
  if (no === "0") throw new GirdiHatasi(["mevzuat_no: 0 olamaz"]);
  if (no.length > KANUN_NO_AZAMI_HANE) throw new GirdiHatasi([`mevzuat_no: baştaki sıfırlar atıldıktan sonra en çok ${KANUN_NO_AZAMI_HANE} hane olabilir`]);
  return no;
}

/** Zincirin ilerleyişi: adım adım durumlar, uyarılar, notlar ve son hata. */
class Gidis {
  /** Yanıttaki belgelerin görünümleri, `belgeler`le aynı sırada (`yanit-boyu.ts`). */
  ciktilar: BelgeCiktisi[] = [];
  readonly durumlar: KaynakDurumuGirdisi[] = [];
  readonly uyarilar: string[] = [];
  readonly notlar: string[] = [];
  sonHata: Sebep | null = null;
  /** Bkz. `zarfKur` `ihtiyat`. */
  ihtiyat = false;
  /** Bulunan maddenin yanıtta yazılan adı (`yanittakiAd`). */
  madde: string | null = null;
  /** Bulunan maddenin kanundaki yazımı (`kanundakiNo`); yanıttaki adından ayrılabilir (`8/İ` istendi, kanunda `8/I`). */
  kanundaki: MaddeNo | null = null;
  /** İstenen maddenin çıkmadığı canlı tam metinler: arşive yazılıp yazılmayacakları arşive bakılınca bilinir (`mevzuatGetirZarfi`). `tarandi`: metin tarandı ve madde bulunamadı. `yalnizHam`: bkz. `tamMetniArsivle`. */
  readonly bekleyenler: { ana: Ana; kunye: MevzuatKunye; tarandi: boolean; yalnizHam: boolean }[] = [];
  /** Kaynaktan gelip arşive gidecek belgeler (`hamArsivle`). Geçiş tutulursa gönderilir (`mevzuatGetirZarfi`): atılan geçişin belgesini canlı geçiş yeniden kullanır. */
  readonly arsivlik: { kaynak: string; kimlik: string; ham: Belge; arsiv: ArsivNiyeti | null }[] = [];
  /** Metne işlenmemiş (yürürlük günü geçmiş) değişikliklerin en yeni günü (`bekleyenNotlari`). */
  sonGecen: string | null = null;
  /** Arşivdeki kayıt istenen maddeyi taşıyor (ya da taşımadığı bilinmiyor): bu istekte ezilmez. */
  arsivKorunur = false;
  /** Canlı listenin istenen numara ve tür için gösterdiği kayıtlar (yürürlükte olan varsa mülgalar girmez); liste (önbellekten de) gelmediyse boş. */
  liste: readonly MevzuatKunye[] = [];

  /** `alinma`: yanıt önbellekten geldiyse kaynaktan alındığı an (ms). */
  adim(kaynak: string, islem: string, sonuc: { tamam: true; toplam?: number; alinma?: number } | { tamam: false; sebep: Sebep; ayrinti?: string }): void {
    if (sonuc.tamam) {
      this.durumlar.push({ kaynak, durum: "tamam", sebep: null, toplam: sonuc.toplam ?? null });
      this.notlar.push(`adim: ${kaynak}.${islem} tamam${sonuc.alinma === undefined ? "" : ` (önbellek: ${alinmaYaz(sonuc.alinma)})`}`);
      return;
    }
    this.durumlar.push({ kaynak, durum: "erisilemedi", sebep: sonuc.sebep, toplam: null });
    this.notlar.push(`adim: ${kaynak}.${islem} erisilemedi (${sonuc.sebep}${sonuc.ayrinti === undefined ? "" : `/${sonuc.ayrinti}`})`);
    const yanitsiz = yanitsizlikNotu(kaynak, sonuc);
    if (yanitsiz !== null && !this.notlar.includes(yanitsiz)) this.notlar.push(yanitsiz);
    this.sonHata = sonuc.sebep;
  }
  /**
   * `kaynak`ın son adımı (çağrısı başarılı ama sonucu kanıtsız çıkan: kayıt bulunamadı, sayfa kesik …) hataya çevrilir. Task 14 `kunyeAra`yla aynı kural:
   * kaynak yokluğu söyleyecek durumda değildir.
   */
  sonAdimiHataYap(kaynak: string, islem: string, sebep: Sebep, ayrinti: string): void {
    for (let i = this.durumlar.length - 1; i >= 0; i--) {
      if (this.durumlar[i]!.kaynak === kaynak) {
        this.durumlar[i] = { kaynak, durum: "erisilemedi", sebep, toplam: null };
        break;
      }
    }
    this.notlar.push(`adim: ${kaynak}.${islem} kanitsiz (${sebep}/${ayrinti})`);
    this.sonHata = sebep;
  }
  uyar(uyari: string): void {
    if (!this.uyarilar.includes(uyari)) this.uyarilar.push(uyari);
  }
  get hataVar(): boolean {
    return this.sonHata !== null;
  }
  /** Bir kayda bakılırken toplananları ekler. `onek`: notlarının başına yazılır; `null`: madde başka kayıtta bulundu, bundan yalnız atılan adımlar kalır. */
  kat(o: Gidis, onek: string | null): void {
    this.durumlar.push(...o.durumlar);
    this.bekleyenler.push(...o.bekleyenler);
    this.arsivlik.push(...o.arsivlik);
    for (const n of o.notlar) {
      if (n.startsWith("adim: ")) this.notlar.push(n);
      else if (onek !== null) this.notlar.push(onek + n);
    }
    if (onek === null) return;
    for (const u of o.uyarilar) this.uyar(u);
    this.sonHata = o.sonHata ?? this.sonHata;
    this.ihtiyat = o.ihtiyat;
    this.madde = o.madde;
    this.kanundaki = o.kanundaki;
  }
}

/**
 * Dönecek metin. Ya mevzuatın tam metnindendir (`tamMetin`: kaynağın verdiği bütün metin) ya da Bedesten'in madde listesinden (`liste`; `baski`: listenin yazıldığı gün, kaynak vermediyse `null`).
 * `maddeMetni`: tek madde istendiyse maddenin dipnotları eklenmemiş metni. `onbellekten`: tam metin yanıt önbelleğinden geldi; aranan madde onda yoksa bu bir bulgu değildir (`mevzuatGetirZarfi`).
 * `guncelNot`: metin, iki kaynaktan seçilen mevzuat.gov.tr metnidir (`metniSec`). `kanitDegil`: metin eski ya da başka belge olabilir; içinde bulunmayan maddeye «yok» denmez.
 */
type Ana = { kaynak: string; kimlik: string; belge: Belge; tamMetin?: string; liste?: { baski: string | null }; maddeMetni?: string; onbellekten?: boolean; guncelNot?: string; kanitDegil?: boolean; bekleyen?: Bekleyen[] };

/**
 * `parcalariCalistir` ile TEK arama/ağaç çağrısı; adım kaydedilir. Parça `parcaKarari` ile (zarflariBirlestir kuralı: engel, bozuk kanarya, tavan,
 * `toplam > 0` ama öğe yok) değerlendirilir: kanıtsız boş adım HATADIR, `bos` yalnız kanıtlı boştur. `engelli`: kaynak az önce engelledi (öğe
 * dönse de eksik olabilir).
 */
async function aramaAdimi(
  ctx: FederasyonBaglami,
  butce: Butce,
  gidis: Gidis,
  oge: PlanOgesi,
  sayfalama?: { sayfa: number; boyut: number },
): Promise<{ parca: KaynakSonucu; karar: ParcaKarari; onbellekten: boolean; engelli: boolean }> {
  const s = await kunyeleriIste(ctx, [oge], butce);
  const parca = s.parcalar[0]!;
  const karar = parcaKarari(parca, s.engeller, s.bozukKanaryalar, saatAl(ctx).simdi(), sayfalama);
  const alinma = s.onbellekten?.[oge.kaynak];
  if (karar.tur === "hata") gidis.adim(oge.kaynak, oge.islem, { tamam: false, sebep: karar.sebep, ...(karar.ayrinti === undefined ? {} : { ayrinti: karar.ayrinti }) });
  else gidis.adim(oge.kaynak, oge.islem, { tamam: true, ...(parca.tamam ? { toplam: parca.toplam } : {}), ...(alinma === undefined ? {} : { alinma }) });
  for (const u of karar.uyarilar) gidis.uyar(u);
  for (const n of karar.notlar) if (!n.startsWith("ayrinti.") && !gidis.notlar.includes(n)) gidis.notlar.push(n);
  return { parca, karar, onbellekten: alinma !== undefined, engelli: engelYakin(s.engeller[oge.kaynak], saatAl(ctx).simdi()) };
}

const BOZUK_KANARYA = "ayristirma_kaymasi_olasi";

/** Tek `Belge` döndüren çağrı; adım kaydedilir. Kimlik biçimi geçersizse istek atılmaz. */
async function belgeAdimi(
  ctx: FederasyonBaglami,
  butce: Butce,
  gidis: Gidis,
  kaynak: string,
  islem: string,
  govde: Record<string, unknown>,
  kimlikler: readonly string[],
): Promise<{ belge: Belge; onbellekten: boolean } | null> {
  if (kimlikler.some((k) => !GECERLI_KIMLIK.test(k))) {
    gidis.adim(kaynak, islem, { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_kimlik" });
    return null;
  }
  return belgeSonucu(gidis, kaynak, islem, await tekCagri(ctx, butce, kaynak, islem, govde));
}

/** Tek `Belge` döndüren çağrının yanıtı; adım kaydedilir. */
function belgeSonucu(gidis: Gidis, kaynak: string, islem: string, r: TekSonuc): { belge: Belge; onbellekten: boolean } | null {
  if (!r.tamam) {
    gidis.adim(kaynak, islem, r);
    return null;
  }
  if (r.islem !== "getir") {
    gidis.adim(kaynak, islem, { tamam: false, sebep: "ayristirma", ayrinti: "islem_belge_degil" });
    return null;
  }
  gidis.adim(kaynak, islem, { tamam: true, ...(r.alinma === undefined ? {} : { alinma: r.alinma }) });
  if (govdeEksikMi(r.veri)) {
    // Burada söylenir: istenen madde eksik metinde bulunamazsa yanıtta belge yoktur ama nedeni görünmelidir.
    gidis.uyar(GOVDE_RESIM_UYARISI);
    gidis.notlar.push(GOVDE_RESIM_NOTU);
  }
  return { belge: r.veri, onbellekten: r.alinma !== undefined };
}

/**
 * Ham arşiv (R2) ve arşiv kuyruğu: arka plan, hata yutulur. `arsiv`: ham yazma başarılıysa kuyruğa gidecek belgenin künyesi ve tamlığı (`hamYazVeKuyrukla`); `null`: yalnız ham (gerekçe, listeden alınan madde).
 * Tamlık KAYNAKTAN GELEN belgeye göredir (ayıklanmış metne değil): `mevzuat_metni` ve mevzuat.gov.tr `metin` tam kanundur (madde istenmiş olsa da). Yanıt önbelleğinden gelen belge ham bayt taşımaz: yeniden
 * yazılmaz, kuyruğa da girmez.
 */
async function hamArsivle(ctx: FederasyonBaglami, kaynak: string, kimlik: string, ham: Belge, arsiv: ArsivNiyeti | null): Promise<void> {
  if (hamYazilabilir(ctx, kaynak)) await arkaPlanda(ctx, () => hamYazVeKuyrukla(ctx.env, kaynak, kimlik, ham, arsiv), "ham_yazma_hatasi");
}

/**
 * Kanunun canlı tam metni (madde istenmiş olsa da kaynaktan gelen belge kanunun tamamıdır) arşive gider. İstenen madde çıkmadıysa bekletilir: arşivdeki kopya maddeyi taşıyorsa yeni metin onu ezmemelidir, yoksa ikinci
 * sayfa ve yinelenen istek aynı yanıtı alamaz.
 * `yalnizHam`: metin mevzuatın eski ya da başka bir metni olabilir (mevzuat.gov.tr okunamadı, sayfa doğrulanmadı): arşivde duran yenisinin yerine geçmesin.
 */
function tamMetniArsivle(gidis: Gidis, ana: Ana, kunye: MevzuatKunye, sonuc: YedekSonucu, yalnizHam = false): void {
  if (sonuc.tur === "yok") gidis.bekleyenler.push({ ana, kunye, tarandi: sonuc.tarandi === true, yalnizHam });
  else gidis.arsivlik.push({ kaynak: ana.kaynak, kimlik: ana.kimlik, ham: ana.belge, arsiv: yalnizHam ? null : { kunye, tamlik: belgeTamligi(ana.belge) } });
}

/** Ağaçtaki düz numaralı düğümler (önekli maddenin düğümü yoktur, ağaç onun için sorulmaz), ağaç sırasıyla (madde sırası değildir, bkz. `dugumSec`); `madde_no` biçimleri `maddeNoCoz` ile (ve baştaki "Madde" sözcüğü atılarak) normalleştirilir. */
function* numaraliDugumler(ogeler: readonly Sonuc[]): Generator<{ madde_id: string; baslik: string; no: MaddeNo }> {
  for (const o of ogeler) {
    if (o.tip !== "madde_dugumu") continue;
    const no = o.madde_no === null ? null : (maddeNoCoz(o.madde_no) ?? maddeNoCoz(o.madde_no.replace(/^\s*madde\s+/i, "")));
    if (no?.onek === "") yield { madde_id: o.madde_id, baslik: o.baslik, no };
    yield* numaraliDugumler(o.cocuklar);
  }
}

/**
 * İstenen maddenin düğümü: harfi harfine eşleşen, hiç yoksa yalnız `I`/`İ` yazımı ayrılan. Numarayı birden çok düğüm taşıyorsa (bkz. `maddeAgaci`) hangisinin istenen madde olduğu ağaçtan anlaşılmaz: düğüm
 * seçilmez, nedeni döner.
 *
 * Düğümün ağaçtaki yeri önemsizdir (ÖLÇÜLDÜ, 50 kanun): 21'inde düğümler madde sırasıyla gelmez (6563: 2, 4, 6 … 1, 3), metnin sonuna eklenmiş yabancı maddelerin ise ağaçta düğümü yoktur (2 sayılı CBK m.18, 3160
 * m.50); onları tam metin yargılar (`siraDisi`).
 */
function dugumSec(ogeler: readonly Sonuc[], hedef: MaddeNo): { dugum: { madde_id: string } } | { neden: string } {
  const dugumler = [...numaraliDugumler(ogeler)];
  const tam = dugumler.filter((d) => maddeNoTam(d.no, hedef));
  const [dugum, ...ikizler] = tam.length > 0 ? tam : dugumler.filter((d) => maddeNoAyni(d.no, hedef));
  if (dugum === undefined) return { neden: "madde ağacında bu madde bulunamadı" };
  if (ikizler.length > 0) return { neden: `madde ağacında ${maddeNoYaz(hedef)} numarasını ${ikizler.length + 1} düğüm taşıyor: hangisinin istenen madde olduğu ağaçtan anlaşılmaz, düğüm kullanılmadı` };
  return { dugum };
}

/**
 * Sondaki dipnot bloğu (`[n] …`) ayrılmış metin. Blok yalnız kesinse ayrılır: numaraları artıyor, en az biri metindeki bir imi açıklıyor, içinde madde başlığı yok; kesin değilse satırlar metinde kalır (maddenin satırını
 * atmak, fazladan bir dipnottan kötüdür). ÖLÇÜLDÜ: 15 düğümün ve 15 tam metnin bloğu böyledir; tanım taşımayan 1.140 tohum metninin hiçbirinde blok görülmez.
 */
function dipnotsuz(metin: string): string {
  const blok = dipnotBlogu(metin);
  const kesin = blok.some((s) => s.tanim) && blok.every((s, i) => i === 0 || s.no > blok[i - 1]!.no) && maddeDizini(metin.slice(blok[0]!.bas)).basliklar.length === 0;
  return kesin ? metin.slice(0, blok[0]!.bas) : metin;
}

/** Açıklaması verilemeyen imler için notta söylenen neden. «Belirlenemedi»: tanımı yok ya da hangi tanımın onun olduğu anlaşılmıyor (`DipnotSonucu.bulunamayan`). */
type DipnotYok = "alınamadı" | "kaynağın metninde belirlenemedi" | "arşiv kopyasında belirlenemedi";
/** Eksik tanım notunda yazılan en çok numara (657 m.36'nın 80 dipnotu var). */
const EKSIK_DIPNOT_AZAMI = 10;

/**
 * Maddenin dipnotları eklenmiş metni ve söylenecekler. Not varsa ipucu `auto_proceed` olamaz: metnin bir bölümünün iptal edildiğini yalnız dipnot söylüyor olabilir (HMK m.326/2). `dipnotlar` ile `maddeMetni` AYNI
 * belgeden gelmelidir: dipnot numarası düğümde ve tam metinde farklı olabilir (213 m.353: 122–125 ve 123–126).
 */
function dipnotluMadde(maddeMetni: string, dipnotlar: DipnotSonucu, yok: DipnotYok): { metin: string; notlar: string[] } {
  const iptal = dipnotlar.dipnotlar.filter((d) => d.aymIptali).map((d) => `[${d.no}]`);
  const eksik = dipnotlar.bulunamayan.map((no) => `[${no}]`);
  const notlar: string[] = [];
  if (iptal.length === 1) notlar.push(`maddenin ${iptal[0]} numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun`);
  if (iptal.length > 1) notlar.push(`maddenin ${iptal.join(", ")} numaralı dipnotları Anayasa Mahkemesi iptal kararlarını anıyor: iptal edilen bu bölümler ya da onları değiştiren hükümler olabilir, dipnotları okuyun`);
  if (eksik.length > 0) {
    const nolar = eksik.slice(0, EKSIK_DIPNOT_AZAMI).join(", ") + (eksik.length > EKSIK_DIPNOT_AZAMI ? ` ve ${eksik.length - EKSIK_DIPNOT_AZAMI} dipnot daha` : "");
    notlar.push(`dipnot açıklamaları ${yok} (${nolar}): bir bölümün iptal edildiğini yalnız dipnot söylüyor olabilir; resmi_link ile doğrulayın`);
  }
  return { metin: dipnotluMetin(maddeMetni, dipnotlar), notlar };
}

/** Belge, `ham_sha256` alanında METNİNİN özetiyle: devam imleci ona bağlanır (bkz. dosya başı). Ham depoya yazılmaz. */
const metinOzetli = async (belge: Belge): Promise<Belge> => ({ ...belge, ham_sha256: await sha256Hex(belge.metin), ham_b64: null });

/** Dönecek maddenin belgesi. Özet dönen METNİNDİR: devam imleci başka maddeye ya da dipnotları farklı gelmiş bir kopyaya uygulanmasın (bkz. dosya başı). */
async function maddeBelgesi(gidis: Gidis, ana: Ana, maddeMetni: string, dipnotlar: DipnotSonucu, yok: DipnotYok): Promise<YedekSonucu> {
  const { metin, notlar } = dipnotluMadde(maddeMetni, dipnotlar, yok);
  gidis.notlar.push(...notlar);
  if (notlar.length > 0) gidis.ihtiyat = true;
  const bekleyen = dipnotlar.dipnotlar.flatMap(bekleyenleriOku);
  return { tur: "belge", ana: { ...ana, maddeMetni, bekleyen, belge: await metinOzetli({ ...ana.belge, metin }) } };
}

/**
 * `madde_getir` metninden istenen madde: ilk madde başlığı onun değilse `null` (düğümün numarası maddeyi kanıtlamaz: HMK 183/A'nınki de 183'tür). Baştaki kenar başlığı durur, metin maddenin bittiği
 * yerde kesilir: kaynak düğümü olmayan sonraki maddeleri (harfli, mükerrer, ek, geçici, toplu kaldırılmış) ve kanunun sonundaki cetveli önceki maddenin metnine katar (ÖLÇÜLDÜ: 5651 m.8'de 8/A).
 * Düğümün kuyruğundaki dipnot tanımları da ayrılır. `ardindaMadde`: kanunda bu maddeden sonra madde var. `komsuNotu`: kesilen komşular; yoksa `null`.
 */
function dugumdenMadde(ham: string, madde: string, ardindaMadde: boolean): { metin: string; sonuc: BulunanMadde; komsuNotu: string | null } | null {
  const metin = dipnotsuz(ham);
  const s = maddeAyiklaDetay(metin, madde);
  if (s.tur !== "bulundu") return null;
  const dizin = maddeDizini(metin);
  const [ilk, ...komsular] = dizin.basliklar;
  if (s.baslik.ofset !== ilk!.ofset) return null;
  const { son, bitis } = maddeSiniri(metin, dizin, 0);
  const adlar = komsular.slice(0, 3).map(baslikAdi).join(", ") + (komsular.length > 3 ? ` ve ${komsular.length - 3} başlık daha` : "");
  // Düğüm maddenin kendi kenar (bölüm) başlığıyla başlayabilir: sonraki maddenin başlıkları yalnız `MADDE N` satırından sonra aranır.
  const kendi = pyKirp(metin.slice(ilk!.ofset, son));
  return {
    metin: pyKirp(metin.slice(0, ilk!.ofset) + (ardindaMadde || komsular.length > 0 ? sonrakiBasliklariAt(kendi) : kendi)),
    sonuc: { ...s, siraDisi: false }, // tek düğümün içindeki sıra kanunun sırası değildir
    komsuNotu: komsular.length === 0 ? null : `kaynağın bu maddeye eklediği sonraki bölüm (${adlar}; ${pyKirp(metin.slice(bitis)).length} karakter) metne alınmadı; tamamı için madde vermeden isteyin`,
  };
}

/** Tam metinden ayıklanan madde: `metin` maddenin kenar başlığıyla (`kenar`) başlar. `kalan`: metnin sonunda duran, sonraki maddenin başlığı olabilecek satır. */
type TamdakiMadde = BulunanMadde & { kenar: string | null; kalan: string | null };
/** Tam metin alındı ama ayıklayıcı sonuca varamadı (bkz. `ayiklanamadi`). */
type Ayiklanamadi = Exclude<MaddeAyiklamaSonucu, { tur: "bulundu" | "bulunamadi" }> | { tur: "basliksiz" };
/** `sonMadde`: metindeki en büyük madde numarası; yalnız önekli madde (ek, geçici) varsa `null`. `bitti`: metin mevzuatın kendi yürütme maddesiyle bitiyor (`maddeDizini(metin).kanunSonu`) ve ardından daha büyük düz numara gelmiyor (`kunye-dogrula.ts` `metinBittiMi` ile aynı kural). */
type TamdakiSonuc = TamdakiMadde | { tur: "bulunamadi"; sonMadde: number | null; bitti: boolean } | Ayiklanamadi;

/**
 * İstenen madde mevzuatın tam metninden (canlı ya da arşiv). Kaynak kenar başlığını `MADDE N` satırının üstüne yazar: maddeninki üstüne konur (madde listesinin düğümleri de onunla başlar), sonraki maddeninkiler sonundan
 * atılır. Sondaki dipnot bloğu ayıklamadan önce ayrılır.
 */
function tamMetindenAyikla(tam: string, madde: string): TamdakiSonuc {
  const metin = dipnotsuz(tam);
  const s = maddeAyiklaDetay(metin, madde);
  if (s.tur === "gecersiz" || s.tur === "sinir_asildi") return s;
  const dizin = maddeDizini(metin);
  if (s.tur === "bulunamadi") {
    if (dizin.basliklar.length === 0) return { tur: "basliksiz" };
    const duz = dizin.basliklar.filter((b) => b.onek === "");
    const enSon = (basliklar: typeof duz): number | null => enBuyuk(basliklar.flatMap((b) => b.araliklar.map((a) => a.son.sayi)));
    const { kanunSonu } = dizin;
    const bitti = kanunSonu !== null && (enSon(duz.filter((b) => b.ofset >= kanunSonu)) ?? 0) <= (enSon(duz.filter((b) => !b.siraDisi)) ?? 0);
    return { ...s, sonMadde: enSon(duz), bitti };
  }
  const i = dizin.basliklar.findIndex((b) => b.ofset === s.baslik.ofset);
  const { son, bitis } = maddeSiniri(metin, dizin, i);
  let govde = s.metin;
  let kalan: string | null = null;
  // Kanunun son (yürütme) maddesi kendi cümlesinde biter: ardından gelenler zaten ayrılmıştır.
  if (son === bitis && i + 1 < dizin.basliklar.length) {
    const sonrakinin = kenarBasligi(metin, dizin.basliklar, i + 1)?.split("\n").length ?? 0;
    for (let n = 0; n < sonrakinin; n++) govde = pyKirp(govde.slice(0, govde.lastIndexOf("\n")));
    govde = sonrakiBasliklariAt(govde);
    const sonSatir = pyKirp(govde.slice(govde.lastIndexOf("\n") + 1));
    if (govde.includes("\n") && baslikOlabilir(sonSatir)) kalan = sonSatir;
  }
  const baslik = kenarBasligi(metin, dizin.basliklar, i);
  return { ...s, metin: baslik === null ? govde : `${baslik}\n${govde}`, kenar: baslik, kalan };
}

/**
 * Maddenin dipnotları, ayıklandığı metinden (`tam`). Kaynak bir dipnotu ilk yerinde ayraçlı, sonraki maddelerde ayraçsız yazabilir (1136 m.28: `… md.)[13]`, m.29–31: `… md.)13`): satır sonundaki düz sayı, ayraçlısı bu
 * maddeden önce geçiyorsa ve açıklaması varsa imdir. Değilse düz sayıdır, eksik dipnot notu düşmez.
 */
function maddeninDipnotlari({ metin, kenar, baslik }: TamdakiMadde, tam: string): DipnotSonucu {
  let onceki: Set<string> | undefined;
  const ayracliydi = (no: string): boolean => (onceki ??= new Set(Array.from(tam.slice(0, baslik.ofset).matchAll(/\[([0-9]{1,3})\]/g), (m) => m[1]!))).has(no);
  const sonuc = dipnotlariBul(duzImleriAyracla(metin, kenar, ayracliydi), tam);
  return { ...sonuc, bulunamayan: sonuc.bulunamayan.filter((no) => metin.includes(`[${no}]`)) };
}

/**
 * Kanun dışı türlerin mevzuat.gov.tr yedeği için Bedesten künyesinden koordinat (`mevzuat_gov:<tür kimliği>.<tertip>.<no>`); kurulamıyorsa nedenleri. `no` normalleşmiş numaradır.
 * Engeller: künyede tanınan tür kodu yok, tertip yok/geçersiz, numara `metin` sözleşmesinin sınırını (`GOV_METIN_NO_AZAMI_HANE`) aşıyor.
 */
export function govYedekKoordinati(kunyeTur: string, tertip: string | null, no: string): { kimlik: string } | { engeller: string[] } {
  const turId = bedestenTurId(kunyeTur);
  const tertipGecerli = tertip !== null && /^[0-9]{1,2}$/.test(tertip);
  const noGecerli = GOV_METIN_NO_KALIBI.test(no);
  if (turId !== undefined && tertipGecerli && noGecerli) return { kimlik: `mevzuat_gov:${turId}.${tertip}.${no}` };
  return {
    engeller: [
      ...(turId === undefined ? ["künyede tanınan bir tür kodu yok"] : []),
      ...(tertipGecerli ? [] : ["künyede geçerli tertip yok"]),
      ...(noGecerli ? [] : [`numara ${GOV_METIN_NO_AZAMI_HANE} haneyi aşıyor (bu sınır mevzuat.gov.tr'nin değil, bu projenin metin istek sözleşmesinindir: isci.schema.json metin.no)`]),
    ],
  };
}

/** mevzuat.gov.tr kaydından (`mevzuat_gov:<tur>.<tertip>.<no>`) `metin` gövdesi. */
function govKimligiCoz(kimlik: string): { tur: number; tertip: string; no: string } | null {
  const m = GOV_KIMLIK_KALIBI.exec(kimlik);
  return m === null ? null : { tur: Number(m[1]), tertip: m[2]!, no: m[3]! };
}

/** Metin arayışının sonucu. `madde_yok` YALNIZ kanıtlıdır (bkz. `tamMetindenMadde`); `yok` kanıtsız: `tarandi` tam metnin alınıp tarandığını ama maddenin bulunamadığını belirtir. */
type YedekSonucu = { tur: "belge"; ana: Ana } | { tur: "madde_yok" } | { tur: "yok"; tarandi?: boolean };

/**
 * Madde listesinin (ağaç) söylediği. `sonuc`: maddenin listedeki metni; düğümü yoksa ya da kullanılamıyorsa `null`. `sonMadde`: listedeki en büyük madde numarası; liste yokluğa kanıt olamıyorsa (alınamadı, numaralı düğümü
 * yok, tavanda kesildi, biçimi kaymış) `null`. `bos`: tek neden numaralı düğümün olmaması (657 sayılı Harita kanunu); son maddeyi tam metin gösterebilir.
 */
type AgacBulgusu = { sonuc: YedekSonucu | null; sonMadde: number | null; bos?: boolean };

const bugunAl = (ctx: FederasyonBaglami): string => istanbulZamani(saatAl(ctx).simdi()).slice(0, 10);

/** En büyük sayı; hiç yoksa `null`. */
function enBuyuk(sayilar: readonly string[]): number | null {
  return sayilar.reduce<number | null>((b, s) => Math.max(b ?? 0, Number(s)), null);
}

/**
 * İstenen madde mevzuatın TAM metninden (`tam`: Bedesten `mevzuat_metni` ya da mevzuat.gov.tr `metin`). Madde orada bulundu ve kanunun sırasına oturuyorsa cevap odur, listeye bakılmaz; değilse `agac` sorulur ve listede
 * maddenin kendi metni varsa o döner. `bozuk`: metnin kaynağının kanaryası bozuk.
 *
 * Önekli maddenin (ek, geçici, muvakkat, mükerrer) listede düğümü yoktur: liste sorulmaz, yokluğu da söylenmez (`onekliYokNotu`). Tek ayrık, aşağıdaki kuralın geçtiği `mükerrer N`dir (`yokluguKanitlanabilir`).
 *
 * "Yok" demenin koşulu (`madde_yok`) — HEPSİ gerekir: (0) metnin gövdesi resimde kalmadı (`govdeEksikMi`); (1) liste kanıt olabiliyor (`sonMadde`) ya da yalnız boş (`bos`) ve metin mevzuatın kendi yürütme maddesiyle bitiyor (sonu görüldü); (2) tam metin alındı, kaynağı bozuk değil, içinde düz madde başlığı tanındı ve bütün başlıklar
 * tarandı; (3) istenen numara harfsiz ve iki yerdeki en büyük numaradan büyük. Kanunun içinde kalan numara ile harfli madde iki yerde de bulunamasa bile yok sayılmaz: her maddenin düğümü yoktur,
 * ayıklayıcı da başlığı biçiminden tanır (ÖLÇÜLDÜ: tireyle bitmeyen `Madde 24-28 (20/2/2001 tarihli …)` başlığı yüzünden 4447'nin 39, 5838'in 9, 5015'in 4 maddesi iki yerde de bulunamıyordu). Aynı nedenle
 * kanıtlı yoklukta da `eslesme_belirsiz` eklenir.
 */
async function tamMetindenMadde(gidis: Gidis, tam: Ana, hedef: MaddeHedefi, bozuk: boolean, bugun: string, agac: () => Promise<AgacBulgusu>): Promise<YedekSonucu> {
  if (hedef.tur === "mulga") return mulgaMetindenMadde(gidis, tam, hedef);
  const s = tamMetindenAyikla(tam.belge.metin, hedef.madde);
  const istenen = maddeNoCoz(hedef.madde)!;
  if (s.tur === "bulundu" && istenen.onek !== "") return tamMetindekiMadde(gidis, tam, hedef, s);
  if (s.tur === "bulundu" && !s.siraDisi) return tamMetindekiMadde(gidis, tam, hedef, s);
  if (tam.onbellekten === true) return { tur: "yok" }; // liste sorulmadan zincir canlıdan yürür
  const kaynakAdi = metinKaynagi(tam);
  const okundu = s.tur === "bulundu" || s.tur === "bulunamadi";
  if (!okundu) ayiklanamadi(gidis, tam, s);
  else if (s.tur === "bulunamadi") gidis.notlar.push(`madde ${kaynakAdi} metninde bulunamadı`);
  if (istenen.onek !== "" && !(s.tur === "bulunamadi" && yokluguKanitlanabilir(istenen, s.sonMadde))) {
    if (okundu) gidis.notlar.push(onekliYokNotu(tam.belge.metin, istenen, bugun, hedef.tur === "kanun" ? "kanunun" : "mevzuatın"));
    return { tur: "yok", tarandi: okundu };
  }
  const { sonuc, sonMadde: agactaki, bos } = await agac();
  if (sonuc !== null) {
    if (s.tur === "bulundu") gidis.notlar.push(`tam metindeki madde ${hedef.madde} verilmedi: ${SIRA_DISI_NOTU}`);
    return sonuc;
  }
  if (!okundu) return { tur: "yok" };
  if (s.tur === "bulundu") return tamMetindekiMadde(gidis, tam, hedef, s);

  if (bozuk) gidis.notlar.push(`${kaynakAdi} kanaryası bozuk: ayıklama sonucu kanıt sayılmadı`);
  const yalnizMetinden = bos === true && s.bitti;
  if (agactaki === null && !yalnizMetinden) gidis.notlar.push("Bedesten madde ağacı bu yokluğu doğrulamadı (alınamadı, boş, kesik, bozuk ya da yakın engel var): kanıt sayılmadı");
  const mevzuatin = hedef.tur === "kanun" ? "kanunun" : "mevzuatın";
  const sonMadde = s.sonMadde === null || (agactaki === null && !yalnizMetinden) ? null : Math.max(agactaki ?? 0, s.sonMadde);
  if (istenen.harf !== "") gidis.notlar.push("harfli maddenin olmadığı söylenemez: madde ağacı harfli maddelerin çoğunu göstermez, metinde başlığı tanınmamış olabilir");
  else if (sonMadde !== null && Number(istenen.sayi) <= sonMadde) gidis.notlar.push(`${mevzuatin} son maddesi ${sonMadde}: aradaki bir maddenin olmadığı söylenemez, başlığı tanınmamış olabilir`);
  else if (tam.kanitDegil === true) gidis.notlar.push(`okunan metin güncel olmayabilir: madde ${hedef.madde} sonradan eklenmiş olabilir, olmadığı söylenemez`);
  else if (sonMadde !== null && !bozuk && !govdeEksikMi(tam.belge)) {
    const taranan = yalnizMetinden ? `${kaynakAdi} metni tarandı; madde ağacı boş, metin ${mevzuatin} yürütme maddesiyle bitiyor` : `Bedesten madde ağacı ve ${kaynakAdi} metni tarandı`;
    gidis.notlar.push(`madde ${hedef.madde} hiçbir kaynakta bulunamadı (${taranan}): ${mevzuatin} son maddesi ${sonMadde}`);
    return { tur: "madde_yok" };
  }
  return { tur: "yok", tarandi: true };
}

/** Tam metinden ayıklanan maddenin notları ve belgesi. */
async function tamMetindekiMadde(gidis: Gidis, tam: Ana, hedef: MaddeHedefi, s: TamdakiMadde): Promise<YedekSonucu> {
  gidis.notlar.push(`madde, ${hedef.tur === "kanun" ? "kanunun" : "mevzuatın"} tam metninden ayıklandı`, ...ayiklamaNotlari(hedef, s, metindeAyni(tam.belge.metin, s)));
  if (s.siraDisi || s.belirsiz) gidis.uyar("eslesme_belirsiz");
  gidis.madde = yanittakiAd(hedef.madde, s.oburYazim);
  gidis.kanundaki = kanundakiNo(maddeNoCoz(hedef.madde)!, s);
  return maddeBelgesi(gidis, tam, s.metin, maddeninDipnotlari(s, tam.belge.metin), "kaynağın metninde belirlenemedi");
}

const metinKaynagi = ({ kaynak }: Ana): string => (kaynak === "bedesten" ? "Bedesten" : "mevzuat.gov.tr");

/**
 * Tam metin alındı ama ayıklayıcı sonuca varamadı: maddenin YOKLUĞU (ya da varlığı) söylenemez. "Bulunamadı" değil kaynak hatası: `ayristirma`; sonuç `kaynak_erisilemedi` olur, hiçbir yolda `sonuc_yok` olmaz.
 * `sinir_asildi`: ayıklayıcı sınırına gelindi, tarama bitmedi (bkz. madde-ayikla.ts); `basliksiz`: hiç madde başlığı tanınmadı; `gecersiz`: `madde` girdi doğrulamasından geçmişti, buraya gelinmez.
 */
function ayiklanamadi(gidis: Gidis, tam: Ana, neden: Ayiklanamadi): YedekSonucu {
  const hata = (ayrinti: string, not?: string): void => {
    gidis.sonAdimiHataYap(tam.kaynak, "madde_ayikla", "ayristirma", ayrinti);
    if (not !== undefined) gidis.notlar.push(`${metinKaynagi(tam)} ${not}`);
  };
  if (neden.tur === "gecersiz") hata("madde_no_gecersiz");
  else if (neden.tur === "basliksiz") hata("baslik_taninmadi", "metninde hiç madde başlığı tanınmadı: maddenin olup olmadığı söylenemez");
  else if (neden.sinir === "metin") hata("madde_metin_siniri", "metni madde ayıklayıcının boyut sınırını aştı: madde ayıklanamadı ve maddenin olup olmadığı söylenemez");
  else hata("madde_baslik_siniri", "metninde madde başlığı sayısı ayıklayıcının sınırını aştı: madde bu sınırdan önce bulunamadı, olup olmadığı söylenemez");
  return { tur: "yok" };
}

/** Bölüm başlıkları, kaldıran düzenlemenin adına kadar: `«51– 26/6/1988 tarih ve 333 sayılı KHK»`. Metnin önünde bütünü durur. */
const bolumAdlari = (bolumler: readonly string[]): string => bolumler.map((b) => `«${b.split(" ile ", 1)[0]}»`).join("; ");

/**
 * Mülga belgeden maddenin BÜTÜN eski metinleri (`mulga-metin.ts`): tek metin sade döner; birden çoksa en yenisi önce, her birinin önünde belgedeki bölümünün başlığı. Metne kaynakta olmayan söz eklenmez. Bulunamayan madde
 * için `madde_yok` dönmez: belge yalnız değişen hükümleri taşıyor olabilir (657), başlığın numarası da kaynakta bozuk olabilir (818 m.71).
 */
async function mulgaMetindenMadde(gidis: Gidis, tam: Ana, hedef: MaddeHedefi): Promise<YedekSonucu> {
  const metin = dipnotsuz(tam.belge.metin);
  const sonuc = mulgaMaddesi(metin, hedef.madde, hedef.no);
  if (sonuc.tur === "sinir_asildi" || sonuc.tur === "gecersiz") return ayiklanamadi(gidis, tam, sonuc);
  if (sonuc.tur === "bulunamadi" && !sonuc.baslikVar) return ayiklanamadi(gidis, tam, { tur: "basliksiz" });
  const istenen = maddeNoCoz(hedef.madde)!;
  const yazim = maddeNoYaz(istenen);
  const bozukBaslik = (sonrasi: string): string[] => (sonuc.yerindeki === null ? [] : [`maddenin yerinde numarası kaynakta bozuk bir başlık duruyor («${sonuc.yerindeki}»): ${sonrasi}; madde vermeden bütün metni isteyin`]);
  const eksik = sonuc.eksik.length === 0 ? [] : [`kaynak bu maddeyi şu bölümde sayıyor ama başlığı orada bulunamadı, bir eski metni eksik olabilir: ${bolumAdlari(sonuc.eksik)}`];
  if (sonuc.tur === "bulunamadi") {
    gidis.notlar.push(
      `madde ${metinKaynagi(tam)} metninde bulunamadı: mülga belge yalnız değiştirilen ya da kaldırılan hükümleri taşıyor olabilir, maddenin olmadığı söylenemez`,
      ...bozukBaslik("aranan madde o olabilir, numarası tahmin edilmedi"),
      ...eksik,
    );
    return { tur: "yok", tarandi: true };
  }
  const { metinler } = sonuc;
  const sondaki = metinler.flatMap((m) => m.sondaki.slice(-1));
  const ayrilan = metinler.reduce((t, m) => t + m.ayrilan, 0);
  const kismi = metinler.filter((m) => m.kismi).length;
  const baskasinin = metinler.filter((m) => m.baskasinin).map((m) => m.bolum);
  const celiskili = metinler.filter((m) => m.celiskili).map((m) => m.bolum);
  const parcaNotu = "maddenin bütünü değil, başlığında yazan parçasıdır (fıkra, bent)";
  gidis.madde = yanittakiAd(hedef.madde, sonuc.oburYazim);
  gidis.kanundaki = sonuc.yazim;
  const adres = maddeAdresNotu({ ...hedef, madde: gidis.madde }, (no) => {
    const a = mulgaMaddesi(metin, maddeNoYaz(no));
    return a.tur === "bulundu" && maddeNoTam(a.yazim, sonuc.yazim);
  });
  gidis.notlar.push(
    metinler.length === 1
      ? `mülga belgede madde ${yazim} için tek metin var: «${metinler[0]!.bolum}»${kismi > 0 ? `; metin ${parcaNotu}` : ""}`
      : `mülga belgede madde ${yazim} için ${metinler.length} ayrı metin var: en yenisi önce, her birinin önünde belgedeki bölümün başlığı (hangi düzenlemeyle, ne zaman kaldırıldığı) durur${kismi > 0 ? `; ${kismi} tanesi ${parcaNotu}` : ""}`,
    ...bozukBaslik("son hâli onun altında olabilir"),
    ...eksik,
    ...(baskasinin.length === 0 ? [] : [`${baskasinin.length} metin bu mevzuatın değil, ona işlenemeyen başka bir düzenlemenin aynı numaralı maddesi olabilir: ${bolumAdlari(baskasinin)}`]),
    ...(celiskili.length === 0
      ? []
      : [`kaynağın tarihleri çelişiyor${metinler.length > 1 ? ", metinlerin sırası yanlış olabilir" : ""}: metnin parantezindeki tarih, onu kaldıran düzenlemeninkinden yeni (${bolumAdlari(celiskili)})`]),
    ...(sonuc.verilmeyen.length === 0
      ? []
      : [`${sonuc.verilmeyen.length} başlık daha madde ${yazim} diyor ama bu madde olduğu kesin değil (numarası kaynakta bozuk ya da başka bir kanunun maddesi), metni verilmedi: ${alintila(sonuc.verilmeyen)}`]),
    ...(sonuc.supheli ? ["bulunan metin belgenin madde sırasına oturmuyor ya da başka bir kanunun maddeleri arasında: istenen madde olmayabilir"] : []),
    ...yazimNotlari(hedef.tur, istenen, sonuc.yazim, sonuc.oburYazim),
    ...benzersiz(metinler.flatMap((m) => (m.ortak === null ? [] : [ortakNotu(m.ortak)]))),
    ...(ayrilan > 0 ? [ekNotu(ayrilan)] : []),
    ...(sondaki.length === 0 ? [] : [kalanBaslikNotu(sondaki)]),
    ...(adres === null ? [] : [adres]),
  );
  if (sonuc.supheli || sonuc.yerindeki !== null || eksik.length > 0 || baskasinin.length > 0) gidis.uyar("eslesme_belirsiz");
  const maddeMetni = metinler.length === 1 ? metinler[0]!.metin : metinler.map((m) => `${m.bolum}\n${m.metin}`).join("\n\n");
  return maddeBelgesi(gidis, tam, maddeMetni, dipnotlariBul(maddeMetni, tam.belge.metin), "kaynağın metninde belirlenemedi");
}

/**
 * mevzuat.gov.tr yedeği (adım 4): kanun adıyla ara → kayıt → metin → (madde varsa) ayıkla (`tamMetindenMadde`). YALNIZ Bedesten'in tam metni alınamadığında ve madde listesi de maddeyi vermediğinde çağrılır: metnin buradan
 * geldiğini `bedesten_metin_servisi_yok` uyarısı söyler. `sonMadde`: bkz. `AgacBulgusu`. Kanun dışı türlerde (Task 6) "ara" ve "kayıt" yoktur: koordinatlar Bedesten künyesinden gelir (dosya başı); "metin" ve sonrası aynıdır.
 *
 * Bedesten metninin alınamamış olması yokluk kanıtını düşürmez (ağaç ve bu metin yeter). Başlık araması kaydı bulamazsa (başlık, numarayla aranamaz; sayfa da kesik olabilir) sonuç
 * `indeks_yok`tur: o kaynağın "yok" demesi kanıt DEĞİLDİR.
 */
async function govdenMetin(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, kunye: MevzuatKunye, hedef: MetinHedefi, sonMadde: number | null): Promise<YedekSonucu> {
  const { tur, no, madde } = hedef;
  let govKimlik: string;
  let govBozuk = false;
  if (tur === "kanun") {
    const ifade = kunye.ad.trim().slice(0, METIN_AZAMI).trim();
    if (ifade.length < 2) {
      gidis.notlar.push("mevzuat.gov.tr yedeği denenmedi: kanun adı yok");
      return { tur: "yok" };
    }
    const ara = await aramaAdimi(ctx, butce, gidis, { kaynak: "mevzuat_gov", islem: "ara", parametreler: { ifade, tur: KANUN_KODU, yer: "Baslik", sayfa: 0, boyut: VARSAYILAN_BOYUT } }, { sayfa: 1, boyut: VARSAYILAN_BOYUT });
    const sayfa = ara.parca;
    if (!sayfa.tamam || ara.karar.tur === "hata") return { tur: "yok" };
    govBozuk = ara.karar.uyarilar.includes(BOZUK_KANARYA);
    const kayit = sayfa.ogeler.filter(mevzuatKunyesiMi).find((o) => o.kaynak === "mevzuat_gov" && numaraNormal(o.mevzuat_no) === no && kanunMu(o));
    if (kayit === undefined) {
      const kesik = sayfa.toplam > sayfa.ogeler.length;
      gidis.sonAdimiHataYap("mevzuat_gov", "ara", "indeks_yok", kesik ? "sayfa_kesik" : "kayit_bulunamadi");
      gidis.uyar("eslesme_belirsiz");
      gidis.notlar.push(
        kesik
          ? `mevzuat.gov.tr başlık araması ${sayfa.toplam} kayıt bildirdi, yalnız ilk sayfadaki ${sayfa.ogeler.length} kayıt tarandı ve ${no} numaralı kanun bu sayfada yok: kanunun mevzuat.gov.tr'de olmadığı söylenemez`
          : `mevzuat.gov.tr başlık aramasında ${no} numaralı kanun bulunamadı: başlık araması numarayla yapılamadığından bu yokluğun kanıtı değildir`,
      );
      return { tur: "yok" };
    }
    await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, [kayit]), "onbellek_hatasi");
    govKimlik = kayit.kimlik;
  } else {
    // Kanun dışı türler: başlık araması yok; Bedesten künyesinin koordinatları (tür kodunun sayısal karşılığı, tertip, numara) doğrudan `metin`e gider. Ölçülmedi (dosya başı).
    const koordinat = govYedekKoordinati(kunye.tur, kunye.tertip, no);
    if ("engeller" in koordinat) {
      gidis.notlar.push(`mevzuat.gov.tr yedeği denenmedi (${HEDEF_TUR_ADLARI[tur]}): ${koordinat.engeller.join("; ")}`);
      return { tur: "yok" };
    }
    govKimlik = koordinat.kimlik;
    gidis.notlar.push(koordinatNotu(govKimlik, tur));
  }
  const k = govKimligiCoz(govKimlik);
  if (k === null) {
    gidis.adim("mevzuat_gov", "metin", { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_kimlik" });
    return { tur: "yok" };
  }
  const gelen = await belgeAdimi(ctx, butce, gidis, "mevzuat_gov", "metin", { tur: k.tur, no: k.no, tertip: k.tertip }, []);
  if (gelen === null) return { tur: "yok" };
  return yedekMetinden(ctx, gidis, govAnasi(govKimlik, gelen), kunye, hedef, govBozuk, async () => ({ sonuc: null, sonMadde })); // liste önceden soruldu
}

const koordinatNotu = (kimlik: string, tur: MevzuatHedefTuru): string => `mevzuat.gov.tr yedeği künye koordinatlarıyla denendi (${kimlik}); başlık araması ${HEDEF_TUR_ADLARI[tur]} türünde yapılmaz`;

const govAnasi = (kimlik: string, { belge, onbellekten }: { belge: Belge; onbellekten: boolean }): Ana => ({ kaynak: "mevzuat_gov", kimlik, belge, tamMetin: belge.metin, onbellekten });

/** Sayfanın başı mevzuatın kaldırıldığını söylüyorsa söz nota olduğu gibi yazılır. Yalnız adı doğrulanmış sayfada çağrılır. */
function kaldirilmayiSoyle(gidis: Gidis, { belge }: Ana): void {
  const soz = kaldirilmaSozu(belge.metin);
  if (soz !== null) gidis.notlar.push(`mevzuat.gov.tr'deki sayfanın başında yazıyor: «${soz}»`);
}

/**
 * Bedesten'in metni alınamadı: istenen, mevzuat.gov.tr'nin metninden verilir. Yönetmelik ve tebliğde sayfanın o mevzuat olduğu denetlenir (`ayniMevzuatMi`): koordinat künyedendir, sayfa numara taşımaz.
 * Madde o metinde çıkmayıp `agac`tan geldiyse dönen metin Bedesten'in listesindendir: `bedesten_metin_servisi_yok` ve kaynak notu yazılmaz.
 */
async function yedekMetinden(ctx: FederasyonBaglami, gidis: Gidis, gov: Ana, kunye: MevzuatKunye, hedef: MetinHedefi, bozuk: boolean, agac: () => Promise<AgacBulgusu>): Promise<YedekSonucu> {
  const { madde } = hedef;
  const ikinciMetin = guncelTutulmuyorMu(kunye);
  const kuskulu = ikinciMetin && !ayniMevzuatMi(kunye.ad, gov.belge.metin);
  const ana: Ana = kuskulu ? { ...gov, kanitDegil: true } : gov;
  // Kaynağı söyleyenler sonuç belli olunca, ama önceden bildirilenlerin hemen arkasına yazılır.
  const [uyariYeri, notYeri] = [gidis.uyarilar.length, gidis.notlar.length];
  if (kuskulu) {
    gidis.uyar("eslesme_belirsiz");
    gidis.notlar.push(`${KULLANILMAMA_NEDENI.dogrulanamadi}: başlığı ${kayitAdi(kunye)} değil, resmi_link ile doğrulayın`);
  } else if (ikinciMetin) kaldirilmayiSoyle(gidis, gov);
  let listeden = false;
  const listeyeSor = async (): Promise<AgacBulgusu> => {
    const bulgu = await agac();
    listeden = bulgu.sonuc !== null;
    return bulgu;
  };
  const sonuc: YedekSonucu = madde === undefined ? { tur: "belge", ana } : await tamMetindenMadde(gidis, ana, { ...hedef, madde }, bozuk, bugunAl(ctx), listeyeSor);
  if (listeden) {
    gidis.uyar("eslesme_belirsiz");
    gidis.notlar.push(`madde ${madde} mevzuat.gov.tr'deki güncel metinde bulunamadı, Bedesten'in madde listesinden alındı: kaldırılmış ya da numarası değişmiş olabilir`);
  } else {
    if (!gidis.uyarilar.includes("bedesten_metin_servisi_yok")) gidis.uyarilar.splice(uyariYeri, 0, "bedesten_metin_servisi_yok");
    gidis.notlar.splice(notYeri, 0, `${GOV_METNI_SOZU} (${gov.kimlik}); Bedesten metin servisi bu istek için kullanılamadı`);
  }
  tamMetniArsivle(gidis, ana, kunye, sonuc, kuskulu);
  return sonuc;
}

/** Bedesten'in metniyle birlikte istenen mevzuat.gov.tr metni ya da neden alınamadığı. `soruldu`: istek gitti (ya da gitmesi gerekiyordu), yanıtı alınamadı; künyede koordinat yoksa hiç sorulamaz. */
type GovMetni = { ana: Ana } | { neden: string; soruldu: boolean };

/**
 * Kaynağın güncel tutmadığı türlerde (`guncel-metin.ts`) mevzuat.gov.tr metninin isteği; öbür türlerde `null`, istek gitmez. Bedesten'in metni beklenmeden gönderilir, en çok `YEDEK_AZAMI_MS` beklenir. Dönen işlev
 * yanıtı bekler ve adımı kaydeder; hiç fırlatmaz (`tekCagri`).
 *
 * Beklemenin süresi ile isteğin ömrü ayrıdır. Kova ortaktır ve üç saniyede bir istek alır: koşut okumada dördüncü yönetmelikten sonrası 10 saniyeyi sırada geçirir. O yanıt atılsaydı siteye yine istek gider, aynı
 * yönetmelik her okumada eski dönerdi. İstek arka planda sürer (`GOV_ISTEK_AZAMI_MS`) ve yanıtı önbelleğe yazılır; arka plan yoksa (`ctx.arkaPlan`) beklemeyle birlikte biter.
 * Bir kez süresinde yanıt vermediyse aynı çağrıda (numarayı taşıyan öbür kayıtlar, canlı geçiş) yeniden sorulmaz.
 */
function govMetniIste(ctx: FederasyonBaglami, butce: Butce, kunye: MevzuatKunye): ((gidis: Gidis) => Promise<GovMetni>) | null {
  if (!guncelTutulmuyorMu(kunye)) return null;
  const govde = govMetinGovdesi(kunye);
  if (govde === null) {
    const k = govYedekKoordinati(kunye.tur, kunye.tertip, numaraNormal(kunye.mevzuat_no));
    return async () => ({ neden: `sorulamadı, ${"engeller" in k ? k.engeller.join("; ") : "künyenin numarası okunamadı"}`, soruldu: false });
  }
  const kimlik = `mevzuat_gov:${govde.tur}.${govde.tertip}.${govde.no}`;
  const yanitsizlar = ctx.yanitOnbellegi?.istek.yanitsizlar;
  if (yanitsizlar?.has("mevzuat_gov") === true) return async () => ({ neden: "bu çağrıda daha önce yanıt vermedi, yeniden sorulmadı", soruldu: true });
  const simdi = saatAl(ctx).simdi();
  const kisa = yeniButce({ ...ctx, sonAn: Math.min(butce.bitis, simdi + YEDEK_AZAMI_MS) });
  const uzun = ctx.arkaPlan === undefined ? kisa : yeniButce({ ...ctx, sonAn: simdi + GOV_ISTEK_AZAMI_MS });
  const istek = tekCagri(ctx, uzun, "mevzuat_gov", "metin", govde, GOV_SIRA_AZAMI_MS).finally(() => uzun.birak());
  if (ctx.arkaPlan !== undefined) void arkaPlanda(ctx, () => istek, "onbellek_hatasi");
  const yanit = Promise.race([istek, kisa.doldu.then(() => null)]).finally(() => kisa.birak());
  return async (gidis) => {
    const r = (await yanit) ?? SURESI_DOLDU;
    const gelen = belgeSonucu(gidis, "mevzuat_gov", "metin", r);
    if (gelen !== null) return { ana: govAnasi(kimlik, gelen) };
    if (r.tamam) return { neden: "okunamadı (ayristirma)", soruldu: true };
    if (kisa.bitti && !butce.bitti) {
      yanitsizlar?.add("mevzuat_gov");
      return { neden: `${YEDEK_AZAMI_MS / 1000} saniyede yanıt vermedi, biraz sonra yeniden okunabilir`, soruldu: true };
    }
    return { neden: GOV_RET_NEDENI[bekciReddi(r) ?? ""] ?? `okunamadı (${r.sebep})`, soruldu: true };
  };
}
const SURESI_DOLDU: TekSonuc = { tamam: false, sebep: "zaman_asimi", ayrinti: "arac_butcesi" };
/** İstek siteye hiç gitmediyse nedeni (`bekciReddi`). */
const GOV_RET_NEDENI: Readonly<Record<string, string>> = {
  istek_payi: "bu toplu çağrıda istenemedi, ayrı bir çağrıda okunabilir",
  kuyruk_dolu: "istek sırası dolu, biraz sonra yeniden okunabilir",
};

const KULLANILMAMA_NEDENI: Readonly<Record<Exclude<MetinSecimi["neden"], "yeni" | "ayni">, string>> = {
  dogrulanamadi: "sayfa bu mevzuatın olduğunu göstermedi",
  kisa: "sayfa eksik göründü",
  eski: "eldeki metin daha yeni",
  gunsuz: "sayfada değişiklik günü yok, eldeki metinde var: hangisinin yeni olduğu bilinmiyor",
};

/** İstenen madde bu tam metinden, kanunun sırasına oturarak alınabiliyor mu? */
function maddeyiTasiyor({ belge }: Ana, madde: string): boolean {
  const s = tamMetindenAyikla(belge.metin, madde);
  return s.tur === "bulundu" && (!s.siraDisi || maddeNoCoz(madde)!.onek !== "");
}

/**
 * Yönetmelik ve tebliğde iki metinden hangisi okunacak (`metinSec`; kuşkuda Bedesten'inki). Kararın nedeni nottadır. İki ayrık durumda da Bedesten'inki okunur:
 *   - İstenen madde yalnız ondadır: yeni metinde kaldırılmış ya da numarası değişmiş olabilir (`eslesme_belirsiz`).
 *   - `imlecSha` (devam imlecinin özeti) onundur: ilk sayfa mevzuat.gov.tr okunamadığı için ondan verilmişti, kalanı başka metinden gelemez.
 */
async function metniSec(ctx: FederasyonBaglami, gidis: Gidis, kunye: MevzuatKunye, hedef: MetinHedefi, bedesten: Ana, gov: GovMetni, imlecSha: string | null): Promise<{ ana: Ana; yalnizHam: boolean }> {
  const { madde } = hedef;
  const bugun = bugunAl(ctx);
  const kalir = (neden: string, o: { kanitDegil: boolean; yalnizHam: boolean }): { ana: Ana; yalnizHam: boolean } => {
    gidis.notlar.push(`mevzuat.gov.tr'deki metin kullanılmadı: ${neden}`);
    return { ana: { ...bedesten, kanitDegil: o.kanitDegil }, yalnizHam: o.yalnizHam };
  };
  if (!("ana" in gov)) return kalir(gov.neden, { kanitDegil: true, yalnizHam: gov.soruldu });
  const secim = metinSec(kunye.ad, bedesten.belge.metin, gov.ana.belge.metin, bugun);
  if (secim.neden !== "dogrulanamadi") kaldirilmayiSoyle(gidis, gov.ana);
  const sayilmayan = secim.neden === "dogrulanamadi" ? "" : sayilmayanSozu(gov.ana.belge.metin, bugun);
  if (secim.neden !== "yeni" && secim.neden !== "ayni") return kalir(KULLANILMAMA_NEDENI[secim.neden] + sayilmayan, { kanitDegil: secim.neden !== "eski", yalnizHam: false });
  const guncel: Ana = { ...gov.ana, guncelNot: guncelMetinNotu(gov.ana.kimlik, secim, sayilmayan) };
  if (madde !== undefined && !maddeyiTasiyor(guncel, madde) && maddeyiTasiyor(bedesten, madde)) {
    gidis.uyar("eslesme_belirsiz");
    gidis.notlar.push(`madde ${madde} mevzuat.gov.tr'deki metinde bulunamadı, Bedesten'deki kopyadan alındı: kaldırılmış ya da numarası değişmiş olabilir`);
    return { ana: bedesten, yalnizHam: true };
  }
  if (imlecSha !== null) {
    const ozeti = async (ana: Ana): Promise<string | null> => {
      if (madde === undefined) return sha256Hex(ana.belge.metin);
      const s = await tamMetindenMadde(new Gidis(), ana, { ...hedef, madde }, false, bugun, async () => ({ sonuc: null, sonMadde: null }));
      return s.tur === "belge" ? s.ana.belge.ham_sha256 : null;
    };
    if ((await ozeti(guncel)) !== imlecSha && (await ozeti(bedesten)) === imlecSha) return kalir("devam_imleci Bedesten'deki kopyanındır", { kanitDegil: true, yalnizHam: true });
  }
  return { ana: guncel, yalnizHam: false };
}

/** `govdenMetin`, iki isteği birlikte en çok `YEDEK_AZAMI_MS` beklenerek: sırada bekleyen arşiv kopyası asılı kalan kaynak yüzünden gecikmesin. */
async function govYedegi(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, kunye: MevzuatKunye, hedef: MetinHedefi, sonMadde: number | null): Promise<YedekSonucu> {
  const kisa = yeniButce({ ...ctx, sonAn: Math.min(butce.bitis, saatAl(ctx).simdi() + YEDEK_AZAMI_MS) });
  try {
    const sonuc = await govdenMetin(ctx, kisa, gidis, kunye, hedef, sonMadde);
    if (sonuc.tur === "yok" && kisa.bitti && !butce.bitti) gidis.notlar.push(`mevzuat.gov.tr yedeği ${YEDEK_AZAMI_MS / 1000} saniyede yanıt vermedi`);
    return sonuc;
  } finally {
    kisa.birak();
  }
}

/**
 * Maddenin Bedesten'in madde listesindeki (ağaç) metni. Yalnız tam metin maddeyi veremediyse sorulur: liste tam metinden eski olabilir ve bunu göstermez (ÖLÇÜLDÜ: 1512'nin 2025'te kaldırılan m.157'si listede 2008 metniyle
 * duruyor). Düğüm dipnot tanımlarının bir bölümünü sessizce atlar (HMK m.326'nın iki AYM iptalinden biri); eksikler notta söylenir. Düğümün yalnız hamı saklanır: arşiv
 * kaydı olsaydı eski olabilen metin oradan bugünün tarihiyle dönerdi (arşivin kısmi kaydından dönen madde `metin_eski_olabilir` taşır).
 */
async function agactanMadde(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, kunye: MevzuatKunye, mevzuatId: string, hedef: MaddeHedefi): Promise<AgacBulgusu> {
  const { parca, karar, engelli } = await aramaAdimi(ctx, butce, gidis, { kaynak: "bedesten", islem: "madde_agaci", parametreler: { mevzuat_id: mevzuatId } });
  if (karar.tur === "bos") gidis.notlar.push("Bedesten madde ağacı boş döndü: bu, maddenin olmadığının kanıtı değildir");
  // Ağaç yokluğa ancak tam ve sağlıklıysa kanıt olur: yakın engel, eksik düğüm, tavan ya da bozuk kanarya varsa değil (`kunye_dogrula` ile aynı koşullar).
  const eksik = !parca.tamam || parca.toplam > parca.ogeler.length || parca.uyarilar.includes("sonuc_tavani_kesildi");
  const saglikli = !eksik && !engelli && karar.tur !== "hata" && !karar.uyarilar.includes(BOZUK_KANARYA);
  if (!parca.tamam || karar.tur !== "dolu") return { sonuc: null, sonMadde: null, bos: saglikli };
  const istenen = maddeNoCoz(hedef.madde)!;
  const enSon = enBuyuk([...numaraliDugumler(parca.ogeler)].map((d) => d.no.sayi));
  const yok: AgacBulgusu = { sonuc: null, sonMadde: saglikli ? enSon : null, bos: saglikli && enSon === null };

  const secim = dugumSec(parca.ogeler, istenen);
  if ("neden" in secim) {
    gidis.notlar.push(secim.neden);
    return yok;
  }
  const { madde_id } = secim.dugum;
  const belge = (await belgeAdimi(ctx, butce, gidis, "bedesten", "madde_getir", { madde_id }, [madde_id]))?.belge;
  if (belge === undefined) return yok;
  const bulunan = dugumdenMadde(belge.metin, hedef.madde, enSon !== null && enSon > Number(istenen.sayi));
  gidis.arsivlik.push({ kaynak: "bedesten", kimlik: kunye.kimlik, ham: belge, arsiv: null });
  if (bulunan === null) {
    gidis.notlar.push(`madde_getir metni madde ${maddeNoYaz(istenen)} başlığıyla başlamıyor: düğüm kullanılmadı`);
    return yok;
  }
  const ayniDugumMu = (n: MaddeNo): boolean => {
    const s = dugumSec(parca.ogeler, n);
    return "dugum" in s && s.dugum.madde_id === madde_id;
  };
  gidis.kanundaki = kanundakiNo(istenen, bulunan.sonuc);
  gidis.notlar.push(...ayiklamaNotlari(hedef, bulunan.sonuc, ayniDugumMu), ...(bulunan.komsuNotu === null ? [] : [bulunan.komsuNotu]));
  const ana: Ana = { kaynak: "bedesten", kimlik: kunye.kimlik, belge, liste: { baski: parca.guncelleme_tarihi ?? null } };
  return { ...yok, sonuc: await maddeBelgesi(gidis, ana, bulunan.metin, dipnotlariBul(bulunan.metin, belge.metin), "alınamadı") };
}

/**
 * Ana metin (adım 2–4): Bedesten'in tam metni; madde ondan alınamıyorsa madde listesi; tam metin hiç alınamadıysa ve liste de vermiyorsa mevzuat.gov.tr. Mülga belgede liste sorulmaz (dosya başı).
 * Yönetmelik ve tebliğde mevzuat.gov.tr'nin metni birlikte istenir (`govMetniIste`): seçilirse her şey onunla yürür (`metniSec`), Bedesten'inki gelmezse yedek odur, ikinci kez istenmez.
 */
async function anaMetin(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, kunye: MevzuatKunye, hedef: MetinHedefi, imlecSha: string | null): Promise<YedekSonucu> {
  const { tur, madde } = hedef;
  const mevzuatId = kunye.kimlik.slice(BEDESTEN_MEVZUAT_ONEKI.length);
  if (!GECERLI_KIMLIK.test(mevzuatId)) {
    gidis.adim("bedesten", "mevzuat_id", { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_kimlik" });
    return govYedegi(ctx, butce, gidis, kunye, hedef, null);
  }
  const bedesten = belgeAdimi(ctx, butce, gidis, "bedesten", "mevzuat_metni", { mevzuat_id: mevzuatId }, [mevzuatId]);
  const govIstegi = govMetniIste(ctx, butce, kunye);
  const gelen = await bedesten;
  const gov = (await govIstegi?.(gidis)) ?? null;
  if (gelen === null) {
    const listeden = async (): Promise<AgacBulgusu> =>
      madde === undefined || tur === "mulga" || maddeNoCoz(madde)!.onek !== "" ? { sonuc: null, sonMadde: null } : agactanMadde(ctx, butce, gidis, kunye, mevzuatId, { ...hedef, madde });
    if (gov === null || ("soruldu" in gov && !gov.soruldu)) {
      const { sonuc, sonMadde } = await listeden();
      return sonuc ?? govYedegi(ctx, butce, gidis, kunye, hedef, sonMadde);
    }
    if ("ana" in gov) gidis.notlar.push(koordinatNotu(gov.ana.kimlik, tur));
    // Eldeki metin bu mevzuatınsa listeden önce gelir: liste eski olabilir.
    if ("ana" in gov && ayniMevzuatMi(kunye.ad, gov.ana.belge.metin)) return yedekMetinden(ctx, gidis, gov.ana, kunye, hedef, false, listeden);
    const agac = await listeden();
    return agac.sonuc ?? ("ana" in gov ? yedekMetinden(ctx, gidis, gov.ana, kunye, hedef, false, async () => agac) : { tur: "yok" });
  }
  const bedestenAnasi: Ana = { kaynak: "bedesten", kimlik: kunye.kimlik, belge: gelen.belge, tamMetin: gelen.belge.metin, onbellekten: gelen.onbellekten };
  const { ana: tam, yalnizHam } = gov === null ? { ana: bedestenAnasi, yalnizHam: false } : await metniSec(ctx, gidis, kunye, hedef, bedestenAnasi, gov, imlecSha);
  const sonuc: YedekSonucu =
    madde === undefined
      ? { tur: "belge", ana: tam }
      : await tamMetindenMadde(gidis, tam, { ...hedef, madde }, false, bugunAl(ctx), () => agactanMadde(ctx, butce, gidis, kunye, mevzuatId, { ...hedef, madde })); // Bedesten kanaryası `sonMadde`nin içindedir
  tamMetniArsivle(gidis, tam, kunye, sonuc, yalnizHam);
  return sonuc;
}

/** Bir kayda bakmanın sonucu; `gidis` yalnız o kaydın adımlarını, notlarını ve uyarılarını taşır. */
type Bakis = { kunye: MevzuatKunye; gidis: Gidis; sonuc: YedekSonucu };
/** Kaydın metni okundu, madde içinde çıkmadı (yokluğu kanıtlı olsun olmasın). */
const maddeCikmadi = (s: YedekSonucu): boolean => s.tur === "madde_yok" || (s.tur === "yok" && s.tarandi === true);

/**
 * İstenen metin, numarayı taşıyan kayıtlarda sırayla aranır: madde bir kayıtta yoksa sıradakine bakılır. Metni okunamayan kayıtta durulur: aranan madde onun olabilir, başka bir kanunun aynı numaralı maddesi onun yerine
 * verilmez. `numaraOrtak`: numarayı birden çok kanun taşıyor (bkz. `MaddeHedefi.adressiz`).
 */
async function kayitlardaAra(ctx: FederasyonBaglami, butce: Butce, kayitlar: readonly MevzuatKunye[], hedef: MevzuatHedefi, numaraOrtak: boolean, imlecSha: string | null): Promise<Bakis[]> {
  const bakislar: Bakis[] = [];
  for (const kunye of kayitlar) {
    const gidis = new Gidis();
    const adressiz = numaraOrtak && kanunMu(kunye) && kunye.tr_uri === null;
    const sonuc = await anaMetin(ctx, butce, gidis, kunye, { tur: kaydinTuru(kunye, hedef.tur), no: hedef.no, madde: hedef.madde, adressiz }, imlecSha);
    bakislar.push({ kunye, gidis, sonuc });
    if (!maddeCikmadi(sonuc)) break;
  }
  return bakislar;
}

const kaydinTuru = (k: MevzuatKunye, istenen: MevzuatHedefTuru): MevzuatHedefTuru => (mulgaTuruMu(k.tur) ? "mulga" : istenen);

const KAYIT_ADI_AZAMI = 80;
/** `«DEVLET MEMURLARI KANUNU»`; uzun ad kısalır. */
function kayitAdi({ ad }: MevzuatKunye): string {
  const harfler = [...pyKirp(ad)];
  return `«${harfler.length > KAYIT_ADI_AZAMI ? `${harfler.slice(0, KAYIT_ADI_AZAMI - 1).join("")}…` : harfler.join("")}»`;
}

const DONEN_METIN = "dönen metin";
function bakisDurumu(sonuc: YedekSonucu | undefined, madde: string | undefined): string {
  if (sonuc === undefined) return "bakılmadı";
  if (sonuc.tur === "belge") return DONEN_METIN;
  if (sonuc.tur === "madde_yok") return `madde ${madde} yok`;
  return sonuc.tarandi === true ? `madde ${madde} bulunamadı, olmadığı söylenemez` : "metni okunamadı";
}

/** Numarayı taşıyan kayıtların adları; hangisinin metninin döndüğü, öbürlerinde ne bulunduğu ve onlara nereden ulaşılacağı. Kayıtlara bakılmadıysa (gerekçenin devamı) yalnız ad ve adres. */
function ortakNumaraNotu(hedef: MevzuatHedefi, kayitlar: readonly MevzuatKunye[], bakislar: readonly Bakis[]): string {
  const yazilanlar = kayitlar.map((k, i) => {
    const durum = bakislar.length === 0 ? [] : [bakisDurumu(bakislar[i]?.sonuc, hedef.madde)];
    const adres = mulgaTuruMu(k.tur) ? `tr://mulga/${hedef.no}` : k.resmi_link;
    return `${kayitAdi(k)} (${[...(hedef.tur === "kanun" ? [] : [k.tur]), ...durum, ...(durum[0] === DONEN_METIN ? [] : [adres])].join("; ")})`;
  });
  return `${hedef.no} numarasını ${kayitlar.length} ${HEDEF_TUR_ADLARI[hedef.tur]} taşıyor: ${yazilanlar.join("; ")}`;
}

/** Metnini kaynağın güncel tutmadığı hedef türler (`YONETMELIK`, `CB_YONETMELIK`, `KKY`, `UY`; `TEBLIGLER`). */
const GUNCEL_TUTULMAYANLAR: ReadonlySet<MevzuatHedefTuru> = new Set(["yonetmelik", "teblig"]);

/**
 * Dönen metnin tarihi, eldeki metinden (ek istek atılmaz). Listenin günü yalnız listeden dönen metin için söylenir: tam metnin günü o değildir (ÖLÇÜLDÜ: 1512'nin listesi 10/5/2023'te kalmış, tam metninde 16/7/2026
 * değişikliği var).
 */
async function metninTarihiniSoyle(ctx: FederasyonBaglami, gidis: Gidis, kunye: MevzuatKunye, tur: MevzuatHedefTuru, { liste, tamMetin, guncelNot }: Ana, bugun: string): Promise<void> {
  if (liste !== undefined) {
    gidis.uyar("metin_eski_olabilir");
    gidis.notlar.push(`madde kaynağın madde listesinden alındı; liste tam metinden eski olabilir${liste.baski === null ? "" : ` (baskı tarihi ${gunYaz(liste.baski)})`}`);
  }
  if (GUNCEL_TUTULMAYANLAR.has(tur)) {
    const not = guncelNot ?? metinTarihiNotu(liste?.baski ?? null, tamMetin, bugun);
    // Metin madde listesinden döndüyse hangi güne ait olduğu bilinmez: dizine sorulmaz.
    const rg = liste === undefined && tamMetin !== undefined ? await rgDizinineSor(ctx, kunye, tur as "yonetmelik" | "teblig", tamMetin, bugun) : null;
    // Uyarının kalktığı TEK yol: X'ten düne her güne bakılmış ve uyaran kalem yok.
    if (rg?.temiz !== true) gidis.uyar("metin_eski_olabilir");
    gidis.notlar.push(rg?.temiz === true ? yonlendirmesiz(not) : not, ...(rg === null ? [] : [`Resmî Gazete: ${rg.metin}`]));
  } else if (tur !== "mulga" && tamMetin !== undefined) {
    const son = kanunSonDegisikligi(tamMetin, bugun);
    if (son !== null) gidis.notlar.push(`${tur === "kanun" ? "kanunun" : "mevzuatın"} tam metnine işlenmiş son değişiklik ${gunYaz(son)}`); // istenen maddenin günü sanılmasın
  }
}

/** Yönetmelik/tebliğ dizininde metne işlenmiş son değişiklikten (not yoksa ilk yayımdan) sonrası; dizin yoksa, okunamazsa ya da süresinde okunamazsa `null`: bugünkü not kalır. */
async function rgDizinineSor(ctx: FederasyonBaglami, kunye: MevzuatKunye, tur: "yonetmelik" | "teblig", tamMetin: string, bugun: string): Promise<RgDurumu | null> {
  const x = sonDegisiklik(tamMetin, bugun)?.tarih ?? kunye.rg_tarihi;
  const ab = arsivAl(ctx);
  if (x === null || ab === null) return null;
  try {
    return await butceyle<RgDurumu | null>(ab, () => rgDurumu(ab.env.ARSIV_SICAK, { ad: kunye.ad, tur, x, bugun }), RG_DIZINI_BUTCESI_MS, () => null);
  } catch {
    return null;
  }
}
const RG_DIZINI_BUTCESI_MS = 2000;

/** «Dayanak gösterilemez» denmez: HMK geçici m.3 1086'nın 427–444., 5320 m.8 1412'nin 305–326. maddelerini bugün de uygulatıyor. */
const MULGA_NOTU = "yürürlükten kaldırılmış mevzuat: metin yürürlükte değildir; geçiş hükümleri bazı maddelerini uygulatmayı sürdürebilir (ör. HMK geçici m.3, 5320 m.8), bu denetlenmedi";
/** ÖLÇÜLDÜ (2026-12-22): 3182, 4389 ve 5680 gerçek kanunlardır, kaynakta hiç kayıtları yok; `kunye_dogrula` aynı durumda "bilinmiyor" der. `eslesme_belirsiz` ile birlikte düşer. */
const KANUN_TASIMAZ = "kaynak bazı kaldırılmış kanunları taşımıyor, kanunun hiç olmadığı anlamına gelmez";
const ADIYLA_YOK_NOTU = `kaynakta bu adla kanun bulunamadı; ${KANUN_TASIMAZ}`;
const KAYITSIZ_KANUN_NOTU = `kaynakta bu numaralı kanunun ne yürürlükteki ne mülga kaydı var; ${KANUN_TASIMAZ}`;
/** Kapının tablosundaki kanunların hepsi kaynakta vardır: biri boş dönerse eksik olan kanun değil yanıttır. */
function kanunYokNotu(no: string): string {
  const kanun = KANUN_ADLARI.find((k) => k.no === numaraNormal(no));
  return kanun === undefined ? KAYITSIZ_KANUN_NOTU : `${kanun.no} sayılı ${kanun.ad} var, kaynak bu aramada döndürmedi: biraz sonra yeniden deneyin`;
}
/**
 * Kanun isteğinin numarasını taşıyan kanun dışı mevzuat. Kanun araması süzgeçsizdir: tebliğin ya da yönetmeliğin kaydı «kanun yok» diyen yanıtın içindedir, adresi için ek istek gerekmez. Belge kanunun yerine sunulmaz.
 * Böyle kayıt yoksa öbür türlerin adres biçimi yazılır; kapının tablosundaki kanunda yazılmaz (eksik olan yanıttır).
 */
function oburTurNotlari(no: string, kayitlar: readonly MevzuatKunye[]): string[] {
  const kapsam = `${no} numarası yalnız kanunlarda (yürürlükteki ve mülga) arandı`;
  const belgeler = kayitlar.filter(adresiSoylenir);
  // Aynı numarayı iki yönetmelik taşıyabilir: adres ikisini de gösterir, ikisinin adı da yazılır
  const adresli = new Map<string, Set<string>>();
  for (const k of belgeler) {
    const adres = acmaAdresi(k);
    if (adres !== null) adresli.set(adres, (adresli.get(adres) ?? new Set()).add(kisaAd(k.ad)));
  }
  const adressiz = belgeler.filter((k) => acmaAdresi(k) === null).slice(0, ACILMAYAN_AZAMI);
  const notlar = [
    ...(adresli.size === 0 ? [] : [`${kapsam}; kaynakta bu numarayı taşıyan başka mevzuat var, adresiyle isteyin: ${[...adresli].map(([adres, adlar]) => `${adres} (${[...adlar].join("; ")})`).join(", ")}`]),
    ...(adressiz.length === 0 ? [] : [`${no} numaralı, tr:// adresi olmayan mevzuat da var, mevzuat_getir ile açılamaz; metni resmî bağlantısında: ${adressiz.map((k) => `${kisaAd(k.ad)} (${k.resmi_link})`).join(", ")}`]),
  ];
  if (adresli.size > 0 || KANUN_ADLARI.some((k) => k.no === no)) return notlar;
  return [`${kapsam}; aradığınız başka bir mevzuatsa türünün adresiyle isteyin: tebliğse tr://teblig/${no}, yönetmelikse tr://yonetmelik/${no}, KHK ise tr://khk/${no}, Cumhurbaşkanlığı kararnamesiyse tr://cbk/${no}`, ...notlar];
}
const MULGA_KISA_ADLARI: Readonly<Record<MulgaAsilTuru, string>> = { kanun: "kanun", khk: "KHK", cbk: "CBK", diger: "mevzuat" };

/** `extract`in seçtiği maddeyi numarasıyla isteyen çağrı. Adres maddeyi açmıyorsa (`53/Ç` → `m53-c`) ya da kanunun adresi yoksa (1960 öncesi) madde alanı yazılır. */
function secilenMaddeCagrisi(kunye: MevzuatKunye, tur: MevzuatHedefTuru, no: string, madde: string): string {
  const adressiz = tur === "kanun" && kunye.tr_uri === null;
  const a = adressiz ? null : maddeAdresi({ tur, no, madde });
  const mevzuat = adressiz ? `mevzuat_no: ${no}` : `tr_uri: ${tur === "kanun" ? kanunUri(no) : mevzuatUri(tur, no)}`;
  return `mevzuat_getir(${a?.birebir === true ? `tr_uri: ${a.adres}` : `${mevzuat}, madde: ${madde}`})`;
}

const EK_NOTU = 'sorgu maddelerden sonraki ekte de geçiyor (cetvel, tarife, işlenemeyen hüküm; burada verilmedi): depth="full" ile okuyun';

/**
 * Maddelerden seçen `extract`in söyledikleri: sıradaki çağrı, aynı adlı öbür başlıklar, verilmeyen ek. Tek madde istendiyse ya da maddelerden seçilmediyse boştur. Numara başka başlığı açabilecekse çağrı yazılmaz: bir kararnamede on yedi
 * «geçici madde 1» var, numarayla istenen seçilen değildir.
 */
function ozutNotlari({ madde, ekte, ayniAdli }: MaddeSecimi, kunye: MevzuatKunye, tur: MevzuatHedefTuru, hedef: { no: string; madde?: string | undefined }): { notlar: string[]; uyarilar: string[] } {
  if (madde === undefined || hedef.madde !== undefined) return { notlar: [], uyarilar: [] };
  const belirsiz = ayniAdli?.belirsiz === true;
  const devam = belirsiz ? 'numarayla istenirse başkası dönebilir, dipnotlarıyla tam metni depth="full" ile bütün metindedir' : `dipnotlarıyla tam metni: ${secilenMaddeCagrisi(kunye, tur, hedef.no, madde)}`;
  return {
    notlar: [`en ilgili madde ${madde}${ayniAdli === undefined ? "" : ` (bu adı taşıyan ${ayniAdli.sayi} başlık daha var)`}; ${devam}`, ...(ekte === true ? [EK_NOTU] : [])],
    uyarilar: belirsiz ? ["eslesme_belirsiz"] : [],
  };
}

const SURE_SONU_PAYI_MS = 500;

/**
 * Bedesten'de olmayan kanun yalnız başka kanunları değiştiriyor olabilir: metni Resmî Gazete'dedir (`dayanak/degisiklik-kanunu.ts`). Açılamadıysa nedeni ve sıradaki adım; arşiv numarayı anmıyorsa boş.
 */
async function rgdenKanun(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, g: MevzuatGetirGirdisi, hedef: MevzuatHedefi): Promise<Zarf | string | null> {
  const m = await gecmisModulu();
  const alt = { ...ctx, sonAn: butce.bitis };
  let bekleyen: { kaynak: "arsiv" | "resmi_gazete"; islem: string; sebep: Sebep } = { kaynak: "arsiv", islem: "yayim_gunu", sebep: "zaman_asimi" };
  const arama = m.degisiklikKanunu({
    // `nereden: canli` ve `gerekce` arşiv içeriğini kapatır; yayım gününü bulan dizin okuması yine yapılır.
    ab: arsivAl({ ...ctx, arsiv: ctx.arsiv ?? undefined }),
    kv: ctx.env.KUNYE_KV,
    no: hedef.no,
    fihrist: async (parametreler) => {
      bekleyen = { kaynak: "resmi_gazete", islem: "fihrist", sebep: "zaman_asimi" };
      return (await parcalariCalistir(alt, [{ kaynak: "resmi_gazete", islem: "fihrist", parametreler }], butce)).parcalar[0]!;
    },
  });
  arama.catch(() => undefined);
  // Arşiv okumaları bütçeyi kendileri bilmez. Süre dolunca kısa bir pay daha beklenir: `fihrist` aynı anda `zaman_asimi` alır ve arama kendi sözüyle döner.
  let pay: ReturnType<typeof setTimeout> | undefined;
  const sureSonu = butce.doldu.then(() => new Promise<null>((coz) => (pay = setTimeout(() => coz(null), SURE_SONU_PAYI_MS))));
  const ilk = await Promise.race([arama.then((bulgu) => ({ bulgu })), sureSonu]);
  clearTimeout(pay);
  const b = ilk === null ? m.suresindeAcilamadi(hedef.no, bekleyen) : ilk.bulgu;
  if (b === null) return null;
  if (b.tur === "acilamadi") {
    gidis.adim(b.kaynak, b.islem, { tamam: false, sebep: b.sebep });
    return b.not;
  }
  const { kalem } = b;
  const { madde } = hedef;
  const { sorgu } = g;
  const secilir = madde !== undefined || sorgu !== undefined;
  const istek = {
    depth: secilir ? "full" : (g.depth ?? "full"),
    max_tokens: Math.min(g.max_tokens ?? RG_MAX_TOKEN, secilir ? RG_MAX_TOKEN : Infinity),
    ...(ctx.gorunumAzami === undefined ? {} : { json_azami: ctx.gorunumAzami }),
    ...(g.devam_imleci === undefined ? {} : { devam_imleci: g.devam_imleci }),
  } as const;
  const zarf = await rgKalemZarfi(alt, { tarih: kalem.tarih, mukerrer: kalem.mukerrer ?? null, sira: kalem.sira }, istek, { ...g, depth: istek.depth }, undefined, {
    kalem,
    ...(secilir ? { sec: (metin: string) => m.degisiklikMetni(metin, { madde, sorgu }) } : {}),
  });
  const okunamadi = zarf.sorgu_yorumu.notlar.some((n) => n.startsWith("adim: resmi_gazete.kalem_getir"));
  const birlikte = gidis.durumlar.reduce((z, durum) => arsivBilgisiEkle(z, { durum: { ...durum, sebep: durum.sebep ?? null, toplam: durum.toplam ?? null } }), zarf);
  if (okunamadi) return notluZarf(birlikte, [`${hedef.no} sayılı Kanun Resmî Gazete'de bulundu (${kalem.tr_uri}) ama metni okunamadı; biraz sonra yeniden deneyin`]);
  return notluZarf(birlikte, [b.not, ...(g.gerekce === true ? ["gerekçe Resmî Gazete metninde ayrı belge değildir"] : [])]);
}

/** Tek maddede, o madde yakın zamanda değiştiyse geçiş hükmünün yerini söyleyen satır; ek istek yapmaz. */
async function gecisNotuEkle(ctx: FederasyonBaglami, g: MevzuatGetirGirdisi, hedef: MevzuatHedefi, zarf: Zarf): Promise<Zarf> {
  const ana = zarf.belgeler[0];
  if (hedef.tur !== "kanun" || hedef.madde === undefined || g.devam_imleci !== undefined || ana?.kunye?.tip !== "mevzuat" || zarf.uyari.includes("mulga_mevzuat")) return zarf;
  const not = (await gecmisModulu()).gecisNotu(ana.metin, bugunAl(ctx));
  return not === null ? zarf : notluZarf(zarf, [not]);
}

/** Zincirin bütün sonucu. */
async function zincir(ctx: FederasyonBaglami, butce: Butce, gidis: Gidis, g: MevzuatGetirGirdisi, hedef: MevzuatHedefi): Promise<Zarf> {
  const gerekceDevam = g.gerekce === true && g.devam_imleci !== undefined;
  // Tek madde istemek gerekçenin tamamını istemek değildir (bir kanunun gerekçesi yüzlerce KB olabilir): `depth` yazılmadıysa gerekçede yalnız `sorgu`ya bakılır.
  const derinlik = { ana: derinlikSec(g, hedef.madde !== undefined), gerekce: derinlikSec(g) };
  const depth = gerekceDevam ? derinlik.gerekce : derinlik.ana;
  const sorgu: Record<string, unknown> = { ...g, depth };
  const simdi = () => saatAl(ctx).simdi();
  const bitir = (o: { durum: Zarf["durum"]; belgeler?: BelgeGorunumu[]; toplam: number | null }): Zarf =>
    zarfKur({
      durum: o.durum,
      sebep: o.durum === "kaynak_erisilemedi" ? (gidis.sonHata ?? "ayristirma") : null,
      uyari: gidis.uyarilar,
      kaynaklarDurumu: gidis.durumlar,
      sorgu,
      notlar: gidis.notlar,
      maddeler: hedef.madde === undefined ? null : [gidis.madde ?? hedef.madde],
      toplam: o.toplam,
      ...(o.belgeler === undefined ? {} : { belgeler: o.belgeler }),
      ihtiyat: gidis.ihtiyat,
      simdi: simdi(),
    });

  // 1. künye. Kanun dışı türlerde numara tür kodlarıyla birlikte aranır (aynı numara başka türlerde de bulunabilir); Kanun isteği eskisi gibi süzgeçsizdir.
  // DOĞRULANMADI: `yonetmelik` için dört kod (`YONETMELIK`, `CB_YONETMELIK`, `KKY`, `UY`) tek `turler` listesinde gider; ölçümde en çok İKİ kod birlikte denendi (çalışıyor). Bedesten dörtlü listeyi
  // reddederse arama hatalı döner (`kaynak_erisilemedi`); yalnız ilk kodu uygularsa diğer üç türün numaraları yanlışlıkla `sonuc_yok` verir (docs/olcum/2026-12-mevzuat-turleri.json
  // `dogrulanmadi`; plan Task 10 Adım 2: canlı denemede dört koddan birer numara sınanır, gerekirse tür başına ayrı arama yapılır).
  const kanunMuHedef = hedef.tur === "kanun";
  const turAdi = HEDEF_TUR_ADLARI[hedef.tur];
  // KHK ve CBK aramasında mülga türler de istenir: yürürlükten kalkmış kayıt aynı yanıtta görünür (Kanun araması süzgeçsizdir, onda zaten görünür). Kaynak iki kodu birlikte uyguluyor
  // (ÖLÇÜLDÜ: docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md §3; 551 yalnız mülga KHK, 34 hem yürürlükteki CBK hem mülga kayıt).
  const turKodlari = [...HEDEF_TUR_KODLARI[hedef.tur], ...(hedef.tur === "khk" || hedef.tur === "cbk" ? HEDEF_TUR_KODLARI.mulga : [])];
  const bedestenAra = await aramaAdimi(
    ctx,
    butce,
    gidis,
    { kaynak: "bedesten", islem: "mevzuat_ara", parametreler: { mevzuat_no: hedef.no, ...(kanunMuHedef ? {} : { turler: turKodlari }), sayfa: 1, boyut: BEDESTEN_AZAMI_BOYUT } },
    { sayfa: 1, boyut: BEDESTEN_AZAMI_BOYUT },
  );
  const aramaParcasi = bedestenAra.parca;
  if (bedestenAra.karar.tur === "hata" || !aramaParcasi.tamam) {
    gidis.notlar.push(
      kanunMuHedef
        ? "mevzuat.gov.tr yedeği denenmedi: kanun adı Bedesten künyesinden gelir ve Bedesten araması başarısız oldu"
        : `mevzuat.gov.tr yedeği denenmedi: ${turAdi} koordinatları (tür, tertip) Bedesten künyesinden gelir ve Bedesten araması başarısız oldu`,
    );
    return bitir({ durum: "kaynak_erisilemedi", toplam: null });
  }
  const bedestenKayitlari = aramaParcasi.ogeler.filter(mevzuatKunyesiMi).filter((o) => o.kimlik.startsWith(BEDESTEN_MEVZUAT_ONEKI) && numaraNormal(o.mevzuat_no) === hedef.no);
  const numaraEslesenler = [...new Map(bedestenKayitlari.map((o) => [o.kimlik, o])).values()];
  let adaylar = numaraEslesenler.filter((o) => (kanunMuHedef ? kanunMu(o) : hedefTuruMu(o.tur, hedef.tur)));
  const mulgalar = numaraEslesenler.filter((o) => mulgaAsilTuru(o) === hedef.tur);
  // Aynı numaralı, kaynakta olmayan kanunun tarihi; kaynak iki Kanun kaydı verdiyse o da kaynaktadır.
  const adas = kanunMuHedef && adaylar.length < 2 ? KAYNAKTA_OLMAYAN_ADAS.get(hedef.no) : undefined;
  // Sayfa kesikse, kanarya bozuksa ya da kaynak az önce engellediyse numarayı taşıyan her kayıt görülmemiş olabilir: bir kaydın olmaması yokluğun kanıtı değildir.
  const kesik = aramaParcasi.toplam > aramaParcasi.ogeler.length;
  const kanaryaBozuk = bedestenAra.karar.uyarilar.includes(BOZUK_KANARYA);
  const sayfaEksik = kesik || kanaryaBozuk || bedestenAra.engelli;
  // Numarası eşleşen ama türü OKUNAMAYAN kayıtlar (adaptör `tur: ""` yazar) hedef türde sayılmaz; yine de sessizce atılmaz: yalnız bunlar kaldıysa yokluk söylenmez (aşağıda).
  const turuOkunamayanlar = kanunMuHedef ? [] : numaraEslesenler.filter((o) => turOkunamadi(o.tur));
  const aramaOgeleri = aramaParcasi.ogeler;
  await arkaPlanda(ctx, () => kunyeKaydet(ctx.env, aramaOgeleri), "onbellek_hatasi");
  if (adaylar.length === 0) {
    if (bedestenAra.onbellekten) return bitir({ durum: "kaynak_erisilemedi", toplam: null }); // istenen türde kaydın olmadığını yalnız canlı liste söyler (`mevzuatGetirZarfi`)
    const mulgaAdresleri = benzersiz(numaraEslesenler.filter((o) => mulgaTuruMu(o.tur)).map((o) => `${hedef.no} sayılı mülga ${MULGA_KISA_ADLARI[mulgaAsilTuru(o)!]} var: tr://mulga/${hedef.no}`));
    // Gerçek parça değerlendirildi (engel/bozuk/tavan/`toplam > 0` aramaAdimi'nda hata olmuştu). Burada kaynak SAĞLIKLI yanıt verdi.
    if (sayfaEksik) {
      if (kesik || kanaryaBozuk) gidis.sonAdimiHataYap("bedesten", "mevzuat_ara", "indeks_yok", kesik ? "sayfa_kesik" : "kanarya_bozuk");
      else gidis.sonAdimiHataYap("bedesten", "mevzuat_ara", "hiz_siniri", "engel_sonrasi_eksik"); // engelden sonra boş gelen listeyle aynı sebep: biraz sonra yeniden sorulabilir
      gidis.uyar("eslesme_belirsiz");
      gidis.notlar.push(
        kesik
          ? `Bedesten araması ${aramaParcasi.toplam} kayıt bildirdi, yalnız ilk sayfadaki ${aramaParcasi.ogeler.length} kayıt tarandı ve ${hedef.no} numaralı ${kanunMuHedef ? "Kanun" : turAdi} bu sayfada yok: ${kanunMuHedef ? "kanunun" : "kaydın"} olmadığı söylenemez`
          : `${kanaryaBozuk ? "Bedesten kanaryası bozuk" : "Bedesten az önce engelledi, yanıtı eksik olabilir"}: bu sayfada ${kanunMuHedef ? "kanun" : turAdi} bulunmaması yokluğun kanıtı sayılmadı${kanaryaBozuk ? "" : "; iki dakika sonra yeniden deneyin"}`,
        ...mulgaAdresleri,
      );
      return bitir({ durum: "kaynak_erisilemedi", toplam: null });
    }
    if (turuOkunamayanlar.length > 0) {
      // Hedef türde kayıt görünmüyor, ama numarası eşleşen kayıtların türü okunamadı: bunlardan biri hedef olabilir. "Yok" demek bir Kanun'u ya da başka türü yok saymak olurdu.
      gidis.sonAdimiHataYap("bedesten", "mevzuat_ara", "indeks_yok", "tur_okunamadi");
      gidis.uyar("eslesme_belirsiz");
      gidis.notlar.push(
        `Bedesten'de ${hedef.no} numaralı ${turuOkunamayanlar.length} kayıt var ama türleri okunamadı (${turuOkunamayanlar.map((o) => o.kimlik).join(", ")}): ${turAdi} olup olmadıkları söylenemez, ` +
          "yokluk kanıtı sayılmadı; resmi_link ile doğrulayın",
        ...mulgaAdresleri,
      );
      return bitir({ durum: "kaynak_erisilemedi", toplam: null });
    }
    if (adas !== undefined) {
      gidis.sonAdimiHataYap("bedesten", "mevzuat_ara", "indeks_yok", "kanun_kaynakta_yok");
      gidis.uyar("eslesme_belirsiz");
      const oburu = mulgalar[0];
      gidis.notlar.push(
        `${adas} tarihli ${hedef.no} sayılı kanun kaynakta yok` +
          (oburu === undefined ? "" : `; kaynaktaki belge aynı numaralı başka bir kanunun kaldırılmış hükümleridir, onun yerine verilmedi: tr://mulga/${hedef.no} (${kayitAdi(oburu)})`),
      );
      return bitir({ durum: "kaynak_erisilemedi", toplam: null });
    }
    // Yürürlükte kaydın olmadığı bu yanıttan biliniyor: istenen türün yürürlükten kalkmış kaydı varsa cevap odur. Başka türün mülga kaydı cevap değildir, yalnız adresi söylenir.
    adaylar = mulgalar;
    if (adaylar.length === 0) {
      if (kanunMuHedef) {
        const rg = await rgdenKanun(ctx, butce, gidis, g, hedef);
        if (rg !== null && typeof rg !== "string") return rg;
        gidis.uyar("eslesme_belirsiz"); // yalnız ipucuna bakan ajan da gerçek bir kanunu yok saymasın
        const obur = oburTurNotlari(hedef.no, numaraEslesenler);
        // Değişiklik kanunuysa aynı numaralı yönetmelik yanlış yere götürür: en sona iner.
        gidis.notlar.push(`Bedesten'de ${hedef.no} numaralı kanun bulunamadı; mevzuat.gov.tr numarayla aranamaz`, ...(rg === null ? [...obur, kanunYokNotu(hedef.no)] : [rg, ...obur]));
        // Arşiv kanunu anıyor ama metni alınamadı: yokluk kanıtı değildir.
        if (rg !== null) return bitir({ durum: "kaynak_erisilemedi", toplam: null });
      } else {
        gidis.notlar.push(`Bedesten'de ${hedef.no} numaralı ${turAdi} bulunamadı (${turKodlari.join(", ")} türlerinde arandı); mevzuat.gov.tr numarayla aranamaz`);
      }
      gidis.notlar.push(...mulgaAdresleri);
      return bitir({ durum: "sonuc_yok", toplam: 0 });
    }
    gidis.notlar.push(`Bedesten'de yürürlükte ${hedef.no} numaralı ${turAdi} kaydı yok: yürürlükten kaldırılmış kaydı döndü (tr://mulga/${hedef.no})`);
  }
  // Numarayı taşıyan kayıtlar: `tr://` adresi olan önce, sonra kaynağın sırası. Kaldırılmış hükümlerin belgesi bunlardan hiçbirinin değilse (6570) o da adaştır; iki kanundan yalnız birinin de olabilir (3201'inki 1937
  // tarihli kanunun).
  const onun = (m: MevzuatKunye, k: MevzuatKunye): boolean => ilkSozcuk(m) === ilkSozcuk(k);
  const kayitlar = [...adaylar.toSorted((a, b) => Number(b.tr_uri !== null) - Number(a.tr_uri !== null)), ...mulgalar.filter((m) => !adaylar.some((k) => onun(m, k)))];
  gidis.liste = adaylar;
  /** Yürürlükteki `k`nin kaldırılmış hükümleri aynı arama yanıtında ayrı belge olarak duruyor mu? */
  const mulgaBelgesiVar = (k: MevzuatKunye): boolean => !mulgaTuruMu(k.tur) && mulgalar.some((m) => onun(m, k));
  // İstek `tr://kanun/<no>` adresiyle geldiyse ve adresi kayıtlardan yalnız biri taşıyorsa (tertip 4 ve 5'in ikisi de taşıyabilir), dönen metin onunsa belirsizlik yoktur.
  const adresliler = g.tr_uri === undefined ? [] : kayitlar.filter((k) => k.tr_uri === kanunUri(hedef.no));
  const belirsizMi = (donen: Belge["kunye"] | undefined): boolean => kayitlar.length > 1 && !(adresliler.length === 1 && adresliler[0] === donen);

  // 2–5. ana metin
  const bakislar = gerekceDevam ? [] : await kayitlardaAra(ctx, butce, kayitlar, hedef, kayitlar.length > 1 || adas !== undefined, g.devam_imleci === undefined ? null : imlecShasi(g.devam_imleci));
  const son = bakislar.at(-1);
  const bulunan = son?.sonuc.tur === "belge" ? { kunye: son.kunye, ana: son.sonuc.ana } : null;
  const ana = bulunan?.ana ?? null;
  const kunye = bulunan?.kunye ?? kayitlar[0]!;
  const tur = kaydinTuru(kunye, hedef.tur);
  if (tur === "mulga") {
    gidis.uyar("mulga_mevzuat");
    gidis.notlar.push(MULGA_NOTU);
  }
  if (!gerekceDevam && belirsizMi(bulunan?.kunye)) gidis.uyar("eslesme_belirsiz");
  if (kayitlar.length > 1) gidis.notlar.push(ortakNumaraNotu(hedef, kayitlar, bakislar));
  if (adas !== undefined) {
    gidis.uyar("eslesme_belirsiz");
    const sonrasi = ana !== null || gerekceDevam ? ": aranan oysa dönen metin onun değildir" : hedef.madde === undefined ? "" : `: madde ${hedef.madde} onun olabilir, olmadığı söylenemez`;
    gidis.notlar.push(`${adas} tarihli başka bir kanun da ${hedef.no} numarasını taşıyor ama kaynakta yok${sonrasi}`);
  }
  for (const b of bakislar) {
    if (ana !== null) gidis.kat(b.gidis, b === son ? "" : null);
    else {
      if (hedef.madde !== undefined && maddeCikmadi(b.sonuc) && mulgaBelgesiVar(b.kunye)) b.gidis.notlar.push(mulgaBelgesiNotu(hedef.tur, hedef.no, hedef.madde));
      gidis.kat(b.gidis, kayitlar.length > 1 ? `${kayitAdi(b.kunye)}: ` : "");
    }
  }
  if (son !== undefined && ana === null) {
    if (bakislar.every((b) => b.sonuc.tur === "madde_yok")) {
      gidis.uyar("eslesme_belirsiz"); // numaralandırma biçimi (Ek/Geçici vb.) ayıklayıcıyla eşleşmemiş olabilir
      if (adas === undefined && !sayfaEksik) return bitir({ durum: "sonuc_yok", toplam: 0 });
      gidis.sonHata = "indeks_yok"; // numarayı taşıyan her kayıt görülmedi
      if (sayfaEksik) gidis.notlar.push(`Bedesten arama yanıtı eksik (${kesik ? "sayfa kesik" : kanaryaBozuk ? "kanarya bozuk" : "kaynak az önce engelledi"}): numarayı taşıyan başka kayıt olabilir, madde ${hedef.madde} onun olabilir`);
    }
    // Kanıtsız: yokluk söylenmez. Hatalı adım varsa sebep onundur; yoksa kaynak "yok" diyemeyecek durumdadır (`indeks_yok`).
    if (!gidis.hataVar) {
      gidis.sonHata = "indeks_yok";
      gidis.notlar.push(`${hedef.madde === undefined ? "metin" : `madde ${hedef.madde}`} alınamadı ve yokluğu kanıtlanamadı`);
    }
    if (bakislar.some((b) => b.sonuc.tur === "yok" && b.sonuc.tarandi === true)) gidis.uyar("eslesme_belirsiz");
    return bitir({ durum: "kaynak_erisilemedi", toplam: null });
  }
  if (ana !== null) {
    await metninTarihiniSoyle(ctx, gidis, kunye, tur, ana, bugunAl(ctx));
    if (hedef.madde !== undefined && mulgaBelgesiVar(kunye) && yalnizMulga(ana.maddeMetni ?? ana.belge.metin)) gidis.notlar.push(kaldirilmisMetinNotu(hedef.no, hedef.madde));
    // İleride ya da günü gelmiş ama metne işlenmemiş değişiklik (`bekleyen.ts`): tek maddede yalnız onun dipnotları, tam metinde hepsi. Fıkra notu `metin_eski_olabilir`i görsün diye ondan önce.
    if (tur !== "mulga") {
      const liste = hedef.madde === undefined ? tamMetinBekleyenleri(ana.belge.metin, baslikAdi) : (ana.bekleyen ?? []).map((b) => ({ ...b, madde: bekleyenMaddeAdi(gidis.madde ?? hedef.madde!) }));
      const soylenen = bekleyenNotlari(liste, bugunAl(ctx));
      for (const u of soylenen.uyarilar) gidis.uyar(u);
      gidis.notlar.push(...soylenen.notlar);
      gidis.sonGecen = soylenen.sonGecen;
    }
  }

  // 6. gerekçe. Devam isteğinde hangi kaydın gerekçesi olduğunu imleç söyler: madde ilk kayıtta çıkmamış olabilir.
  let gerekce: Belge | null = null;
  if (g.gerekce === true) {
    const gerekceliler = (gerekceDevam ? kayitlar : [kunye]).flatMap((k) => (k.gerekce_id === null ? [] : [{ k, id: k.gerekce_id }]));
    if (gerekceliler.length === 0) {
      if (bedestenAra.onbellekten) return bitir({ durum: "kaynak_erisilemedi", toplam: null }); // kaydın olmadığını yalnız canlı künye söyler (`mevzuatGetirZarfi`)
      gidis.notlar.push("gerekçe kaydı yok");
    }
    for (const { k, id } of gerekceliler) {
      const belge = (await belgeAdimi(ctx, butce, gidis, "bedesten", "gerekce_getir", { gerekce_id: id }, [id]))?.belge ?? null;
      if (belge !== null) gidis.arsivlik.push({ kaynak: "bedesten", kimlik: k.kimlik, ham: belge, arsiv: null }); // gerekçe yalnız ham: aynı künyeyle arşive alınsaydı kanunun metnini ezerdi
      gerekce = belge === null ? null : await metinOzetli({ ...belge, kunye: k });
      if (gerekce === null || gerekce.ham_sha256 === imlecShasi(g.devam_imleci)) break;
    }
  }
  if (gerekceDevam && belirsizMi(gerekce?.kunye)) gidis.uyar("eslesme_belirsiz");
  if (gerekceDevam && gerekce === null) {
    if (kayitlar.every((k) => k.gerekce_id === null)) {
      // İmleç bir gerekçeye ait (önceki yanıt üretti) ama künyede gerekçe kaydı yok: künye değişmiş ya da imleç başka kaynaktan: "gerekçe yok" kanıtı değil.
      gidis.sonAdimiHataYap("bedesten", "mevzuat_ara", "indeks_yok", "gerekce_kaydi_yok_imlec_var");
      gidis.uyar("eslesme_belirsiz");
      gidis.notlar.push("devam_imleci gerekçeye ait ama Bedesten künyesinde gerekçe kaydı yok: künye değişmiş olabilir; gerekçenin olmadığı söylenemez");
    }
    return bitir({ durum: "kaynak_erisilemedi", toplam: null });
  }

  // 5. fıkra / bent
  if (ana !== null) {
    const f = istenenFikra(ana.maddeMetni ?? ana.belge.metin, hedef, {
      mulga: tur === "mulga",
      eksik: govdeEksikMi(ana.belge),
      eski: ana.onbellekten === true || gidis.uyarilar.includes("metin_eski_olabilir"),
      kanun: tur === "kanun",
      baskasiOlabilir: gidis.uyarilar.includes("eslesme_belirsiz"),
    });
    if (f?.uyari != null) gidis.uyar(f.uyari);
    if (f !== null) gidis.notlar.push(f.not);
  }

  if (ana !== null && tur !== "mulga" && kunye.rg_tarihi !== null && EKI_SOZU.test(ana.belge.metin.slice(-60))) {
    gidis.notlar.push(`ek bu kopyada yok; resmi_gazete_ara(tarih:"${kunye.rg_tarihi}") ile Resmî Gazete kalemini açın`);
  }

  // derinlik
  const belgeler: BelgeGorunumu[] = [];
  const derinlikUyarilari: string[] = [];
  const istek = { sorgu: g.sorgu, max_tokens: g.max_tokens, json_azami: ctx.gorunumAzami };
  if (ana !== null) {
    const cikti = belgeGorunumu(await metinOzetli({ ...ana.belge, kunye }), "ana", { ...istek, depth: derinlik.ana, devam_imleci: gerekceDevam ? undefined : g.devam_imleci });
    const { gorunum, uyarilar, notlar, iskelet, secim } = cikti;
    gidis.ciktilar.push(cikti);
    belgeler.push(gorunum);
    derinlikUyarilari.push(...uyarilar);
    if (iskelet) gidis.notlar.push(TAM_METIN_IPUCU);
    const ozut = ozutNotlari(secim, kunye, tur, hedef);
    gidis.notlar.push(...notlar, ...ozut.notlar);
    derinlikUyarilari.push(...ozut.uyarilar);
  }
  if (gerekce !== null) {
    const cikti = belgeGorunumu(gerekce, "gerekce", { ...istek, depth: derinlik.gerekce, devam_imleci: gerekceDevam ? g.devam_imleci : undefined });
    const { gorunum, uyarilar, notlar, iskelet } = cikti;
    gidis.ciktilar.push(cikti);
    belgeler.push(gorunum);
    derinlikUyarilari.push(...uyarilar);
    gidis.notlar.push(...notlar);
    if (derinlik.gerekce !== depth) gidis.notlar.push(`gerekçe depth=${derinlik.gerekce} ile döndü (tek madde isteği gerekçenin tamamını getirmez); tamamı için depth="full" yazın`);
    else if (iskelet) gidis.notlar.push(TAM_METIN_IPUCU);
  }
  for (const u of [...derinlikUyarilari, ...(ana?.belge.uyarilar ?? []), ...(gerekce?.uyarilar ?? [])]) gidis.uyar(u);
  return bitir({ durum: "sonuc_var", belgeler, toplam: 1 });
}

/** Metnin sonunda yalnız bağlantı sözü kalmışsa ek o kopyaya girmemiştir. */
const EKI_SOZU = /Ek(?:i|leri) için tıklayınız[.\s]*$/i;

/** İstenen fıkranın notu ve uyarısı (`fikra.ts`); fıkra istenmediyse `null`. Bent yalnız fıkrasıyla istenir (`tr://` dilbilgisi). `metin`: maddenin dipnotları eklenmemiş metni; `eski`: metin güncel olmayabilir; `baskasiOlabilir`: dönen madde istenen madde olmayabilir. */
function istenenFikra(
  metin: string,
  { madde, fikra, bent }: MevzuatHedefi,
  { mulga, eksik, ...secenek }: { mulga: boolean; eksik: boolean; eski: boolean; kanun: boolean; baskasiOlabilir: boolean },
): ReturnType<typeof fikraNotu> | null {
  if (madde === undefined || fikra === undefined) return null;
  const kusku = mulga ? "kaldırılmış mevzuatın belgesi maddenin yalnız değişen parçasını ya da birden çok eski metnini taşıyabilir" : eksik ? "metnin bir bölümü okunamamış olabilir" : null;
  return fikraNotu(metin, { madde, fikra, ...(bent === undefined ? {} : { bent }) }, { kusku, ...secenek });
}

/** `canli` zarfına arşiv notu/uyarısı/durumu ekler (durum ve sebep değişmez). */
function arsivBilgisiEkle(canli: Zarf, o: { notlar?: readonly string[]; uyarilar?: readonly string[]; durum?: { kaynak: string; durum: "tamam" | "erisilemedi"; sebep: Sebep | null; toplam: number | null } }): Zarf {
  const uyari = benzersiz([...canli.uyari, ...(o.uyarilar ?? [])]);
  const kaynaklarDurumu = o.durum === undefined ? canli.kaynaklar_durumu : [...canli.kaynaklar_durumu, o.durum];
  return Zarf.parse({
    ...canli,
    uyari,
    kaynak: benzersiz([...canli.kaynak.split(",").filter((k) => k !== ""), ...kaynaklarDurumu.map((k) => k.kaynak)]).join(","),
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu_yorumu: { ...canli.sorgu_yorumu, notlar: benzersiz([...canli.sorgu_yorumu.notlar, ...(o.notlar ?? [])]) },
    agent_action_hint: ajanIpucu({ durum: canli.durum, uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: canli.kapsam_notu }),
  });
}

/**
 * Arşiv YEDEĞİ (Görev 12b; spec §5.7): canlı zincir `kaynak_erisilemedi` ile bittiyse (kaynak düşük, kapalı ya da kanıtsız) arşivdeki kopya sunulur. Canlı her zaman önce denenir; kanıtlı `sonuc_yok`
 * ve başarı arşive hiç gitmez. Yürürlükteki mevzuat (`tr://kanun/<no>`, 1960 öncesi kanun yalnız `mevzuat_no` ile istenince; yönetmelik, tebliğ, KHK ve CBK daha önce okunduysa numarasından, canlı liste geldiyse yalnız onun gösterdiği tek kayıt; mülga belge arşive alınmaz, aynı numaralı kopya da onun yerine geçmez), gerekçe imleci olmayan isteklerde (gerekçe arşivde tutulmaz). Arşivden dönen belge ZORUNLU olarak `bayat_veri` uyarısı
 * (⇒ `proceed_with_caveat`) ve `alinma_zamani`/`kaynak_kolu`/`tamlik` taşır; `kaynaklar_durumu`nda canlının `erisilemedi`si korunur ve `arsiv` ayrı kaynak olarak görünür. `kismi` kayıt TAM kanun
 * isteğine asla dönmez (canlı hata ve sebebi aynen kalır), arşivde madde bulunmaması yokluk kanıtı değildir (canlı hata kalır). `devam_imleci` yalnız aynı özetli arşiv kopyasına uygulanır.
 * Canlı metin okunup madde içinde bulunamadıysa (`gidis.bekleyenler`) kopya yine sunulur, not bunu söyler; o istekte kopya yeni metinle ezilmez.
 */
async function arsivYedegi(ctx: FederasyonBaglami, gidis: Gidis, g: MevzuatGetirGirdisi, hedef: MevzuatHedefi, canli: Zarf): Promise<Zarf> {
  if (canli.durum !== "kaynak_erisilemedi" || canli.uyari.includes("mulga_mevzuat")) return canli;
  const ab = arsivAl(ctx);
  if (ab === null) return canli;
  if (g.gerekce === true && g.devam_imleci !== undefined) return canli; // imleç gerekçeye ait: arşivde gerekçe yok
  if (hedef.tur === "mulga") return arsivBilgisiEkle(canli, { notlar: ["arşiv yedeği mülga mevzuat için denenmez"] });
  const turAdi = HEDEF_TUR_ADLARI[hedef.tur];
  gidis.arsivKorunur = true; // kayıtta maddenin olmadığı öğrenilene dek
  const imlecSha = g.devam_imleci === undefined ? null : imlecShasi(g.devam_imleci);
  if (g.devam_imleci !== undefined && imlecSha === null) return canli; // geçersiz imleç: hata canlı zincirin; arşive sorulmaz

  const { liste } = gidis;
  const kayit = liste.length === 0 ? {} : { kayit: liste.length === 1 ? liste[0]!.kimlik : null };
  const s = await arsivMevzuatGetir(ab, { no: hedef.no, tur: hedef.tur, adresle: g.tr_uri !== undefined, ...kayit, ...(hedef.madde === undefined ? {} : { madde: hedef.madde }) }, { imlecSha });
  if (s.tur === "yok" || s.tur === "madde_yok" || s.tur === "seri_belirsiz") gidis.arsivKorunur = false;
  switch (s.tur) {
    case "yok":
      return hedef.tur === "kanun" ? canli : arsivBilgisiEkle(canli, { notlar: [`arşivde ${hedef.no} numaralı ${turAdi} yok: yalnız daha önce okunanlar bulunur`] });
    case "ortak_numara": {
      const adlar = (a: readonly string[]): string => `${a.length} ${turAdi} taşıyor (${a.map((ad) => `«${kisaAd(ad)}»`).join(", ")})`;
      const canlida = liste.length === 0 ? "" : `, canlı listede ${adlar(liste.map((k) => k.ad))}`;
      return arsivBilgisiEkle(canli, { uyarilar: ["eslesme_belirsiz"], notlar: [`arşivde ${hedef.no} numarasını ${adlar(s.adlar)}${canlida}, hangisi istendi bilinmiyor: verilmedi`] });
    }
    case "kismi":
      return arsivBilgisiEkle(canli, { notlar: [KISMI_KANUN_NOTU] });
    case "madde_yok":
      return arsivBilgisiEkle(canli, { notlar: [`arşivde madde ${hedef.madde} bulunamadı: arşivde bulunmamak yokluk kanıtı değildir`] });
    case "seri_belirsiz":
      return arsivBilgisiEkle(canli, { notlar: [`arşivdeki ${hedef.no} numaralı kaydın istenen seriden (tertip) olduğu doğrulanamadı: numara 1960 öncesi ve sonrası iki ayrı kanunu gösterebilir, kayıt sunulmadı`] });
    case "imlec_uyusmadi":
      return arsivBilgisiEkle(canli, { notlar: [IMLEC_NOTU] });
    case "hata":
      return arsivBilgisiEkle(canli, {
        uyarilar: [`arsiv_kolu_hata/${s.sebep === "zaman_asimi" ? "zaman_asimi" : "beklenmeyen"}`],
        durum: { kaynak: ARSIV_KAYNAGI, durum: "erisilemedi", sebep: s.sebep, toplam: null },
      });
    case "bulundu": {
      // Madde canlıdakiyle aynı kurallarla ayıklanır (dipnotlar, sonraki maddenin kenar başlığı). İmlecin özeti arşiv kolununkidir: sonraki sayfada o karşılaştırır.
      const ayiklama = hedef.madde === undefined || s.ayiklama === null ? null : tamMetindenAyikla(s.ayiklama.tam, hedef.madde);
      const madde = ayiklama?.tur === "bulundu" ? ayiklama : null;
      if (madde !== null) gidis.kanundaki = kanundakiNo(maddeNoCoz(hedef.madde)!, madde);
      const dipnotlu = madde === null ? { metin: s.metin, notlar: [] } : dipnotluMadde(madde.metin, maddeninDipnotlari(madde, s.ayiklama!.tam), "arşiv kopyasında belirlenemedi");
      const belge: Belge = { kunye: s.kunye, mime: "text/plain", metin: dipnotlu.metin, ham_sha256: s.ham_sha256, ham_b64: null, uyarilar: [] };
      const cikti = belgeGorunumu(belge, "ana", { depth: derinlikSec(g, hedef.madde !== undefined), sorgu: g.sorgu, max_tokens: g.max_tokens, devam_imleci: g.devam_imleci, json_azami: ctx.gorunumAzami });
      const { gorunum, uyarilar: derinlikUyarilari, notlar: derinlikNotlari, iskelet, secim } = cikti;
      gidis.ciktilar = [cikti];
      const ozut = ozutNotlari(secim, s.kunye, hedef.tur, hedef);
      const eskiyebilir = GUNCEL_TUTULMAYANLAR.has(hedef.tur);
      const uyari = [...canli.uyari, "bayat_veri", ...derinlikUyarilari, ...ozut.uyarilar];
      const adressiz = eskiSeriKanunuMu(s.kunye);
      const adas = g.tr_uri !== undefined ? undefined : KAYNAKTA_ORTAK_NOLAR.has(hedef.no) ? "1960 öncesi" : adressiz && KAYNAKTA_OLMAYAN_ADAS.has(hedef.no) ? `${KAYNAKTA_OLMAYAN_ADAS.get(hedef.no)} tarihli` : undefined;
      const baskasiOlabilir = madde?.siraDisi === true || madde?.belirsiz === true || adas !== undefined;
      const bekleyenler: MaddeliBekleyen[] =
        hedef.madde === undefined
          ? tamMetinBekleyenleri(s.metin, baslikAdi)
          : madde === null
            ? []
            : maddeninDipnotlari(madde, s.ayiklama!.tam).dipnotlar.flatMap(bekleyenleriOku).map((b) => ({ ...b, madde: bekleyenMaddeAdi(yanittakiAd(hedef.madde!, madde.oburYazim)) }));
      const bekleyen = bekleyenNotlari(bekleyenler, bugunAl(ctx));
      uyari.push(...bekleyen.uyarilar.filter((u) => !uyari.includes(u)));
      const fikra = istenenFikra(madde?.metin ?? s.metin, hedef, { mulga: false, eksik: false, eski: true, kanun: hedef.tur === "kanun", baskasiOlabilir });
      if (fikra?.uyari != null) uyari.push(fikra.uyari);
      if (baskasiOlabilir) uyari.push("eslesme_belirsiz");
      if (s.kunye.tamlik === "kismi" || eskiyebilir) uyari.push("metin_eski_olabilir"); // önceki sürümde madde listesinden yazılmış olabilir, kayıt bunu söylemez (1512 m.157)
      const notlar = [
        ...canli.sorgu_yorumu.notlar,
        gidis.bekleyenler[0]?.tarandi === true
          ? `canlı metin okundu, madde içinde bulunamadı: kaldırılmış olabilir; aşağıdaki, ${s.kunye.alinma_zamani == null ? "alınma tarihi bilinmeyen" : `${gunYaz(s.kunye.alinma_zamani)} tarihli`} arşiv kopyasıdır`
          : `canlı kaynaklardan alınamadı (${canli.sebep ?? "bilinmiyor"}): belge arşivden döndü (${s.kunye.kaynak_kolu ?? "arsiv_sicak"}, alinma_zamani ${s.kunye.alinma_zamani ?? "bilinmiyor"}); canlı kaynakça doğrulanmadı ve güncel olmayabilir`,
        ...(s.kunye.tamlik === "kismi" ? ["arşivdeki kayıt kısmi: yalnız istenen madde sunuldu; madde metni eksik ya da eski olabilir"] : []),
        ...(g.gerekce === true ? ["gerekçe arşivde tutulmaz: yalnız ana metin döndü"] : []),
        ...(fikra === null ? [] : [fikra.not]),
        ...(adas === undefined ? [] : [`${hedef.no} numarasını ${adas} başka bir kanun da taşıyor; dönen metin: ${kisaAd(s.kunye.ad)}`]),
        ...(eskiyebilir ? [arsivTarihiNotu(s.kaynak, s.ayiklama?.tam ?? s.metin, bugunAl(ctx))] : []),
        ...(hedef.tur === "yonetmelik" ? [`${hedef.no} numaralı arşiv kaydı: «${kisaAd(s.kunye.ad)}»; aynı numarayı başka bir yönetmelik de taşıyabilir, adını denetleyin`] : []),
        ...(madde === null ? [] : ayiklamaNotlari({ tur: hedef.tur, no: hedef.no, madde: hedef.madde!, adressiz }, madde, metindeAyni(s.ayiklama!.tam, madde))),
        ...dipnotlu.notlar,
        ...bekleyen.notlar,
        ...(iskelet ? [TAM_METIN_IPUCU] : []),
        ...derinlikNotlari,
        ...ozut.notlar,
      ];
      return zarfKur({
        durum: "sonuc_var",
        uyari,
        kaynaklarDurumu: [...canli.kaynaklar_durumu, { kaynak: ARSIV_KAYNAGI, durum: "tamam", sebep: null, toplam: null }],
        sorgu: canli.sorgu,
        notlar,
        maddeler: madde === null ? canli.sorgu_yorumu.maddeler : [yanittakiAd(hedef.madde!, madde.oburYazim)],
        toplam: 1,
        belgeler: [gorunum],
        simdi: saatAl(ctx).simdi(),
      });
    }
  }
}

// --- karar dağılımı ---

/** Sayıma ayrılan süre: madde metni ondan çok beklemez. */
const DAGILIM_BUTCESI_MS = 1_500;
/** Metni isteyen her çağrı öder: tablo kısadır, kalanı okuyucu tür başına toplar (on ikiden çok tür varsa tür başına bir satır kalır). Bütün tablo `karsi_tez_tara`nın `dagilim` bölümündedir. */
const DAGILIM_SATIRI = 12;

/**
 * Maddenin sayımı ya da neden yazılamadığı (`neden`). Asla fırlatmaz. `ad`: maddenin yanıttaki adı; harfi `kanundaki` yazımından alınır, çünkü `tr://` adresi `I` ile `İ`yi ayırmaz. Kararın «muvakkat» yazımıyla andığı
 * madde sayımda ayrı anahtardır; aynı karar iki yazımı da taşıyabildiğinden iki sayı toplanmaz, kapsamda söylenir.
 */
async function maddeninDagilimi(ctx: FederasyonBaglami, kunye: BelgeGorunumu["kunye"], kanun_no: string, ad: MaddeNo, kanundaki: MaddeNo | null): Promise<KararDagilimi | { neden: string }> {
  if (kunye?.tip !== "mevzuat" || !(kanunMu(kunye) || mulgaAsilTuru(kunye) === "kanun")) return { neden: "dağılım yalnız kanun maddeleri için sayıldı" };
  const ortak = ortakNumaraSozu(kanun_no);
  if (ortak !== null && !guncelKanunTertibiMi(kunye.tertip)) return { neden: ortak }; // serisi okunamayan metin de güncel kanunun sayılmaz
  const ab = ctx.ekArsiv ?? arsivAl(ctx);
  if (ab === null) return { neden: "arşiv kapalı" };
  const cekinceler = [
    ...(kanundaki?.onek === "muvakkat" && ad.onek !== "muvakkat" ? [`Madde kanunda «${maddeNoYaz(kanundaki)}» diye yazılıdır; onu yalnız bu yazımla anan kararlar sayıya girmez.`] : []),
    ...(ortak === null ? [] : [`${ortak}.`]),
  ];
  const oku = async (): Promise<KararDagilimi | { neden: string }> => {
    const sayim = await sayimBilgisi(ab);
    if (sayim === null) return { neden: "arşivdeki kararların madde sayımı henüz yapılmadı" };
    const d = await maddeDagilimi(ab, sayim, { kanun_no, madde: maddeNoYaz({ ...ad, harf: (kanundaki ?? ad).harf }) }, {}, DAGILIM_SATIRI);
    return { ...d, kapsam: [d.kapsam, ...cekinceler, ...KAPSAM_SINIRLARI].join(" ") };
  };
  try {
    return await butceyle(ab, oku, DAGILIM_BUTCESI_MS, () => {
      dagilimGunlugu(ab, "zaman_asimi");
      return { neden: "sayım süresinde okunamadı" };
    });
  } catch (hata) {
    dagilimGunlugu(ab, sayimHatasi(hata) ?? "hata");
    return { neden: "sayım okunamadı" };
  }
}

/** Yalnız sabit neden (`zaman_asimi`, sayımın hata adı, `hata`): kanun, madde ve başka hatanın iletisi yazılmaz. */
function dagilimGunlugu(ab: ArsivBaglami, neden: string): void {
  try {
    gunluk(ab, "karar_dagilimi_hata", { neden });
  } catch {
    // günlük yazılamadı: madde yine döner
  }
}

/**
 * Tek maddenin ilk sayfasında ana belgeye `karar_dagilimi`. `null` alanın nedeni nottadır: sessiz kalsaydı «maddeyi anan karar yok» diye okunurdu. Birden çok işi tek yanıta sığdıran çağrıda (`ctx.gorunumAzami`) alan da
 * notu da yoktur: belgenin payı künyesiyle metnine göre hesaplanmıştır.
 */
async function dagilimEkle(ctx: FederasyonBaglami, gidis: Gidis, g: MevzuatGetirGirdisi, hedef: MevzuatHedefi, zarf: Zarf): Promise<Zarf> {
  const [ana, ...oburleri] = zarf.belgeler;
  if (zarf.durum !== "sonuc_var" || ana === undefined || ana.kunye?.tip === "rg" || hedef.madde === undefined || g.devam_imleci !== undefined || ctx.gorunumAzami !== undefined) return zarf;
  const d = await maddeninDagilimi(ctx, ana.kunye, hedef.no, maddeNoCoz(zarf.sorgu_yorumu.maddeler?.[0] ?? hedef.madde)!, gidis.kanundaki);
  const ekli = (karar_dagilimi: KararDagilimi | null): Zarf => ({ ...zarf, belgeler: [{ ...ana, karar_dagilimi }, ...oburleri] });
  return "neden" in d ? notluZarf(ekli(null), [`karar_dagilimi yok: ${d.neden}; karar yok demek değildir`]) : ekli(d);
}

/**
 * `tr://rg/…`: Resmî Gazete kalemi mevzuat zincirine girmez, `tr://` kaynağının okuyucusu (`rgKalemZarfi`) açar; istekleri ve hız sınırı onunkidir. Kalemde karşılığı olmayan alan yok sayılmaz, reddedilir.
 */
async function rgMetniGetir(ctx: FederasyonBaglami, g: MevzuatGetirGirdisi, adres: RgKalemiAdresi, resimler?: ResimIstegi): Promise<Zarf> {
  const yersiz = (["mevzuat_no", "madde", "fikra"] as const).filter((alan) => g[alan] !== undefined).map((alan) => `${alan}: Resmî Gazete kaleminde kullanılmaz; yalnız tr_uri ile isteyin, metnin içinde aramak için sorgu yazın`);
  if (g.gerekce === true) yersiz.push("gerekce: Resmî Gazete kaleminde ayrı gerekçe belgesi yoktur");
  if (g.devam_imleci !== undefined) yersiz.push("devam_imleci: Resmî Gazete metni bölüm bölüm okunur; künyedeki sonraki_bolum adresini tr_uri'ye yazın");
  if (g.nereden === "arsiv") yersiz.push("nereden: Resmî Gazete kalemi yalnız canlı kaynaktan okunur");
  if (!rgAdresiGecerliMi(adres, istanbulZamani(saatAl(ctx).simdi()).slice(0, 10))) yersiz.push("tr_uri: Resmî Gazete adresinde tarih 1920-01-01 ile bugün (İstanbul) arasında olmalı, sıra ve mükerrer sınır içinde kalmalı");
  if (yersiz.length > 0) throw new GirdiHatasi(yersiz);
  const istek = { depth: g.depth ?? (g.sorgu === undefined ? "full" : "extract"), max_tokens: g.max_tokens ?? RG_MAX_TOKEN, ...(g.sorgu === undefined ? {} : { sorgu: g.sorgu }) } as const;
  if (resimler !== undefined && g.resim !== undefined) resimler.ilk = g.resim;
  return rgKalemZarfi(ctx, adres, istek, { ...g, depth: istek.depth, max_tokens: istek.max_tokens }, resimler);
}

export async function mevzuatGetirZarfi(ctx: FederasyonBaglami, girdi: unknown, resimler?: ResimIstegi): Promise<Zarf> {
  const g = girdiDogrula(MevzuatGetirGirdisi, girdi);
  const rg = g.tr_uri === undefined ? null : ayristir(g.tr_uri.trim());
  if (rg?.tur === "rg") return rgMetniGetir(ctx, g, rgAdresiCoz(rg.parcalar), resimler);
  if (g.resim !== undefined) throw new GirdiHatasi(["resim: yalnız Resmî Gazete kaleminde (tr://rg/…) kullanılır"]);
  const kanun = g.mevzuat_no === undefined || NUMARA_KALIBI.test(g.mevzuat_no) ? undefined : adiylaKanun(g.mevzuat_no);
  if (kanun === undefined) return numaraylaGetir(ctx, g);
  const zarf = await numaraylaGetir(ctx, { ...g, mevzuat_no: kanun.no });
  const { no, ad, obur } = kanun;
  const not =
    obur === undefined
      ? `mevzuat_no: ${g.mevzuat_no} = ${no} (${ad})`
      : `${g.mevzuat_no} burada ${no} sayılı ${ad} olarak açıldı; ${obur.no} sayılı ${obur.ad}'nu istiyorsanız numarasını yazın`; // adların hepsi «Kanunu» ile biter
  return notluZarf({ ...zarf, sorgu: { ...zarf.sorgu, mevzuat_no: g.mevzuat_no } }, [not]);
}

const TUFE_NOTU = 'TÜFE oranı: resmi_veri(kaynak:"tufe", sorgu:"<yenileme ayı ve yılı> kira")';
/** TBK m.344 kira artışının tavanını TÜFE'ye bağlar, oranı yazmaz: oranın nerede olduğu söylenir (kaynak etkinse). */
function tufeNotuEkle(ctx: FederasyonBaglami, hedef: MevzuatHedefi, zarf: Zarf): Zarf {
  const no = hedef.tur === "kanun" && hedef.no === "6098" && hedef.madde !== undefined ? maddeNoCoz(hedef.madde) : null;
  return no !== null && maddeNoYaz(no) === "344" && zarf.durum === "sonuc_var" && veriKaynaklari(ctx.manifestler).includes("tufe") ? notluZarf(zarf, [TUFE_NOTU]) : zarf;
}

/** `mevzuat_no` rakamdır: kısaltması çözülmüştür. `nereden` burada uygulanır: hangi kanunun açıldığını söyleyen not canlı kolun notu sayılmasın. */
const numaraylaGetir = neredenli(async (ctx, girdi) => {
  const g = girdi as MevzuatGetirGirdisi;
  const hedef = hedefCoz(g);
  if ("asama2" in hedef) {
    return aktifDegilZarfi({ kaynak: hedef.asama2, sorgu: { ...g, depth: derinlikSec(g, g.madde !== undefined) }, notlar: [`${hedef.asama2} adresleri Aşama 2'de bağlanacak`], simdi: saatAl(ctx).simdi() });
  }
  const butce = yeniButce(ctx);
  let gidis = new Gidis();
  let canli: Zarf | null;
  try {
    const onbellek = ctx.yanitOnbellegi ?? yanitOnbellegi();
    const canliCtx: FederasyonBaglami = g.gerekce === true || hedef.tur === "mulga" ? { ...ctx, arsiv: null } : ctx; // gerekçe ve mülga metin arşivde yoktur: isteğin yedeği yok
    canli = await zincir({ ...canliCtx, yanitOnbellegi: onbellek }, butce, gidis, g, hedef).catch((hata: unknown) => {
      if (onbellek.enEski === null) throw hata; // ör. `devam_imleci` önbellekteki eski metne uymadı: canlı metne uyabilir
      return null;
    });
    // Önbellek yalnız bulduğunu söyler: aranan orada çıkmadıysa ilk geçiş atılır, önbellekten gelen parçalar canlıdan alınır. Yokluk ya da kaynak hatası böylece hep canlı kanıta dayanır.
    if (canli === null || (canli.durum !== "sonuc_var" && onbellek.enEski !== null)) {
      const { liste } = gidis;
      gidis = new Gidis();
      gidis.liste = liste; // kaynak şimdi hiç yanıt vermezse numaranın kimin olduğunu önbellekteki liste söyler
      canli = await zincir({ ...canliCtx, yanitOnbellegi: canlidan(onbellek) }, butce, gidis, g, hedef);
    } else if (onbellek.enEski !== null && gidis.sonGecen !== null && gidis.sonGecen > istanbulZamani(onbellek.enEski).slice(0, 10)) {
      // Kopya alındıktan sonra yürürlüğe giren bir değişikliği işlememiş: canlıya sorulur. Canlıdan eksiksiz okunamazsa kopya, eski olduğunu söyleyen notuyla kalır.
      const yeni = new Gidis();
      yeni.liste = gidis.liste;
      const yeniden = await zincir({ ...canliCtx, yanitOnbellegi: canlidan(onbellek) }, butce, yeni, g, hedef).catch(() => null); // devam_imleci yeni metne uymayabilir
      if (yeniden?.durum === "sonuc_var" && yeniden.kaynaklar_durumu.every((k) => k.durum === "tamam")) [gidis, canli] = [yeni, yeniden];
    }
  } finally {
    butce.birak();
    for (const { kaynak, kimlik, ham, arsiv } of gidis.arsivlik) await hamArsivle(ctx, kaynak, kimlik, ham, arsiv); // istek girdi hatasıyla bitse de okunan belge arşive gider
  }
  const zarf = await arsivYedegi(ctx, gidis, g, hedef, canli);
  for (const { ana, kunye, yalnizHam } of gidis.bekleyenler) await hamArsivle(ctx, ana.kaynak, ana.kimlik, ana.belge, gidis.arsivKorunur || yalnizHam ? null : { kunye, tamlik: belgeTamligi(ana.belge) });
  const dar = hedef.madde === undefined;
  return metniSigdir(tufeNotuEkle(ctx, hedef, await gecisNotuEkle(ctx, g, hedef, await dagilimEkle(ctx, gidis, g, hedef, zarf))), gidis.ciktilar, ctx.gorunumAzami, { madde: dar, sorgu: dar && derinlikSec(g) !== "extract" });
});

export const mevzuatAra = guvenli("mevzuat_ara", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> =>
  zarfSonucu(aramayiSigdir(await mevzuatAraZarfi(ctx, girdi), "ifade, tur")),
);
export const mevzuatGetir = guvenli("mevzuat_getir", async (girdi: unknown, ctx: FederasyonBaglami): Promise<CallToolResult> => {
  const resimler: ResimIstegi = { parcalar: [] };
  const sonuc = zarfSonucu(await mevzuatGetirZarfi(ctx, girdi, resimler));
  sonuc.content.push(...resimler.parcalar); // zarf ilk öğededir ve değişmez; base64 `structuredContent`e girmez
  return sonuc;
});

export const MEVZUAT_ARA_TANIMI = {
  title: "Mevzuat ara",
  description:
    "Türk mevzuatını (kanunlar ve diğer türler) Bedesten'de (Adalet Bakanlığı) arar. ifade ya da mevzuat_no zorunludur. " +
    "Konu da yazabilirsiniz (örn. kıdem tazminatı): eşleşen maddeler eslesen_maddeler'dedir; kanunuyla yazılırsa (örn. TBK kira bedelinin tespiti) ilk sonuç o kanundur. " +
    "Önce numara (mevzuat_no ya da '6098 sayılı …'), sonra mevzuat adları, ad bulunamazsa belge metinleri aranır; metin sonuçları ifadeyi yalnız anan belgeler olabilir. " +
    "Nerede arandığını arama_yolu notu (sorgu_yorumu.notlar) söyler. " +
    "Madde araması arşivdedir ve yalnız 1. sayfada çalışır: ifade bir konuyu (yalnız ya da kanunuyla) anlatıyorsa, canlı arama hiç künye vermezse ya da icerik=true ise. Künyeye eslesen_maddeler eklenir, en iyisi önce " +
    "(madde_no, madde tr_uri'si …/m<n>, …/gecici-m<n> [53/Ç gibi Türkçe harfli maddelerde null], kısa alıntı, skor: canlı sıralamayla karşılaştırılmaz). " +
    "mevzuat.gov.tr yedektir: yalnız Bedesten de arşiv de sonuç vermezse sorulur (tur verilmezse yalnız Kanun). " +
    "Sıra: adında ifade geçenler (en çok 3), eşleşen maddesi olanlar, öbürleri. " +
    "yakin_maddeler (varsa) konuya yakın olabilecek maddelerdir: eşleşmiş sayılmaz, metnini açmadan dayanak göstermeyin. " +
    "Arşivden gelen künyede kaynak_kolu, alinma_zamani ve " +
    "tamlik (tam ya da kismi) görünür; arşiv metnine güncel denemiyorsa ya da canlı kaynaktan yanıt yoksa bayat_veri uyarısı gelir (agent_action_hint en az proceed_with_caveat): mevzuat_getir ile doğrulayın. " +
    "Yürürlükten kaldırılmış mevzuatın künyesi tr://mulga/<no> adresini taşır (yalnız bunlar için tur=Mülga); aynı numaralı yürürlükteki kanundan ayrı kayıttır. " +
    "Kanun serisi: Kanun numarası 1960'ta yeniden başladı; tr_uri (tr://kanun/<no>) yalnız güncel seriyi (resmî Düstur, tertip 4–5) gösterir. 1960 öncesi (tertip 1–3) ya da tertibi okunamayan Kanun künyesinde " +
    "tr_uri null olur: o kanunu mevzuat_no ile çağırın (numara güncel bir kanunda da varsa önce o döner), numaradan adres türetmeyin. Tertibi hiç okunamayanda ayrıca uyari=tertip_bilinmiyor gelir (agent_action_hint en az proceed_with_caveat).",
  sema: MevzuatAraGirdisi,
} as const;

export const MEVZUAT_GETIR_TANIMI = {
  title: "Mevzuat metnini getir",
  description:
    "Mevzuat metnini getirir (çok madde için toplu_sorgu): madde verilirse o maddenin tamamı, sorgu verilirse sorguyla ilgili maddeler, ikisi de yoksa künye ve içindekiler döner (bütün metin: depth=full). " +
    'Ek, geçici ve mükerrer madde adıyla istenir: madde="geçici 3" ya da …/gecici-m3 ("3" Madde 3\'tür). ' +
    "mevzuat_no (Kanun numarası) ya da tr_uri zorunludur: tr://kanun/<no>[/m<madde>] ya da " +
    "yönetmelik, tebliğ, Cumhurbaşkanlığı kararnamesi ve KHK için tr://yonetmelik|teblig|cbk|khk/<mevzuat_no>[/m<madde>] (mevzuat_no mevzuat_ara sonucundakidir). " +
    "Resmî Gazete: tr://rg/<gün>[/M<n>]/<sıra>[/ek<k>][/b<k>]. " +
    "Aynı numarayı iki kanun (ör. 657) ya da iki yönetmelik taşıyabilir: eslesme_belirsiz notuna bakın; 1960 sonrası kanunu tr:// adresiyle isteyin. " +
    "Yürürlükten kaldırılmış mevzuat: tr://mulga/<no>[/m<madde>] (maddenin bütün eski metinleri, en yenisi önce); yürürlükte kaydı kalmamış kanun, KHK ve CBK isteğine de bu döner. uyari=mulga_mevzuat taşır: geçiş hükümleri bazı maddelerini uygulatabilir. " +
    "Yönetmelik ve tebliğ mevzuat.gov.tr'den, olmazsa Bedesten'den okunur: notta yazan günden sonrasını Resmî Gazete'de arayın. " +
    "Tek madde mevzuatın tam metninden ayıklanır; orada bulunamazsa madde listesinden alınır (eski olabilir: uyari=metin_eski_olabilir). Bedesten metni alınamazsa mevzuat.gov.tr kullanılır " +
    "(bedesten_metin_servisi_yok uyarısı). max_tokens ile bütçelenir, kesilirse devam_imleci döner. " +
    "Madde bulunamazsa durum=sonuc_yok YALNIZ tam kanıtla söylenir (ağaç ve tam metin taranmış, numara son maddeden büyük); harfli, ek ya da geçici maddede, aradaki numarada ve kanıt eksikse " +
    "durum=kaynak_erisilemedi, sebep=indeks_yok ve uyari=eslesme_belirsiz olur. " +
    "Arşiv yedektir (nereden ile değişir): canlı kaynaklar okunamazsa arşivdeki kopya döner; uyari=bayat_veri, agent_action_hint=proceed_with_caveat, " +
    "metin alinma_zamani tarihli. Kısmi arşiv kaydı yalnız o maddeyi isteyene tamlik=kismi ile sunulur. Kanun dışı türler önceden okunduysa arşivdedir; mülgada denenmez. " +
    "karar_dagilimi: kanun maddesini anan kararların sayısı.",
  sema: MevzuatGetirGirdisi,
} as const;

export function mevzuatAraclariniKaydet(server: McpServer, ctx: AracBaglami): void {
  aracKaydet(server, "mevzuat_ara", MEVZUAT_ARA_TANIMI, (girdi) => mevzuatAra(girdi, ctx));
  aracKaydet(server, "mevzuat_getir", MEVZUAT_GETIR_TANIMI, (girdi) => mevzuatGetir(girdi, ctx));
}

