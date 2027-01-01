// `kunye_dogrula` çekirdeği (Task 16): atıfları (karar ve kanun) kaynaklarda doğrular; sonuç `DogrulamaSonucu` listesi taşıyan dürüst bir zarftır.
//
// --- Üç değerli sonuç ---------------------------------------------------------------------------------------------------------
// `var`, `kunye_eslesir`, `alinti_eslesir`: `true | false | "bilinmiyor"`. DEĞİŞMEZ KURAL: `false` yalnız kesin kanıtla verilir; kaynak erişilemiyorsa,
// kaynağın dizini kanıt vermiyorsa ya da eşleşme belirsizse sonuç `"bilinmiyor"`dur (asla `false` değil).
//   - `var: false` + `bulunamadi`: yalnız sorulan kaynakların hepsi SAĞLIKLI ve kesin boş döndüğünde (sunucu tarafında süzen Bedesten; devre yeni açılmadı, kanarya
//     bozuk değil, sayfa kırpılmadı; öğe dönen ama eşleşmeyen parça da kanarya bozukken kanıt değildir) VE kaynak atfın karar yılını tama yakın içeriyorsa (`KAPSAM_YILI`, `YAYIM_GECIKMESI_GUN`).
//     Kaynak o günlerin kararlarını tam içermiyorsa ya da kurulu arşive bakılamadıysa `var: "bilinmiyor"` + `bulunamadi`: kaynağa bakıldı, kayıt yok, ama bu yokluk kanıtı değil (`kaynak_erisilemedi`den farkı: kaynak yanıt
//     verdi). `durum: aktif` olmayan kaynak sorulmaz ve kanıt zincirine girmez (`kunyeAramaPlani`). Bugün kapalı olan Yargıtay REST açılırsa: numara süzgecini İSTEMCİDE uygular
//     (`istemci_tarafi_suzme`), 0 sonucu yokluk kanıtı değildir (`indeks_yok`). `eslesme_belirsiz` (birden fazla kayıt), `indeks_yok`, `http_404`+`eslesme_belirsiz` →
//     `"bilinmiyor"`. Hüküm yalnız AYNI DAİREYE bakar:
//     aynı esas numarası başka dairelerde neredeyse her zaman vardır (canlıda 8–48 kayıt). Aynı esas VE karar numarası başka bir daire etiketiyle kayıtlıysa atıftaki ad
//     farklı yazılmış olabilir → `"bilinmiyor"` + `eslesme_belirsiz` (daire notuyla); `var:false` yalnız o esasta hiç kayıt yoksa ya da yalnız FARKLI karar numarası varsa.
//     Ad o mahkemenin bilinen dairesi ya da kurulu değilse de (`birimBiliniyorMu`: BAM, içtihadı birleştirme, "Yargıtay" + İDDK) yokluk söylenmez: `"bilinmiyor"` + `eslesme_belirsiz`.
//     "Kesin boş" (`parcaKesinMi`): kaynak hata vermedi; istemci süzmesi/tavan/kesik sayfa yok; kaynağın kovasında devre son 120 sn'de açılmadı (yakın engel);
//     kanaryası bozuk değil. Bu, öğe DÖNEN ama aranan kaydı içermeyen parça için de geçerlidir (karar esas araması ve kanunun `mevzuat_ara`sında aynı numaralı
//     Kanun-dışı kayıt): aksi hâlde sonuç `"bilinmiyor"` (kanun için + `eslesme_belirsiz`, `kaynaklar_durumu`nda `erisilemedi`). Madde ağacı da aynı koşullarla
//     (kayma, bozuk kanarya, kesik ağaç, yakın engel) güvenilmez sayılır.
//   - `var: true` + `kunye_uyusmaz`: aynı esas numarası ve daire ile kayıt VAR, ama atıftaki karar numarası ya da tarih kayıtla uyuşmuyor. Hüküm aynı kalır, not atıftaki kararın kaynakta
//     olmayabileceğini söyler (kaynak o günlerin kararlarını tam içermiyorsa nedeniyle: `kapsamEksigi`): ajan numarayı kayıttakiyle "düzeltmesin" (aynı esasta bozmadan önceki ve sonraki iki karar olabilir). Kayıttaki karar numarası atıftakine bir yazım hatası kadar
//     yakınsa (`numaraYakinMi`; tarihleri çelişmiyorsa) not bunu da söyler, bağlantı o kaydın değilse onu da (`yakinSozu`; numarası okunamayan kaydın notunda da). Yanlış «yakın» oranı: yerelde aynı esasta iki kararı
//     olan dosya yok; aynı dairenin aynı yıl başka gün verdiği kararlarda %0,71, gününe bakılmazsa %1,36; kurullarda %4,5 ve %9,2 (150 ve 172 kayıt). Karar metinlerinde aynı daire ve esasla iki ayrı karar numarası
//     anılan 3 yerin 3'ü de yazım hatasıdır (karar günü aynı).
//   - Karar numarası okunamayan kayıt (Danıştay'ın ara kararı: "-") atıftaki karar yerine geçmez (`numarasizlariAyir`). Tarihi atıfla çelişmiyorsa aday kalır: `var: "bilinmiyor"` + `eslesme_belirsiz` (kayıt
//     atıftaki kararın varlığını kanıtlamaz), bağlantı verilir, not okunamayan alanı söyler. Çelişiyorsa numarası okunan kayıt esastır (`kunye_uyusmaz`); öyle kayıt yoksa `var: "bilinmiyor"` + `bulunamadi`, bağlantı verilmez.
//   - `alinti_eslesir`: metin ALINDIYSA normalize alt dizi araması (`katla`: Türkçe harf katlaması ş→s ç→c ğ→g ı/İ→i …, harf/rakam dışı her şey tek boşluk,
//     "..." ile bölünmüş parçalar sırayla) TAM metin üzerinde yapılır. Metin alınamadıysa `"bilinmiyor"` + `metin_erisilemedi`. `alinti_yok` YALNIZ metin okunup
//     alıntı bulunamadığında verilir (gövdesi resim olan PDF'te verilmez: `govde-resim.ts`). Alıntı verilmediyse `"bilinmiyor"`, `hata_kodu` yok (istenmedi) ve karar METNİ ÇEKİLMEZ (yalnız künye çözülür).
//     Kaynak bir kararı iki kez kaydetmiş olabilir (`es_kimlikler`): alıntı ilk kaydın metninde bulunamazsa öbürünün metni de istenir (`oburMetinlereBak`), `alinti_yok` için hepsi okunmuş olmalıdır.
//     Alıntı metinden AYIKLANMAZ; yalnız açık `atiflar[].alinti` ile verilir. `true` alıntının metinde geçtiğini gösterir, bağlamını göstermez; yalnız karşı oyda ya da ek gerekçede geçiyorsa `true` kalır,
//     `karsi_oy_paragrafi` ve not düşer (`alintininGorusu`; bölümleri `hukum-ozeti.ts` okur). Bir sayının ortasından eşleşme sayılmaz
//     ("15.000 TL"nin içindeki "5.000 TL", "%1,5"in içindeki "%5"); hiçbir parçasında art arda üç sözcük olmayan alıntı hemen her metinde geçer: denetlenmez, `"bilinmiyor"` kalır ve metin çekilmez.
//   - `yururlukte`: yalnız hükmün yürürlükten kalktığı görüldüyse `"mulga"` (kanun atfı, aşağıda); başka her durumda `"bilinmiyor"` (Aşama 1'de doğrulanmaz, "yürürlükte" demek değildir).
//
// --- Karar atfı --------------------------------------------------------------------------------------------------------------
// Açık atfın daire adı ve Genel Kurul numarası önce normalleştirilir (`birimCoz`: "Danıştay 6. Daire" / "6. Dairesi" / "Altıncı Daire" → "6. Daire", "9. Hukuk Dairesi Başkanlığı" → "9. Hukuk Dairesi"; tanınmayan olduğu gibi
// kalır; `genelKurulNumarasi`: "2017/11-10" → "2017/10"). Metinde aynı karar tarihle anılıyorsa tarihsiz açık atıf o tarihi alır. Değişen her değer notta söylenir.
// URI `uret` ile kurulur (`tr://yargitay|danistay/<daire-slug>/<esas>/<karar>`). ALINTISIZ atıfta yalnız künye çözülür: künye önbelleği (bir not söyler) → arşivdeki birebir künye (`kararUcuz`) → canlı arama
// (`esastanCoz`); metin çekilmez. Alıntılı atıf (metin gerekir) `kararGetir` (Task 14: künye araması + metin) ile çözülür (`kararBul`). Arama planı ve eşleşme kuralı `federasyon.ts`'tekilerdir
// (`kunyeAramaPlani`, `eslesenKunyeler`). `esastanCoz` karar başına TEK aramadır: yalnız esas numarasıyla sorar, yanıt hem tam eşleşmeyi hem "aynı esas, başka karar no"yu taşır. Aynı esas numaralı
// atıflar yanıtı paylaşır. Kayıtlar sayfaya sığmadıysa (`toplam` > dönen öğe) tam künye ayrıca aranır; bu durumda "yok" hiç denmez.
// `kararGetir` kendi 50 sn bütçesini kurar (imzası bütçe almaz); bu çağrının paylaşılan bütçesi `Promise.race` ile uygulanır, bitince kalan atıflara gidilmez
// ve terk edilen zincir bekçiye yeni RPC göndermez (gözcü bütçe bittiyse `zaman_asimi`/`arac_butcesi` döner). Künyeyi
// zarftan değil bekçi arayüzündeki "gözcü"den okuruz (`gozcuKur`: `ctx.bekci`i saran ince bir dikiş; `ara` sonuçlarını ve `getir` denenip denenmediğini
// kaydeder): metin alınamasa bile künyenin çözülüp çözülmediği böylece kesin bilinir. Eşleşme kuralı `federasyon.ts`'teki `uriyeUyar`dır (`eslesenKunyeler` üzerinden; kopya yok).
// Sonuç (`KararBulgusu`) adrese göre önbelleklenir: aynı karardan birden çok alıntı tek aramayla doğrulanır.
//   1. `kararGetir` başarılı → `bulundu` (künye + tam metin).
//   2. Başarısız ama `getir` denendi → künye çözüldü, metin alınamadı → `bulundu` (metin yok).
//   3. Bir `ara` çağrısı hatalı ya da sebep `http_404`/`indeks_yok` değil → `erisilemedi` (kaynak hatası; asla "yok" değil).
//   4. Aramalar tamam ama tek eşleşme yok: aynı künyeyle tarihi farklı ≥ 2 kayıt → `belirsiz` (önbelleğe yazılmaz; aynı tarihli iki kayıt tek karardır); 0 eşleşme → `esastanCoz` (`kararGetir`in tam künye araması yinelenmez): kayıt bulunursa
//      `uyusmaz` (numarası okunamıyorsa `numarasiz`); kesin boşsa `yok`; kesin değilse `erisilemedi(indeks_yok…)`.
//
// --- Arşiv künye denetimi (Görev 12b, şerit E4; yalnız KARAR atfı, kanun atfı arşive sorulmaz) -------------------------------------------------
// Arşivdeki KÜNYE (`arsiv/kunye-kolu.ts`: sıcak `tr://` anahtarı, sonra soğuk künye dizini; metin okunmaz) iki yerde sorulur, adres başına bir yanıt alınır ve paylaşılır:
//   - Alıntısız atıfta canlıdan ÖNCE (`kararUcuz`): esas, karar, daire (ve verilmişse tarih) birebir eşleşen TEK künye yeter, canlıya gidilmez. Yetmeyen yanıt (yok, farklı tarih, birden fazla kayıt,
//     hata) zarfa yazılmaz; ilk hatadan ya da toplam `ARSIV_ONDEN_MS`ten sonra kalan atıflarda önden sorulmaz. Zaman aşımı ve D1 hatası yanıt sayılmaz: canlı kanıt vermezse aynı karar bir kez daha sorulur.
//   - Canlı bulgu `erisilemedi`, `yok`, `uyusmaz` ya da `numarasiz` ise SONRA (`arsivdenKunye`; alıntılı atıfta da): arşivde birebir künyesi olan karara kesin olumsuz hüküm verilmez. Canlı `bulundu` /
//     `belirsiz` ise canlı kanıt yeter, sonuç arşivsizle aynıdır. Uyuyan D1'i burada `ARSIV_UYANMA_MS` bekler; o da aşılırsa bu çağrıda arşive bir daha sorulmaz. Bilinen bedeli: hiç yanıt vermeyen
//     arşivde çağrı 3 yerine en çok 11 sn bekler; canlı da yavaşsa (20 atıf, istek başına 2,2 sn) üç atıf daha `butce_asildi` alır.
// Arşivden gelen olumlu bulgu `var: true` + `dogrulama_kaynagi: "arsiv"` olur (`arsivHukmu`: alıntı hiç doğrulanmaz, künye uyuşmazlığı `false` yapmaz, ipucu en az `proceed_with_caveat`). Arşivde
// BULUNMAMAK yokluk kanıtı DEĞİLDİR: `bulunamadi` yalnız CANLI sağlıklı kaynakların kesin boş yanıtıyla verilir. Arşive BAKILAMADIYSA (hata, zaman aşımı, okuma kotası, künyesi okunamayan kayıt) canlının bulduğu karar aynen geçer,
// "yok" ve "uyuşmuyor" ise kesinleşmez: karar arşivde olabilir → `var: "bilinmiyor"` (yoklukta + `bulunamadi`), not nedeni söyler. Arşiv kurulu değilse hüküm canlınındır. Canlı "yok" ya da "uyuşmaz" derken arşivde birbirinden farklı ≥ 2 künye varsa (`durum: "belirsiz"`) sonuç `var: "bilinmiyor"` + `eslesme_belirsiz` olur: arşivin
// varlık belirtisi `var: false`a (tek kayıtta `true`ya) çevrilmez. Canlı yol (`gozcuKur`) arşivsiz kalır: `kararGetir` arşivden metin sunmaz.
// Karar numarasının sahibi (Tur 5, E1; Tur 6): tam künyesi canlıda da arşivde (`yok`) de bulunmayan atıf için arşive bir kez de yalnız (daire, karar no) sorulur (`kararNosununSahibi`; Danıştay'da iki etiket aynı sorguda). Arşive
// bakılamadıysa sorulmaz. Canlının aynı esasta başka karar göstermesi (`uyusmaz`, `numarasiz`) atıftaki kararı bulmak değildir, o zaman da sorulur: yanlış yazılan esas çoğunlukla başka bir gerçek karara düşer (soğuk dizin,
// 2026-12-23, tek yazım hatası: büyük Yargıtay dairelerinde ve Hukuk Genel Kurulu'nda %74–88, 12. Ceza Dairesi 2021'de %18–21, Danıştay 10. Daire 2016'da %14–15; basamak eksikse büyük dairelerde %89–100).
//   - Kaydın esası atıftakine bir yazım hatası kadar yakınsa (`esasYakinMi`) ve tarihleri farklı değilse (birinin tarihi yoksa tarihe bakılmaz): `var: "bilinmiyor"`, `kunye_eslesir: false`, `kunye_uyusmaz`,
//     `dogrulama_kaynagi: "arsiv"`, `eslesme_belirsiz`, bağlantı kaydındır. Not iki esası yan yana yazar ve kaydın atıftaki karar olduğunun kanıtlanmadığını söyler.
//     Canlı aynı esasta başka kayıt gösterdiyse hüküm alanları ve bağlantı canlınındır, DEĞİŞMEZ: yalnız `eslesme_belirsiz` ve olasılıkları künyesiyle yazan not eklenir (`olasiliklariYaz`: esas ya da karar numarası yanlış yazılmış).
//     Yanlış «yakın» oranı (yerel 18.523 künye, aynı dairenin rastgele başka karar numarası): %0,16; karar yılı da aynıysa %0,45, esas yılı da aynıysa %0,74. Yılda az kararı olan kurullarda yüksektir (karar ve esas
//     yılı aynı çiftlerde Hukuk Genel Kurulu %5, Hukuk Daireleri Başkanlar Kurulu %21; küçük kümeler). Atıf tarih veriyorsa yakın çiftlerin %28'i yakın kalır (karar günü de aynı olanlar).
//   - Değilse hüküm ve bağlantı DEĞİŞMEZ, yalnız not düşer. Neden: Yargıtay dairelerinin karar numaraları neredeyse boşluksuzdur (ölçüm 2026-12-23: %95–100 dolu; Danıştay'da ölçülmedi), uydurma numara da gerçek bir
//     karara denk gelir. Not hangi alanın yanlış olduğunu söylemez: soru atfın dairesini doğru sayar, oysa yanlış yazılan daire de olabilir (o zaman iki numara da doğrudur).
//     Esası yakın kaydı yalnız tarih elediyse not tarihi de sayar. Canlı aynı esasta başka kayıt gösterdiyse hiçbir şey yazılmaz: «uyuşmuyor» notu zaten var.
//   - Ek soru gerçekte üç ardışık D1 gidiş dönüşüdür (kota ayırma, okuma, uzlaştırma) ve bütün sorular tek süreyi paylaşır: süre önce hükmü bu soruya bağlı atıflara (`yok`, `erisilemedi`), sonra yalnız not alacaklara
//     (`uyusmaz`, `numarasiz`) gider. Yetmezse önce notlar eksilir; hükme bağlı sorular da sığmazsa kalan atfın hükmü canlınınkidir.
//   - Kayıtların esası birbirinden farklıysa hiçbir şey söylenmez. Soru bütün hükümlerden SONRADIR: `var: false` yalnız yakın esasta `"bilinmiyor"` olur, başka hiçbir yolda değişmez.
//
// --- Kanun atfı --------------------------------------------------------------------------------------------------------------
// Bedesten `mevzuat_ara(mevzuat_no)` → kanunun tam metni (`mevzuat_metni` + `maddeAyiklaDetay`) → metinde yoksa ya da metin okunamadıysa `madde_agaci(mevzuat_id)` (`madde_no`, `maddeNoCoz` ile;
// "Madde 5" ön eki de tanınır) → orada da yoksa ve kaynakta varsa kaldırılmış hükümlerinin metni. Her adım yalnız öncekinde bulunamayan madde için atılır; aynı çağrıdaki bütün atıflar yanıtları
// paylaşır.
// Eski ve yeni kanun serisi numarayı paylaşabilir (657, 3201, 4483 …; tohumdaki 901 numaranın 14'ü): o numaradaki Kanun kayıtlarına sırayla bakılır, madde birinde varsa vardır
// (`eslesme_belirsiz` + not).
// Neden önce metin (canlıda ölçüldü, 22 Aralık 2026): ağaç her maddeyi taşımaz. Harfli, mükerrer, ek ve geçici maddenin düğümü yoktur; toplu başlıktaki maddelerin ("Madde 24 ilâ 59 –
// (Mülga …)") çoğu da yoktur: 1479'un 84 maddesinden 1'i, 506'nın 143'ünden 6'sı ağaçtadır. Düğümü olan maddenin kaldırıldığını da göstermez (506 m. 97). Tam metinde ölçülen kanunlarda 1'den son
// maddeye her numara bulundu, sonrası bulunmadı. İstek sayısı değişmez; en uzun kanunda (6102) 20 maddeyi ayıklamak 0,1 sn sürer.
// Ağaç metnin yedeğidir: metin alınamadığında madde oradan kanıtlanır, "yok" ise iki kaynağa da bakılmadan denmez. Eski sürümler yüzünden aynı numara ağaçta birden çok düğümde geçebilir;
// numarasız ve çocuksuz bölüm ("Diğer Bilgiler") olağandır.
// Kaldırılmış hükümler (canlıda ölçüldü, aynı gün): kaynak onları kanunun numarasını taşıyan ayrı bir kayıtta tutar (tür kodu `MULGA`, 124 kayıt; aynı `mevzuat_ara` yanıtında döner).
//   - Numarada yalnız o kayıt varsa kanun yürürlükten kaldırılmıştır (818, 765, 743, 6762, 1086, 1412 …): bulunan madde `var:true` + `yururlukte:"mulga"` olur. Ağacı boş
//     olabilir (1086): okunan metin yeter. Not "dayanak gösterilemez" DEMEZ: HMK geçici m. 3 1086'nın 427–444., 5320 m. 8 1412'nin 305–326. maddelerini bugün de uygulatır.
//   - Kanun kaydı da varsa kayıt, kanunun kaldırılan ya da DEĞİŞEN hükümlerini taşır. Yürürlükteki metnin tamamında olmayan madde oradaysa (2004 m. 179/b, 1475 m. 13/A) `"mulga"`dır; yürürlükteki
//     metin görülemediyse madde yine vardır ama `yururlukte` `"bilinmiyor"` kalır (2004 m. 150/d'nin de eski hâli oradadır).
//   - Belge başka bir kanunun olabilir (6570: bugün İstanbul Tahkim Merkezi Kanunu, belgesi 1955'in Gayrimenkul Kiraları Kanunu'nun): iki ayrı kanun gibi `eslesme_belirsiz` + not.
//   - Yürürlükteki metinde maddenin yerinde yalnız "(Mülga: …)" notu varsa da (`yalnizMulgaNotu`: 506 m. 26 ve 97, 1479 m. 24, 5434 geçici m. 104) `"mulga"`dır. Aynı numaralı iki kanunda madde
//     birinde kalkmış, öbüründe yürürlükte olabilir (657 m. 4, 3201 m. 11): kaldırıldı demek için hepsinin metni okunmuş olmalıdır. Metni okunamayıp ağaçta bulunan madde `"bilinmiyor"` kalır.
//   - Yerinde yalnız notlar kalmış ama kalktığı yazımlarından kesin okunmuyorsa (`hukumKalmamis`: 6083 m. 3, 3332 m. 6) `"mulga"` denmez: not "kalkmış ya da iptal edilmiş olabilir" der.
//   - `"mulga"` her durumda numarayı taşıyan kayıtların tamamının görülmesine dayanır, maddenin kalktığı ayrıca yürürlükteki metinlerin okunmasına. Sayfa kesik, kanarya bozuk ya da yakın engel varsa
//     veya metin okunamadıysa denmez: madde vardır, `yururlukte` `"bilinmiyor"` kalır, `eslesme_belirsiz` + not düşer.
// Anayasa Mahkemesi iptali (ek istek atılmaz; ikisinde de not + en az `proceed_with_caveat`, `yururlukte` `"bilinmiyor"` kalır: iptalin yürürlüğü ertelenmiş olabilir):
//   - Maddenin yerinde yalnız iptal notu kalmışsa (`iptalNotu`: 5651 m. 9, 4721 m. 187) not kararın tarihini ve numarasını yazar.
//   - Metin olduğu gibi durup iptali yalnız dipnot söylüyorsa (`iptalDipnotlari`: HMK m. 326) not dipnotun numarasını verir. Dipnot kaldırma notundaysa da söylenir, `"mulga"` kalır: 1136 m. 28–31'i
//     kaldıran hüküm iptal edilmiştir, kaynağın metni yine «Mülga» der.
// Madde bakılan kaynakların hiçbirinde yoksa:
//   - "Yok" yalnız hepsine bakılınca denir. Bir metin okunamadıysa (alınamadı, başlık taraması bitmedi, hiç madde başlığı yok) ya da ağaç GÜVENİLMEZSE (`ayristirma_kaymasi_olasi`, bozuk
//     kanarya, kesik yanıt: `toplam` > öğe ya da `sonuc_tavani_kesildi`, yakın engel, hiç numaralı madde yok) `bilinmiyor` + `kaynak_erisilemedi`.
//     Ayrık: ağaç yalnız BOŞSA (657 sayılı Harita kanunu) ve metin kanunun kendi yürütme maddesiyle bitiyorsa (`maddeDizini(metin).kanunSonu`: yerel tohumdaki 915 kanunun 898'i) son maddeyi metin tek
//     başına kanıtlar: ondan büyük düz numara o kanunda yoktur, not kanıtın metinden geldiğini söyler.
//   - Numara kanunun son maddesinden (bakılan kaynaklardaki en büyük numara) büyükse `var:false` + `bulunamadi`; not son maddeyi ve bakılan kanunun adını yazar (yanlış olan
//     çoğu kez kanun numarasıdır: "5327 sayılı TCK"). Aynı numaralı kanunların tamamı görülemediyse `bilinmiyor` + `eslesme_belirsiz`.
//   - Kanunun numarası atıfta yazmıyor, metnin başka bir cümlesindeki tanımdan geliyorsa ve aynı ad bugün başka bir kanunun adıysa (`tanimdanGelen`: 4077 / 6502) "yok" denmez:
//     `bilinmiyor` + `eslesme_belirsiz`; not iki kanunu da söyler. Maddesi kanunun yanında değil bir listenin ya da zincirin devamında yazılmış atıf da böyledir (`zincirdenGelen`: "6136 sayılı
//     Kanun'un 13. maddesinin 1. fıkrası, 62. maddesi": 62 TCK'nındır).
//   - Kaynak, aynı numaralı iki kanundan birini taşımayabilir (`ortak-numarali-kanunlar.ts`: 5602, 6326, 7338 …): "yok" ve "mülga" denmez, `eslesme_belirsiz` + not. Kaynakta o numarada yalnız
//     öbür kanunun kaldırılmış hükümleri varsa (6763) madde aranmaz bile.
//   - Metinde bulunan madde kanunun kendi sırasına oturmuyorsa (`siraDisi`: 3160 m. 50, metne eklenmiş başka bir kanunun maddesi) "var" da "yok" da denmez: `bilinmiyor` + `eslesme_belirsiz`.
//     Kaldırılmış hükümlerin belgesi sırasızdır, orada düz maddenin işaretine bakılmaz. Önekli madde orada `mevzuat_getir`in okuduğu gibi aranır (`mulgaMaddesi`): belge başka kanunların maddelerini de
//     taşır (818 geçici m. 1, 765 geçici m. 2). Bulunan metnin kanunun olduğu kesin değilse ya da bir bölümün listesi maddeyi sayıp metnini taşımıyorsa yine hüküm verilmez (`mulgaKuskusu`).
//   - Önekli maddeye (ek, geçici, muvakkat, mükerrer; ortak kuralları `araclar/onekli-madde.ts`) "yok" denmez: kanunun sonuna her değişiklikte eklenir, kaynak günler sonra işler. Ağaçta düğümü olmadığından ağaç
//     sorulmaz. Metinde yoksa `bilinmiyor` + `bulunamadi`; not kanunun o önekli son maddesini ve metne işlenmiş son değişikliği söyler (kaldırılmış kanunda söylemez: belgenin son maddesi başkasının olabilir).
//     Aynı ad yalnız kaldırılmış hükümlerin belgesindeyse `eslesme_belirsiz` + belgenin adresi. Tek ayrık: kanunun son maddesinden büyük `mükerrer N` düz maddenin kuralına uyar. Yürütme maddesinden sonra
//     duran önekli madde (işlenemeyen hükümler) kanunun sayılmaz: `siraDisi`.
//   - Numara aralık içindeyse (ek ya da geçici madde olabilir, farklı numaralandırılmış ya da numarası kaynakta bozuk olabilir: 818 m. 71) ya da madde harfliyse `bilinmiyor` + `eslesme_belirsiz`. Harfsizi varsa not,
//     harfin bent (6831 m. 2/B) ya da maddenin yürürlükten kalkmış olabileceğini söyler.
// Kanunun ne yürürlükteki ne mülga kaydı varsa `var:"bilinmiyor"` + `bulunamadi` (kapsam dışı yıldaki karar gibi): kaynak bütün kanunları taşımaz (3182, 4389 ve 5680 yoktur).
// Bakılan kanunların kaynaktaki adı tek genel notta, kanun başına bir kez yazılır ("Bakılan kanunlar: 5237 TÜRK CEZA KANUNU; …"): `var:true` tek başına yanlış numarayı gizler (5327 sayılı
// kanunun da 3. maddesi vardır ama "TCK" değildir). Adı kendi notunda geçen kanun (kaldırılmış, adaşlı ya da son maddesi aşılmış) yinelenmez.
// Madde var ve FIKRA verilmişse fıkra, maddenin tam metindeki hâlinde aranır (`araclar/fikra.ts`; ne dediğine bakılmaz, kanun atfının alıntısı yoktur):
//   - Fıkraları numaralı ve kesin ayrılan maddede varsa `kunye_eslesir:true`. Yerinde yalnız değişiklik notu kalmışsa (`(4) (Mülga: …)`) yine `true` + not + en az `proceed_with_caveat`; `yururlukte` `"bilinmiyor"` kalır.
//   - Yoksa `var:true`, `kunye_eslesir:false` + `kunye_uyusmaz`; not son fıkrayı söyler. Önbellekteki metinle denmez, canlısı okunur. Madde başka bir kanunun olabiliyorsa (numarayı iki kanun taşıyor, kayıtların tamamı
//     görülemedi, `tanimdanGelen`, `zincirdenGelen`) `"bilinmiyor"` + `eslesme_belirsiz`: madde düzeyindeki «yok» kuralı.
//   - Kesin ayrılamıyorsa (numarasız madde: 6098; sıra bozuk; yalnız ağaçta ya da kaldırılmış hükümlerin belgesinde bulunan madde; yerinde yalnız not kalan madde) `"bilinmiyor"` + `fikra_duzeyi_desteklenmiyor` + not.
//
// --- Hükmün metni (Tur 31) ---------------------------------------------------------------------------------------------------
// Maddesi bulunan atfın sonucu `hukum` taşır: fıkra kesin ayrıldıysa o fıkranın, yoksa maddenin metni (`HUKUM_AZAMI`; çağrı toplamı `HUKUM_TOPLAM`, dolunca kalanlar yazılmaz ve not adlarını sayar).
// Metin o çağrıda zaten okunan tam metindendir, ek istek yoktur. Metni kesin olmayan hükümde (ağaçta bulunan, aynı adlı başlıkların hangisi olduğu bilinmeyen, okuması eksik kalan) alan yazılmaz.
// `toplu_sorgu` satırına girmez (`AcikAtifBilgisi.hukumsuz`): yanıtının yeri sınırlıdır.
//
// --- Yönetmelik ve tebliğ atfı (Tur 31) ----------------------------------------------------------------------------------------
// Açık `{ tur: "mevzuat", tr_uri, fikra? }` atfı ya da metindeki «<Ad> Yönetmeliği m. N» doğrulanır (`duzenlemeleriIsle`). Metindeki ad `mevzuat_ara`nın ad aramasında katlanmış hâliyle TEK kayda birebir
// uymalıdır; madde `mevzuat_getir`in yolundan (`mevzuatGetirZarfi`: mevzuat.gov.tr seçimi dâhil) okunur. Yönetmelikte "yok" hiç denmez. Doğrulanamayan metin atfı sessiz kalmaz: `ayiklanamayan_atif_olasi` + adıyla not.
// Çağrı başına en çok `DUZENLEME_SINIRI` ayrı yönetmelik/tebliğ; `BELGE_SINIRI` ve 50 sn bütçe de geçerlidir.
//
// --- İşleme sırası ve sınırlar ------------------------------------------------------------------------------------------------
// Sonuç sırası girdi sırasıdır, İŞLEME sırası değil (`atiflariIsle`): önce önbellek ve arşiv, sonra kanunlar (yürürlükteki kaydı önbellekte olanlar önde: `kaynak-onbellek.ts`), sonra alıntısız kararlar, en son alıntılı kararlar. Neden: Bedesten karar araması ve metni
// (`ara`, `getir`) aynı dar sınırı harcar (ölçüm 2026-12-22: ≈ 6 istek birikir, dakikada ≈ 3 dolar); mevzuat işlemleri harcamaz. Atıflar tek tek işlenir: bütçe dolunca kovada artık iş kalmaz.
// Çağrı başına en çok 20 AYRI kanun ya da karar ve 50 sn (`yeniButce`; `birak()` finally'de). İlk 20 belgenin bütün atıfları işlenir: bir kanunun 25 maddesi tek metin okumasıdır. Fazlası ya da bütçe
// dolduktan sonrası: `"bilinmiyor"` + `butce_asildi` (bekçiye gidilmez).
// Bir karar isteği `hiz_siniri` alırsa (bekçinin yerel reddi ya da kaynak) kalan karar istekleri HİÇ gönderilmez: kaynağa gitmeden çözülemeyen atıf `kaynak_erisilemedi` alır (arşiv birleştirmesi işler).
// İki durumda da TEK not hangi atıfların (`atif_N`) yeniden sorulacağını sayar. Süre, devre açıksa kapanmasına kalandır ve neden onu açan sebeptir (`BekciDurumu`: `acik_kadar`, `acan_sebep`; çağrının
// süresi dolmuş olsa da okunur: `devreDurumu`); kaynağın kendi engelinde (429, son 120 sn'de açılmış devre) en az iki dakika, bekçinin kendi reddinde ve süre bitince bir dakika. Yalnız toplu çağrının kendi
// istek payı bittiyse (`toplu/pay.ts`) not «hemen» der: kaynağın sınırı dolmamıştır, sonraki çağrı yeni payla başlar. Yakın engel yüzünden kesinleşmeyen kanun atfı da bu listededir.
//
// --- Zarf ----------------------------------------------------------------------------------------------------------------------
// Atıf işlendiyse `durum: sonuc_var` (sonuçlar DogrulamaSonucu'dur; zarf şeması `kaynak_erisilemedi` altında içerik yasaklar ve kaynak sorunu atıf başına
// `kaynak_erisilemedi` hata koduyla taşınır). Atıf yoksa `sonuc_yok`. `kaynaklar_durumu` çağrı boyunca dokunulan her kaynağın en kötü durumudur.
// `agent_action_hint` = `ajanIpucu(...)` ve en az `proceed_with_caveat`: herhangi bir `bilinmiyor` (var/künye/istenen alıntı), yürürlükten kaldırılmış hüküm, `metin_erisilemedi`,
// `butce_asildi` ya da (metin verilip) hiç atıf ayıklanamaması durumunda. Kesin olumsuz bulgu (`var:false`, `kunye_eslesir:false`, `alinti_eslesir:false`)
// `olumsuz_bulgu_var` uyarısını ekler (CAVEAT: sahte atıf yakalayan araç bulguyla çelişen "otomatik devam" demesin); metinde atıf olabilecek ama ayıklanamayan
// `YYYY/N` numaraları ve kanunu tanınmayan ya da kanununa bağlanamayan madde ("aynı Kanun'un 5. maddesi", "BK m. 41") `ayiklanamayan_atif_olasi` uyarısını ekler (doğrulanan liste eksik
// olabilir; her birinin sayısı kendi notundadır). İki kod da üç tarafta kayıtlıdır (zarf.py, şema, tipler.ts).
// Atıf notu `atif_N: …` biçimindedir; aynı sözü taşıyan notlar tek notta toplanır (`atif_3, atif_7: …`, `notlariTopla`).
// `sorgu` girdinin ÖZETİdir (metnin ilk 250 karakteri + uzunluk, atıf sayısı + ilk 5 atıf); sonuçlardaki alıntı en çok 120 karakterdir (yanıt şişmez). Kısaltılan alıntı `…` ile biter ve
// geri sorulursa sondaki kısım denetlenmez: bir not özgün alıntıyı ister; `…` ile başlayan ya da biten alıntı "yalnız yazılan kısım denetlendi" notu ve `proceed_with_caveat` alır.
// `atif.metindeki`: metinden ayıklanan atfın çıkarıldığı söz (`AtifAyiklamaSonucu.yerler`, en çok 120 karakter); ayıklayıcı maddeyi yanlış kanuna bağladıysa ajan bunu sözden görür. Açık
// atıfta (aynısı metinde de olsa) yazılmaz, girdide gelirse atılır (`sozleriAt`), günlüğe yazılmaz.
//
// --- Zarfta görünmeyen ayrımlar (`kunyeDogrulaDetay`; yalnız `toplu_sorgu` okur) -----------------------------------------------------
// Araç yanıtı bunlardan hiç etkilenmez. Tutmayan atfın yerine aday aranabileceğini söyleyen işaret (`adayAranir`) olumlu listedir: kuşkuda konmaz, çünkü aday düzeltilecek atfın yerine başka karar koydurur.
//   - «Yok» (`var: false`): hükmün kendi koşulları yeter. «Uyuşmuyor»: ayrıca yanıt esasın bütün kayıtlarını taşımalı (`parcaEksigi`), atıftaki esas ve karar numarası başka bir dairede de kayıtlı olmamalı
//     (`baskaDaireNotu`: yanlış olan dairedir) ve dönen her kayıt kesinlikle başka karar olmalıdır (`baskaKararMi`: numarası okunuyor, yakın değil, günü atfınki değil).
//   - Arşiv kuruluysa karar numarasının arşivdeki sahibi de sorulmuş olmalıdır (`kararNosununSahibi`). Sorulamadıysa işaret yoktur, neden döner (`yarimKalan`); arşiv o günü kapsamıyorsa işaret kalır, ayrıca söylenir
//     (`esasDenetlenemedi`).
//   - Kanunda ad da okunur: atıfta yazan ad bakılan kanununkiyle açıkça uyuşmuyorsa (`kanun-adi-uyumu.ts`) aday aranmaz, bulunan madde `ihtiyat`a girer.

import { z } from "zod";

import { bekleyenMaddeAdi, bekleyenleriOku, bekleyenNotlari, type Bekleyen } from "./araclar/bekleyen";
import { dipnotlariBul } from "./araclar/dipnot";
import { fikraBul } from "./araclar/fikra";
import { mevzuatGetirZarfi } from "./araclar/mevzuat";
import { duzImleriAyracla, kenarBasligi, sonrakiBasliklariAt } from "./araclar/kenar-basligi";
import { MADDE_ONEKI, maddeAyiklaDetay, maddeBasliklari, maddeDizini, maddeNoAyni, maddeNoCoz, maddeNoYaz, pyKirp, type BulunanMadde, type MaddeBasligi, type MaddeNo } from "./araclar/madde-ayikla";
import { mulgaKuskusu, mulgaMaddesi } from "./araclar/mulga-metin";
import { kanundakiNo, onekliNotlari, onekliYokNotu, yanittakiNo, yazimFarki, yokluguKanitlanabilir } from "./araclar/onekli-madde";
import type { ArsivBaglami } from "./arsiv/baglam";
import { ESKI_SERI_SON_NO } from "./arsiv/kanun-numarasi";
import { arsivdenKararKunyesi, arsivdenKararNoylaKunye, KUNYE_ARSIV_BUTCESI_MS, type ArsivEngeli, type ArsivKunyeSonucu, type KararNosununSahibi } from "./arsiv/kunye-kolu";
import { Atif, ATIF_METIN_AZAMI, atifAnahtari, atiflariAyiklaDetay, daireAnahtari, duzenlemeAtiflari, genelKurulMu, genelKurulNumarasi, KanunAtfi, KararAtfi, numaraAyir, type DuzenlemeAtfi, type MaddeAraligi, type TablodakiKanun } from "./atif-ayikla";
import { girdiCevirici } from "./girdi-donustur";
import { kisaltmadanNo } from "./mevzuat-adi";
import type { BekciDurumu, CagriIstegi } from "./bekci";
import { BEKCI_RETLERI, bekciReddi, gecici400, kapiHatasiMi, yanitsizlikNotu, type BekciReddi, type CagriDurumu } from "./bekci-reddi";
import { daireCoz, esasNormal, type CozulenDaire } from "./daire-normal";
import { desteklenmeyenAtiflar, desteklenmeyenNotu } from "./desteklenmeyen-atif";
import {
  arkaPlanda,
  ARSIV_YEDEKLI,
  arsivYedekliMi,
  arsivAl,
  bekciUcu,
  esasVeDaireyeUyar,
  eslesenKunyeler,
  girdiDogrula,
  kararGetir,
  kunyeAramaPlani,
  kunyeBulGuvenli,
  onbellektekiYanit,
  parcaKesinMi,
  parcalariCalistir,
  saatAl,
  tekCagri,
  yeniButce,
  type Butce,
  type FederasyonBaglami,
  type ParcaSonuclari,
  type PlanOgesi,
} from "./federasyon";
import { gorunmezsiz } from "./gorunmez";
import { aihmEtkinMi, uyusmazlikEtkinMi } from "./karar-sabitleri";
import { govdeEksikMi } from "./govde-resim";
import { arindir, gorusleriOku, kendiSozuMu, GORUS_ETIKETLERI, GORUSU_DEGIL, KENDI_SOZU_OLABILIR, YERI_AYRILAMADI, type AyriGorus } from "./hukum-ozeti";
import { adUyusmazligi, yazilanKanunAdi } from "./kanun-adi-uyumu";
import { arsivinSonGunu } from "./karsi-tez/aday";
import { alinmaYaz, canlidan, yanitOnbellegi, type YanitOnbellegi } from "./kaynak-onbellek";
import { KUNYE_TTL_SN, kunyeKaydet } from "./kunye-onbellek";
import { HEDEF_TUR_KODLARI, hedefTuruMu } from "./mevzuat-turleri";
import { ilkSozcuk, KAYNAKTA_OLMAYAN_ADAS } from "./ortak-numarali-kanunlar";
import { AramaSonucu, istanbulZamani, type Belge, type CagriSonucu, type DogrulamaSonucu, type KaynakSonucu, type MevzuatKunye, type Sebep, type Sonuc } from "./tipler";
import { ayristir, katla, mevzuatUri, slug, uret, type TrUri } from "./tr-uri";
import { trKucuk } from "./turkce";
import { ajanIpucu, ENGEL_PENCERESI_MS, engelYakin, zarflariBirlestir, Zarf, type AjanIpucu } from "./zarf";

// --- sınırlar ve girdi ---------------------------------------------------------------------------------------------------------

/**
 * Çağrı başına bakılan ayrı belge (kanun numarası ya da karar adresi) sayısı; sonraki belgelerin atıfları `butce_asildi`. Atıf sayısı sınırlanmaz (girdide en çok `ATIFLAR_AZAMI`), çünkü istek sayısını belge belirler.
 * İşlemci süresi (yerel ölçüm, 23 Aralık 2026): 6102'nin (856 bin karakter) 100 ayrı maddesi 0,7–0,9 sn, 20 maddesi 0,1–0,5 sn; 200 bin karakterlik 20 kararda 20 alıntı da 100 alıntı da 0,5–0,7 sn.
 */
export const BELGE_SINIRI = 20;
/**
 * Kaynağın (Bedesten) karar kapsamı: KARAR yılı bu yıl ya da sonrasıysa kaynak tamdır ve sağlıklı, kesin boş yanıt "böyle bir karar yok" demektir. `null`: hiçbir yıl yetmez.
 * Ölçüm (canlı, 2026-12-22; docs/olcum/2026-12-22-bedesten-hiz-ve-kapsam.md §2):
 *   - Yargıtay, kaynaktaki kararın o yıl karara bağlanan dosyaya oranı: 2009 %31 · 2010 %86 · 2011 %85 · 2012 %97 · 2013 %99,9 · 2017 %100,2 · 2021 %101,9. 2010–2011'de yedi karardan biri, 2012'de
 *     otuz beşte biri yoktur: eşik 2010 olsaydı gerçek karara "yok" denirdi.
 *   - Danıştay, kayıt sayısı: 2005: 557 · 2010: 469 · 2014: 291 · 2018: 2.619 · 2020: 25.301 · 2021: 67.887 · 2022: 73.166 · 2024: 90.820: küçük bir seçki. Gerçek 14 atfın yalnız 2'si bulundu: eşiksiz "yok"
 *     hükmü gerçek atıfların %86'sını uydurma gösterirdi.
 */
export const KAPSAM_YILI: Readonly<Record<KararAtfi["mahkeme"], number | null>> = { Yargıtay: 2013, Danıştay: null };
/**
 * Kaynak yeni Yargıtay kararlarını aylar sonra tamamlar: bu kadar günden yeni karar kaynakta yoksa "yok" denmez. Ölçüm (aynı belge §5, 2026-12-22), karar ayı → geçen yılın aynı ayına oranı:
 * Kasım 2026 %8 · Ekim %40 · Eylül %74 · Haziran %120 (Mayıs + Haziran geçen yılla aynı düzeyde). Altı ay önceki kararlar tamam, üç ay öncekiler eksik.
 */
export const YAYIM_GECIKMESI_GUN = 180;
/**
 * Canlıdan önceki arşiv sorguları toplam bu kadar sürünce kalan atıflar doğrudan canlıya gider: sorgu başına 2,7 sn süren arşiv, 20 atıflık çağrının 50 sn'sini tek başına bitirirdi. Canlıda
 * bulunmayan karar için arşive yine bakılır.
 */
export const ARSIV_ONDEN_MS = 10_000;
/**
 * Canlıdan SONRAKİ arşiv sorusu, arşiv bu çağrıda henüz yanıt vermediyse bu kadar bekler (öbür sorular `KUNYE_ARSIV_BUTCESI_MS`): hüküm bu yanıta bağlıdır ve uzun süre sorulmamış soğuk D1 ilk soruda
 * saniyelerce uyanır (canlı, 2026-12-23: sorgu 0,2 ms'nin altında, önden soru yine de 3 sn'yi doldurdu). Arşiv uyanınca olağan süreye dönülür: yavaş arşiv çok atıflı çağrının süresini bitirmesin.
 */
export const ARSIV_UYANMA_MS = 8_000;
/** Arşiv sorusu çağrının süresinden en az bu kadar önce biter: yanıt gelmezse canlının bulgusu süre dolmadan yazılabilsin. */
const ARSIV_SON_PAY_MS = 500;
/** Açık devreyi okumak için en uzun bekleme: okuma çağrının 50 sn'si dolduktan sonraya da kalabilir, yanıtı geciktirmesin. */
const DEVRE_OKUMA_MS = 1_000;

/** `metin` girdisinin en uzun hali (federasyon.ts'teki `METIN_AZAMI_KARAKTER = 250` ile karışmasın diye adı ayrıdır). */
export const KUNYE_METIN_AZAMI = 50_000;
/** Açık `atiflar` en çok bu kadardır; açık + metinden ayıklanan toplamı da bu sayıyı aşmaz (fazlası sonuçlara eklenmez). */
export const ATIFLAR_AZAMI = 100;
/** Yanıt boyutu: `sorgu` özetindeki metin başı, özetlenen atıf sayısı ve sonuçlardaki alıntı uzunluğu (karakter). */
const SORGU_METIN_AZAMI = 250;
const SORGU_ATIF_AZAMI = 5;
const SONUC_ALINTI_AZAMI = 120;
/** Kanun atfının sonucundaki alıntı en çok bu kadardır; çağrıdaki bütün alıntıların toplamı `MADDE_ALINTISI_TOPLAM`ı aşmasın diye çok atıfta kısalır (100 atıfta 90 karakter). */
const MADDE_ALINTISI_AZAMI = 300;
const MADDE_ALINTISI_TOPLAM = 9_000;
/** Sonuçtaki `hukum.metin` en çok bu kadardır; çağrının toplamı `HUKUM_TOPLAM`ı aşmaz. */
export const HUKUM_AZAMI = 700;
export const HUKUM_TOPLAM = 12_000;
/** Çağrı başına bakılan ayrı yönetmelik ve tebliğ sayısı. */
export const DUZENLEME_SINIRI = 5;
/** Doğrulanamayan metin atıflarından adıyla yazılanların sayısı. */
const DUZENLEME_AD_AZAMI = 5;
const HUKUM_NOTU = "hukum: bulunan hükmün metnidir; araç iddianın doğru olup olmadığına bakmaz, metni iddiayla karşılaştırın";
/** Notta aynen yazılan iptal ifadesi (ölçülen en uzunu 129 karakter). */
const IPTAL_NOTU_AZAMI = 200;

const MEVZUAT_ADRESI = /^tr:\/\/(yonetmelik|teblig)\/[0-9]{1,9}\/(?:(?:ek|gecici|mukerrer)-)?m[0-9]{1,6}(?:-[a-z]{1,2})?(?:\/f[0-9]{1,2})?$/;
/** Yönetmelik ya da tebliğ maddesi; kanun ve karar atıflarından ayrı tutulur (`Atif` onları tanımlar). */
export const MevzuatAtfi = z.strictObject({
  tur: z.literal("mevzuat"),
  tr_uri: z
    .string()
    .max(100)
    .regex(MEVZUAT_ADRESI, "tr_uri: yönetmelik ya da tebliğ maddesi olmalı (örn. tr://yonetmelik/20435/m14)")
    .refine((u) => ayristir(u.replace(/\/f[0-9]+$/, "")) !== null, "tr_uri: yönetmelik ya da tebliğ maddesi olmalı (örn. tr://yonetmelik/20435/m14)")
    .describe("Yönetmelik ya da tebliğ maddesinin adresi: tr://yonetmelik|teblig/<mevzuat_no>/m<madde> (mevzuat_no mevzuat_ara sonucundadır)."),
  fikra: z.number().int().min(1).max(99).optional().describe("Fıkra numarası."),
});
export type MevzuatAtfi = z.infer<typeof MevzuatAtfi>;
/** Girdideki ve işlenen atıf. */
type Oge = Atif | MevzuatAtfi;
const ogeAnahtari = (a: Oge): string => (a.tur === "mevzuat" ? `mevzuat|${a.tr_uri}|${a.fikra ?? ""}` : atifAnahtari(a));
/** Adresteki `/fN` fıkra alanına alınır. */
function mevzuatAtfiDuzle(a: MevzuatAtfi): MevzuatAtfi {
  const f = /\/f([0-9]+)$/.exec(a.tr_uri);
  return f === null ? a : { tur: "mevzuat", tr_uri: a.tr_uri.slice(0, f.index), fikra: a.fikra ?? Number(f[1]) };
}
const OgeSemasi = z.discriminatedUnion("tur", [KararAtfi, KanunAtfi, MevzuatAtfi], { error: 'atıf: tur "karar", "kanun" ya da "mevzuat" olmalı ve alanları şemaya uymalı' });

export const KunyeDogrulaGirdisi = z
  .strictObject({
    metin: z
      .string()
      .max(KUNYE_METIN_AZAMI)
      .optional()
      .describe(`Doğrulanacak atıfları içeren metin (en çok ${KUNYE_METIN_AZAMI} karakter). Karar atıfları (daire + esas ve karar no) ve kanun atıfları (kanun no, adı ya da kısaltması + madde) ayıklanır ve doğrulanır. Öbür yazım örnekleri: "12. CD, E. 2021/6946, K. 2025/8666", "YHGK 2017/11-10 E., 2021/1 K.", "Danıştay 6. D. 2024/1 E., 2025/2 K.", "İDDK 2024/1 E., 2025/2 K.", "6698 sayılı Kanun'un 5. maddesinin 2. fıkrası", "4857 sayılı Kanun'un 53/1. maddesi" (madde 53, fıkra 1), "TBK'nın 17, 18 ve 21. maddeleri" (üç atıf), "5510 sayılı Kanun'un geçici 20. maddesi". '2024/512 sayılı karar' kanun numarası sanılmaz ('/' boşluklu yazılsa da). 'fıkra' sözcüğü madde atfından sonra aynı cümlede en çok 25 karakter içinde aranır; sözcükle ya da ekli yazılan tek fıkra da okunur ('ikinci fıkrası', '2 nci', '(2) numaralı', 'II.'); geçersiz fıkra (0, 100+), 'son fıkrası' ve çoklu fıkra ('1. ve 2.') atfa yazılmaz, kunye_eslesir "bilinmiyor" olur. '<Ad> Yönetmeliği m. 14/2' ve tebliğ atfı da sayılır: adı kaynakta tek kayda birebir uyan doğrulanır, öbürleri notta adıyla söylenir. metin ya da atiflar zorunludur.`),
    atiflar: z
      .array(OgeSemasi)
      .max(ATIFLAR_AZAMI)
      .optional()
      .describe(`Doğrulanacak atıflar (en çok ${ATIFLAR_AZAMI}). Daire adı yazım farkına duyarsızdır ('6. Dairesi', 'Altıncı Daire', '9. HD'); tanınmayan adla (BAM, İBK) "yok" denmez. Karar atfına alinti eklenirse karar metninde aranır. Kanun atfının sonucunda alinti, bulunan maddenin ya da fıkranın sözüdür (en çok ${MADDE_ALINTISI_AZAMI} karakter): atfın anlattığıyla karşılaştırın. Yönetmelik/tebliğ maddesi {tur:"mevzuat", tr_uri, fikra} ile verilir. metin ile birlikte verilirse açık atıflar önce gelir; aynı atıf bir kez doğrulanır.`),
  })
  .superRefine((g, ctx) => {
    if ((g.metin === undefined || g.metin.trim() === "") && (g.atiflar === undefined || g.atiflar.length === 0)) {
      ctx.addIssue({ code: "custom", message: "metin ya da atiflar verilmeli", path: ["metin"] });
    }
  });
export type KunyeDogrulaGirdisi = z.infer<typeof KunyeDogrulaGirdisi>;
girdiCevirici(KanunAtfi.shape.no, kisaltmadanNo);

// --- yardımcı tipler -----------------------------------------------------------------------------------------------------------

type KararKunyesi = Extract<Sonuc, { tip: "karar" }>;
type Uclu = true | false | "bilinmiyor";
type HataKodu = NonNullable<DogrulamaSonucu["hata_kodu"]>;
/** Yanıtsız kalan isteğin nedeni: kaynağın sebebi, istek kaynağa hiç gitmediyse bekçinin ret kodu ya da bekçinin kendi hatası (`kapi_hatasi`). `hiz_siniri` burada yalnız kaynağın kendi sınırıdır. */
export type IstekEngeli = Sebep | BekciReddi | "gecici_400" | "kapi_hatasi";
const engelKodu = (s: CagriDurumu & { sebep: Sebep }): IstekEngeli => bekciReddi(s) ?? (gecici400(s) ? "gecici_400" : kapiHatasiMi(s) ? "kapi_hatasi" : s.sebep);

/** Çağrı boyunca dokunulan her kaynağın en kötü durumu (erişilemedi, tamam'ı ezer; ilk sebep kalır). */
class Durumlar {
  private readonly harita = new Map<string, { durum: "tamam" | "erisilemedi"; sebep: Sebep | null }>();
  ekle(kaynak: string, durum: "tamam" | "erisilemedi", sebep: Sebep | null = null): void {
    const mevcut = this.harita.get(kaynak);
    if (mevcut === undefined || (mevcut.durum === "tamam" && durum === "erisilemedi")) this.harita.set(kaynak, { durum, sebep: durum === "tamam" ? null : sebep });
  }
  parca(p: KaynakSonucu): void {
    if (p.tamam) this.ekle(p.kaynak, "tamam");
    else this.ekle(p.kaynak, "erisilemedi", p.sebep);
  }
  liste(): { kaynak: string; durum: "tamam" | "erisilemedi"; sebep: Sebep | null; toplam: null }[] {
    return [...this.harita].map(([kaynak, d]) => ({ kaynak, durum: d.durum, sebep: d.sebep, toplam: null }));
  }
}

/**
 * Çağrı boyunca biriken zarf girdileri. `ihtiyat`: üç değeri de kesin olduğu hâlde notu okunmadan kullanılmaması gereken atıflar (`atif_N`); ipucu en az `proceed_with_caveat` olur. `hukumNotlari`: atfın hükmünü
 * açıklayan notun yazıldığı hâli (`atif_N` → not; yalnız o kalsa atıf yanlış okunmaz). `detayNotlari`: araç yanıtında yeri olmayan, yalnız ayrıntıda dönen açıklama; varsa hüküm notunun yerine geçer. `bakilanlar`: kanun
 * atfında bakılan kanun (`adlar`: numarayı taşıyan ayrı kanunların adları, `bulunan`: maddenin bulunduğu kayıt). Son üçü zarfa girmez (`KunyeDogrulaDetayi`).
 */
type Ortak = {
  durumlar: Durumlar;
  uyarilar: string[];
  notlar: string[];
  ihtiyat: Set<number>;
  hukumNotlari: Map<number, string>;
  detayNotlari: Map<number, string>;
  bakilanlar: Map<number, { no: string; adlar: string[]; bulunan?: string }>;
};
/**
 * Kanun atfının son hükmüyle zarfa yazılacaklar. Atıf yeniden değerlendirilirse yenisi eskisinin yerine geçer; zarfa kanunlar bitince işlenir (`atiflariIsle`). `canli`: hüküm kanunun canlı
 * dosyasından verildi. `enEski`: hükmün dosyasında önbellekten gelen en eski parçanın alınma anı (ms), yoksa `null`.
 */
type KanunHukumKaydi = Pick<Ortak, "notlar" | "uyarilar" | "ihtiyat" | "hukumNotlari" | "detayNotlari" | "bakilanlar"> & { kanunNo: string; canli: boolean; enEski: number | null };
/** Atıfları işleyen adımların bağlamı: bütçe ve aynı çağrıdaki atıfların paylaştığı aramalar. */
type Gorev = Ortak & {
  ctx: FederasyonBaglami;
  butce: Butce;
  /** Arşiv bağlamı (`arsivAl`); `null`: arşiv kapalı, künye denetimi atlanır (davranış arşivsizle aynıdır). */
  arsiv: ArsivBaglami | null;
  /** Arşivin verdiği yanıtlar, adrese göre (aynı karar birden çok atıfta ve canlı aramadan önce/sonra tek yanıtla bakılır). Zaman aşımı ve önden sorunun D1 hatası yanıt değildir, saklanmaz. */
  arsivler: Map<string, ArsivKunyeSonucu>;
  /** Canlıdan önceki arşiv sorgularının toplam süresi (ms). */
  arsivOndenMs: number;
  /** Arşiv hata verdi (tek kaydın okunamayan künyesi sayılmaz) ya da `ARSIV_ONDEN_MS` doldu: kalan atıflarda arşive ÖNDEN sorulmaz. Canlı kanıt vermezse yine denenir. */
  arsivOndenKapali: boolean;
  /** Arşiv bu çağrıdaki son sorusuna süresinde yanıt verdi (canlıdan sonraki soruda hata da yanıttır): sonraki soruda uyanması beklenmez (`ARSIV_UYANMA_MS`). */
  arsivUyanik: boolean;
  /** Canlıdan sonraki arşiv sorusu da yanıtsız kaldı ya da çağrının süresi bitti: bu çağrıda bir daha hiç sorulmaz, kalan atıflar da bu hatayı alır. */
  arsivAsildi: ArsivHatasi | null;
  /** Tam künyesi ne canlıda ne arşivde bulunan karar atıfları (`atif_N` → canlının bulgusu): karar numaralarının arşivdeki sahibine en sonda bakılır (`kararNosununSahibi`). */
  kunyesiYok: Map<number, KanitsizBulgu>;
  /** Karar isteği `hiz_siniri` aldı (sınırın kimin olduğuyla): bu çağrıda bekçiye yeni karar isteği gönderilmez (`kararAra`, `kararBul`). */
  hizSiniri: IstekEngeli | null;
  /** Kaynaktan yanıt alamayan atıflar (`atif_N` → istek hataları). Hata hız sınırıysa, bekçinin reddiyse ya da açık devrenin sebebiyse atıf yeniden sorulacaklara girer (`acikDevre`). */
  yanitsizlar: Map<number, ReadonlySet<IstekEngeli>>;
  /** Kanunların istek hataları (yakın engel `hiz_siniri` sayılır): kesinleşmeyen atıflarının hatası budur (`kanunDogrula`). */
  kanunHatalari: Map<string, Set<IstekEngeli>>;
  /** Karar atıflarının uyarıları (`atif_N`); kanun atfınınkiler `kanunHukumleri`ndedir. Hepsi `uyarilar`da da vardır (`atifUyarisi`). */
  atifUyarilari: Map<number, string[]>;
  /** Karar metni istenirken gelen uyarılar, kararın adresine göre: metni paylaşan her atfındır. */
  metinUyarilari: Map<string, string[]>;
  /** Kaynağın kendi engeli görüldü (429, açık devre ya da yakın engel; `hizSiniriniKaydet`, `parcalariSor`): yeniden sorma süresi en az iki dakikadır. */
  kaynakEngeli: boolean;
  /** Bekçinin kovasında yer yoktu (`jeton_yok`, `kuyruk_dolu`): bir dakika içinde açılır. */
  kovaDolu: boolean;
  /** Toplu çağrının kendi istek payı bitti (`toplu/pay.ts`): beklenecek bir şey yoktur, sonraki çağrı yeni payla başlar. */
  istekPayiDoldu: boolean;
  /**
   * Tutmayan atfına aday aranabilecek hükümler (`KunyeDogrulaDetayi.adayAranir`). OLUMLU listedir ve hüküm nesnesine bağlıdır: hüküm değişirse, atılırsa ya da süresi dolup çağrıya hiç girmezse işaret de gider. Hükmün
   * verildiği yerde konur; arşiv kuruluysa karar atfında ancak `kararNosununSahibi` kesin yanıt alınca kalır.
   */
  adayAranir: Set<DogrulamaSonucu>;
  /** Arşivi karar numarasının sahibini bilmeyen, ama kararın gününü de kapsamayan atıflar (`atif_N`; `KunyeDogrulaDetayi.esasDenetlenemedi`). */
  esasDenetlenemedi: Set<number>;
  /** Zarfın dışındaki ayrımlar okunmayacak: yalnız onlar için sorulan arşivin son günü sorulmaz. */
  yalnizZarf: boolean;
  /** Kanun atfının sonucuna yazılan alıntının en uzun hâli. */
  alintiAzami: number;
  /** Hükmü ya da adayı arşive bakılamadığı için yarım kalan karar atıfları (`atif_N`; `KunyeDogrulaDetayi.yarimKalan`). */
  yarimKalan: Map<number, ArsivEngeli>;
  /** Kaynağın kararı içermeyebileceği hükümler (`kapsamEksigi`); `adayAranir` gibi hüküm nesnesine bağlıdır. */
  kapsamEksik: Set<DogrulamaSonucu>;
  /** Künyesi önbellekten gelen atıfların numaraları: canlıya bu çağrıda sorulmadı. */
  onbellektenGelen: Set<number>;
  /** Geçersiz (1–99 dışı) fıkra numarasıyla anılan kanun atıfları (`atif_N`): fıkra doğrulanamaz sayılır. Bu üç işaret atfındır, maddenin değil: aynı maddeyi başka sözle anan atfa geçmez. */
  gecersizFikra: ReadonlySet<number>;
  /** Kanun numarası atıfta yazmayan (metnin başka bir cümlesinden alınan) ve adı bugün başka bir kanunun olan atıflar → o kanun; açık atıfta numara yazılıdır, burada yoktur. */
  tanimdanGelen: ReadonlyMap<number, TablodakiKanun>;
  /** Maddesi kanunun yanında değil bir listenin ya da zincirin devamında yazılmış atıflar: madde başka bir kanunun olabilir. Açık atıf burada yoktur. */
  zincirdenGelen: ReadonlySet<number>;
  kararlar: Map<string, Promise<KararBulgusu>>;
  /** Esas numarası aramaları (`<mahkeme>|<esas>`): aynı esası taşıyan atıflar tek yanıtı paylaşır. */
  esaslar: Map<string, Promise<ParcaSonuclari>>;
  kanunlar: Map<string, KanunDosyasi>;
  /** Kanun atıflarının hükümleri (`atif_N` → kayıt). */
  kanunHukumleri: Map<number, KanunHukumKaydi>;
  /** Yanıt önbelleğinin çağrı boyunca ortak durumu; her kanunun dosyası bundan türer (`kanunAc`). */
  onbellek: YanitOnbellegi;
  /** Hükmü yanıt önbelleğindeki kayıt ya da metinle verilen kanunlar → en eski parçanın kaynaktan alındığı an (ms). */
  onbellektenKanunlar: Map<string, number>;
  /** Bu geçişte hükmü verilen maddede günü geçmiş ama metne işlenmemiş değişikliklerin günleri: bayat önbellek bununla anlaşılır. */
  gecenGunler: string[];
  /** Bakılan ve adı henüz hiçbir notta geçmeyen kanunlar (numara → kaynaktaki adı); sonda tek notta yazılır. */
  adiYazilacak: Map<string, string>;
  /** `atiflariIsle`nin saydığı ayrı kanun ve karar (`BELGE_SINIRI` yönetmelikleri de sayar). */
  belgeSayisi: number;
  /** Bakılan yönetmelik/tebliğlerin kaynaktaki adı (numara → ad). */
  duzenlemeAdlari: Map<string, string>;
  duzenlemeSiniriAsildi: boolean;
  /** `BELGE_SINIRI` dışında kaldığı için hiç işlenmeyen atıflar (0'dan). */
  sinirDisi: Set<number>;
  /** Metindeki bir yönetmelik adının aramasına bakılamadı: ilk nedeni. */
  duzenlemeBakilamadi: Sebep | null;
};

const benzersiz = <T>(liste: Iterable<T>): T[] => [...new Set(liste)];
const uyariEkle = (g: Ortak, uyari: string): void => {
  if (!g.uyarilar.includes(uyari)) g.uyarilar.push(uyari);
};

/** Karar atfının uyarısı: yanıta da atfın kendisine de yazılır. */
function atifUyarisi(g: Gorev, no: number, uyari: string): void {
  uyariEkle(g, uyari);
  g.atifUyarilari.set(no, benzersiz([...(g.atifUyarilari.get(no) ?? []), uyari]));
}

/** Atfın hükmünü açıklayan not: yazılır ve öyle işaretlenir. Sonraki işaret öncekinin yerine geçer. */
function hukumNotuYaz(g: Ortak, no: number, soz: string): void {
  g.notlar.push(`atif_${no}: ${soz}`);
  g.hukumNotlari.set(no, `atif_${no}: ${soz}`);
}
/** Hükmün bir yanını açıklayan not: yazılır, hükmü açıklayan başka not yoksa onun yerine geçer. */
function ekNotYaz(g: Ortak, no: number, soz: string): void {
  if (g.hukumNotlari.has(no)) g.notlar.push(`atif_${no}: ${soz}`);
  else hukumNotuYaz(g, no, soz);
}

const butceBitti = (ctx: FederasyonBaglami, butce: Butce): boolean => butce.bitti || saatAl(ctx).simdi() >= butce.bitis;

// --- sonuç kurma -----------------------------------------------------------------------------------------------------------------

/** `azami` karakteri aşan dizgiyi `…` ile (toplam ≤ `azami`) kısaltır; yüksek vekil karakter yarım kalmaz. */
function kirp(s: string, azami: number): string {
  if (s.length <= azami) return s;
  let son = azami - 1;
  const c = s.charCodeAt(son - 1);
  if (c >= 0xd800 && c <= 0xdbff) son -= 1;
  return `${s.slice(0, son)}…`;
}

/** Yanıtta (sonuçta ve `sorgu` özetinde) alıntı en çok `SONUC_ALINTI_AZAMI` karakterdir: 100 × 2.000 karakterlik alıntı yanıtı şişirmez. */
function atifOzeti(a: Oge): Oge {
  return a.tur === "karar" && a.alinti !== undefined && a.alinti.length > SONUC_ALINTI_AZAMI ? { ...a, alinti: kirp(a.alinti, SONUC_ALINTI_AZAMI) } : { ...a };
}

/** Ajan yanıttaki `atif`ı olduğu gibi geri sorabilsin: yalnız yanıtta anlamlı olan `metindeki` girdide atılır. Başka tanınmayan alan yine reddedilir. */
function sozleriAt(ham: unknown): unknown {
  const atiflar = typeof ham === "object" && ham !== null && "atiflar" in ham ? ham.atiflar : null;
  if (!Array.isArray(atiflar)) return ham;
  const sozsuz = (a: unknown): unknown => (typeof a === "object" && a !== null && "metindeki" in a ? Object.fromEntries(Object.entries(a).filter(([alan]) => alan !== "metindeki")) : a);
  return { ...(ham as object), atiflar: atiflar.map(sozsuz) };
}

const KIRPILDI = " … (kırpıldı)";
/** Maddenin ya da fıkranın yanıtta gösterilen başı: satır sonları boşluk olur, sözcük ortasından kesilmez; boşluksuz metinde de yüksek vekil karakter yarım kalmaz. */
function maddeAlintisi(metin: string, azami: number): string {
  const duz = metin.replace(/\s+/gu, " ").trim();
  if (duz.length <= azami) return duz;
  const sinir = azami - KIRPILDI.length;
  return duz.slice(0, sinir + 1).replace(/\s+\S*$/u, "").slice(0, sinir).replace(/[\ud800-\udbff]$/, "") + KIRPILDI;
}

type Hukum = NonNullable<DogrulamaSonucu["hukum"]>;
const hukumKur = (metin: string, kapsam: Hukum["kapsam"]): Hukum => ({ metin: maddeAlintisi(metin, HUKUM_AZAMI), kapsam, kesildi: metin.replace(/\s+/gu, " ").trim().length > HUKUM_AZAMI });
/** Fıkra metinde kesin ayrılıyorsa o, yoksa maddenin tamamı. */
function hukumSec(madde: string, fikra: number | undefined, kanun: boolean): Hukum {
  const f = fikra === undefined ? null : fikraBul(madde, fikra, { kanun });
  return f?.tur === "var" ? hukumKur(f.metin, "fikra") : hukumKur(madde, "madde");
}

/** `alinti`: atıfta verilen sözün metinde geçip geçmediği. `metin`: doğrulanan maddenin ya da fıkranın sözü (`maddeAlintisi`). */
function sonucKur(atif: Oge, o: { var: Uclu; kunye?: Uclu; alinti?: Uclu; mulga?: boolean; hata?: HataKodu | null; link?: string | null; kaynak?: "arsiv"; metin?: string; hukum?: Hukum }): DogrulamaSonucu {
  return {
    tip: "dogrulama",
    atif: atifOzeti(atif),
    var: o.var,
    kunye_eslesir: o.kunye ?? "bilinmiyor",
    alinti_eslesir: o.alinti ?? "bilinmiyor",
    yururlukte: o.mulga === true ? "mulga" : "bilinmiyor",
    hata_kodu: o.hata ?? null,
    resmi_link: o.link ?? null,
    // Yalnız ARŞİVDEN gelen bulguda yazılır (canlı sonuçta alan yoktur: mevcut yanıt biçimi değişmez).
    ...(o.kaynak === undefined ? {} : { dogrulama_kaynagi: o.kaynak }),
    ...(o.metin === undefined ? {} : { alinti: o.metin }),
    ...(o.hukum === undefined ? {} : { hukum: o.hukum }),
    validity_signal: null,
    bayatlik: null,
    consensus_signal: null,
  };
}

const butceAsildiSonucu = (atif: Oge): DogrulamaSonucu => sonucKur(atif, { var: "bilinmiyor", hata: "butce_asildi" });
const erisilemediSonucu = (atif: Oge): DogrulamaSonucu => sonucKur(atif, { var: "bilinmiyor", hata: "kaynak_erisilemedi" });

// --- alıntı eşleme ---------------------------------------------------------------------------------------------------------------

/** "..." / "…" / "[...]" (üç ya da daha çok nokta) alıntıda atlanan kısmı gösterir. */
const ELIPSIS = /\[?\s{0,3}(?:\.{3,}|…)\s{0,3}\]?/;
/** Alıntının aranacak parçaları. Özütün "[karşı oy]" etiketi kararın sözü değildir: atlanan yer sayılır. */
const alintiParcalari = (alinti: string): string[] => alinti.replace(GORUS_ETIKETLERI, "…").split(ELIPSIS);

/** Alıntının en az bir parçası art arda bu kadar sözcük olmalı: tek ya da iki sözcük hemen her kararda geçer, bulunması bir şey kanıtlamaz ("davanın … kabulüne … karar"). */
const ALINTI_ASGARI_SOZCUK = 3;
const kisaAlintiNotu = (alinti: string): string => `alıntı denetlenmedi: ${ELIPSIS.test(alinti) ? "en az bir parçada art arda" : "en az"} üç sözcük yazın`;

/** Atfın denetlenebilecek bir alıntısı var mı: bir parçasında harf ya da rakam taşıyan en az `ALINTI_ASGARI_SOZCUK` sözcük? Yoksa karar metni de gerekmez. */
const alintiAranir = (atif: KararAtfi): boolean =>
  atif.alinti !== undefined && alintiParcalari(atif.alinti).some((p) => p.split(/\s+/).filter((s) => /[\p{L}\p{N}]/u.test(s)).length >= ALINTI_ASGARI_SOZCUK);

/** Alıntı "…" ile başlıyor ya da bitiyor mu (tırnak ve ayraç dışında)? Kesilen yerde ne yazdığı bilinmez; `atifOzeti`nin yanıtta kısalttığı alıntı da böyle geri gelir. */
function alintiKesikMi(alinti: string): boolean {
  const parcalar = alinti.split(ELIPSIS);
  return [parcalar[0]!, parcalar.at(-1)!].some((p) => !/[\p{L}\p{N}]/u.test(p));
}

/** Sayının içindeki ayırıcının yerini tutan özel karakter: karşılaştırmada boşluktur, sayı sınırı denetiminde sayının parçasıdır. */
const AYIRICI = "\ue000";
/**
 * Sayının içindeki ayırıcı: binlik nokta ("15.000"), ondalık virgül ("%1,5") ve kesir çizgisi ("1/2"; iki yanı en çok üç hane: "2018/1234" yıl ile sıradır). Boşluksuz listenin ("58,62. maddeleri")
 * son virgülü ondalıktan ayırt edilemez, o da ayırıcı sayılır.
 */
const SAYI_AYIRICISI = /(?<=[0-9])(?:\.(?=[0-9]{3}(?![0-9]))|,(?=[0-9]{1,2}(?![0-9,])))|(?<=(?<![0-9])[0-9]{1,3})\/(?=[0-9]{1,3}(?![0-9]))/g;
const SAYI_ICI = /[0-9\ue000]/;
/** Karşılaştırma biçimi: `duz` aranan metin; `isaretli` aynı uzunlukta, sayı ayırıcıları `AYIRICI` olarak duran hâli. */
type AlintiMetni = { duz: string; isaretli: string };

/**
 * Karşılaştırma biçimi (alıntı ve karar metni için aynı): görünmez karakterler atılır, `katla` (Türkçe harf katlaması ş→s ç→c ğ→g ı/İ→i ö→o ü→u + küçük harf),
 * sonra harf/rakam dışındaki her şey (noktalama, tırnak, tire, parantez, boşluk, satır sonu, NBSP) tek boşluğa iner. Böylece "icin" ≙ "için", "Kira, bedeli;" ≙ "kira bedeli".
 */
function alintiBicimi(s: string): AlintiMetni {
  const isaretli = katla(gorunmezsiz(s).replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "").replaceAll(AYIRICI, " "))
    .replace(SAYI_AYIRICISI, AYIRICI)
    .replace(/[^\p{L}\p{N}\ue000]+/gu, " ")
    .trim();
  return { duz: isaretli.replaceAll(AYIRICI, " "), isaretli };
}

/** Metni `yer`den kesmek bir sayıyı böler mi? "15.000 TL"nin içindeki "5.000 TL", "%1,5"in içindeki "%5" ve "2018/1234"ün içindeki "2018/123" alıntı değildir. */
const sayiyiBoler = ({ isaretli }: AlintiMetni, yer: number): boolean => SAYI_ICI.test(isaretli[yer - 1] ?? "") && SAYI_ICI.test(isaretli[yer] ?? "");

/** Parçalar metinde sırayla ve çakışmadan aranır; bir sayının ortasında başlayan ya da biten eşleşme sayılmaz. */
function alintiVarMi(metin: AlintiMetni, alinti: string): boolean {
  let konum = 0;
  for (const { duz: p } of alintiParcalari(alinti).map(alintiBicimi)) {
    let i = metin.duz.indexOf(p, konum);
    while (i >= 0 && (sayiyiBoler(metin, i) || sayiyiBoler(metin, i + p.length))) i = metin.duz.indexOf(p, i + 1);
    if (i < 0) return false;
    konum = i + p.length;
  }
  return true;
}

// --- karar atfı: arama ------------------------------------------------------------------------------------------------------------

/** Kararın kaynaktaki bir kaydının metni; alınamadıysa nedeni. */
type OkunanMetin = { kimlik: string | null; metin: AlintiMetni; ham: string; eksik: boolean; okunan?: { gorusler: AyriGorus[]; not: string | null } };
type KayitMetni = OkunanMetin | { kimlik: string | null; metin: null; hata: Sebep };
/** `eksik`: gövdesi resim olan PDF. Okunan satırlarda geçen alıntı vardır, geçmeyene «yok» denmez. */
const kayitMetni = (kimlik: string | null, belge: Belge): KayitMetni => ({ kimlik, metin: alintiBicimi(belge.metin), ham: arindir(belge.metin), eksik: govdeEksikMi(belge) });

type KararBulgusu =
  /**
   * Künye çözüldü (`null`: künye okunamadı, nadir). `metinler`: alıntı için istenen metinler, ilki künyenin kaydının; metin hiç istenmediyse boş.
   * `onbellekten`: künye bu çağrıda kaynakta görülmedi, önbellekten geldi.
   */
  | { tur: "bulundu"; kunye: KararKunyesi | null; metinler: KayitMetni[]; onbellekten?: boolean }
  /** `eksik`: yanıt esasın bütün kayıtlarını taşımıyor olabilir (`parcaEksigi`): atıftaki karar görülmemiş olabilir. `baskaDaire`: atıftaki esas ve karar numarası başka bir dairede kayıtlıysa notu (`baskaDaireNotu`). */
  | { tur: "uyusmaz"; adaylar: KararKunyesi[]; eksik: boolean; baskaDaire: string | null }
  /** Atıftaki numarayla kayıt yok, numarası okunamayan kayıt var (`numarasizlariAyir`). `aday`: atıftaki karar olabilecek kayıt; `null`: hepsinin tarihi atıfla çelişiyor. `obur`: aynı esasın öbür kayıtları. */
  | { tur: "numarasiz"; aday: KararKunyesi | null; obur: KararKunyesi[]; baskaDaire: string | null }
  | { tur: "yok" }
  /** Birden fazla aynı künyeli kayıt (kaynak hatası değil). */
  | { tur: "belirsiz"; not: string }
  /** `engel`: yanıtsız kalan istek; kaynak yanıt verdi ama yanıtı kanıt olamıyorsa `null`. */
  | { tur: "erisilemedi"; sebep: Sebep; engel: IstekEngeli | null };

/** Canlının atıftaki kararı bulmadığı bulgular: arşive de sorulur (`kararCanli`). */
type KanitsizBulgu = Extract<KararBulgusu, { tur: "yok" | "uyusmaz" | "numarasiz" | "erisilemedi" }>;
/** Canlı aynı esasta başka kayıt gösterdi: karar numarasının arşivdeki sahibi bu atfa yalnız not ekler, hükmünü değiştirmez (`kararNosununSahibi`). */
type BaskaKayit = Extract<KanitsizBulgu, { tur: "uyusmaz" | "numarasiz" }>;
const baskaKayitMi = (b: KanitsizBulgu): b is BaskaKayit => b.tur === "uyusmaz" || b.tur === "numarasiz";

const BIRDEN_FAZLA_KAYIT: KararBulgusu = { tur: "belirsiz", not: "aynı esas/karar numarası ve daire ile, tarihi farklı ya da eksik birden fazla kayıt var; hangisinin kastedildiği belirsiz" };

/**
 * Çağrı `hiz_siniri` aldıysa sınırın kimin olduğunu kaydeder; ne zaman yeniden sorulacağı buna bağlıdır. Bekçinin kendi reddinde (`bekciReddi`) çağrı kaynağa gitmedi: kovada yer bir dakika içinde açılır, toplu çağrının
 * payı ise sonraki çağrıda yenilenir. Öbür `hiz_siniri`ler kaynağın engelidir (429, açık devre): devre en az 120 sn açık kalır. Kaynağın yanıtsızlığı hız sınırı değildir, yalnız notu yazılır.
 */
function hizSiniriniKaydet(g: Gorev, s: CagriDurumu): void {
  const yanitsiz = yanitsizlikNotu(ARSIV_YEDEKLI, s); // iki ayrıntıyı da yalnız onun istekleri alır
  if (yanitsiz !== null && !g.notlar.includes(yanitsiz)) g.notlar.push(yanitsiz);
  if (s.sebep !== "hiz_siniri") return;
  const ret = bekciReddi(s);
  if (ret === null) g.kaynakEngeli = true;
  else if (ret === "istek_payi") g.istekPayiDoldu = true;
  else g.kovaDolu = true;
}

/** Kanunun bir isteği yanıtsız kaldı: kesinleşmeyen atıfları yeniden sorulacaklara girebilir. */
function kanunHatasi(g: Gorev, kanunNo: string, ...engeller: IstekEngeli[]): void {
  const no = numaraNormal(kanunNo);
  g.kanunHatalari.set(no, new Set([...(g.kanunHatalari.get(no) ?? []), ...engeller]));
}

/** Arama ve ağaç istekleri; engelin izini tutar (`hizSiniriniKaydet`, kanun işleminde `kanunHatalari`). `ctx`: kanun işleminde dosyanın bağlamı (`kanunAc`). */
async function parcalariSor(g: Gorev, plan: readonly PlanOgesi[], kanunNo?: string, ctx: FederasyonBaglami = g.ctx): Promise<ParcaSonuclari> {
  const s = await parcalariCalistir(ctx, plan, g.butce);
  const simdi = saatAl(g.ctx).simdi();
  const yakin = s.parcalar.some((p) => engelYakin(s.engeller[p.kaynak], simdi));
  g.kaynakEngeli ||= yakin;
  for (const p of s.parcalar) hizSiniriniKaydet(g, p);
  if (kanunNo !== undefined) kanunHatasi(g, kanunNo, ...(yakin ? (["hiz_siniri"] as const) : []), ...s.parcalar.flatMap((p) => (p.tamam ? [] : [engelKodu(p)])));
  return s;
}

/** `yanitsizAra`: gönderilip okunur yanıt gelmeyen (ya da bütçe bittiği için gönderilmeyen) istek sayısı; 0 ise kaynak aramaya yanıt vermiştir, yanıtı eksik olsa da. `eksikAra`: verdiğinden çok kayıt sayan kaynak. */
type Gozcu = { ctx: FederasyonBaglami; kunyeler: KararKunyesi[]; yanitsizAra: number; eksikAra: string | undefined; getirDenendi: boolean; hizSiniri: boolean };

/**
 * `ctx.bekci`i saran gözcü: `ara` işlemlerinin künyelerini ve hatalarını kaydeder, `getir` denenip denenmediğini ve `hiz_siniri` yanıtını işaretler. Yanıtı DEĞİŞTİRMEZ
 * (aynı sonuç ya da aynı istisna iletilir): `kararGetir` olduğu gibi çalışır.
 */
function gozcuKur(g: Gorev): Gozcu {
  const { ctx, butce } = g;
  const gozcu: Gozcu = { ctx, kunyeler: [], yanitsizAra: 0, eksikAra: undefined, getirDenendi: false, hizSiniri: false };
  gozcu.ctx = {
    ...ctx,
    // `kararGetir` arşivden SUNMAZ (kalıcı tasarım, Görev 12a geçici satırı değil): arşivdeki karar metni maskeli ve kesik olabilir, alıntı doğrulamasında kullanılsa yanlış `alinti_eslesir: false`
    // üretirdi. Arşivin payı ayrı ve YALNIZ künye düzeyindedir (`arsivdenKunye`: `dogrulama_kaynagi: "arsiv"`, yokluk kanıtı değil).
    arsiv: null,
    bekci: (kova: string) => {
      const ucu = bekciUcu(ctx, kova);
      // `kararGetir` kendi 50 sn bütçesini kurar (imzası bütçe almaz): bu çağrının PAYLAŞILAN bütçesi bitince terk edilen zincir (yanıt çoktan döndü) bekçiye
      // yeni RPC göndermez; çağrı, bütçe aşımı gibi (`zaman_asimi`/`arac_butcesi`) başarısız sayılır.
      return {
        durum: () => (butceBitti(ctx, butce) ? Promise.reject(new Error("arac_butcesi")) : ucu.durum()),
        cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
          const bitti = butceBitti(ctx, butce);
          if (bitti || istek.islem === "ara") gozcu.yanitsizAra++;
          if (bitti) return { tamam: false, sebep: "zaman_asimi", ayrinti: "arac_butcesi" };
          if (istek.islem === "getir") gozcu.getirDenendi = true;
          const sonuc: CagriSonucu = await ucu.cagir(g.arsiv !== null && arsivYedekliMi(istek) ? { ...istek, arsiv_yedekli: true } : istek);
          const s = (typeof sonuc === "object" && sonuc !== null ? sonuc : {}) as { tamam?: unknown; sebep?: unknown; ayrinti?: unknown; veri?: unknown };
          if (s.tamam === false && s.sebep === "hiz_siniri") {
            gozcu.hizSiniri = true;
            g.hizSiniri = engelKodu(s as CagriDurumu & { sebep: Sebep });
          }
          if (s.tamam === false) hizSiniriniKaydet(g, s as CagriDurumu);
          if (istek.islem === "ara") {
            const veri = s.tamam === true ? AramaSonucu.safeParse(s.veri) : null;
            if (veri?.success) {
              gozcu.yanitsizAra--;
              if (veri.data.toplam > veri.data.ogeler.length) gozcu.eksikAra = istek.kaynak;
              for (const o of veri.data.ogeler) if (o.tip === "karar") gozcu.kunyeler.push(o);
            }
          }
          return sonuc;
        },
      };
    },
  };
  return gozcu;
}

/**
 * Karar araması. İlk `hiz_siniri` yanıtından (bekçinin yerel reddi ya da kaynağın kendisi) sonra bu çağrıda bekçiye yeni karar isteği GÖNDERİLMEZ: kalanlar da reddedilir ya da dar kotayı boşuna
 * harcardı. Gönderilmeyen arama aynı sebeple başarısız sayılır; atfın hükmü ve arşiv birleştirmesi bugünkü yoldan geçer.
 */
async function kararAra(g: Gorev, plan: readonly PlanOgesi[]): Promise<ParcaSonuclari> {
  const { hizSiniri } = g;
  if (hizSiniri !== null) return { parcalar: plan.map(({ kaynak }) => ({ kaynak, tamam: false, sebep: "hiz_siniri", ayrinti: hizSiniri })), engeller: {}, bozukKanaryalar: new Set() };
  const s = await parcalariSor(g, plan);
  for (const p of s.parcalar) if (!p.tamam && p.sebep === "hiz_siniri") g.hizSiniri = engelKodu(p);
  return s;
}

/** Künyenin esas numarası atıftakiyle aynı mı (daire ve karar numarası aranmaz). */
function esasaUyar(k: Sonuc, atif: KararAtfi): k is KararKunyesi {
  if (k.tip !== "karar") return false;
  const e = numaraAyir(atif.esas_no);
  const ea = numaraAyir(esasNormal(k.esas_no, k.daire ?? ""));
  return e !== null && ea !== null && e.yil === ea.yil && e.sira === ea.sira;
}

function kararNoUyar(k: KararKunyesi, atif: KararAtfi): boolean {
  const r = numaraAyir(atif.karar_no);
  const ra = numaraAyir(k.karar_no);
  return r !== null && ra !== null && r.yil === ra.yil && r.sira === ra.sira;
}

/** Kayıtlar arasında atfın tam künyesi (kurallar `eslesenKunyeler`de): tek kayıt `bulundu`, birbirinden ayrı kayıtlar `belirsiz`, hiç yoksa `null`. */
function tamEslesme(kayitlar: readonly Sonuc[], ayr: TrUri): KararBulgusu | null {
  const { tekil, belirsiz } = eslesenKunyeler(kayitlar, ayr);
  if (belirsiz) return BIRDEN_FAZLA_KAYIT;
  return tekil.length === 1 ? { tur: "bulundu", kunye: tekil[0]!, metinler: [] } : null;
}

async function onbellektenKunye(ctx: FederasyonBaglami, uri: string): Promise<KararKunyesi | null> {
  const k = await kunyeBulGuvenli(ctx, uri);
  return k?.tip === "karar" ? k : null;
}

/**
 * Parça, atfın esasındaki bütün kayıtları taşımıyor olabilirse nedeni. Kesin olmayan parça (`parcaKesinMi`; atlanan öğe `toplam`da sayılır) ve aranan esası taşımayan öğe böyledir: süzgeç uygulanmamış ya da numara
 * okunamamıştır. Bekçinin durumu okunamadıysa kanarya ve engel sağlıklı sayılır (`federasyon.ts` `parcalariCalistir`): «yok» hükmü de aday işareti de o zaman yalnız yanıtın kendisine dayanır.
 */
function parcaEksigi(p: KaynakSonucu, s: ParcaSonuclari, simdi: number, atif: KararAtfi): Sebep | null {
  const k = parcaKesinMi(p, s, simdi);
  if (!k.kesin) return k.sebep;
  return p.tamam && !p.ogeler.every((o) => esasaUyar(o, atif)) ? "ayristirma_kaymasi" : null;
}

/** Aynı esasın kayıtları arasında atıftaki karar numarası da varsa daire adı yanlış ya da farklı yazılmış olabilir: kayıttaki daireleri söyleyen not. */
function baskaDaireNotu(esasKayitlari: readonly KararKunyesi[], atif: KararAtfi): string | null {
  const kayitli = benzersiz(esasKayitlari.filter((k) => kararNoUyar(k, atif)).map((k) => `"${k.daire ?? k.mahkeme}"`)).slice(0, 3).join(", ");
  return kayitli === "" ? null : `aynı esas ve karar numarası başka bir daire etiketiyle kayıtlı: daire adı farklı yazılmış olabilir: kayıttaki daire: ${kayitli} (atıftaki daire: "${atif.daire}")`;
}

/**
 * Atfın künyesini kaynakta ESAS NUMARASIYLA arar (karar no ve daire süzülmez) ve yanıttan hükmü çıkarır. Sayfaya sığmayan kayıt varsa (`toplam` > dönen öğe) tam künye ayrıca
 * aranır; `tamArama`: `kararGetir` o aramayı yaptı ve eşleşme bulamadı, yinelenmez. Hüküm sırası: tam eşleşme (`bulundu` / `belirsiz`) → yanıt vermeyen kaynak (`erisilemedi`)
 * → aynı dairede başka kayıt var ama kaynak atıftaki numarayla da okunamayan kayıt saydı (`erisilemedi`) → aynı dairede başka kayıt (`uyusmaz`; numarası okunamayanları `numarasizlariAyir` ayırır) → aynı numaralar başka daire etiketiyle (`belirsiz`) → bütün parçalar kesin boşsa `yok`, değilse `erisilemedi`.
 */
async function esastanCoz(g: Gorev, atif: KararAtfi, adres: KararAdresi, tamArama?: Gozcu): Promise<KararBulgusu> {
  const plan = kunyeAramaPlani(g.ctx, adres.ayr, { yalnizEsas: true });
  if (plan.length === 0) {
    g.durumlar.ekle(adres.ayr.tur, "erisilemedi", "kaynak_aktif_degil");
    return { tur: "erisilemedi", sebep: "kaynak_aktif_degil", engel: null };
  }
  const anahtar = `${adres.ayr.tur}|${adres.ayr.parcalar["esas"]}`;
  let sozu = g.esaslar.get(anahtar);
  if (sozu === undefined) {
    sozu = kararAra(g, plan);
    g.esaslar.set(anahtar, sozu);
  }
  const s = await sozu;
  const parcalar = [...s.parcalar];
  const ogeler = (): Sonuc[] => parcalar.flatMap((p) => (p.tamam ? p.ogeler : []));
  const kesik = new Set(s.parcalar.flatMap((p) => (p.tamam && p.toplam > p.ogeler.length ? [p.kaynak] : [])));
  let okunamayan = tamArama?.eksikAra;
  if (kesik.size > 0 && tamArama === undefined && tamEslesme(ogeler(), adres.ayr) === null) {
    const dar = await kararAra(g, kunyeAramaPlani(g.ctx, adres.ayr).filter((p) => kesik.has(p.kaynak)));
    okunamayan = dar.parcalar.find((p) => p.tamam && p.toplam > p.ogeler.length)?.kaynak;
    parcalar.push(...dar.parcalar);
  }
  for (const p of parcalar) g.durumlar.parca(p);

  const esasKayitlari = ogeler().filter((k): k is KararKunyesi => esasaUyar(k, atif));
  const ayniDaire = esasKayitlari.filter((k) => esasVeDaireyeUyar(k, adres.ayr));
  const tam = tamEslesme(esasKayitlari, adres.ayr);
  // Belirsiz sonuç önbelleğe yazılmaz: ikinci çağrı kayıtlardan birini kesinmiş gibi bulurdu.
  if (ayniDaire.length > 0 && tam?.tur !== "belirsiz") await arkaPlanda(g.ctx, () => kunyeKaydet(g.ctx.env, ayniDaire), "onbellek_hatasi");
  if (tam !== null) return tam;
  // Tam künyenin arandığı bir kaynak yanıt vermedi: kayıt orada olabilir, uyuşmazlık da yokluk da söylenmez.
  const hatali = tamArama !== undefined ? undefined : parcalar.find((p) => !p.tamam);
  if (hatali !== undefined && !hatali.tamam) return { tur: "erisilemedi", sebep: hatali.sebep, engel: engelKodu(hatali) };
  const simdi = saatAl(g.ctx).simdi();
  const baskaDaire = baskaDaireNotu(esasKayitlari, atif);
  if (ayniDaire.length > 0 && okunamayan !== undefined) {
    g.durumlar.ekle(okunamayan, "erisilemedi", "ayristirma");
    return { tur: "erisilemedi", sebep: "ayristirma", engel: null };
  }
  if (ayniDaire.length > 0) return { tur: "uyusmaz", adaylar: ayniDaire, eksik: parcalar.some((p) => parcaEksigi(p, s, simdi, atif) !== null), baskaDaire };
  // Aynı esas ve karar numarası başka bir daire ETİKETİYLE kayıtlıysa: atıftaki daire adı farklı yazılmış olabilir. Bu "kayıt yok" kanıtı değildir: belirsiz.
  // Aynı esasta yalnız FARKLI karar numarası varsa ise o kayıt başka bir karardır (kesin yok yolu).
  if (baskaDaire !== null) return { tur: "belirsiz", not: baskaDaire };

  let ilk: { sebep: Sebep; engel: IstekEngeli | null } | null = null;
  for (const p of s.parcalar) {
    const sebep = parcaEksigi(p, s, simdi, atif);
    if (sebep === null) continue;
    ilk ??= { sebep, engel: !p.tamam ? engelKodu(p) : sebep === "hiz_siniri" ? sebep : null }; // yanıt veren kaynağın yakın engeli de engeldir
    g.durumlar.ekle(p.kaynak, "erisilemedi", sebep);
  }
  return ilk === null ? { tur: "yok" } : { tur: "erisilemedi", ...ilk };
}

/**
 * Aynı esasın kayıtlarından karar numarası okunamayanları ("-", boş) atfa göre ayırır. Danıştay numarasız kararı böyle yazar: yereldeki 720 Danıştay kararının 6'sı numarasızdır ve 6'sı da yürütmenin
 * durdurulması hakkındadır. Atıftaki karar oldukları bilinemez. Kayıt ancak tarihi atıfla çelişmiyorsa aday kalır: atıf tarih veriyorsa gün, vermiyorsa karar numarasının yılı karşılaştırılır (yerelde
 * 20.003 kararın 20.002'sinde karar tarihi numaranın yılındadır; kalan birinin tarihi esasından öncedir, yazım hatası). Tarihi tutan aday tarihsizden öndedir. Çelişen kayıt başka bir karardır, ama
 * karşılaştırılacak numarası olmadığından uyuşmazlık kanıtı da değildir: eksik kaynak asıl kararı taşımıyor olabilir. Aday yoksa ve numarası okunan kayıt varsa hüküm onundur (`uyusmaz`, numaralı
 * kayıtlar önde). Bilinen sınır: asıl kararın numarası okunamıyor ve tarihi başka yıldaysa, esasın numaralı öbür kararı yüzünden doğru atıf da `uyusmaz` alır; not numarasız kaydı tarihiyle gösterir.
 * Bulgu değil hüküm düzeyinde uygulanır: tarihi farklı iki atıf aynı bulguyu (`g.kararlar`) paylaşır.
 */
function numarasizlariAyir(b: KararBulgusu, atif: KararAtfi): KararBulgusu {
  if (b.tur !== "uyusmaz") return b;
  const { yil } = numaraAyir(atif.karar_no)!; // `kararAdresi` null değilse numara çözülmüştür
  const numarali = b.adaylar.filter((k) => numaraAyir(k.karar_no) !== null);
  const numarasiz = b.adaylar.filter((k) => numaraAyir(k.karar_no) === null);
  const tarihiTutan = numarasiz.find(({ karar_tarihi: t }) => t !== null && (atif.tarih === undefined ? t.startsWith(`${yil}-`) : t === atif.tarih));
  const aday = tarihiTutan ?? numarasiz.find((k) => k.karar_tarihi === null) ?? null;
  if (aday === null && numarali.length > 0) return { ...b, adaylar: [...numarali, ...numarasiz] };
  return { tur: "numarasiz", aday, obur: [...numarali, ...numarasiz].filter((k) => k !== aday), baskaDaire: b.baskaDaire };
}

/** Kararı metniyle ister (`kararGetir`, gözcüyle); kaynak durumlarını ve uyarıları zarfa taşır. `uri`: metni istenen kararın adresi. `hata`: metin neden gelmedi. */
async function metniIste(g: Gorev, uri: string, istek: { tr_uri: string } | { kimlik: string }): Promise<{ gozcu: Gozcu; sebep: Sebep | null; belge: Belge | undefined; hata: Sebep }> {
  const gozcu = gozcuKur(g);
  const { zarf, belge } = await kararGetir(gozcu.ctx, istek);
  // Kaynak aramaya yanıt verdi ama karar çıkmadıysa durumunu esas araması yazar (`esastanCoz`): alıntısız atıfla aynı hüküm, aynı durum.
  const esastanBakilir = !gozcu.getirDenendi && gozcu.yanitsizAra === 0;
  for (const k of zarf.kaynaklar_durumu) if (!esastanBakilir || k.durum === "tamam") g.durumlar.ekle(k.kaynak, k.durum, k.sebep);
  // `eslesme_belirsiz` kararGetir'in "tek eşleşme bulunamadı" hatasının yan ürünüdür; burada belirsizliği kendi sonucumuz (`belirsiz`) belirler ve uyarıyı
  // yalnız o zaman ekleriz (kesin `yok`/`uyusmaz` bulgusu temkin gerektirmez). Veri kalitesi uyarıları (`bedesten_metin_servisi_yok` …) olduğu gibi geçer.
  const uyarilar = zarf.uyari.filter((u) => u !== "eslesme_belirsiz");
  for (const u of uyarilar) uyariEkle(g, u);
  g.metinUyarilari.set(uri, [...(g.metinUyarilari.get(uri) ?? []), ...uyarilar]);
  return { gozcu, sebep: zarf.sebep, belge: zarf.durum === "sonuc_var" ? belge : undefined, hata: gozcu.hizSiniri ? "hiz_siniri" : (zarf.sebep ?? "ayristirma") };
}

/** Alıntılı atıf: karar metni de gerekir (`metniIste`: künye araması + metin; eşleşme yoksa esas araması). */
async function kararBul(g: Gorev, atif: KararAtfi, adres: KararAdresi): Promise<KararBulgusu> {
  const { uri, ayr } = adres;
  if (g.hizSiniri !== null) {
    // Kaynağa artık gidilmez; künye önbellekteyse hükmü yine verilir (metin ve alıntı yeniden sorulur).
    const kunye = await onbellektenKunye(g.ctx, uri);
    return kunye === null
      ? { tur: "erisilemedi", sebep: "hiz_siniri", engel: g.hizSiniri }
      : { tur: "bulundu", kunye, metinler: [{ kimlik: kunye.kimlik, metin: null, hata: "hiz_siniri" }], onbellekten: true };
  }
  const { gozcu, sebep, belge, hata } = await metniIste(g, uri, { tr_uri: uri });
  const eslesen = eslesenKunyeler(gozcu.kunyeler, ayr);

  if (belge !== undefined) {
    const belgeKunyesi = belge.kunye !== null && belge.kunye.tip === "karar" ? belge.kunye : null;
    const kunye = belgeKunyesi ?? eslesen.tekil[0] ?? (await onbellektenKunye(g.ctx, uri));
    return { tur: "bulundu", kunye, metinler: [kayitMetni(kunye?.kimlik ?? null, belge)] };
  }
  // Künye çözüldü (metin denendi) ama metin alınamadı.
  if (gozcu.getirDenendi) {
    const kunye = eslesen.tekil[0] ?? (await onbellektenKunye(g.ctx, uri));
    return { tur: "bulundu", kunye, metinler: [{ kimlik: kunye?.kimlik ?? null, metin: null, hata }], onbellekten: eslesen.tekil.length === 0 };
  }

  // Yanıtı eksik olabilecek kaynak (yakın engel, bozuk kanarya) yine esasla sorulur: bulunan uyuşmazlık kaybolmasın, eksikliği `parcaEksigi` ölçer.
  if (gozcu.yanitsizAra > 0 || sebep === null) return { tur: "erisilemedi", sebep: sebep ?? "ayristirma", engel: sebep === "hiz_siniri" ? (g.hizSiniri ?? sebep) : (sebep ?? "ayristirma") };
  return tamEslesme(gozcu.kunyeler, ayr) ?? esastanCoz(g, atif, adres, gozcu); // tek künye varsa metin yolu açılamamıştır
}

type BulunanKarar = Extract<KararBulgusu, { tur: "bulundu" }>;

/** Alıntı mahkemenin sözünde de geçiyorsa `null`; yalnız karşı oyda, ek gerekçede ya da sahibi ayrılamayan yerde geçiyorsa bunu söyleyen not. */
function alintininGorusu(m: OkunanMetin, tarih: string | null, alinti: string): string | null {
  const { gorusler, not } = (m.okunan ??= gorusleriOku(m.ham, tarih));
  const gecer = (metin: string): boolean => alintiVarMi(alintiBicimi(metin), alinti);
  /** Bölümler çıkarılınca alıntı kalıyor mu? Yerlerine bir söz yazılır: iki yanı bitişik sayılıp alıntı orada bulunmasın. */
  const kalir = (l: readonly AyriGorus[]): boolean => gecer([0, ...l.map((g) => g.son)].map((bas, i) => m.ham.slice(bas, l[i]?.bas)).join(" xqx "));
  // Karşı oyun yeri ya da metni bulunamadıysa ya da alıntı birinci kişiyle konuşuyorsa söz karşı oydan olabilir.
  if (gorusler.length === 0 || kalir(gorusler)) return not ?? (kendiSozuMu(alinti) ? KENDI_SOZU_OLABILIR : null);
  const adli = gorusler.filter((g) => g.ad !== null);
  if (kalir(adli)) return YERI_AYRILAMADI;
  const yeri = adli.find((g) => gecer(m.ham.slice(g.bas, g.son)))?.ad;
  return `alıntı${yeri === undefined ? "nın bir parçası" : ""} kararın «${yeri ?? [...new Set(adli.map((g) => g.ad))].join("» ya da «")}» bölümünde geçiyor; ${GORUSU_DEGIL}`;
}

/** Alıntıyı taşıyan metin (okunanların ilki). */
const alintiyiTasiyan = ({ metinler }: BulunanKarar, alinti: string): OkunanMetin | undefined => metinler.find((m): m is OkunanMetin => m.metin !== null && alintiVarMi(m.metin, alinti));

/**
 * Kaynak bir kararı iki kez kaydetmiş olabilir: alıntı okunan metinde bulunamadıysa öbür kayıtların metni de istenir. Kayıt başına en çok bir istek; metni kararın bütün atıfları paylaşır. Metni canlıdan
 * istenemeyen kimlik (arşivin `korpus:` kaydı, kapalı kaynak) sayılmaz: sayılsaydı "alıntı yok" hiç denemezdi.
 */
async function oburMetinlereBak(g: Gorev, uri: string, b: BulunanKarar, alinti: string): Promise<void> {
  if (b.metinler.length === 0) return; // metin hiç istenmediyse künye kesin değildir
  const { kaynaklar } = g.ctx.manifestler;
  for (const kimlik of b.kunye?.es_kimlikler ?? []) {
    if (alintiyiTasiyan(b, alinti) !== undefined) return;
    if (!/^[a-z]+:[A-Za-z0-9_-]{1,64}$/.test(kimlik) || kaynaklar[kimlik.split(":")[0]!]?.durum !== "aktif" || b.metinler.some((m) => m.kimlik === kimlik)) continue;
    const { belge, hata } = g.hizSiniri !== null ? { belge: undefined, hata: "hiz_siniri" as const } : await metniIste(g, uri, { kimlik });
    b.metinler.push(belge === undefined ? { kimlik, metin: null, hata } : kayitMetni(kimlik, belge));
  }
}

// --- karar atfı: hüküm --------------------------------------------------------------------------------------------------------------

/** Künyeyi atıfla karşılaştırır: `false` yalnız kayıtta okunan değer atıftakinden farklıysa; kayıtta okunamayan değer `"bilinmiyor"`. */
function kunyeKarsilastir(k: KararKunyesi | null, atif: KararAtfi): { sonuc: Uclu; farklar: string[] } {
  if (k === null) return { sonuc: "bilinmiyor", farklar: [] };
  const esit = (a: string | null | undefined, b: string): Uclu => {
    const x = numaraAyir(a);
    const y = numaraAyir(b);
    return x === null || y === null ? "bilinmiyor" : x.yil === y.yil && x.sira === y.sira;
  };
  const alanlar: [string, Uclu, string][] = [
    ["esas_no", esit(esasNormal(k.esas_no, k.daire ?? ""), atif.esas_no), `atıf ${atif.esas_no}, kayıt ${k.esas_no}`],
    ["karar_no", esit(k.karar_no, atif.karar_no), `atıf ${atif.karar_no}, kayıt ${k.karar_no ?? "yok"}`],
  ];
  if (atif.tarih !== undefined) alanlar.push(["tarih", k.karar_tarihi === null ? "bilinmiyor" : k.karar_tarihi === atif.tarih, `atıf ${atif.tarih}, kayıt ${k.karar_tarihi ?? "yok"}`]);
  const farklar = alanlar.filter(([, u]) => u === false).map(([ad, , ayrinti]) => `${ad}: ${ayrinti}`);
  if (farklar.length > 0) return { sonuc: false, farklar };
  return { sonuc: alanlar.every(([, u]) => u === true) ? true : "bilinmiyor", farklar: [] };
}

/**
 * Kaynak atıftaki kararın gününü tamamlamış mı (`YAYIM_GECIKMESI_GUN`)? Gün atfın karar tarihidir; tarih yoksa ya da karar numarasının yılından başka bir yıldaysa o yılın son günü. Yılı henüz
 * gelmemiş numara yayım beklemez: böyle bir karar olamaz.
 */
function yayimiTamamMi(g: Gorev, atif: KararAtfi): boolean {
  const { yil } = numaraAyir(atif.karar_no)!; // `kararAdresi` null değilse numara çözülmüştür
  const simdi = saatAl(g.ctx).simdi();
  return yil > Number(istanbulZamani(simdi).slice(0, 4)) || simdi - Date.parse(`${sonKararGunu(atif)}T00:00:00+03:00`) >= YAYIM_GECIKMESI_GUN * 86_400_000;
}
/** Atıftaki kararın en geç hangi gün verildiği: atfın tarihi; tarih yoksa ya da karar numarasının yılından başka bir yıldaysa o yılın son günü. */
function sonKararGunu(atif: KararAtfi): string {
  const { yil } = numaraAyir(atif.karar_no)!;
  return atif.tarih?.startsWith(`${yil}-`) ? atif.tarih : `${yil}-12-31`;
}

/** Kurulmuş en yüksek daire numarası (6572 sayılı Kanun, 2014): Yargıtay'da hukuk ve ceza ayrı ayrı 23, Danıştay'da 17. Daha büyüğü istinafındır: yerel kararlarda 59. Hukuk Dairesine kadar anılıyor. */
const SON_DAIRE: Readonly<Record<KararAtfi["mahkeme"], number>> = { Yargıtay: 23, Danıştay: 17 };

/**
 * Addaki daire ya da kurul (atıftaki mahkemenin değilse ya da tanınmıyorsa `null`). Atfın adını (`acikAtifiNormallestir`; adresi ve arşiv anahtarını o ad kurar) ve "bilinen daire" hükmünü aynı kural
 * verir: ayrı olsalardı "9. Hukuk Dairesi Başkanlığı" bilinir, ama arşivdeki kararı o adla bulunmazdı. Danıştay kararı arşivde "Danıştay 15. Daire Başkanlığı" etiketiyle de durabilir: arşiv iki etiketi birlikte arar (`arsivEtiketleri`).
 */
function birimCoz(mahkeme: KararAtfi["mahkeme"], daire: string): CozulenDaire | null {
  const c = daireCoz(daireAnahtari(mahkeme, daire)); // kayıtla eşleştirmedeki yazım
  return c !== null && (c.alan === "idare") === (mahkeme === "Danıştay") ? c : null;
}

/**
 * Atıftaki ad, atıftaki mahkemenin bilinen bir dairesi ya da kurulu mu? Değilse kaynakta bulunmaması bir şey kanıtlamaz: `mahkeme` yalnız iki değer alır, BAM kararını soran "Yargıtay" yazar. Kaynakta
 * karar döndürdüğü görülmemiş kurul da (`olculmedi`) bilinen sayılmaz.
 */
function birimBiliniyorMu({ mahkeme, daire }: KararAtfi): boolean {
  const c = birimCoz(mahkeme, daire);
  return c !== null && c.olculmedi !== true && !(Number.parseInt(c.ad, 10) > SON_DAIRE[mahkeme]);
}

/** Atıftaki kararın kaynakta neden bulunmayabileceği (küçük seçki, kapsam yılı, yayım gecikmesi); kaynak o günlerin kararlarını tama yakın içeriyorsa `null`: yalnız o zaman boş yanıt yokluk kanıtıdır. */
function kapsamEksigi(g: Gorev, atif: KararAtfi): string | null {
  const esik = KAPSAM_YILI[atif.mahkeme];
  if (esik === null) return `kaynak ${atif.mahkeme} kararlarının yalnız küçük bir bölümünü içeriyor`;
  if (numaraAyir(atif.karar_no)!.yil < esik) return `kaynak ${esik} öncesi ${atif.mahkeme} kararlarını tam içermiyor`;
  return yayimiTamamMi(g, atif) ? null : `kaynak yeni kararları aylar sonra tamamlıyor (${YAYIM_GECIKMESI_GUN} günden yeni karar eksik olabilir)`;
}

/** Notlarda aynı esas numaralı kayıtlar: "2025/700 (2025-06-03), 2025/701, numarası okunamayan kayıt (2025-02-10)". */
const kayitliKararlar = (kayitlar: readonly KararKunyesi[]): string =>
  benzersiz(kayitlar.map((k) => `${numaraAyir(k.karar_no) === null ? "numarası okunamayan kayıt" : k.karar_no}${k.karar_tarihi === null ? "" : ` (${k.karar_tarihi})`}`)).slice(0, 5).join(", ");

/** `arsivEksigi`: arşive bakılamadıysa nedeni. Karar orada olabilir: canlının «yok» ve «uyuşmuyor» bulgusu kesinleşmez. */
function kararHukmu(g: Gorev, atif: KararAtfi, b: KararBulgusu, no: number, arsivEksigi: string | null = null): DogrulamaSonucu {
  const n = (s: string): void => void g.notlar.push(`atif_${no}: ${s}`);
  const h = (s: string): void => hukumNotuYaz(g, no, s);
  const ek = (s: string): void => ekNotYaz(g, no, s);
  const eksikler = (): string => [kapsamEksigi(g, atif), arsivEksigi].filter((e) => e !== null).join("; ");
  const kapsamiYaz = (s: DogrulamaSonucu): DogrulamaSonucu => {
    if (kapsamEksigi(g, atif) !== null) g.kapsamEksik.add(s);
    return s;
  };
  if ((b.tur === "uyusmaz" || b.tur === "numarasiz") && b.baskaDaire !== null) g.detayNotlari.set(no, b.baskaDaire);
  switch (b.tur) {
    case "erisilemedi":
      h(`kaynak erişilemedi (${b.sebep})${arsivEksigi === null ? "" : `; ${arsivEksigi}`}; atıf "yok" sayılmadı`);
      return erisilemediSonucu(atif);
    case "belirsiz":
      atifUyarisi(g, no, "eslesme_belirsiz");
      h(b.not);
      return sonucKur(atif, { var: "bilinmiyor" });
    case "yok": {
      if (!birimBiliniyorMu(atif)) {
        atifUyarisi(g, no, "eslesme_belirsiz");
        h(`kaynağa bakıldı, kayıt yok; ama daire adı tanınmadı ya da bu mahkemenin değil ("${atif.daire}"; BAM kararları aranmaz): "yok" denmedi, mahkemeyi ve daireyi denetleyin`);
        return sonucKur(atif, { var: "bilinmiyor" });
      }
      const eksik = eksikler();
      h(`kaynağa bakıldı, bu daire ve esas/karar numarasıyla kayıt yok${eksik === "" ? "" : `; ${eksik}, bu yüzden "yok" denmedi`}; yayımlanmamış karar olabilir; kaynağını göstermeden kullanmayın`);
      const s = sonucKur(atif, { var: eksik === "" ? false : "bilinmiyor", hata: "bulunamadi" });
      if (eksik === "") g.adayAranir.add(s);
      return kapsamiYaz(s);
    }
    case "uyusmaz": {
      const numaralar = `atıf karar_no ${atif.karar_no}${atif.tarih === undefined ? "" : `, tarih ${atif.tarih}`}; kayıtlı karar_no: ${kayitliKararlar(b.adaylar)}`;
      const eksik = eksikler();
      if (arsivEksigi !== null) {
        h(`canlı kaynakta aynı esas no ve daireyle yalnız başka karar var (${numaralar}); ${eksik}, bu yüzden "uyuşmuyor" denmedi`);
        return kapsamiYaz(sonucKur(atif, { var: "bilinmiyor" }));
      }
      // Not "doğrusu kayıttaki numara" diye okunmasın: aynı esasta bozmadan önceki ve sonraki iki karar olabilir, eksik kaynak yalnız birini taşır.
      // Kaynak o yılın kararlarını tama yakın içerse de bu kararı taşımayabilir; yılı gelmemiş numara ve kayıttakinin yanlış yazılmış olabilecek numarası için söylenmez.
      const baskaKarar = b.adaylar.every((k) => baskaKararMi(k, atif));
      const tasimayabilir = !b.eksik && baskaKarar && numaraAyir(atif.karar_no)!.yil <= Number(istanbulZamani(saatAl(g.ctx).simdi()).slice(0, 4)) ? "; kaynak bu kararı hiç taşımıyor olabilir, kayıttaki öbür karar odur sanılmasın" : "";
      h(`aynı esas no ve daire ile kayıt var ama künye uyuşmuyor (${numaralar})${yakinSozu(b.adaylar, atif, b.adaylar[0])}${eksik === "" ? tasimayabilir : `; ${eksik}: atıftaki karar kaynakta olmayabilir, kayıttaki öbür karar odur sanılmasın`}${b.eksik ? "; kaynağın yanıtı eksik olabilir, atıftaki karar görülmemiş olabilir" : ""}`);
      const s = sonucKur(atif, { var: true, kunye: false, hata: "kunye_uyusmaz", link: b.adaylar[0]?.resmi_link ?? null });
      if (eksik === "" && !b.eksik && b.baskaDaire === null && birimBiliniyorMu(atif) && baskaKarar) g.adayAranir.add(s);
      return kapsamiYaz(s);
    }
    case "numarasiz": {
      const eksik = eksikler();
      if (b.aday === null) {
        h(
          `kaynağa bakıldı, bu daire ve esas/karar numarasıyla kayıt yok; aynı esasta yalnız karar numarası okunamayan ve tarihi atıfla uyuşmayan kayıt var (${benzersiz(b.obur.map((k) => k.karar_tarihi)).slice(0, 5).join(", ")}): başka bir karar (ör. ara karar) olabilir, bu yüzden "yok" da "uyuşmuyor" da denmedi${eksik === "" ? "" : `; ${eksik}`}; kaynağını göstermeden kullanmayın`,
        );
        return kapsamiYaz(sonucKur(atif, { var: "bilinmiyor", hata: "bulunamadi" }));
      }
      const { karar_tarihi: tarih, resmi_link } = b.aday;
      h(
        `aynı esas no ve daireyle bulunan kaydın karar numarası ${tarih === null ? "ve tarihi okunamıyor" : `okunamıyor (kayıt tarihi ${tarih})`}: atıftaki karar olduğu doğrulanmadı, bağlantı başka bir karara (ör. ara karara) ait olabilir${b.obur.length === 0 ? "" : `; aynı esasta kayıtlı karar_no: ${kayitliKararlar(b.obur)}`}${arsivEksigi === null ? yakinSozu(b.obur, atif, b.aday) : ""}${eksik === "" ? "" : `; ${eksik}`}`,
      );
      const aranir = alintiAranir(atif);
      if (atif.alinti !== undefined) n(aranir ? "alıntı denetlenmedi: karar numarası okunamayan kaydın metni istenmedi" : kisaAlintiNotu(atif.alinti));
      atifUyarisi(g, no, "eslesme_belirsiz");
      return kapsamiYaz(sonucKur(atif, { var: "bilinmiyor", hata: aranir ? "metin_erisilemedi" : null, link: resmi_link }));
    }
    case "bulundu": {
      if (b.onbellekten === true) g.onbellektenGelen.add(no);
      const kunye = kunyeKarsilastir(b.kunye, atif);
      if (kunye.sonuc === false) h(`künye uyuşmuyor: ${kunye.farklar.join("; ")}`);
      else if (kunye.sonuc === "bilinmiyor") h("künyenin bütün alanları (esas_no, karar_no, tarih) kayıttan doğrulanamadı");

      let alinti: Uclu = "bilinmiyor";
      let hata: HataKodu | null = kunye.sonuc === false ? "kunye_uyusmaz" : null;
      const metinNotu = hata === null ? h : ek; // hata kodunu metin veriyorsa hükmü de onun notu açıklar, okunamayan tarihinki değil
      if (atif.alinti !== undefined && !alintiAranir(atif)) ek(kisaAlintiNotu(atif.alinti));
      else if (atif.alinti !== undefined) {
        const tasiyan = alintiyiTasiyan(b, atif.alinti);
        const hatalar = b.metinler.flatMap((m) => (m.metin === null ? [m.hata] : []));
        const okundu = b.metinler.length > hatalar.length;
        const eksik = b.metinler.some((m) => m.metin !== null && m.eksik);
        if (tasiyan !== undefined) {
          alinti = true;
          const gorusu = alintininGorusu(tasiyan, b.kunye?.karar_tarihi ?? null, atif.alinti);
          if (gorusu !== null) {
            atifUyarisi(g, no, "karsi_oy_paragrafi");
            metinNotu(gorusu);
          }
          if (tasiyan.kimlik !== (b.kunye?.kimlik ?? null)) n(`alıntı kararın kaynaktaki öbür kaydının metninde bulundu (${tasiyan.kimlik}); bağlantı o kaydın değildir`);
        } else if (okundu && hatalar.length === 0 && !eksik) {
          alinti = false;
          metinNotu("alıntı karar metninde bulunamadı (normalize edilmiş alt dizi araması: büyük-küçük harf, Türkçe harf yazımı İ/ı ş/s ç/c …, noktalama, boşluk ve tırnak biçimi yok sayıldı)");
          hata ??= "alinti_yok";
        } else {
          metinNotu(eksik ? 'alıntı okunan metinde yok ama kararın PDF\'inde yazının yerinde resim olabilir, metnin tamamı okunamamış olabilir: "alıntı yok" denmedi, resmi_link\'ten bakın' : okundu ? 'alıntı kararın okunan metninde yok ama kaynaktaki öbür kaydının metni alınamadı: "alıntı yok" denmedi' : "karar metni alınamadı; alıntı denetlenemedi");
          hata ??= "metin_erisilemedi";
          if (hatalar.length > 0) g.yanitsizlar.set(no, new Set(hatalar));
        }
        if (okundu && alintiKesikMi(atif.alinti)) {
          g.ihtiyat.add(no);
          ek('alıntı "…" ile kesilmiş: yalnız yazılan kısım denetlendi');
        }
      }
      return sonucKur(atif, { var: true, kunye: kunye.sonuc, alinti, hata, link: b.kunye?.resmi_link ?? null });
    }
  }
}

const uriTuruOf = (atif: KararAtfi): "yargitay" | "danistay" => (atif.mahkeme === "Yargıtay" ? "yargitay" : "danistay");

/** Karar atfının `tr://` adresi (`uri`) ve ayrıştırılmış hali (`ayr`: künye eşleştirmesi ve arama planı bunu kullanır). */
type KararAdresi = { uri: string; ayr: TrUri };

/** Karar atfının adresi; daire adı ya da numara adrese çevrilemiyorsa `null`. */
function kararAdresi(atif: KararAtfi): KararAdresi | null {
  const e = numaraAyir(atif.esas_no);
  const r = numaraAyir(atif.karar_no);
  if (e === null || r === null) return null;
  const ayr: TrUri = { tur: uriTuruOf(atif), parcalar: { birim: slug(atif.daire), esas: `${e.yil}-${e.sira}`, karar: `${r.yil}-${r.sira}` } };
  try {
    return { uri: uret(ayr), ayr };
  } catch {
    return null;
  }
}

/**
 * Alıntısız atfın canlı kaynağa GİTMEDEN verilebilen hükmü: künye önbelleği, sonra arşivdeki BİREBİR künye (esas, karar, daire ve verilmişse tarih; tek kayıt). `null`: canlı arama gerekir.
 * Arşivin yetmeyen yanıtı (yok, farklı tarih, birden fazla kayıt, hata) burada zarfa yazılmaz: canlı bulursa sonuç arşivsizle aynıdır, bulamazsa `kararCanli` aynı yanıtı birleştirir (zaman aşımında ve D1 hatasında yeniden sorar).
 */
async function kararUcuz(g: Gorev, atif: KararAtfi, adres: KararAdresi | null, no: number): Promise<DogrulamaSonucu | null> {
  if (adres === null) {
    atifUyarisi(g, no, "eslesme_belirsiz");
    hukumNotuYaz(g, no, "atıf tr:// adresine çevrilemedi (daire adı ya da numara geçersiz); doğrulanamadı");
    return sonucKur(atif, { var: "bilinmiyor" });
  }
  const onbellek = await onbellektenKunye(g.ctx, adres.uri);
  if (onbellek !== null) return kararHukmu(g, atif, { tur: "bulundu", kunye: onbellek, metinler: [], onbellekten: true }, no);
  if (g.arsivOndenKapali) return null;
  const basla = saatAl(g.ctx).simdi();
  const arsiv = await arsiveSor(g, atif, adres, true);
  g.arsivOndenMs += saatAl(g.ctx).simdi() - basla;
  g.arsivOndenKapali = (arsiv?.durum === "hata" && !kaydiOkunamadi(arsiv)) || g.arsivOndenMs >= ARSIV_ONDEN_MS;
  if (arsiv?.durum !== "bulundu" || kunyeKarsilastir(arsiv.kunye, atif).sonuc !== true) return null;
  g.durumlar.ekle("arsiv", "tamam");
  return arsivHukmu(g, atif, arsiv, null, no);
}

/** Karar atfının canlı kaynakla (gerekirse arşivle birleştirilen) hükmü. `alintili`: bu kararın metni de gerekir. */
async function kararCanli(g: Gorev, atif: KararAtfi, adres: KararAdresi, alintili: boolean, no: number): Promise<DogrulamaSonucu> {
  let sozu = g.kararlar.get(adres.uri);
  if (sozu === undefined) {
    sozu = alintili ? kararBul(g, atif, adres) : esastanCoz(g, atif, adres);
    g.kararlar.set(adres.uri, sozu);
  }
  const canli = numarasizlariAyir(await sozu, atif);
  if (canli.tur === "erisilemedi" && canli.engel !== null) g.yanitsizlar.set(no, new Set([canli.engel]));
  if (canli.tur === "bulundu" && atif.alinti !== undefined && alintiAranir(atif)) await oburMetinlereBak(g, adres.uri, canli, atif.alinti);
  for (const u of g.metinUyarilari.get(adres.uri) ?? []) atifUyarisi(g, no, u);
  // Canlı kaynak olumlu kanıt vermediyse (erişilemedi) ya da olumsuz bulduysa (yok, uyuşmaz, numarasız kayıt) arşivdeki künyeye de bakılır. Canlı bulduysa (ya da belirsiz dediyse) arşiv sorulmaz: canlı kanıt öncelikli.
  // Süre bittiyse erişilemeyen atıf zaten `butce_asildi` alır; olumsuz bulgu ise arşive bakılmadan kesinleşmez.
  let eksik: string | null = null;
  if (canli.tur === "yok" || canli.tur === "uyusmaz" || canli.tur === "numarasiz" || (canli.tur === "erisilemedi" && !butceBitti(g.ctx, g.butce))) {
    const arsiv = await arsivdenKunye(g, atif, adres, no);
    if (arsiv?.durum === "yok") g.kunyesiYok.set(no, canli);
    else if (arsiv?.durum === "atlandi" || arsiv?.durum === "hata") g.yarimKalan.set(no, arsivEngeli(arsiv));
    if (arsiv !== null) {
      const n = (s: string): void => void g.notlar.push(`atif_${no}: ${s}`);
      if (arsiv.durum === "bulundu") return arsivHukmu(g, atif, arsiv, canli, no);
      if (arsiv.durum === "belirsiz") {
        hukumNotuYaz(g, no, arsiv.not);
        // Canlı "yok" (ya da "uyuşmaz") demişken arşivde aynı künyeyle (farklı) ≥2 kayıt VAR: bu bir varlık belirtisidir (tek kayıt olsaydı `var:true` dönerdi), yalnız hangisinin kastedildiği bilinmiyor.
        // Kesin olumsuz bulgu tutarsız ve "arşiv yokluk kanıtı değildir" ilkesine ters olurdu: sonuç `bilinmiyor` + `eslesme_belirsiz` (canlı belirsiz dalıyla aynı). Canlı erişilemedi ise sonuç zaten `bilinmiyor`.
        if (canli.tur !== "erisilemedi") {
          atifUyarisi(g, no, "eslesme_belirsiz");
          return sonucKur(atif, { var: "bilinmiyor" });
        }
      } else if (arsiv.durum === "yok" && canli.tur === "erisilemedi") n("arşivde de künye bulunamadı: arşiv yokluk kanıtı değildir, sonuç değişmedi");
      else if (arsiv.durum === "atlandi") {
        eksik = `arşive bakılamadı (${arsiv.dolan === "cagri_payi" ? "bu toplu çağrının arşiv okuma payı doldu" : "aylık okuma kotası dolu"}), karar orada olabilir`;
      } else if (arsiv.durum === "hata") eksik = kaydiOkunamadi(arsiv) ? "arşivde bu numarayla kayıt var ama künyesi okunamadı" : "arşive bakılamadı, karar orada olabilir (yeniden sorun)";
    }
  }
  return kararHukmu(g, atif, canli, no, eksik);
}

// --- karar atfı: arşiv künye denetimi ---------------------------------------------------------------------------------------------

type ArsivHatasi = Extract<ArsivKunyeSonucu, { durum: "hata" }>;
/** Kayıt arşivde duruyor ama künyesi okunamıyor: arıza arşivin değil o kaydındır, yeniden sormak bir şey değiştirmez. */
const kaydiOkunamadi = (a: ArsivKunyeSonucu): boolean => a.durum === "hata" && a.uyari === "arsiv_kolu_hata/kunye";
const arsivEngeli = (a: Extract<ArsivKunyeSonucu, { durum: "atlandi" | "hata" }>): ArsivEngeli => (a.durum === "atlandi" ? (a.dolan ?? "kota") : a.sebep === "zaman_asimi" ? "sure" : "hata");
const ARSIV_ALINTI_NOTU = "alıntı denetlenemedi: arşiv künye denetimi karar metni okumaz (arşivdeki metin maskeli/kesik olabilir ve alıntı doğrulamasında kullanılmaz)";
const ARSIVE_SURE_KALMADI: ArsivHatasi = { durum: "hata", uyari: "arsiv_kolu_hata/zaman_asimi", sebep: "zaman_asimi" };

/**
 * Arşivdeki künye sorgusu (`arsiv/kunye-kolu.ts`). `onden`: canlıdan önce mi soruluyor; o soru zaman aşımına uğrar ya da D1 hatası verirse aynı adres canlıdan sonra bir kez daha sorulur. Sonraki soru
 * aşılırsa arşiv bu çağrı için kapanır (`arsivAsildi`), hata verirse yalnız o adres hatalı kalır. Yanıt adres başına bir kez alınır ve paylaşılır. Arşiv kapalıysa `null`. Zarfa bir şey yazmaz.
 */
async function arsiveSor(g: Gorev, atif: KararAtfi, adres: KararAdresi, onden: boolean): Promise<ArsivKunyeSonucu | null> {
  if (g.arsiv === null) return null;
  const yanit = g.arsivler.get(adres.uri);
  if (yanit !== undefined) return yanit;
  const kalan = g.butce.bitis - saatAl(g.ctx).simdi() - ARSIV_SON_PAY_MS;
  if (g.butce.bitti || kalan <= 0) g.arsivAsildi ??= ARSIVE_SURE_KALMADI;
  if (g.arsivAsildi !== null) return g.arsivAsildi;
  const e = numaraAyir(atif.esas_no)!; // `kararAdresi` null değilse ikisi de çözülmüştür
  const r = numaraAyir(atif.karar_no)!;
  const hedef = { uri: adres.uri, source: uriTuruOf(atif), daire: atif.daire, esas_no: `${e.yil}/${e.sira}`, karar_no: `${r.yil}/${r.sira}` };
  const a = await arsivdenKararKunyesi(g.arsiv, hedef, Math.min(onden || g.arsivUyanik ? KUNYE_ARSIV_BUTCESI_MS : ARSIV_UYANMA_MS, kalan));
  const yanitsiz = a.durum === "hata" && (a.sebep === "zaman_asimi" || (onden && !kaydiOkunamadi(a))) ? a : null;
  g.arsivUyanik = yanitsiz === null;
  if (yanitsiz === null) g.arsivler.set(adres.uri, a);
  else if (!onden) g.arsivAsildi = yanitsiz;
  return a;
}

/** Canlı kaynak kanıt vermediğinde arşivin yanıtı, zarfa yazılarak: hata `arsiv_kolu_hata/…` uyarısı + `kaynaklar_durumu`nda `arsiv` `erisilemedi` olur (`null`: arşiv kurulu değil). */
async function arsivdenKunye(g: Gorev, atif: KararAtfi, adres: KararAdresi, no: number): Promise<ArsivKunyeSonucu | null> {
  const a = await arsiveSor(g, atif, adres, false);
  if (a === null) return null;
  if (a.durum === "hata") {
    g.durumlar.ekle("arsiv", "erisilemedi", a.sebep);
    atifUyarisi(g, no, a.uyari);
  } else {
    // `atlandi`: sıcak katman okundu, soğuk dizin bilerek aranmadı. `karar_ara` ile aynı kural: atlama kaynak hatası değildir (`tamam`), uyarı ve not bildirir.
    if (a.durum === "atlandi") atifUyarisi(g, no, a.uyari);
    g.durumlar.ekle("arsiv", "tamam");
  }
  return a;
}

/**
 * ARŞİVDE kayıtlı künye bulundu: `var: true` + `dogrulama_kaynagi: "arsiv"`. `canli`: kanıt vermeyen (erişilemedi) ya da olumsuz (yok, uyuşmaz, numarasız kayıt) canlı bulgu; `null`: künye birebir eşleşti, canlıya
 * sorulmadı.
 * Hükmün sınırları:
 *   - Alıntı ASLA arşivle doğrulanmaz (`alinti_eslesir: "bilinmiyor"`; alıntı verildiyse `metin_erisilemedi`): arşiv metni maskeli/kesik olabilir ve bu yol metin okumaz.
 *   - Künye alanı (tarih) atıftakinden farklıysa `kunye_eslesir` `false` DEĞİL `"bilinmiyor"` olur: arşiv künyesi (özellikle üçüncü taraf korpus) kesin olumsuz bulgu için tek başına yetmez.
 *     Esas ve karar numarası arama anahtarı olduğundan her zaman uyuşur.
 *   - Canlı "yok" ya da "uyuşmaz" demişse (canlı dizin eksik olabilir) arşivin olumlu bulgusu kazanır ama notta çelişki açıkça yazılır.
 * `belirsizMi` bu sonuçları (`dogrulama_kaynagi: "arsiv"`) en az `proceed_with_caveat` yapar: canlı kaynakla doğrulanmadı.
 */
function arsivHukmu(g: Gorev, atif: KararAtfi, a: Extract<ArsivKunyeSonucu, { durum: "bulundu" }>, canli: KanitsizBulgu | null, no: number): DogrulamaSonucu {
  const n = (s: string): void => void g.notlar.push(`atif_${no}: ${s}`);
  const kunye = kunyeKarsilastir(a.kunye, atif);
  let kunyeSonucu: Uclu = kunye.sonuc;
  if (kunye.sonuc === false) {
    kunyeSonucu = "bilinmiyor";
    hukumNotuYaz(g, no, `arşivdeki künye atıfla tam uyuşmuyor (${kunye.farklar.join("; ")}); arşiv künyesiyle kesin olumsuz bulgu verilmedi`);
  } else if (kunye.sonuc === "bilinmiyor") {
    hukumNotuYaz(g, no, "arşivdeki künyenin bütün alanları (esas_no, karar_no, tarih) doğrulanamadı");
  }
  const canliDurum =
    canli === null
      ? "canlı kaynağa sorulmadı"
      : canli.tur === "yok"
        ? "canlı kaynak kayıt bulamadı (canlı dizin eksik olabilir)"
        : canli.tur === "uyusmaz"
          ? `canlı kaynakta aynı esas no ve daireyle yalnız başka karar var (${kayitliKararlar(canli.adaylar)})`
          : canli.tur === "numarasiz"
            ? `canlı kaynakta aynı esas no ve daireyle atıftaki numara yok (${kayitliKararlar(canli.aday === null ? canli.obur : [canli.aday, ...canli.obur])})`
            : `canlı kaynak kanıt vermedi (${canli.sebep})`;
  ekNotYaz(g, no, `künye arşivde kayıtlı (${a.kolu}${a.alinma_zamani === null ? "" : `, alınma zamanı ${a.alinma_zamani}`}); ${canliDurum}: sonuç arşivdeki künyeye dayanır, canlı kaynakla doğrulanmadı`);
  const aranir = alintiAranir(atif);
  if (aranir) n(ARSIV_ALINTI_NOTU);
  else if (atif.alinti !== undefined) n(kisaAlintiNotu(atif.alinti));
  return sonucKur(atif, {
    var: true,
    kunye: kunyeSonucu,
    alinti: "bilinmiyor",
    hata: aranir ? "metin_erisilemedi" : null,
    link: a.kunye.resmi_link,
    kaynak: "arsiv",
  });
}

/** İki `YYYY/N` numarası bir yazım hatası uzaklıkta mı: tek basamak farklı, eksik ya da fazla; ya da yan yana iki basamak yer değiştirmiş. Aynı numara yakın sayılmaz. */
export function esasYakinMi(a: string, b: string): boolean {
  const [kisa, uzun] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < kisa.length && kisa[i] === uzun[i]) i++;
  if (uzun.length > kisa.length) return kisa.slice(i) === uzun.slice(i + 1);
  if (i === uzun.length) return false;
  return kisa.slice(i + 1) === uzun.slice(i + 1) || (kisa[i] === uzun[i + 1] && kisa[i + 1] === uzun[i] && kisa.slice(i + 2) === uzun.slice(i + 2));
}

/** Kayıttaki ve atıftaki esas ya da karar numarası bir yazım hatası uzaklıkta mı (`esasYakinMi`)? Okunamayan ve aynı numara yakın sayılmaz. */
function numaraYakinMi(kayittaki: string | null, atiftaki: string): boolean {
  const [k, a] = [numaraAyir(kayittaki), numaraAyir(atiftaki)];
  return k !== null && a !== null && esasYakinMi(`${k.yil}/${k.sira}`, `${a.yil}/${a.sira}`);
}

/** Kaydın tarihi atıftakinden farklı mı (birinin tarihi yoksa değildir)? Farklıysa numarası yakın kayıt da başka karar sayılır: iki uyuşmazlık tek yazım hatası değildir. */
const tarihiCelisir = (k: KararKunyesi, atif: KararAtfi): boolean => atif.tarih !== undefined && k.karar_tarihi !== null && k.karar_tarihi !== atif.tarih;

/** Karar numarası atıftakine bir yazım hatası kadar yakın kayıtlar; tarihi çelişen sayılmaz. */
const karariYakinlar = (kayitlar: readonly KararKunyesi[], atif: KararAtfi): KararKunyesi[] => kayitlar.filter((k) => numaraYakinMi(k.karar_no, atif.karar_no) && !tarihiCelisir(k, atif));

/**
 * Aynı esastaki kayıt atıftakinden kesinlikle başka bir karar mı? Numarası okunamayan kayıt aranan karar olabilir (`numarasizlariAyir`), numarası yakın olan yazım hatasıdır. Tarihi çelişen yakın kaydı not göstermez
 * (`karariYakinlar`), burada o da başka karar sayılmaz: aday aranırsa ajan düzeltilecek atfın yerine başka karar koyar. Günü atıftakiyle aynı olan kayıtta da yanlış yazılan karar numarasıdır (ölçüm, dosya başı: aynı daire
 * ve esasla iki numarası anılan 3 kararın 3'ü).
 */
const baskaKararMi = (k: KararKunyesi, atif: KararAtfi): boolean => numaraAyir(k.karar_no) !== null && !numaraYakinMi(k.karar_no, atif.karar_no) && !gunuTutabilir(k, atif);

/** Atıf tarih veriyor ve kaydın günü o gün, ya da okunamıyor (aynı olabilir). */
const gunuTutabilir = (k: KararKunyesi, atif: KararAtfi): boolean => atif.tarih !== undefined && (k.karar_tarihi === null || k.karar_tarihi === atif.tarih);

/**
 * Canlıdaki kayıtların notuna eklenen yakın karar numarası sözü; yakın kayıt yoksa boştur. Bağlantısı verilen kayıt (`baglantili`) yakın olan değilse söylenir: ajan bağlantıyı onun sanmasın.
 * Arşive bakılamadıysa yazılmaz (çağıran denetler): atfın kendi numarası orada kayıtlı olabilir.
 */
function yakinSozu(kayitlar: readonly KararKunyesi[], atif: KararAtfi, baglantili: KararKunyesi | undefined): string {
  const yakinlar = karariYakinlar(kayitlar, atif);
  if (yakinlar.length === 0) return "";
  const baglanti = yakinlar.some((k) => k === baglantili) ? "" : ", ama verilen bağlantı başka bir kaydındır";
  return `; ${benzersiz(yakinlar.map((k) => k.karar_no)).join(", ")} atıftakine bir yazım hatası kadar yakın: karar numarası yanlış yazılmış olabilir${baglanti}`;
}

/** Notta bir kaydın künyesi: `E. 2024/512, K. 2025/880, tarih 2025-06-03, kimlik "korpus:…"`; kayıtta okunamayan alan yazılmaz. */
const kunyeYaz = (k: KararKunyesi): string =>
  [`E. ${k.esas_no}`, ...(numaraAyir(k.karar_no) === null ? [] : [`K. ${k.karar_no}`]), ...(k.karar_tarihi === null ? [] : [`tarih ${k.karar_tarihi}`]), `kimlik "${k.kimlik}"`].join(", ");

/**
 * Canlı aynı esasta başka kayıt gösterdi (`canli`), atfın karar numarası ise arşivde yakın bir esasın (`arsivdeki`): not olasılıkları künyesiyle sayar, birini seçmez. Uydurma atıfta hepsi yanlıştır: hiçbiri aranan karar
 * diye sunulmaz. Canlıda birden çok karar varsa karar numarası atıftakine yakın olan yazılır, yoksa bağlantısı verilen. Bağlantı hep canlıdaki kaydındır (`kararHukmu`); not hangisinin olduğunu söyler.
 */
function olasiliklariYaz(arsivdeki: KararKunyesi, canli: BaskaKayit, atif: KararAtfi): string {
  const uyusmaz = canli.tur === "uyusmaz";
  const baglantili = uyusmaz ? canli.adaylar[0]! : canli.aday;
  const numarali = karariYakinlar(uyusmaz ? canli.adaylar : canli.obur, atif)[0] ?? (uyusmaz ? baglantili : null);
  const olasiliklar = [
    `esas numarası yanlış yazılmış olabilir (arşivdeki karar: ${kunyeYaz(arsivdeki)})`,
    ...(numarali === null ? [] : [`karar numarası yanlış yazılmış olabilir (canlıdaki karar: ${kunyeYaz(numarali)})`]),
    ...(uyusmaz || baglantili === null ? [] : [`aranan, canlıdaki numarası okunamayan kayıt olabilir (${kunyeYaz(baglantili)})`]),
  ];
  let baglanti = "Bağlantı verilmedi";
  if (baglantili !== null) {
    if (!uyusmaz) baglanti = `Verilen bağlantı canlıdaki ${numarali === null ? "" : "numarası okunamayan "}kaydındır`;
    else if (numarali === baglantili) baglanti = "Verilen bağlantı canlıdaki kararındır";
    else baglanti = `Verilen bağlantı ikisinin de değildir, canlıdaki öbür kararındır (${kunyeYaz(baglantili)})`;
  }
  const kapanis = olasiliklar.length === 1 ? "Aranan karar olduğu kanıtlanmadı: metnini" : `Hiçbirinin aranan karar olduğu kanıtlanmadı: ${olasiliklar.length === 2 ? "ikisini" : "üçünü"} de`;
  return `karar numarası arşivde aynı dairede yakın bir esasla kayıtlı: ${olasiliklar.join(" ya da ")}. ${baglanti}. ${kapanis} karar_getir ile okuyup karşılaştırın`;
}

/**
 * Tam künyesi ne canlıda ne arşivde bulunan atıfların karar numarası arşivde hangi esasın (Tur 5, E1; dosya başı «Karar numarasının sahibi»). BÜTÜN hükümler verildikten sonra çalışır ve sorular tek arşiv süresini paylaşır:
 * soru düşse, gecikse ya da kota dolsa verilmiş hüküm (`var: false`) yerinde kalır, öbür atıfların süresi harcanmaz. Uyarı ve kaynak durumu da yazmaz: arşiv tam künye sorusuna yanıt vermişti.
 * Aday işareti ise yerinde kalmaz: baştan kaldırılır ve yalnız arşiv yakın esas olmadığını kesin söylerse geri konur. Kararın gününü kapsamayan arşivin «kayıt yok»u bunu söylemez, ama işareti de kaldırmaz: arşivin son
 * gününden yeni hiçbir karara aday aranmazdı. Atıf `esasDenetlenemedi`ye girer. Son gün arşivden, sorular bitince bir kez okunur (`arsivinSonGunu`); okunamadıysa arşiv hiçbir günü kapsıyor sayılmaz. Danıştay'ın işaretli
 * atfı olmaz (`KAPSAM_YILI`), günü sorulmaz.
 */
async function kararNosununSahibi(g: Gorev, atiflar: readonly Oge[], sonuclar: Map<number, DogrulamaSonucu>): Promise<void> {
  if (g.arsiv === null) return;
  const isaretliler = new Set<number>();
  for (const [i, s] of sonuclar) if (atiflar[i]!.tur === "karar" && g.adayAranir.delete(s)) isaretliler.add(i + 1);
  /** Sahibi sorulamadı. Hüküm de aday da ona bağlı değilse (yalnız not eklenecekti) atıf yarım kalmış sayılmaz. */
  const sorulamadi = (no: number, canli: KanitsizBulgu, neden: ArsivEngeli): void => {
    if (isaretliler.has(no) || !baskaKayitMi(canli)) g.yarimKalan.set(no, neden);
  };
  const simdi = (): number => saatAl(g.ctx).simdi();
  const bitis = Math.min(simdi() + (g.arsivUyanik ? KUNYE_ARSIV_BUTCESI_MS : ARSIV_UYANMA_MS), g.butce.bitis - ARSIV_SON_PAY_MS);
  const kayitlar = new Map<string, KararNosununSahibi>();
  const sahipsizler: [no: number, atif: KararAtfi][] = [];
  // Önce hükmü bu soruya bağlı atıflar, sonra yalnız not alacaklar; her öbekte atıf sırası (notlar sonda numaraya göre dizilir).
  const sirayla = [...g.kunyesiYok].sort(([a, x], [b, y]) => Number(baskaKayitMi(x)) - Number(baskaKayitMi(y)) || a - b);
  for (const [no, canli] of sirayla) {
    const atif = atiflar[no - 1]!;
    if (atif.tur !== "karar" || !sonuclar.has(no - 1)) continue;
    if (g.arsivAsildi !== null) {
      sorulamadi(no, canli, arsivEngeli(g.arsivAsildi));
      continue;
    }
    const e = numaraAyir(atif.esas_no)!; // atfın adresi kurulmuştu (`kararAdresi`): iki numara da çözülür
    const r = numaraAyir(atif.karar_no)!;
    const hedef = { source: uriTuruOf(atif), daire: atif.daire, karar_no: `${r.yil}/${r.sira}` };
    const anahtar = JSON.stringify(hedef);
    if (!kayitlar.has(anahtar)) {
      if (g.butce.bitti || simdi() >= bitis) {
        sorulamadi(no, canli, "sure");
        continue;
      }
      kayitlar.set(anahtar, await arsivdenKararNoylaKunye(g.arsiv, hedef, bitis - simdi()));
    }
    const sahibi = kayitlar.get(anahtar)!;
    const isaretiKoru = (): void => void (isaretliler.has(no) && g.adayAranir.add(sonuclar.get(no - 1)!));
    if (sahibi.durum === "yok") {
      isaretiKoru();
      sahipsizler.push([no, atif]);
    }
    if (sahibi.durum === "bakilamadi") sorulamadi(no, canli, sahibi.neden);
    if (sahibi.durum !== "bulundu") continue;
    const kayit = sahibi.kunye;
    const k = numaraAyir(kayit.esas_no);
    if (k === null || (k.yil === e.yil && k.sira === e.sira)) continue; // esası aynı olan kayıt başka yazımla duruyor ("2024/0512")
    const n = (s: string): void => void g.notlar.push(`atif_${no}: ${s}`);
    const yakin = numaraYakinMi(kayit.esas_no, atif.esas_no);
    // Tarihi çelişen yakın esas da yazım hatası olabilir (`baskaKararMi`); dairesi, karar numarası ve günü tutan kararın esası ne kadar uzak olsa da atıftaki karar o olabilir.
    if (!yakin && !gunuTutabilir(kayit, atif)) isaretiKoru();
    const baskaKayit = baskaKayitMi(canli) ? canli : null;
    if (!yakin || tarihiCelisir(kayit, atif)) {
      if (baskaKayit !== null) continue; // karar numaraları doludur, uydurma numaranın da sahibi vardır; «uyuşmuyor» notu zaten yazıldı
      const alanlar = yakin ? "dairesi, esası, karar numarası ya da tarihi" : "dairesi, esası ya da karar numarası"; // yakın kaydı yalnız tarih elediyse yanlış yazılan tarih de olabilir
      n(`bu karar numarası arşivde aynı dairenin başka bir esasına ait: atfın ${alanlar} yanlış yazılmış olabilir (arşiv kaydı kesin kanıt değildir). O karar gösterilmedi: uydurma numara da gerçek bir karara denk gelebilir`);
      continue;
    }
    atifUyarisi(g, no, "eslesme_belirsiz");
    if (baskaKayit !== null) {
      hukumNotuYaz(g, no, olasiliklariYaz(kayit, baskaKayit, atif)); // «uyuşmuyor» notu esasın yanlış yazılmış olabileceğini söylemez
      continue;
    }
    hukumNotuYaz(
      g,
      no,
      `karar numarası arşivde aynı dairede yakın bir esasla kayıtlı (atıf E. ${atif.esas_no}; kayıt E. ${kayit.esas_no}${kayit.karar_tarihi === null ? "" : `, tarih ${kayit.karar_tarihi}`}): esas numarası yanlış yazılmış olabilir. Bağlantısı verilen kaydın atıftaki karar olduğu kanıtlanmadı; numarayı düzeltmeden önce metnini karar_getir ile okuyup karşılaştırın (kimlik: "${kayit.kimlik}")`,
    );
    if (atif.alinti !== undefined) n(alintiAranir(atif) ? ARSIV_ALINTI_NOTU : kisaAlintiNotu(atif.alinti));
    const yeni = sonucKur(atif, { var: "bilinmiyor", kunye: false, hata: "kunye_uyusmaz", link: kayit.resmi_link, kaynak: "arsiv" });
    if (g.kapsamEksik.has(sonuclar.get(no - 1)!)) g.kapsamEksik.add(yeni);
    sonuclar.set(no - 1, yeni);
  }
  if (g.yalnizZarf) return;
  const sonGun = !g.butce.bitti && sahipsizler.some(([no, atif]) => isaretliler.has(no) && atif.mahkeme === "Yargıtay") ? await arsivinSonGunu(g.arsiv, "yargitay") : null;
  for (const [no, atif] of sahipsizler) if (sonGun === null || atif.mahkeme !== "Yargıtay" || sonKararGunu(atif) > sonGun) g.esasDenetlenemedi.add(no);
}

// --- kanun atfı ---------------------------------------------------------------------------------------------------------------------

const BEDESTEN_MEVZUAT_ONEKI = "bedesten_mevzuat:";
const GECERLI_KIMLIK = /^[A-Za-z0-9_-]{1,64}$/;

const numaraNormal = (no: string): string => no.replace(/^0+(?=[0-9])/, "");

function mevzuatKunyesiMi(o: Sonuc): o is MevzuatKunye {
  return o.tip === "mevzuat";
}

/** Künye bir Kanun mu? `tr://kanun/` adresi, yoksa tür metni `Kanun` ya da kod `1` (`mevzuat.ts` ile aynı kural). */
function kanunMu(k: MevzuatKunye): boolean {
  return (k.tr_uri !== null && k.tr_uri.startsWith("tr://kanun/")) || trKucuk(k.tur.trim()) === "kanun" || k.tur.trim() === "1";
}

/**
 * Kanunun yürürlükten kaldırılmış ya da değiştirilmiş hükümlerini taşıyan belge mi (tür kodu `MULGA`; `MULGA_KHK` ve `MULGA_CBK` kanun değildir)? Kaynak 34 sayılı Cumhurbaşkanlığı
 * Kararnamesini de bu türle yazar (124 kaydın biri): adı kanun ya da Anayasa (2709) demeyen kayıt sayılmaz.
 */
const mulgaKanunMu = (k: MevzuatKunye): boolean => k.tur === "MULGA" && /kanun|anayasa/i.test(k.ad);
/** Notlarda kanun adları. */
const kanunAdlari = (kunyeler: readonly MevzuatKunye[]): string => kunyeler.map((k) => kirp(k.ad, 80)).join("; ");

/**
 * Metin kanunun kendi yürütme maddesiyle bitiyor mu: son hüküm tanındı ve ardından kanunun son maddesinden büyük düz numara gelmiyor. Geliyorsa kanun sürüyor (yürütme cümlesi gömülüydü) ya da sonradan
 * madde eklenmiştir: son madde bu metinden bilinemez. `mevzuat_getir` aynı kuralı izler (`araclar/mevzuat.ts` `tamMetindenAyikla`).
 */
function metinBittiMi({ metin, basliklar, sonMadde }: MetinBilgisi): boolean {
  const { kanunSonu } = maddeDizini(metin);
  return kanunSonu !== null && !basliklar.some((b) => b.onek === "" && b.ofset >= kanunSonu && b.araliklar.some((a) => Number(a.son.sayi) > sonMadde));
}

/**
 * `guvenilir`: ağaçta görünmeyen madde yokluğa kanıt olur. `bos`: güvenilmez, ama yalnız numaralı maddesi olmadığı için (657 sayılı Harita kanunu): son maddeyi tam metin gösterebilir.
 * `onbellekten`: ağaç yanıt önbelleğinden geldi, canlı metinde olmayan maddeyi kanıtlamaz.
 */
type AgacBilgisi = { tur: "hata"; sebep: Sebep } | { tur: "agac"; maddeler: MaddeNo[]; guvenilir: boolean; bos: boolean; enBuyuk: number; onbellekten: boolean };
/**
 * Kanunun tam metni. `engel`: metin alınamadı ya da madde başlıkları sonuna kadar okunamadı; böyle bir metinde bulunan madde yine vardır, bulunmayan "yok" sayılmaz.
 * `sonMadde`: kanunun kendi sırasındaki en büyük düz madde numarası (metne eklenmiş başka düzenlemenin maddesi sayılmaz). `onbellekten`: metin yanıt önbelleğinden geldi, içinde olmayan madde bulgu değildir.
 */
type MetinBilgisi = { metin: string; basliklar: readonly MaddeBasligi[]; sonMadde: number; engel: Sebep | null; onbellekten: boolean };
/** Aranan numarayı taşıyan bir kayıt; madde ağacı ve tam metni ilk gerektiğinde, çağrı boyunca birer kez alınır (başarısız istek de yinelenmez). */
type KanunKaydi = { kunye: MevzuatKunye; agac: () => Promise<AgacBilgisi>; metin: () => Promise<MetinBilgisi> };
type KanunBilgisi =
  | { tur: "hata"; sebep: Sebep }
  | { tur: "belirsiz"; not: string }
  | { tur: "yok" }
  /**
   * `kayitlar`: yürürlükteki Kanun kayıtları; `mulgalar`: aynı numaranın kaldırılmış hükümlerini taşıyan belge. En az biri doludur; yalnız ikincisi varsa kanun yürürlükten kaldırılmıştır.
   * `tam`: bu numaradaki bütün kanunlar görüldü (sayfa dışında kalan, okunamadan atlanan ya da kaynakta olmayan yok). Yalnız o zaman "madde yok" ya da "kaldırılmış" denebilir.
   * `notlar`, `belirsiz` (`eslesme_belirsiz`): numaranın kendisine ait bilgiler; bu dosyayla verilen her hükümle birlikte yazılır. `adlar`: numarayı taşıyan ayrı kanunların adları.
   */
  | { tur: "var"; kayitlar: KanunKaydi[]; mulgalar: KanunKaydi[]; tam: boolean; notlar: string[]; belirsiz: boolean; adlar: string[] };
/** Bir kanunun çağrı boyunca paylaşılan bilgisi. `onbellek.enEski` doluysa içinde yanıt önbelleğinden gelen parça vardır. */
type KanunDosyasi = { onbellek: YanitOnbellegi; bilgi: Promise<KanunBilgisi> };

/** Ağaçtaki bütün düz numaralı madde düğümleri (belge sırası; önekli maddenin düğümü yoktur); "Madde 5" ön eki de tanınır. */
function maddeleriTopla(ogeler: readonly Sonuc[], cikti: MaddeNo[] = []): MaddeNo[] {
  for (const o of ogeler) {
    if (o.tip !== "madde_dugumu") continue;
    if (o.madde_no !== null) {
      const no = maddeNoCoz(o.madde_no) ?? maddeNoCoz(o.madde_no.replace(/^\s*madde\s+/i, ""));
      if (no?.onek === "") cikti.push(no);
    }
    maddeleriTopla(o.cocuklar, cikti);
  }
  return cikti;
}

async function agaciAl(g: Gorev, ctx: FederasyonBaglami, kunye: MevzuatKunye, mulga: boolean): Promise<AgacBilgisi> {
  const id = kunye.kimlik.slice(BEDESTEN_MEVZUAT_ONEKI.length);
  if (!GECERLI_KIMLIK.test(id)) {
    g.durumlar.ekle("bedesten", "erisilemedi", "ayristirma");
    return { tur: "hata", sebep: "ayristirma" };
  }
  const s = await parcalariSor(g, [{ kaynak: "bedesten", islem: "madde_agaci", parametreler: { mevzuat_id: id } }], numaraNormal(kunye.mevzuat_no), ctx);
  const parca = s.parcalar[0]!;
  // Mülga belgenin ağacı hiç olmayabilir (1086: ağacı boş, metni 582 maddeyle tam): kaynak yanıt verip ağaç vermediyse bu eksiklik belirtisi değildir, okunan metin yeter.
  const agacsiz = mulga && (parca.tamam ? parca.toplam === 0 : parca.sebep === "ayristirma" || parca.sebep === "ayristirma_kaymasi");
  if (!agacsiz) g.durumlar.parca(parca);
  if (!parca.tamam && !agacsiz) return { tur: "hata", sebep: parca.sebep };
  const { ogeler, uyarilar, toplam } = parca.tamam ? parca : { ogeler: [] as Sonuc[], uyarilar: [] as string[], toplam: 0 };
  const maddeler = maddeleriTopla(ogeler);
  // Ağaç eksik/kaymış olabilirse içinde bir maddenin görünmemesi "madde yok" kanıtı değildir: düğüm atlandı (`ayristirma_kaymasi_olasi`), kaynağın kanaryası
  // bozuk, ya da toplam öğe sayısından büyük/tavan uyarısı var (kesik ağaç). `madde_agaci` `toplam`ı üst düzey düğüm sayısıdır.
  // Yakın engel (≤ 120 sn, `zarf.ts: engelYakin`) de aynı gerekçeyle ağacı güvenilmez yapar (`parcaKesinMi` ile aynı ilke). Numarasız ve çocuksuz bölüm ("Diğer Bilgiler")
  // eksiklik belirtisi DEĞİLDİR: hemen her kanunda vardır. Hiç numaralı madde yoksa kanunun son maddesi bilinmez: ağaç yine kanıt olmaz.
  const kayma = uyarilar.includes("ayristirma_kaymasi_olasi") || s.bozukKanaryalar.has("bedesten");
  const kesik = toplam > ogeler.length || uyarilar.includes("sonuc_tavani_kesildi");
  const engelli = engelYakin(s.engeller["bedesten"], saatAl(g.ctx).simdi());
  const saglikli = !kayma && !kesik && !engelli;
  const guvenilir = (agacsiz || maddeler.length > 0) && saglikli;
  const bos = !guvenilir && saglikli; // kaynağın durumunu `kanunDogrula` yazar: tam metin yetiyorsa eksik yoktur
  if (!guvenilir && !bos) g.durumlar.ekle("bedesten", "erisilemedi", kesik ? "http_400" : engelli ? "hiz_siniri" : kayma ? "ayristirma_kaymasi" : "ayristirma");
  return { tur: "agac", maddeler, guvenilir, bos, enBuyuk: maddeler.reduce((en, m) => Math.max(en, Number(m.sayi)), 0), onbellekten: s.onbellekten !== undefined };
}

async function metniAl(g: Gorev, ctx: FederasyonBaglami, kunye: MevzuatKunye, mulga: boolean): Promise<MetinBilgisi> {
  const r = await tekCagri(ctx, g.butce, "bedesten", "mevzuat_metni", { mevzuat_id: kunye.kimlik.slice(BEDESTEN_MEVZUAT_ONEKI.length) });
  const metin = r.tamam && r.islem === "getir" ? r.veri.metin : "";
  // Başlık sınırı aşıldıysa (`null`) ya da hiç madde başlığı yoksa son madde bilinmez, PDF'in gövdesi resimse metin eksiktir: bu metin yokluk kanıtı olamaz.
  const basliklar = maddeBasliklari(metin) ?? [];
  const duzler = basliklar.filter((b) => b.onek === "" && (mulga || !b.siraDisi)).flatMap((b) => b.araliklar);
  const sonMadde = duzler.reduce((en, a) => Math.max(en, Number(a.son.sayi)), 0);
  const eksik = r.tamam && r.islem === "getir" && govdeEksikMi(r.veri);
  const engel = !r.tamam ? r.sebep : eksik ? "pdf_donusturulemedi" : sonMadde === 0 ? "ayristirma" : null;
  if (engel !== null) g.durumlar.ekle("bedesten", "erisilemedi", engel);
  if (!r.tamam) kanunHatasi(g, kunye.mevzuat_no, engelKodu(r));
  hizSiniriniKaydet(g, r);
  return { metin, basliklar, sonMadde, engel, onbellekten: r.tamam && r.alinma !== undefined };
}

/** İlk çağrıda çalışır, sonrakiler aynı sözü paylaşır. */
function birKez<T>(is: () => Promise<T>): () => Promise<T> {
  let sozu: Promise<T> | undefined;
  return () => (sozu ??= is());
}

/** Numarayı taşıyan kayıtların isteği (`mevzuat_getir` Kanun için aynısını gönderir: önbellek kaydı ortaktır). */
const kayitIstegi = (no: string): PlanOgesi => ({ kaynak: "bedesten", islem: "mevzuat_ara", parametreler: { mevzuat_no: no, sayfa: 1, boyut: 20 } });

/** Kanun atfı arşive sorulmaz: isteğinin yedeği yoktur (`arsiv: null`). */
const kanunAc = (g: Gorev, no: string, onbellek: YanitOnbellegi): KanunDosyasi => ({ onbellek, bilgi: kanunuBul(g, { ...g.ctx, arsiv: null, yanitOnbellegi: onbellek }, no) });

async function kanunuBul(g: Gorev, ctx: FederasyonBaglami, no: string): Promise<KanunBilgisi> {
  const s = await parcalariSor(g, [kayitIstegi(no)], no, ctx);
  const parca = s.parcalar[0]!;
  g.durumlar.parca(parca);
  if (!parca.tamam) return { tur: "hata", sebep: parca.sebep };

  const simdi = saatAl(g.ctx).simdi();
  const kesin = parcaKesinMi(parca, s, simdi);
  const mevzuatlar = parca.ogeler.filter(mevzuatKunyesiMi);
  // Eski ve yeni kanun serisi numarayı paylaşabilir: 657 hem Devlet Memurları Kanunu'dur (son madde 239) hem eski seriden bir harita kanunudur (son madde 11). Tek kayda bakmak gerçek bir
  // atfa "yok" dedirtirdi: hepsi tutulur. Sıra: `tr://` adresi olan (yürürlükteki seri) önce, sonra kaynağın sırası.
  const ayniNumarali = [...new Map(mevzuatlar.filter((o) => o.kimlik.startsWith(BEDESTEN_MEVZUAT_ONEKI) && numaraNormal(o.mevzuat_no) === no).map((o) => [o.kimlik, o])).values()];
  const kanunlar = ayniNumarali.filter(kanunMu).sort((a, b) => Number(b.tr_uri !== null) - Number(a.tr_uri !== null));
  const mulgalar = ayniNumarali.filter(mulgaKanunMu);
  if (kanunlar.length + mulgalar.length > 0) {
    const notlar: string[] = [];
    let belirsiz = false;
    const adas = kanunlar.length > 1 ? undefined : KAYNAKTA_OLMAYAN_ADAS.get(no); // iki Kanun kaydı döndüyse adaş da kaynaktadır
    const tam = kesin.kesin && !parca.uyarilar.includes("ayristirma_kaymasi_olasi") && adas === undefined;
    if (adas !== undefined) {
      if (kanunlar.length === 0) {
        return { tur: "belirsiz", not: `kanun ${no}: kaynakta yalnız aynı numaralı eski bir kanunun kaldırılmış hükümleri var (${kanunAdlari(mulgalar)}); aynı numarayı taşıyan ${adas} tarihli kanun kaynakta yok, atıf denetlenemedi` };
      }
      belirsiz = true;
      notlar.push(`kanun ${no}: aynı numarayı taşıyan ${adas} tarihli başka bir kanun kaynakta yok; sonuç yalnız kaynaktaki kanun (${kanunAdlari(kanunlar)}) içindir, bulunmayan maddeye "yok" denmez`);
    }
    const ayriKanunlar = [...kanunlar, ...mulgalar.filter((m) => kanunlar.every((k) => ilkSozcuk(k) !== ilkSozcuk(m)))];
    if (ayriKanunlar.length > 1) {
      belirsiz = true;
      notlar.push(`kanun ${no}: kaynakta bu numarayı taşıyan ${ayriKanunlar.length} ayrı kanun var (${kanunAdlari(ayriKanunlar)}); hangisinin kastedildiği belirsiz, resmi_link maddenin bulunduğu kayıttır`);
    }
    if (kanunlar.length === 0) {
      belirsiz ||= !tam;
      notlar.push(
        tam
          ? `kanun ${no}: yürürlükten kaldırılmış kanun (${kanunAdlari(mulgalar)}); geçiş hükümleri bazı maddelerini uygulatmayı sürdürebilir (ör. HMK geçici m.3, 5320 m.8), bu denetlenmedi`
          : `kanun ${no}: yalnız kaldırılmış hükümlerin kaydı görüldü (${kanunAdlari(mulgalar)}) ama kayıtların tamamı görülemedi; yürürlükte olup olmadığı bilinmiyor`,
      );
    }
    if (adas === undefined && kanunlar.length > 0 && ayriKanunlar.length === 1) g.adiYazilacak.set(no, kanunAdlari(kanunlar)); // öbür durumlarda adı yukarıdaki notta geçti
    const kaydet = (mulga: boolean) => (kunye: MevzuatKunye): KanunKaydi => ({ kunye, agac: birKez(() => agaciAl(g, ctx, kunye, mulga)), metin: birKez(() => metniAl(g, ctx, kunye, mulga)) });
    return { tur: "var", kayitlar: kanunlar.map(kaydet(false)), mulgalar: mulgalar.map(kaydet(true)), tam, notlar, belirsiz, adlar: ayriKanunlar.map((k) => k.ad) };
  }
  // Aday yok: kesin boşluk mu?
  const d = zarflariBirlestir([parca], s.engeller, s.bozukKanaryalar, { simdi });
  if (d.durum === "kaynak_erisilemedi") {
    const sebep = d.sebep ?? "ayristirma";
    g.durumlar.ekle("bedesten", "erisilemedi", sebep);
    return { tur: "hata", sebep };
  }
  // Öğe döndü ama hiçbiri Kanun değil (örn. aynı numaralı Yönetmelik/KHK): kanarya bozukken, yakın engel varken ya da kesik sayfada bu yanıt "kanun yok" kanıtı değildir.
  if (!kesin.kesin) {
    g.durumlar.ekle("bedesten", "erisilemedi", kesin.sebep);
    return { tur: "belirsiz", not: `kanun ${no}: Bedesten yanıtı kanıt değil (${kesin.sebep}: kanarya bozuk, yakın engel ya da kesik sayfa); dönen kayıtlar arasında Kanun görülemedi` };
  }
  if (mevzuatlar.length > 0 && !mevzuatlar.some((o) => numaraNormal(o.mevzuat_no) === no)) return { tur: "belirsiz", not: `kanun ${no}: dönen kayıtların hiçbiri bu numarayı taşımıyor (numara süzgeci uygulanmamış olabilir)` };
  return { tur: "yok" };
}

/** Maddenin başlığı: "Madde 24 ilâ 59 - ", "MADDE 4/a – ", "Ek Geçici Madde 3 – ". */
const MADDE_BASLIGI = new RegExp(`^\\s*(?:(?:${MADDE_ONEKI})\\s+){0,2}\\p{L}+(?:[^\\p{L}()/]|\\/\\p{L}{1,3}(?!\\p{L})|(?:il[aâ]|ve)(?!\\p{L}))*`, "iu");
/** Başlığın hemen ardındaki değişiklik notları (1) ve kalanı (2): "Madde 24 ilâ 59 - (Mülga: 31/5/2006-5510/106 md.)". Araya hüküm ya da bent imi girmişse eşleşmez. */
const BASLIK_NOT_KALAN = new RegExp(`${MADDE_BASLIGI.source}((?:\\([^()]*\\)\\s*)+)([\\s\\S]*)$`, "iu");
/** Maddenin yerinde yalnız değişiklik notları kaldıysa o notlar, yoksa "". Kalanda yalnız sonraki maddenin başlık satırları olabilir: noktayla biten satır maddeden kalan hükümdür. */
function yalnizNotlar(metin: string): string {
  const [, notlar, kalan] = BASLIK_NOT_KALAN.exec(metin) ?? [];
  return notlar !== undefined && kalan!.split("\n").every((satir) => !/\.(?:\s|\[[0-9]{1,3}\])*$/u.test(satir)) ? notlar : "";
}

const OLAY_SOZU = "(?:mülga|değişik|ek|yeniden|başlığı|[İi]ptal|aynen)(?!\\p{L})";
/**
 * Değişiklik notunda bir olayın bittiği yer: ayraç ya da olay sözünden önceki noktalı virgül (iptal notunun içinde de noktalı virgül vardır: "E.: 2020/76; K.: 2023/172"). Kaynak olayları noktayla da ayırır:
 * "(Ek: 19/4/1979 - 2229/33 md. Mülga: 31/5/2006-5510/106 md.)" (1479 ek m. 2; tohumda önekli 17 başlık). Notun içinde kısaltma noktaları da vardır: noktadan sonraki söz ancak iki noktası ya da tarihi varsa olaydır.
 */
const OLAY_SINIRI = new RegExp(`[()]|[;¸]\\s*(?=${OLAY_SOZU})|\\.\\s*(?=${OLAY_SOZU}(?:[^:;().0-9]{0,40}:|\\s*[0-9]{1,2}/))`, "iu");

/**
 * Yürürlükteki kanun metnindeki maddenin yerinde yalnız kaldırma notu mu var? Notlardaki SON olay belirler ("Yeniden düzenleme: …; Mülga: …" kaldırılmış, "Mülga: …; Yeniden düzenleme: …"
 * yürürlüktedir; "Aynen kabul" olay sayılmaz) ve bütün maddeyi anmalıdır ("Mülga birinci fıkra: …" değil). Yanlış "kaldırılmış" demek dememekten ağırdır: kuşkuda `false`.
 * Ölçüm: tohumun 27.187 maddesinden 2.194'ü, önekli 6.115 başlığın 1.015'i.
 */
export function yalnizMulgaNotu(metin: string): boolean {
  const olaylar = yalnizNotlar(metin).split(OLAY_SINIRI).flatMap((o) => o.split(/[;¸]/)).map((o) => o.trim()).filter((o) => o !== "" && !/^aynen kabul/iu.test(o));
  return /^mülga(?:\s*[:–])?\s*[0-9]|mülgadır\.$/iu.test(olaylar.at(-1) ?? "");
}

/**
 * Maddenin yerinde yalnız değişiklik notları kalmış ve SON olay Anayasa Mahkemesi iptaliyse o not ("İptal: Anayasa Mahkemesinin 11/10/2023 tarihli ve E.: 2020/76; K.: 2023/172 sayılı Kararı ile",
 * 5651 m. 9), yoksa `null`. Hüküm kalmadığı için hangi fıkranın ya da cümlenin iptal edildiği aranmaz (4721 m. 187: "İptal cümleler: …"). Ölçüm: tohumun 27.187 maddesinden 88'i,
 * önekli 6.115 başlığın 110'u; yanlış yok.
 */
export function iptalNotu(metin: string): string | null {
  const son = yalnizNotlar(metin).split(OLAY_SINIRI).map((o) => o.trim()).filter((o) => /\p{L}/u.test(o)).at(-1) ?? "";
  return /^[İi]ptal(?!\p{L})/u.test(son) ? son : null;
}

/** Değişiklik notu; ayracı eksik ya da iç içe yazılmış da olabilir: "((Mülga:2/7/2018-KHK-703/92 md.)", "(Ek:… md.; (Mülga: … md.)", "İptal: … Kararı ile.)". */
const DEGISIKLIK_NOTU = /\([^()]*\)|\([^()]{0,200}(?=\()|[İi]ptal:[^()]{0,300}\)/gu;
/**
 * Maddeden geriye yalnız değişiklik notları kalmış ve SON olay bir kaldırma ya da iptal mi? `yalnizMulgaNotu` ile `iptalNotu`nun kesin okuyamadığı yazımlar içindir (6083 m. 3: ayraç dengesiz;
 * 3332 m. 6: "tarih itibarı ile"; 4865 m. 15: fıkralar tek tek kaldırılmış): madde kalkmış OLABİLİR. Noktalamayla biten satır hükümdür; sonunda eski düz dipnot numarası da olabilir (298 m. 85:
 * "olamaz.45"). Ölçüm: tohumda 22 madde (toplu başlıklar açılarak) ve önekli 8 başlık, hepsinde hüküm kalmamış.
 */
function hukumKalmamis(metin: string): boolean {
  const govde = metin.replace(MADDE_BASLIGI, "");
  const olaylar = (govde.match(DEGISIKLIK_NOTU) ?? []).join(" ").split(OLAY_SINIRI).filter((o) => /^\s*(?:mülga|değişik|ek|yeniden|[İi]ptal)(?!\p{L})/iu.test(o));
  const kalan = govde.replace(DEGISIKLIK_NOTU, " ").replace(/\[[0-9]{1,3}\]/g, "").split("\n");
  return /^\s*(?:mülga|[İi]ptal)/iu.test(olaylar.at(-1) ?? "") && !kalan.some((satir) => /[.,;:][\s0-9]*$/u.test(satir) && /\p{L}/u.test(satir));
}

/** Ayıklanan maddenin kendi metni: sondaki kenar başlığı (sonraki maddenindir) atılmış olarak. */
function maddeninGovdesi({ metin: madde, baslik, ayrilan }: BulunanMadde, { metin, basliklar }: MetinBilgisi): string {
  // Yürütme maddesinin ardındakiler zaten ayrılmıştır; metne eklenmiş sonraki maddenin (3160 m. 50) başlığı bu maddenin içinde değildir.
  if (ayrilan > 0) return madde;
  let govde = madde;
  const sonrakinin = kenarBasligi(metin, basliklar, basliklar.findIndex((b) => b.ofset === baslik.ofset) + 1)?.split("\n").length ?? 0;
  for (let n = 0; n < sonrakinin; n++) govde = pyKirp(govde.slice(0, govde.lastIndexOf("\n")));
  return sonrakiBasliklariAt(govde);
}

/**
 * Maddenin bir Anayasa Mahkemesi iptalini anan dipnotları ("[39]"). HMK m. 326/2'nin bir bölümü iptal edildi, metin olduğu gibi duruyor ve bunu yalnız dipnot söylüyor. Madde ile tanımlar AYNI metinden
 * gelir: numaralar kaynağın madde düğümünde farklı olabilir. Hangi imin maddenin olduğuna `mevzuat_getir`in kuralları karar verir (`kenar-basligi.ts`): kaynak kenar başlığını `MADDE N` satırının üstüne
 * yazar, yani maddenin sonundaki başlık sonrakinindir (HMK m. 340'ın sonundaki [44] m. 341'in), kendi başlığı da öncekinin sonundadır; yinelenen dipnotun numarası ayraçsız olabilir (1136 m. 29–31).
 * Ölçüm: 42 canlı metnin 2.938 maddesinde sayılan dipnotlar `mevzuat_getir`inkilerle aynı.
 */
function maddeninDipnotlari(bulunan: BulunanMadde, { metin, basliklar }: MetinBilgisi, govde: string): Pick<MetindekiMadde, "dipnotlar" | "bekleyen"> {
  const kenar = kenarBasligi(metin, basliklar, basliklar.findIndex((b) => b.ofset === bulunan.baslik.ofset));
  const oncekiler = new Set(Array.from(metin.slice(0, bulunan.baslik.ofset).matchAll(/\[([0-9]{1,3})\]/g), (m) => m[1]!));
  const imli = duzImleriAyracla(kenar === null ? govde : `${kenar}\n${govde}`, kenar, (no) => oncekiler.has(no));
  return dipnotHukumleri(imli, metin);
}

/** Maddenin dipnotlarından hükme söylenenler: iptali ananlar ve metne işlenmemiş ileri tarihli değişiklikler. */
function dipnotHukumleri(madde: string, metin: string): Pick<MetindekiMadde, "dipnotlar" | "bekleyen"> {
  const { dipnotlar } = dipnotlariBul(madde, metin);
  return { dipnotlar: dipnotlar.filter((d) => d.aymIptali).map((d) => `[${d.no}]`), bekleyen: dipnotlar.flatMap(bekleyenleriOku) };
}

/** Maddenin bir kaydın metnindeki hâli: hükmün ve notların baktığı kadarı (`BulunanMadde`). `yazim`: kanundaki yazımı. `kusku`: bu kanunun maddesi olduğu kesin değilse nedeni; öyleyse hüküm verilmez. `govde`: `maddeninGovdesi`, fıkra onda aranır. */
type MetindekiMadde = Pick<BulunanMadde, "metin" | "oburleri" | "belirsiz" | "oburYazim"> & { govde: string; yazim: MaddeNo; kusku: string | null; dipnotlar: string[]; bekleyen: Bekleyen[] };

/**
 * Madde kaynakta (`yer`) bulundu. Atıf fıkra taşıyorsa (ya da metinde çözülemeyen bir fıkra anılıyorsa) künye eşleşmesi kanıtsız `true` olamaz.
 * `mulga`: maddenin bugün yürürlükte olmadığı görüldü. `madde`: yanıtta yazılan adı (`muvakkat 5` sorulur, `geçici 5` yazılır: `yanittakiNo`). `fikraYeri`: fıkranın aranacağı madde metni; `null` ise fıkra denetlenemez.
 * `baskasininOlabilir`: atıftaki madde başka bir kanunun olabilir, olmayan fıkraya "yok" denmez.
 *
 * Sonuç, bulunan fıkranın, yoksa maddenin sözünü taşır (`alinti`): ajan atfın anlattığıyla karşılaştırsın. Atıftaki fıkra maddede yoksa ve maddenin metni kesin değilse (`fikraYeri` `null`) taşımaz.
 */
function maddeVar(
  g: Gorev,
  atif: KanunAtfi,
  no: number,
  kunye: MevzuatKunye,
  yer: "ağaçta" | "kanunun tam metninde" | "kanunun kaldırılmış hükümlerinde",
  mulga = false,
  madde = atif.madde,
  fikraYeri: { metin: string; baskasininOlabilir: boolean } | null = null,
  hukumMetni: string | undefined = undefined,
): DogrulamaSonucu {
  // Metinde geçersiz (1–99 dışı) ya da tanınamayan ("ikinci fıkrası", "son fıkrası") fıkra yazılmışsa (ayıklayıcı fıkrayı şema gereği düşürür ama işaretler) aynı kural uygulanır:
  // saçma fıkra geçerli fıkradan daha temiz sonuç alamaz.
  const gecersizFikra = atif.fikra === undefined && g.gecersizFikra.has(no);
  const yazilan: KanunAtfi = { ...atif, madde };
  g.bakilanlar.get(no)!.bulunan = kunye.ad;
  const hukum: { hukum?: Hukum } = hukumMetni === undefined ? {} : { hukum: hukumSec(hukumMetni, atif.fikra, true) };
  const soz = (metin: string | undefined): { metin?: string; hukum?: Hukum } => ({ ...(metin === undefined ? {} : { metin: maddeAlintisi(metin, g.alintiAzami) }), ...hukum });
  if (atif.fikra === undefined && !gecersizFikra) return sonucKur(yazilan, { var: true, kunye: true, mulga, link: kunye.resmi_link, ...soz(fikraYeri?.metin) });
  const fikra = atif.fikra === undefined || fikraYeri === null ? null : fikraBul(fikraYeri.metin, atif.fikra, { kanun: true });
  if (fikra?.tur === "var") {
    if (fikra.hukumsuz) {
      g.ihtiyat.add(no);
      ekNotYaz(g, no, `fıkra ${atif.fikra} numarasıyla duruyor ama yerinde yalnız değişiklik notu var: kaldırılmış ya da iptal edilmiş olabilir, metni okuyun (mevzuat_getir)`);
    }
    return sonucKur(yazilan, { var: true, kunye: true, mulga, link: kunye.resmi_link, ...soz(fikra.metin) });
  }
  if (fikra?.tur === "yok") {
    if (fikraYeri!.baskasininOlabilir) {
      uyariEkle(g, "eslesme_belirsiz");
      hukumNotuYaz(g, no, `maddenin son fıkrası ${fikra.son}, fıkra ${atif.fikra} onda yok; ama atfın başka bir kanunun maddesi olabileceğinden "yok" denmedi`);
      return sonucKur(yazilan, { var: true, kunye: "bilinmiyor", mulga, link: kunye.resmi_link, ...hukum });
    }
    hukumNotuYaz(g, no, `madde ${madde} var, fıkra ${atif.fikra} yok: ${yer} maddenin son fıkrası ${fikra.son}; son günlerde eklenen fıkra kaynağa işlenmemiş olabilir`);
    return sonucKur(yazilan, { var: true, kunye: false, mulga, hata: "kunye_uyusmaz", link: kunye.resmi_link, ...hukum });
  }
  uyariEkle(g, "fikra_duzeyi_desteklenmiyor");
  // Söz ortaktır, numara yazmaz: aynı notlar tek satırda toplanır (`notlariTopla`; ölçüm, 100 fıkralı madde: notlar 12,0 → 1,2 bin karakter). Madde ve fıkra numarası sonucun `atif`ındadır.
  ekNotYaz(
    g,
    no,
    gecersizFikra
      ? `fıkra numarası geçersiz ya da tanınamadı (metindeki fıkra 1–99 arası tek sayıya çözülemedi: 0, > 99, çoklu, "son" …) ve doğrulanamaz: yalnız madde ${yer} bulundu; künye eşleşmesi bilinmiyor`
      : `fıkra düzeyi doğrulanamaz: yalnız madde ${yer} bulundu, fıkra denetlenmedi${fikra === null ? "" : ` (${fikra.neden})`}; künye eşleşmesi bilinmiyor`,
  );
  return sonucKur(yazilan, { var: true, kunye: "bilinmiyor", mulga, link: kunye.resmi_link, ...soz(fikraYeri?.metin) });
}

/**
 * Kanun atfının hükmü. Kanunun bir isteği yanıtsız kaldıysa kesinleşmeyen atıf, engel kalkınca hüküm alabilir.
 *
 * Yanıt önbelleği yalnız "var" diyebilir: başka her sonuçta (yok, bilinmiyor, madde ya da fıkrası önbellekteki metinde çıkmadı) ilk geçiş atılır ve önbellekten gelen parçalar bir kez canlıdan alınır. "Mülga" da böyledir: yürürlükte
 * kaydın, maddede hükmün ya da numarayı taşıyan başka kanunun kalmadığını söyler. Canlı dosya çağrının bütün atıflarına geçer (öncekiler: `atiflariIsle`); kaynak yanıt vermediyse önbellekteki dosya durur: metinde
 * duran madde kaynak düşükken de doğrulanır.
 */
async function kanunDogrula(g: Gorev, atif: KanunAtfi, no: number): Promise<DogrulamaSonucu> {
  const kanunNo = numaraNormal(atif.no);
  let dosya = g.kanunlar.get(kanunNo);
  if (dosya === undefined) g.kanunlar.set(kanunNo, (dosya = kanunAc(g, kanunNo, yanitOnbellegi(g.onbellek))));
  const yeniGecis = (): Gorev => ({ ...g, notlar: [], uyarilar: [], ihtiyat: new Set(), hukumNotlari: new Map(), detayNotlari: new Map(), bakilanlar: new Map(), gecenGunler: [] });
  let gecis = yeniGecis();
  let s = await kanunHukmu(gecis, atif, no, dosya);
  if (s === null || (dosya.onbellek.enEski !== null && (s.var !== true || s.kunye_eslesir === false || s.yururlukte === "mulga"))) {
    dosya = kanunAc(g, kanunNo, canlidan(dosya.onbellek));
    gecis = yeniGecis();
    s = (await kanunHukmu(gecis, atif, no, dosya))!; // canlı dosya `null` vermez
    if (s.hata_kodu !== "kaynak_erisilemedi") g.kanunlar.set(kanunNo, dosya);
  } else if (dosya.onbellek.enEski !== null && gecis.gecenGunler.some((gun) => gun > istanbulZamani(dosya!.onbellek.enEski!).slice(0, 10))) {
    // Kopya alındıktan sonra yürürlüğe giren bir değişikliği işlememiş: canlıya sorulur. Canlıdan eksiksiz okunamazsa kopyanın hükmü, eski olduğunu söyleyen notuyla kalır.
    const yeni = kanunAc(g, kanunNo, canlidan(dosya.onbellek));
    const yeniden = yeniGecis();
    const y = await kanunHukmu(yeniden, atif, no, yeni);
    if (y?.var === true && !g.kanunHatalari.get(kanunNo)?.size) {
      [dosya, gecis, s] = [yeni, yeniden, y];
      g.kanunlar.set(kanunNo, yeni);
    }
  }
  const { notlar, uyarilar, ihtiyat, hukumNotlari, detayNotlari, bakilanlar } = gecis;
  g.kanunHukumleri.set(no, { notlar, uyarilar, ihtiyat, hukumNotlari, detayNotlari, bakilanlar, kanunNo, canli: !dosya.onbellek.oku, enEski: dosya.onbellek.enEski });
  for (const r of g.onbellek.istek.canli.values()) if (r.tamam && r.islem === "getir") r.veri.ham_b64 = null; // ham bayt burada kullanılmaz, çağrı boyunca birikmesin
  const hatalar = g.kanunHatalari.get(kanunNo);
  if (s.var === "bilinmiyor" && hatalar !== undefined) g.yanitsizlar.set(no, hatalar);
  return s;
}

/** `null`: aranan madde önbellekten gelen metinde yok ya da canlı metinde olmayıp yalnız önbellekten gelen ağaçta var; hüküm canlı parçalarla verilir. */
async function kanunHukmu(g: Gorev, atif: KanunAtfi, no: number, dosya: KanunDosyasi): Promise<DogrulamaSonucu | null> {
  const n = (s: string): void => void g.notlar.push(`atif_${no}: ${s}`);
  const h = (s: string): void => hukumNotuYaz(g, no, s);
  const kanunNo = numaraNormal(atif.no);
  const k = await dosya.bilgi;
  if (k.tur === "hata") {
    h(`kaynak erişilemedi (${k.sebep}); atıf "yok" sayılmadı`);
    return erisilemediSonucu(atif);
  }
  if (k.tur === "belirsiz") {
    uyariEkle(g, "eslesme_belirsiz");
    h(k.not);
    return sonucKur(atif, { var: "bilinmiyor" });
  }
  if (k.tur === "yok") {
    // Kapsam dışı yıldaki karar gibi: kaynağa bakıldı, kayıt yok, ama bu yokluk kanıtı değil (3182, 4389 ve 5680 gerçek kanunlardır ve kaynakta hiç yoktur).
    h(`${kanunNo} numaralı kanunun kaynakta ne yürürlükteki ne mülga kaydı var; kaynak bütün kanunları taşımaz (3182 ve 4389 da yok), bu yüzden "yok" denmedi`);
    return sonucKur(atif, { var: "bilinmiyor", hata: "bulunamadi" });
  }
  g.bakilanlar.set(no, { no: kanunNo, adlar: k.adlar });
  g.notlar.push(...k.notlar);
  if (k.notlar.length > 0) g.hukumNotlari.set(no, k.notlar.at(-1)!); // maddenin kendi hükmü olumsuz ya da belirsizse onun notu yerine geçer
  if (k.belirsiz) uyariEkle(g, "eslesme_belirsiz");

  const link = [...k.kayitlar, ...k.mulgalar][0]!.kunye.resmi_link;
  const hedef = maddeNoCoz(atif.madde);
  if (hedef === null) {
    uyariEkle(g, "eslesme_belirsiz");
    h(`madde ${atif.madde}: biçim tanınmadı; doğrulanamadı`);
    return sonucKur(atif, { var: "bilinmiyor", link });
  }
  const onekli = hedef.onek !== "";
  const kaldirilmis = k.kayitlar.length === 0; // yürürlükte kaydı yok: yalnız kaldırılmış hükümlerin belgesi okunur
  const mulgaKanun = kaldirilmis && k.tam; // kayıtların tamamı görülemediyse kaldırıldığı söylenemez
  const kayitlar = kaldirilmis ? k.mulgalar : k.kayitlar;
  let metinEngeli: Sebep | null = null;
  let harfsiziVar = false;
  let sonMadde = 0;
  /**
   * Maddeyi kaydın metninde arar; yoksa metnin son maddesini, okunamadığını ve harfsiz maddeyi hükme taşır. Kaldırılmış hükümlerin belgesi bölüm bölümdür, başka kanunların maddelerini de taşır: önekli madde orada
   * `mevzuat_getir`in okuduğu gibi aranır (`mulgaMaddesi`), iki araç aynı başlığa aynı şeyi söyler. Düz maddenin işaretine orada bakılmaz: eski ve yeni metinler sırasız durur (765'in 603 maddesinin 330'u
   * işaretlidir ve hepsi kendi maddesidir).
   */
  const metindeAra = async (kayit: KanunKaydi): Promise<MetindekiMadde | null> => {
    const m = await kayit.metin();
    const mulgaBelge = mulgaKanunMu(kayit.kunye);
    if (onekli && mulgaBelge) {
      const s = mulgaMaddesi(m.metin, atif.madde, kanunNo);
      const kusku = mulgaKuskusu(s);
      const metinler = s.tur === "bulundu" ? s.metinler.map((x) => x.metin) : [];
      if (metinler.length > 0 || kusku !== null) {
        const [yazim, oburYazim] = s.tur === "bulundu" ? [s.yazim, s.oburYazim] : [hedef, null];
        return { metin: metinler[0] ?? "", govde: metinler[0] ?? "", yazim, oburYazim, oburleri: 0, belirsiz: false, kusku: kusku === null ? null : `kaldırılmış hükümlerin belgesinde ${kusku}`, ...dipnotHukumleri(metinler.join("\n\n"), m.metin) };
      }
    }
    const bulunan = onekli && mulgaBelge ? null : maddeAyiklaDetay(m.metin, atif.madde);
    if (bulunan?.tur === "bulundu") {
      const kusku = bulunan.siraDisi && !mulgaBelge ? `kanunun ${onekli ? "yürütme maddesinden sonra duruyor" : "kendi madde sırasına oturmuyor"}: metne eklenmiş başka bir düzenlemeye ait olabilir` : null;
      const govde = maddeninGovdesi(bulunan, m);
      return { ...bulunan, govde, yazim: kanundakiNo(hedef, bulunan), kusku, ...maddeninDipnotlari(bulunan, m, govde) };
    }
    harfsiziVar ||= maddeAyiklaDetay(m.metin, hedef.sayi).tur === "bulundu";
    sonMadde = Math.max(sonMadde, m.sonMadde);
    metinEngeli ??= m.engel;
    return null;
  };
  /** Yerinde yalnız not kalan maddede de söylenir: 1136 m. 28–31'i kaldıran hüküm iptal edilmiştir ve bunu yalnız dipnot yazar. */
  const dipnotlariSoyle = (dipnotlar: readonly string[]): void => {
    if (dipnotlar.length === 0) return;
    g.ihtiyat.add(no);
    ekNotYaz(
      g,
      no,
      dipnotlar.length === 1
        ? `maddenin ${dipnotlar[0]} numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun (mevzuat_getir)`
        : `maddenin ${dipnotlar.join(", ")} numaralı dipnotları Anayasa Mahkemesi iptal kararlarını anıyor: iptal edilen bu bölümler ya da onları değiştiren hükümler olabilir, dipnotları okuyun (mevzuat_getir)`,
    );
  };
  /** İleride ya da günü gelmiş ama metne işlenmemiş değişiklik (`bekleyen.ts`); kaldırılmış hükümlerin belgesinde söylenmez. */
  const bekleyeniSoyle = ({ bekleyen, oburYazim }: MetindekiMadde): void => {
    if (kaldirilmis || bekleyen.length === 0) return;
    const madde = bekleyenMaddeAdi(onekli ? maddeNoYaz(yanittakiNo(hedef, oburYazim)) : atif.madde);
    const soylenen = bekleyenNotlari(bekleyen.map((b) => ({ ...b, madde })), istanbulZamani(saatAl(g.ctx).simdi()).slice(0, 10));
    if (soylenen.ihtiyat) g.ihtiyat.add(no); // gün gelmemiş değişiklik bugünkü atfı kuşkulu yapmaz
    for (const u of soylenen.uyarilar) uyariEkle(g, u);
    for (const soz of soylenen.notlar) ekNotYaz(g, no, soz);
    if (soylenen.sonGecen !== null) g.gecenGunler.push(soylenen.sonGecen);
  };
  /** Önekli maddenin yanıttaki adı ve hakkında söylenecekler; yerini `kusku` söyler. */
  const onekliAdi = (s: MetindekiMadde): string => (onekli ? maddeNoYaz(yanittakiNo(hedef, s.oburYazim)) : atif.madde);
  const onekliyiSoyle = (s: MetindekiMadde): void => {
    if (!onekli) return;
    const fark = yazimFarki(hedef, s.yazim, s.oburYazim);
    if (fark !== null) n(`madde ${maddeNoYaz(fark[0])} kanunda ${maddeNoYaz(fark[1])} olarak yazılı`);
    // `belirsiz`de ilk not hangi başlığın alındığını söyler: kuşku odur.
    onekliNotlari(hedef, { ...s, siraDisi: false }).forEach((soz, i) => (s.belirsiz && i === 0 ? ekNotYaz(g, no, soz) : n(soz)));
    if (s.belirsiz) uyariEkle(g, "eslesme_belirsiz");
  };
  // Önce tam metin: her maddeyi taşır, kaldırıldığını ya da iptal edildiğini de gösterir. Yerinde yalnız not varsa aynı numaralı öbür kanuna da bakılır: madde orada duruyor olabilir.
  let notlu: { kayit: KanunKaydi; iptal: string | null; bulunan: MetindekiMadde } | null = null;
  let notBelirsiz = false;
  let kuskulu: { kayit: KanunKaydi; bulunan: MetindekiMadde } | null = null;
  for (const kayit of kayitlar) {
    const b = await metindeAra(kayit);
    if (b === null && (await kayit.metin()).onbellekten) return null;
    if (b === null) continue;
    if (b.kusku !== null) {
      kuskulu ??= { kayit, bulunan: b };
      continue;
    }
    const iptal = iptalNotu(b.metin);
    const mulga = iptal === null && yalnizMulgaNotu(b.metin);
    // Aynı adı taşıyan başlıklardan hangisinin kanunun olduğu bilinmiyorsa (2942 geçici m. 13: ilki iptal, ikincisi yürürlükte) ilkinin notu da kesin değildir.
    const belirsiz = !mulgaKanun && (mulga ? b.belirsiz : iptal !== null || hukumKalmamis(b.metin));
    if (iptal !== null || mulga || belirsiz) {
      notlu ??= { kayit, iptal, bulunan: b };
      notBelirsiz ||= belirsiz;
      continue;
    }
    onekliyiSoyle(b);
    dipnotlariSoyle(b.dipnotlar);
    bekleyeniSoyle(b);
    // Kaldırılmış hükümlerin belgesi maddenin yalnız değişen parçasını taşıyabilir; aynı adlı başlıkların hangisinin kanunun olduğu bilinmiyorsa fıkra da başkasının olabilir; eksik okunan metinde fıkra düşmüş olabilir.
    const baskasininOlabilir = k.belirsiz || !k.tam || kayitlar.length > 1 || g.tanimdanGelen.has(no) || g.zincirdenGelen.has(no);
    const metinKesin = !b.belirsiz && b.oburYazim === null && (await kayit.metin()).engel === null;
    const fikraYeri = kaldirilmis || !metinKesin ? null : { metin: b.govde, baskasininOlabilir };
    return maddeVar(g, atif, no, kayit.kunye, "kanunun tam metninde", mulgaKanun, onekliAdi(b), fikraYeri, fikraYeri?.metin);
  }
  if (notlu !== null) {
    const { kayit, iptal, bulunan } = notlu;
    const kesinMulga = iptal === null && !notBelirsiz && k.tam && metinEngeli === null;
    const ad = onekliAdi(bulunan);
    if (iptal !== null) h(`madde ${ad}: kanun metninde yerinde yalnız iptal notu var (${kirp(iptal, IPTAL_NOTU_AZAMI)}); iptalin yürürlüğe girişi ertelenmiş olabilir, bu denetlenmedi`);
    else if (notBelirsiz) h(`madde ${ad}: kanun metninde yerinde yalnız değişiklik notları var: yürürlükten kalkmış ya da iptal edilmiş olabilir, metni okuyun (mevzuat_getir)`);
    else if (kesinMulga) h(`madde ${ad} yürürlükten kaldırılmış: kanun metninde yerinde yalnız "(Mülga: …)" notu var`);
    else {
      uyariEkle(g, "eslesme_belirsiz");
      const neden = k.tam ? `aynı numaralı başka bir kanunun metni okunamadığından (${metinEngeli})` : "kanunun kayıt listesi eksik olabileceğinden";
      h(`madde ${ad}: kanun metninde yerinde yalnız "(Mülga: …)" notu var; ${neden} hüküm verilmedi`);
    }
    if (notBelirsiz) g.ihtiyat.add(no); // iptal notu da böyledir; kaldırılmış kanunda ipucunu `mulga` temkinli yapar
    onekliyiSoyle(bulunan);
    dipnotlariSoyle(bulunan.dipnotlar);
    bekleyeniSoyle(bulunan);
    return maddeVar(g, atif, no, kayit.kunye, "kanunun tam metninde", iptal !== null ? mulgaKanun : kesinMulga, ad, null, kaldirilmis || notBelirsiz ? undefined : bulunan.govde);
  }
  // Metne eklenmiş başka bir düzenlemenin maddesi (3160 m. 50, 818 geçici m. 1); `mevzuat_getir` de aynı uyarıyı verir. Ağaca sorulmaz: kanunun kendi sırasını yalnız tam metin gösterir.
  if (kuskulu !== null) {
    const { kayit, bulunan } = kuskulu;
    const madde = onekliAdi(bulunan);
    uyariEkle(g, "eslesme_belirsiz");
    h(`madde ${madde} ${bulunan.kusku}; "var" da "yok" da denmedi`);
    onekliyiSoyle(bulunan);
    return sonucKur({ ...atif, madde }, { var: "bilinmiyor", link: kayit.kunye.resmi_link });
  }

  /** Bakılan metinlerde olmayan önekli maddenin notu. Kaldırılmış hükümlerin belgesinde son önekli madde başka kanunun olabilir (818'de tek geçici madde 3678 sayılı Kanunundur) ve kalkmış kanuna madde eklenmez: orada «son madde» söylenmez. */
  const onekliYokluguSoyle = async (): Promise<void> => {
    const bugun = istanbulZamani(saatAl(g.ctx).simdi()).slice(0, 10);
    const belgedeYok = `madde ${atif.madde} kaldırılmış hükümlerin belgesinde bulunamadı: belge yalnız değiştirilen ya da kaldırılan hükümleri taşıyor olabilir, maddenin olmadığı söylenemez`;
    for (const kayit of kayitlar) h(`${kayitlar.length === 1 ? "" : `${kirp(kayit.kunye.ad, 80)}: `}${kaldirilmis ? belgedeYok : onekliYokNotu((await kayit.metin()).metin, hedef, bugun)}`);
  };
  // Önekli maddenin ağaçta düğümü yoktur, sonradan eklenmiş de olabilir: ağaç sorulmaz, "yok" denmez. Tek ayrık, aşağıdaki düz madde kuralının geçtiği `mükerrer N`dir (`yokluguKanitlanabilir`).
  if (onekli && metinEngeli !== null) {
    h(`madde ${atif.madde} denetlenemedi: kanunun tam metni okunamadı (${metinEngeli}), madde ağacı önekli maddeleri taşımaz; atıf "yok" sayılmadı`);
    return sonucKur(atif, { var: "bilinmiyor", hata: "kaynak_erisilemedi", link });
  }
  for (const kayit of onekli && !kaldirilmis ? k.mulgalar : []) {
    const b = await metindeAra(kayit);
    if (b === null) continue;
    uyariEkle(g, "eslesme_belirsiz");
    h(
      `madde ${atif.madde} yürürlükteki metinde yok, ${b.kusku ?? "kaldırılmış ya da değiştirilmiş hükümlerin belgesinde bu adla bir madde var: kaldırılmış olabilir"}, metni okuyun (mevzuat_getir, tr://mulga/${kanunNo}, madde: ${atif.madde}); "var" da "yok" da denmedi`,
    );
    return sonucKur(atif, { var: "bilinmiyor", link: kayit.kunye.resmi_link });
  }
  if (onekli && (metinEngeli !== null || !yokluguKanitlanabilir(hedef, sonMadde))) {
    const belgeEngeli: Sebep | null = metinEngeli;
    if (belgeEngeli !== null) {
      h(`madde ${atif.madde} yürürlükteki kanunda bulunamadı, kaldırılmış hükümlerinin metni okunamadı (${belgeEngeli}); atıf "yok" sayılmadı`);
      return sonucKur(atif, { var: "bilinmiyor", hata: "kaynak_erisilemedi", link });
    }
    await onekliYokluguSoyle();
    return sonucKur(atif, { var: "bilinmiyor", hata: "bulunamadi", link });
  }

  // Metinde yok ya da metin okunamadı: madde ağacı. Bulunan madde vardır; kaldırılıp kaldırılmadığı ağaçtan görülmez.
  const bakilan: { kayit: KanunKaydi; agac: Extract<AgacBilgisi, { tur: "agac" }> }[] = [];
  let agacHatasi: Sebep | null = null;
  for (const kayit of kayitlar) {
    const agac = await kayit.agac();
    if (agac.tur === "hata") agacHatasi ??= agac.sebep;
    else if (!agac.maddeler.some((m) => maddeNoAyni(m, hedef))) bakilan.push({ kayit, agac });
    else {
      if (agac.onbellekten && (await kayit.metin()).engel === null) return null; // metin canlıdır: madde, ağaç alındıktan sonra kaldırılmış olabilir
      if (metinEngeli !== null && !mulgaKanun) {
        h(`kanun metni okunamadı (${metinEngeli}): maddenin kalkıp kalkmadığı ya da iptal edilip edilmediği görülemedi`);
        g.yanitsizlar.set(no, new Set([metinEngeli]));
      } else if (mulgaKanun) g.ihtiyat.add(no); // hükmü kanunun notu açıklar
      else g.detayNotlari.set(no, `madde ${atif.madde} yalnız madde ağacında var, kanunun tam metninde yok: yürürlükten kalkmış olabilir, metni okuyun (mevzuat_getir)`);
      return maddeVar(g, atif, no, kayit.kunye, "ağaçta", mulgaKanun);
    }
  }
  if (agacHatasi !== null) {
    h(`madde ağacı alınamadı (${agacHatasi}); atıf "yok" sayılmadı`);
    return erisilemediSonucu(atif);
  }
  harfsiziVar ||= bakilan.some(({ agac }) => agac.maddeler.some((m) => m.sayi === hedef.sayi));
  sonMadde = Math.max(sonMadde, ...bakilan.map(({ agac }) => agac.enBuyuk));

  const kanunEngeli: Sebep | null = metinEngeli;
  // "Yok" demeden önceki son durak: kaldırılan harfli madde yürürlükteki metinden silinir, kaldırılmış hükümler belgesinde durur (2004 m. 179/b, 1475 m. 13/A). Belge değişen maddelerin eski
  // hâlini de taşır (2004 m. 150/d): madde yürürlükteki metnin tamamında aranmadıysa kaldırıldığı söylenemez.
  if (!kaldirilmis) {
    for (const kayit of k.mulgalar) {
      if ((await metindeAra(kayit)) === null) continue;
      const mulga = k.tam && kanunEngeli === null;
      if (!mulga) uyariEkle(g, "eslesme_belirsiz");
      h(
        mulga
          ? `madde ${atif.madde} yürürlükten kaldırılmış: yürürlükteki metinde yok, kanunun kaldırılmış hükümleri arasında var`
          : `madde ${atif.madde} kanunun kaldırılmış ya da değiştirilmiş hükümleri arasında bulundu; yürürlükteki bütün hükümler görülemediği için bugün yürürlükte olup olmadığı bilinmiyor`,
      );
      return maddeVar(g, atif, no, kayit.kunye, "kanunun kaldırılmış hükümlerinde", mulga);
    }
  }

  // "Yok" yalnız bütün kaynaklara bakılınca denir: metin okunamadıysa güvenilir ağaç yetmez, ağaç güvenilmezse metin yetmez (ağacı boş kanun ayrıktır).
  if (metinEngeli !== null) {
    h(
      kanunEngeli !== null
        ? `madde ${atif.madde} ağaçta yok, kanunun tam metni okunamadı (${kanunEngeli}); ağaç her maddeyi taşımaz, atıf "yok" sayılmadı`
        : `madde ${atif.madde} yürürlükteki kanunda yok, kaldırılmış hükümlerinin metni okunamadı (${metinEngeli}); atıf "yok" sayılmadı`,
    );
    return sonucKur(atif, { var: "bilinmiyor", hata: "kaynak_erisilemedi", link });
  }
  /** Ağacı boş kanunlardan son maddesini tam metni tek başına kanıtlayanlar: metin kanunun yürütme maddesiyle bitiyor (sonu görüldü) ve aranan düz numara son maddeden büyük. */
  const yalnizMetinden = new Set<KanunKaydi>();
  /** Bakılan kanunların adları; notta son maddeleriyle durur. */
  const adliSonlar: string[] = [];
  let guvenilmez = false;
  for (const { kayit, agac } of bakilan) {
    const m = await kayit.metin();
    if (agac.bos && hedef.harf === "" && Number(hedef.sayi) > m.sonMadde && metinBittiMi(m)) yalnizMetinden.add(kayit);
    else if (!agac.guvenilir) guvenilmez = true;
    if (agac.bos && !yalnizMetinden.has(kayit)) g.durumlar.ekle("bedesten", "erisilemedi", "ayristirma");
    adliSonlar.push(
      `${kirp(kayit.kunye.ad, 80)}${bakilan.length === 1 ? "" : `: ${Math.max(agac.enBuyuk, m.sonMadde)}`}${yalnizMetinden.has(kayit) ? " (yalnız tam metninden: madde ağacı boş, metin yürütme maddesiyle bitiyor)" : ""}`,
    );
  }
  if (guvenilmez) {
    h(`madde ${atif.madde} kanunun tam metninde yok ama madde ağacı güvenilmez (numaralı madde yok, biçim kayması, bozuk kanarya, kesik yanıt ya da yakın engel); atıf "yok" sayılmadı`);
    return sonucKur(atif, { var: "bilinmiyor", hata: "kaynak_erisilemedi", link });
  }
  if (Number(hedef.sayi) > sonMadde && k.tam) {
    g.adiYazilacak.delete(kanunNo); // adı aşağıdaki notta geçiyor
    const adlar = adliSonlar.join("; ");
    // Maddenin bu kanunun olduğu atıfta yazmıyor, metinden çıkarıldı: hangi kanunun kastedildiği belirsizdir.
    const adiTasiyan = g.tanimdanGelen.get(no);
    if (adiTasiyan !== undefined || g.zincirdenGelen.has(no)) {
      uyariEkle(g, "eslesme_belirsiz");
      const neden =
        adiTasiyan === undefined
          ? "madde metinde kanunun yanında değil, bir listenin devamında yazılı: başka bir kanunun olabilir"
          : `kanunun numarası atıfta yazmıyor, metindeki başka bir cümleden alındı. Bu ad bugün ${adiTasiyan.no} sayılı kanunun (${adiTasiyan.ad}): hangisinin kastedildiği belirsiz`;
      h(`madde ${atif.madde}, ${kanunNo} sayılı kanunun (${adlar}) son maddesini (${sonMadde}) aşıyor; ama ${neden}, "yok" denmedi; kanun numarasıyla yeniden sorun`);
      return sonucKur(atif, { var: "bilinmiyor", link });
    }
    const kimin = k.kayitlar.length > 1 ? "bu numaralı kanunların son maddesi en çok" : "kanunun son maddesi";
    const bakilanlar = !kaldirilmis && k.mulgalar.length > 0 ? "madde ağacına, tam metne ve kaldırılmış hükümlerine" : "madde ağacına ve tam metne";
    h(`madde ${atif.madde} yok: ${kimin} ${sonMadde} (${adlar}; ${bakilanlar} bakıldı)`);
    const s = sonucKur(atif, { var: false, hata: "bulunamadi", link });
    g.adayAranir.add(s);
    return s;
  }

  uyariEkle(g, "eslesme_belirsiz");
  if (Number(hedef.sayi) > sonMadde) {
    h(`madde ${atif.madde} bulunan kanunda yok (son madde ${sonMadde}) ama aynı numaralı kanunların tamamı görülemedi (sayfa dışında kalan, okunamayan ya da kaynakta olmayan kanun var); "yok" denmedi`);
  } else if (onekli) {
    await onekliYokluguSoyle(); // `mükerrer N`: ağaç metinden çok madde taşıyor, metin kesik olabilir
  } else if (harfsiziVar) {
    // Büyük harf hem harfli maddeyi (8/A) hem bendi (6831 m. 2/B) yazar; kaldırılan harfli madde metinden de silinir (2004 m. 179/b); uydurma da olabilir: ne "var" ne "yok" denir.
    h(`madde ${atif.madde} ağaçta ve kanunun tam metninde yok ama madde ${hedef.sayi} var: "${hedef.harf}" bent olabilir (bent düzeyi doğrulanmaz; maddeyi harfsiz sorun) ya da harfli madde yürürlükten kalkmış olabilir; "yok" denmedi`);
  } else {
    // Aralık içi boşluk: 818'in 71, 171, 271, 371 ve 471. maddelerinin numarası kaynakta bozuktur.
    h(`madde ${atif.madde} ağaçta ve kanunun tam metninde bulunamadı ama numara kanunun son maddesinden (${sonMadde}) büyük değil: mülga, ek ya da geçici madde (adıyla sorun: "ek ${hedef.sayi}", "geçici ${hedef.sayi}"), farklı numaralandırılmış ya da numarası kaynakta bozuk olabilir; "yok" denmedi`);
  }
  return sonucKur(atif, { var: "bilinmiyor", link });
}

// --- ana işlev ------------------------------------------------------------------------------------------------------------------------

/** Atfın bir doğrulama adımı; beklenmeyen istisna bu atfı `bilinmiyor` yapar (diğerleri etkilenmez; `false` asla üretilmez) ve günlüğe yalnız sabit satır düşer. */
async function korumali(g: Gorev, atif: Oge, no: number, adim: () => Promise<DogrulamaSonucu | null>): Promise<DogrulamaSonucu | null> {
  try {
    return await adim();
  } catch {
    try {
      console.error(JSON.stringify({ zaman: istanbulZamani(), olay: "arac_hatasi", islem: "kunye_dogrula" }));
    } catch {
      // günlük yazılamadı: yapılacak bir şey yok
    }
    atifUyarisi(g, no, "eslesme_belirsiz");
    hukumNotuYaz(g, no, "doğrulama sırasında beklenmeyen bir hata oluştu; atıf doğrulanamadı");
    return sonucKur(atif, { var: "bilinmiyor" });
  }
}

/** Worker aynı anda en çok altı bağlantı açar. Yedinci okuma sırada beklerken süresi (`YANIT_OKUMA_MS`) dolabilir, bu da önbelleği bütün çağrıda kapatırdı. */
const ESZAMANLI_KV_OKUMASI = 6;

/** Yürürlükteki kaydı yanıt önbelleğinde olan kanunlar. Yalnız mülga kaydı saklı kanun sayılmaz: hükmü canlı kanıt ister (`kanunDogrula`). Tek kanunda sıra yoktur, sorulmaz. */
async function onbellektekiKanunlar(g: Gorev, nolar: readonly string[]): Promise<ReadonlySet<string>> {
  const tekil = benzersiz(nolar);
  const varlar = new Set<string>();
  if (tekil.length < 2) return varlar;
  const bak = async (no: string): Promise<void> => {
    const r = await onbellektekiYanit(g.ctx, g.butce, g.onbellek, kayitIstegi(no));
    if (r?.tamam && r.islem === "ara" && r.veri.ogeler.some((o) => mevzuatKunyesiMi(o) && kanunMu(o))) varlar.add(no);
  };
  for (let i = 0; i < tekil.length; i += ESZAMANLI_KV_OKUMASI) await Promise.all(tekil.slice(i, i + ESZAMANLI_KV_OKUMASI).map(bak));
  return varlar;
}

/**
 * İlk `BELGE_SINIRI` ayrı kanunun ve kararın atıflarını UCUZ İŞ ÖNCE işler: (1) kararlarda künye önbelleği ve arşiv, (2) kanunlar (mevzuat işlemleri karar aramasının dar kaynak sınırına girmez), (3) alıntısız kararların canlı
 * araması (bir istek), (4) alıntılı kararlar (arama + metin: iki istek). Kanunlarda yürürlükteki kaydı yanıt önbelleğinde olanlar önce gelir: kaynağa gitmezler, çağrının süresi yeni kanunlara kalır. Dönen harita atıf sırasına
 * (0'dan) göredir; haritada olmayan atıf süre ya da belge sınırı yüzünden işlenememiştir.
 */
async function atiflariIsle(g: Gorev, atiflar: readonly Oge[]): Promise<Map<number, DogrulamaSonucu>> {
  const sonuclar = new Map<number, DogrulamaSonucu>();
  const yurut = async (i: number, adim: () => Promise<DogrulamaSonucu | null>): Promise<void> => {
    if (butceBitti(g.ctx, g.butce)) return;
    const is = korumali(g, atiflar[i]!, i + 1, adim);
    is.catch(() => undefined); // bütçe önce dolarsa süren iş arka planda biter; reddi yutulur
    const r = await Promise.race([is, g.butce.doldu]);
    if (typeof r === "symbol" || r === null) return;
    // Bütçe aşılırken biten çağrı kaynak hatasıyla dönmüşse neden süredir (`butce_asildi`). Tamamlanmış sonuçlar olduğu gibi kalır.
    if (butceBitti(g.ctx, g.butce) && r.var === "bilinmiyor" && r.hata_kodu === "kaynak_erisilemedi") return;
    sonuclar.set(i, r);
  };

  const belgeler = new Set<string>();
  const isler = atiflar.flatMap((atif, i) => {
    const adres = atif.tur === "karar" ? kararAdresi(atif) : null;
    if (atif.tur === "mevzuat") return []; // yönetmelik ve tebliğ ayrı adımda (`duzenlemeleriIsle`)
    const belge = atif.tur === "kanun" ? numaraNormal(atif.no) : adres?.uri; // adresi kurulamayan atıf kaynağa gitmez, sınıra girmez
    if (belge !== undefined && belgeler.size < BELGE_SINIRI) belgeler.add(belge);
    if (belge === undefined || belgeler.has(belge)) return [{ i, atif, adres }];
    g.sinirDisi.add(i);
    return [];
  });
  // En az bir atfı denetlenebilecek alıntı taşıyan kararın metni gerekir: o kararın bütün atıfları metin yolunun tek bulgusunu paylaşır.
  const metinGerekenler = new Set(isler.flatMap(({ atif, adres }) => (adres !== null && atif.tur === "karar" && alintiAranir(atif) ? [adres.uri] : [])));
  const kararlar = isler.flatMap(({ i, atif, adres }) => (atif.tur === "karar" ? [{ i, atif, adres, alintili: adres !== null && metinGerekenler.has(adres.uri) }] : []));

  for (const { i, atif, adres, alintili } of kararlar) if (!alintili) await yurut(i, () => kararUcuz(g, atif, adres, i + 1));
  const kanunlar = isler.flatMap(({ i, atif }) => (atif.tur === "kanun" ? [{ i, atif, no: numaraNormal(atif.no) }] : []));
  const onbellekteki = await onbellektekiKanunlar(g, kanunlar.map((k) => k.no));
  for (const { i, atif, no } of kanunlar.toSorted((a, b) => Number(onbellekteki.has(b.no)) - Number(onbellekteki.has(a.no)))) {
    await yurut(i, () => kanunDogrula(g, atif, i + 1));
    if (g.kanunlar.get(no)?.onbellek.oku !== false) continue;
    // Bu atıf kanunun canlı dosyasını aldırdı: önbellekten hüküm almış öncekiler de ona sorulur, tek çağrıda iki ayrı günün metni konuşmaz. Dosyadaki parçalar yeniden istenmez.
    for (const o of kanunlar) {
      if (o.no !== no || g.kanunHukumleri.get(o.i + 1)?.canli !== false) continue;
      sonuclar.delete(o.i); // süre dolarsa atıf `butce_asildi` alır: canlı metnin yanında eski günün hükmü kalmaz
      g.kanunHukumleri.delete(o.i + 1);
      g.yanitsizlar.delete(o.i + 1); // ilk geçişte yanıtsız kaldıysa: kesin hüküm alırsa yeniden sorulması istenmez
      await yurut(o.i, () => kanunDogrula(g, o.atif, o.i + 1));
    }
  }
  for (const h of g.kanunHukumleri.values()) {
    g.notlar.push(...h.notlar);
    for (const u of h.uyarilar) uyariEkle(g, u);
    for (const no of h.ihtiyat) g.ihtiyat.add(no);
    for (const [no, not] of h.hukumNotlari) g.hukumNotlari.set(no, not);
    for (const [no, not] of h.detayNotlari) g.detayNotlari.set(no, not);
    for (const [no, kanun] of h.bakilanlar) g.bakilanlar.set(no, kanun);
    if (h.enEski !== null) g.onbellektenKanunlar.set(h.kanunNo, h.enEski); // bir dosyanınki yalnız küçülür: sonuncusu en eskisidir
  }
  for (const metinli of [false, true]) {
    for (const { i, atif, adres, alintili } of kararlar) {
      if (adres !== null && alintili === metinli && !sonuclar.has(i)) await yurut(i, () => kararCanli(g, atif, adres, alintili, i + 1));
    }
  }
  await kararNosununSahibi(g, atiflar, sonuclar);
  g.belgeSayisi = belgeler.size;
  return sonuclar;
}

// --- yönetmelik ve tebliğ ------------------------------------------------------------------------------------------------------------

type DuzenlemeTuru = "yonetmelik" | "teblig";
const duzenlemeAdi = (s: string): string => katla(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Bütçeyle yarışır: süre dolduysa `null`. Terk edilen zincir bekçiye yeni istek göndermez. */
async function butceIcinde<T>(g: Gorev, is: () => Promise<T>): Promise<T | null> {
  if (butceBitti(g.ctx, g.butce)) return null;
  const soz = is();
  soz.catch(() => undefined);
  const r = await Promise.race([soz, g.butce.doldu]);
  return typeof r === "symbol" ? null : (r as T);
}

type AdSonucu = { durum: "tek"; kunye: MevzuatKunye } | { durum: "cok"; adresler: string[] } | { durum: "yok" } | { durum: "bakilamadi"; sebep: Sebep; kesik?: true };

/** Metindeki adı taşıyan TEK yönetmelik/tebliğ kaydı. Kanıt olmayan yanıtla (hata, engel, bozuk kanarya, kesik sayfa) ne «tek» ne «yok» denir. */
async function adiylaBul(g: Gorev, tur: DuzenlemeTuru, ad: string): Promise<AdSonucu> {
  const s = await butceIcinde(g, () => parcalariSor(g, [{ kaynak: "bedesten", islem: "mevzuat_ara", parametreler: { ad, turler: [...HEDEF_TUR_KODLARI[tur]], sayfa: 1, boyut: 20 } }]));
  const parca = s?.parcalar[0];
  if (s === null || parca === undefined) return { durum: "bakilamadi", sebep: "zaman_asimi" };
  g.durumlar.parca(parca);
  if (!parca.tamam) return { durum: "bakilamadi", sebep: parca.sebep };
  // Görülmeyen sayfada aynı adlı bir kayıt daha olabilir.
  const kesik = parca.toplam > parca.ogeler.length;
  const kanit = parcaKesinMi(parca, s, saatAl(g.ctx).simdi());
  if (kesik || !kanit.kesin) {
    const sebep = kesik || kanit.kesin ? "indeks_yok" : kanit.sebep;
    // Kesik sayfa erişim hatası değildir: neden yalnız notta durur.
    if (!kesik) g.durumlar.ekle("bedesten", "erisilemedi", sebep);
    return { durum: "bakilamadi", sebep, ...(kesik ? { kesik } : {}) };
  }
  const aranan = duzenlemeAdi(ad);
  const uyanlar = [...new Map(parca.ogeler.filter(mevzuatKunyesiMi).filter((k) => hedefTuruMu(k.tur, tur) && duzenlemeAdi(k.ad) === aranan).map((k) => [numaraNormal(k.mevzuat_no), k])).values()];
  if (uyanlar.length === 0) return { durum: "yok" };
  if (uyanlar.length === 1) return { durum: "tek", kunye: uyanlar[0]! };
  return { durum: "cok", adresler: uyanlar.slice(0, 5).map((k) => `tr://${tur}/${numaraNormal(k.mevzuat_no)}`) };
}

/** `beklenenAd`: metindeki addan bulunan kayıt; dönen belge onun değilse hüküm verilmez. */
async function duzenlemeDogrula(g: Gorev, atif: MevzuatAtfi, no: number, beklenenAd: string | null): Promise<DogrulamaSonucu | null> {
  // Bekçi dikişi gözcününkidir (bütçe bitince istek gönderilmez, hız sınırı kaydedilir); arşiv yedeği `mevzuat_getir`deki gibi kalır.
  const ctx: FederasyonBaglami = { ...gozcuKur(g).ctx, arsiv: g.ctx.arsiv };
  const zarf = await butceIcinde(g, () => mevzuatGetirZarfi(ctx, { tr_uri: atif.tr_uri, ...(atif.fikra === undefined ? {} : { fikra: atif.fikra }) }));
  if (zarf === null) return null;
  for (const k of zarf.kaynaklar_durumu) g.durumlar.ekle(k.kaynak, k.durum, k.sebep);
  const notlar = zarf.sorgu_yorumu.notlar;
  const belge = zarf.belgeler.find((b) => b.rol === "ana");
  const kunye = belge?.kunye?.tip === "mevzuat" ? belge.kunye : null;
  if (zarf.durum !== "sonuc_var" || belge === undefined) {
    const kanitsiz = zarf.durum === "sonuc_yok" || zarf.sebep === "indeks_yok";
    const neden = notlar.find((n) => !n.startsWith("adim:"));
    hukumNotuYaz(g, no, `${atif.tr_uri}: ${kanitsiz ? "madde bulunamadı; numaralandırma farklı olabilir ya da kayıt görülmemiş olabilir, \"yok\" denmedi" : `metne bakılamadı (${zarf.sebep ?? "ayristirma"}); atıf \"yok\" sayılmadı`}${neden === undefined ? "" : `. ${kirp(neden, 200)}`}`);
    return sonucKur(atif, { var: "bilinmiyor", hata: kanitsiz ? "bulunamadi" : "kaynak_erisilemedi" });
  }
  const link = kunye?.resmi_link ?? null;
  const eslesmeBelirsiz = zarf.uyari.includes("eslesme_belirsiz");
  if (eslesmeBelirsiz || (beklenenAd !== null && kunye !== null && duzenlemeAdi(kunye.ad) !== duzenlemeAdi(beklenenAd))) {
    atifUyarisi(g, no, "eslesme_belirsiz");
    hukumNotuYaz(g, no, `${atif.tr_uri}: aynı numarayı başka bir kayıt da taşıyor ya da dönen metin başka bir belgenin; hüküm verilmedi, mevzuat_getir ile okuyun`);
    return sonucKur(atif, { var: "bilinmiyor", link });
  }
  for (const u of ["mulga_mevzuat", "metin_eski_olabilir", "bekleyen_degisiklik"]) if (zarf.uyari.includes(u)) atifUyarisi(g, no, u);
  // `mevzuat_getir`in arşiv yedeği: canlı kaynakça doğrulanmamıştır.
  const arsivden = zarf.kaynaklar_durumu.some((k) => k.kaynak === "arsiv" && k.durum === "tamam");
  const listeden = notlar.some((n) => n.includes("madde listesinden"));
  for (const not of notlar) if (/son değişiklik|güncel|baskı|madde listesinden|arşiv|aynı numarayı|bekleyen değişiklik|METİN ESKİ/iu.test(not)) g.notlar.push(`atif_${no}: ${not}`);
  if (arsivden) atifUyarisi(g, no, "bayat_veri");
  if (arsivden || zarf.uyari.includes("metin_eski_olabilir")) g.ihtiyat.add(no);
  const kaynak = arsivden ? { kaynak: "arsiv" as const } : {};
  if (kunye !== null) g.duzenlemeAdlari.set(numaraNormal(kunye.mevzuat_no), kunye.ad);
  const mulga = zarf.uyari.includes("mulga_mevzuat") || yalnizMulgaNotu(belge.metin);
  const iptal = iptalNotu(belge.metin);
  if (iptal !== null) {
    g.ihtiyat.add(no);
    ekNotYaz(g, no, `maddenin yerinde yalnız iptal notu var (${kirp(iptal, IPTAL_NOTU_AZAMI)})`);
  }
  /** Belge sayfalandıysa metin zaten kısmidir. */
  const kismi = <T extends Hukum>(h: T): T => (belge.devam_imleci === null ? h : { ...h, kesildi: true });
  const hukum = kismi(hukumSec(belge.metin, atif.fikra, false));
  if (atif.fikra !== undefined && zarf.uyari.includes("fikra_yok") && !arsivden && !listeden) {
    hukumNotuYaz(g, no, notlar.find((n) => n.includes(`fıkra ${atif.fikra} yok`)) ?? `fıkra ${atif.fikra} yok`);
    return sonucKur(atif, { var: true, kunye: false, mulga, hata: "kunye_uyusmaz", link, ...kaynak, hukum: kismi(hukumKur(belge.metin, "madde")) });
  }
  // Madde listesi ve arşiv kopyası tam metinden eski olabilir: olmayan fıkraya «yok» denmez.
  if (atif.fikra !== undefined && (zarf.uyari.includes("fikra_duzeyi_desteklenmiyor") || zarf.uyari.includes("fikra_yok"))) {
    uyariEkle(g, "fikra_duzeyi_desteklenmiyor");
    ekNotYaz(g, no, "fıkra düzeyi doğrulanamaz: yalnız madde bulundu; künye eşleşmesi bilinmiyor");
    return sonucKur(atif, { var: true, kunye: "bilinmiyor", mulga, link, ...kaynak, hukum: kismi(hukumKur(belge.metin, "madde")) });
  }
  return sonucKur(atif, { var: true, kunye: true, mulga, link, ...kaynak, hukum });
}

/**
 * Açık `mevzuat` atıflarını ve metindeki yönetmelik/tebliğ anışlarını doğrular. Doğrulanan metin atfı `atiflar`ın SONUNA eklenir (sözü `sozler`e); doğrulanamayanlar tek notta adıyla yazılır.
 */
async function duzenlemeleriIsle(g: Gorev, atiflar: Oge[], sonuclar: Map<number, DogrulamaSonucu>, metindekiler: readonly DuzenlemeAtfi[], sozler: Map<number, string>): Promise<void> {
  const belgeler = new Set<string>();
  const adlar = new Map<string, AdSonucu>();
  /** Belge sınırına sığar mı: aynı yönetmeliğin atıfları bir sayılır. */
  const sigar = (anahtar: string): boolean => {
    if (belgeler.has(anahtar)) return true;
    if (belgeler.size >= DUZENLEME_SINIRI || g.belgeSayisi + belgeler.size >= BELGE_SINIRI) return false;
    belgeler.add(anahtar);
    return true;
  };
  const belgeAnahtari = (uri: string): string => uri.split("/").slice(0, 4).join("/");
  const yurut = async (i: number, atif: MevzuatAtfi, beklenenAd: string | null): Promise<void> => {
    const s = await korumali(g, atif, i + 1, () => duzenlemeDogrula(g, atif, i + 1, beklenenAd));
    if (s !== null) sonuclar.set(i, s);
  };
  /** Metindeki atfın fıkrası tek sayıya çözülemedi: sonuç fıkrayı doğrulamış sayılmaz. */
  const fikrasiCozulemedi = (i: number): void => {
    atifUyarisi(g, i + 1, "fikra_duzeyi_desteklenmiyor");
    g.notlar.push(`atif_${i + 1}: metindeki fıkra tek sayıya çözülemedi: yalnız madde denetlenir`);
    const s = sonuclar.get(i);
    if (s !== undefined && s.kunye_eslesir === true) sonuclar.set(i, { ...s, kunye_eslesir: "bilinmiyor" });
  };
  const aciklar = new Map<string, number>();
  for (const [i, atif] of atiflar.entries()) {
    if (atif.tur !== "mevzuat") continue;
    aciklar.set(ogeAnahtari(atif), i);
    if (sigar(belgeAnahtari(atif.tr_uri))) await yurut(i, atif, null);
    else g.duzenlemeSiniriAsildi = true;
  }

  const dogrulanmayan: string[] = [];
  for (const d of metindekiler) {
    const turAdi = d.tur === "teblig" ? "tebliğ" : "yönetmelik";
    const olmadi = (neden: string): void => void dogrulanmayan.push(`«${d.ad ?? `adı okunamayan ${turAdi}`}»${d.madde === "" ? "" : ` m. ${d.madde}${d.fikra === undefined ? "" : `/${d.fikra}`}`} (${neden})`);
    if (d.ad === null) {
      olmadi("adı atıfta yazmıyor");
      continue;
    }
    if (d.adBelirsiz) {
      olmadi("adın başı belirsiz: adı tam yazın ya da tr_uri verin");
      continue;
    }
    if (d.adGenel) {
      olmadi("ad çok genel: kurumuyla yazın ya da tr_uri verin");
      continue;
    }
    if (d.madde === "") {
      olmadi("madde numarası okunamadı");
      continue;
    }
    /** Aynı ad bir kez aranır; ad sınırı dolduysa `undefined`. */
    const ara = async (ad: string): Promise<AdSonucu | undefined> => {
      const anahtar = `${d.tur}|${duzenlemeAdi(ad)}`;
      let s = adlar.get(anahtar);
      if (s === undefined && adlar.size < DUZENLEME_SINIRI) adlar.set(anahtar, (s = await adiylaBul(g, d.tur, ad)));
      return s;
    };
    let { ad, soz } = d as { ad: string; soz: string };
    let bulunan = await ara(ad);
    // Cümle başı sözü ada yapışmış olabilir: tam ad «yok» ise ilk söz atılıp bir kez daha aranır.
    let atilanSoz: string | null = null;
    if (bulunan?.durum === "yok" && d.kisa !== undefined) {
      const ikinci = await ara(d.kisa.ad);
      if (ikinci !== undefined && ikinci.durum !== "yok") {
        bulunan = ikinci;
        if (ikinci.durum === "tek") atilanSoz = ad.slice(0, ad.length - d.kisa.ad.length).trim().replace(/,$/u, "");
        ({ ad, soz } = d.kisa);
      }
    }
    if (bulunan === undefined) {
      olmadi(`çağrı başına en çok ${DUZENLEME_SINIRI} yönetmelik/tebliğ`);
      continue;
    }
    if (bulunan.durum === "yok") {
      olmadi("bu adla tek kayıt bulunamadı");
      continue;
    }
    if (bulunan.durum === "cok") {
      olmadi(`ad birden çok kayda uyuyor: ${bulunan.adresler.join(", ")}`);
      continue;
    }
    if (bulunan.durum === "bakilamadi") {
      olmadi(bulunan.kesik ? "arama sayfası kesik: bakılamadı" : "kaynağa bakılamadı");
      g.duzenlemeBakilamadi ??= bulunan.sebep;
      continue;
    }
    const uri = mevzuatUri(d.tur, numaraNormal(bulunan.kunye.mevzuat_no), d.madde);
    if (uri === null || !MEVZUAT_ADRESI.test(uri)) {
      olmadi("adresi kurulamadı");
      continue;
    }
    const atif: MevzuatAtfi = { tur: "mevzuat", tr_uri: uri, ...(d.fikra === undefined ? {} : { fikra: d.fikra }) };
    const atilanNotu = (no: number): void => void (atilanSoz === null || g.notlar.push(`atif_${no}: ilk söz (“${atilanSoz}”) ada ait sayılmadı`));
    const acik = aciklar.get(ogeAnahtari(atif));
    if (acik !== undefined) {
      atilanNotu(acik + 1);
      if (d.gecersizFikra && d.fikra === undefined) fikrasiCozulemedi(acik); // açık atıf olarak zaten soruldu
      continue;
    }
    if (atiflar.length >= ATIFLAR_AZAMI) {
      olmadi("atıf sayısı sınırı");
      continue;
    }
    if (!sigar(belgeAnahtari(uri))) {
      olmadi(`çağrı başına en çok ${DUZENLEME_SINIRI} yönetmelik/tebliğ`);
      continue;
    }
    const i = atiflar.push(atif) - 1;
    sozler.set(i, soz);
    atilanNotu(i + 1);
    // Ad tek başına kimlik değildir: neyin denetlendiği her zaman söylenir, «otomatik devam» denmez.
    const k = bulunan.kunye;
    g.ihtiyat.add(i + 1);
    g.notlar.push(`atif_${i + 1}: adından bulundu: «${kirp(k.ad, 200)}» (${belgeAnahtari(uri)}${k.rg_tarihi === null ? "" : `, RG ${k.rg_tarihi}${k.rg_sayisi === null ? "" : ` sayı ${k.rg_sayisi}`}`}); başka kurumun ya da eski bir metnin adı da bu olabilir: kastedilen bu değilse tr_uri ile sorun`);
    await yurut(i, atif, ad);
    if (d.gecersizFikra && d.fikra === undefined) fikrasiCozulemedi(i);
  }
  if (dogrulanmayan.length > 0) {
    uyariEkle(g, "ayiklanamayan_atif_olasi");
    const fazla = dogrulanmayan.length - DUZENLEME_AD_AZAMI;
    g.notlar.push(
      `metinde doğrulanmayan ${dogrulanmayan.length} yönetmelik/tebliğ atfı: ${dogrulanmayan.slice(0, DUZENLEME_AD_AZAMI).join("; ")}${fazla > 0 ? `; ve ${fazla} tane daha` : ""}. mevzuat_ara ile bulup atiflar'da {tur:"mevzuat", tr_uri:"tr://yonetmelik|teblig/<mevzuat_no>/m<madde>"} olarak sorun`,
    );
  }
}

/** Atıf notunun atıf numarası (`atif_3: …` → 3); genel notta 0. */
const notunAtifi = (not: string): number => Number(/^atif_(\d+): /.exec(not)?.[1] ?? 0);

/** Aynı sözü taşıyan atıf notlarını ilkinin yerinde tek notta toplar: `atif_3: …`, `atif_7: …` → `atif_3, atif_7: …` (100 atıflı yanıtta aynı cümle 100 kez yazılmasın). Genel notlar ve sözü farklı notlar olduğu gibi kalır. */
export function notlariTopla(notlar: readonly string[]): string[] {
  const toplanan = new Map<string, { atiflar: string[]; soz: string }>();
  for (const not of notlar) {
    const [, atif, soz] = /^(atif_\d+): ([\s\S]+)$/.exec(not) ?? [];
    const anahtar = soz === undefined ? not : `atif: ${soz}`;
    const onceki = toplanan.get(anahtar);
    if (onceki !== undefined && atif !== undefined) onceki.atiflar.push(atif);
    else toplanan.set(anahtar, { atiflar: atif === undefined ? [] : [atif], soz: soz ?? not });
  }
  return [...toplanan.values()].map(({ atiflar, soz }) => (atiflar.length === 0 ? soz : `${atiflar.join(", ")}: ${soz}`));
}

/** `bilinmiyor` içeren, denetlenemeyen ya da yürürlükten kaldırılmış hükme giden sonuç: ipucu en az `proceed_with_caveat` olmalı. */
function belirsizMi(s: DogrulamaSonucu): boolean {
  if (s.var === "bilinmiyor") return true;
  if (s.hata_kodu === "metin_erisilemedi" || s.hata_kodu === "butce_asildi") return true;
  if (s.dogrulama_kaynagi === "arsiv") return true; // arşivdeki künyeye dayanır: canlı kaynakla doğrulanmadı
  if (s.yururlukte === "mulga") return true; // hüküm kaldırılmış: bir geçiş hükmünün onu hâlâ uygulatıp uygulatmadığı denetlenmedi
  if (s.var === true && s.kunye_eslesir === "bilinmiyor") return true;
  const alinti = (s.atif as { alinti?: unknown })["alinti"];
  return alinti !== undefined && s.alinti_eslesir === "bilinmiyor";
}

/**
 * Açık karar atfının daire adını ve Genel Kurul numarasını kaynağın yazımına çevirir (yazım farkı "yok" kanıtı sayılmasın); değiştiyse nota yazar. Önekli madde kanonik adını alır ("Geçici Madde 3" →
 * "geçici 3"); düz madde yazıldığı gibi kalır.
 */
function acikAtifiNormallestir(a: Oge, no: number, ortak: Ortak): Oge {
  if (a.tur === "mevzuat") return mevzuatAtfiDuzle(a);
  if (a.tur !== "karar") {
    const madde = maddeNoCoz(a.madde);
    return madde === null || madde.onek === "" ? a : { ...a, madde: maddeNoYaz(madde) };
  }
  const daire = birimCoz(a.mahkeme, a.daire)?.ad ?? a.daire;
  if (daire !== a.daire) ortak.notlar.push(`atif_${no}: daire adı "${kirp(a.daire, 60)}" → "${daire}" olarak normalleştirildi`);
  if (!genelKurulMu(daire)) return { ...a, daire };
  const numaralar = { esas_no: genelKurulNumarasi(a.esas_no), karar_no: genelKurulNumarasi(a.karar_no) };
  for (const alan of ["esas_no", "karar_no"] as const) {
    if (numaralar[alan] !== a[alan]) ortak.notlar.push(`atif_${no}: Genel Kurul numarası "${a[alan]}" → "${numaralar[alan]}" (ortadaki daire atıldı: kaynağın künyesi böyle yazar)`);
  }
  return { ...a, daire, ...numaralar };
}

/** `sorgu` girdinin ÖZETİdir (yansıtılan girdi yanıtı şişirmez): metnin ilk 250 karakteri + uzunluğu, atıf sayısı + ilk 5 atıf. */
function sorguOzeti(girdi: KunyeDogrulaGirdisi): Record<string, unknown> {
  return {
    ...(girdi.metin === undefined ? {} : { metin: kirp(girdi.metin, SORGU_METIN_AZAMI), metin_karakter: girdi.metin.length }),
    ...(girdi.atiflar === undefined ? {} : { atif_sayisi: girdi.atiflar.length, atiflar: girdi.atiflar.slice(0, SORGU_ATIF_AZAMI).map(atifOzeti) }),
  };
}

/** Kovanın bekçi durumu. Kaynağa istek değildir: çağrının süresi dolmuş olsa da sorulur, en çok `DEVRE_OKUMA_MS` beklenir. Yanıt gelmediyse ya da okunamadıysa `null`. */
async function devreDurumu(ctx: FederasyonBaglami, kova: string): Promise<BekciDurumu | null> {
  const iptal = new AbortController();
  try {
    return await Promise.race([bekciUcu(ctx, kova).durum(), saatAl(ctx).bekle(DEVRE_OKUMA_MS, iptal.signal).then(() => null)]);
  } catch {
    return null;
  } finally {
    iptal.abort(); // zamanlayıcı askıda kalmasın
  }
}

/** `ctx`in bekçisi, yanıtı daha gelmemiş çağrıların kaynaklarını sayarak. */
function ucusIzle(ctx: FederasyonBaglami): { ctx: FederasyonBaglami; ucanlar: () => readonly string[] } {
  const ucuslar = new Map<string, number>();
  const say = (kaynak: string, n: number): void => void ucuslar.set(kaynak, (ucuslar.get(kaynak) ?? 0) + n);
  const bekci = (kova: string) => {
    const ucu = bekciUcu(ctx, kova);
    return {
      durum: () => ucu.durum(),
      cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
        say(istek.kaynak, 1);
        try {
          return await ucu.cagir(istek);
        } finally {
          say(istek.kaynak, -1);
        }
      },
    };
  };
  return { ctx: { ...ctx, bekci }, ucanlar: () => [...ucuslar].flatMap(([kaynak, n]) => (n > 0 ? [kaynak] : [])) };
}

/**
 * Yanıt vermeyen kaynakların kovalarında açık devre: onu açan sebep ve kapanacağı an (birden çoksa en geç kapananı). Devre açıkken bekçi her çağrıyı o sebeple geri çevirir ve `acik_kadar`ı söyler;
 * kapanınca söylemez. Yoksa ya da okunamadıysa `null`.
 */
async function acikDevre(g: Gorev): Promise<{ sebep: Sebep; bitis: number } | null> {
  const { kaynaklar } = g.ctx.manifestler;
  const kovalar = benzersiz(g.durumlar.liste().flatMap((k) => (k.durum === "erisilemedi" && Object.hasOwn(kaynaklar, k.kaynak) ? [kaynaklar[k.kaynak]!.kova] : [])));
  let son: { sebep: Sebep; bitis: number } | null = null;
  for (const d of await Promise.all(kovalar.map((kova) => devreDurumu(g.ctx, kova)))) {
    if (d?.acan_sebep === undefined || d.acik_kadar === undefined) continue;
    const bitis = Date.parse(d.acik_kadar);
    if (bitis > (son?.bitis ?? 0)) son = { sebep: d.acan_sebep, bitis };
  }
  return son;
}

/** "bir dakika", "30 dakika", "6 saat" (yukarı yuvarlanır). */
function sureMetni(ms: number): string {
  const dk = Math.ceil(ms / 60_000);
  return dk > 120 ? `${Math.ceil(dk / 60)} saat` : `${dk === 1 ? "bir" : dk === 2 ? "iki" : dk} dakika`;
}

/** Kesin olumsuz bulgu: atıf yok, künye uyuşmuyor ya da alıntı metinde yok. */
const olumsuzMu = (s: DogrulamaSonucu): boolean => s.var === false || s.kunye_eslesir === false || s.alinti_eslesir === false;

/** Notun atıf numarasız sözü: `atif_3: …` ve `atif_3, atif_7: …` → `…`. */
const notunSozu = (not: string): string => /^atif_\d+(?:, atif_\d+)*: ([\s\S]+)$/.exec(not)?.[1] ?? not;

/** Atıfta yazan kanun adı (`soz`dan okunur) bakılan kanunun adıyla açıkça uyuşmuyorsa bunu söyleyen not (`kanun-adi-uyumu.ts`; kuşkuda `null`). Araç yanıtına girmez: orada bakılan kanunların adı genel nottadır. */
function yanlisAdNotu(soz: string | undefined, { no, adlar }: { no: string; adlar: readonly string[] }): string | null {
  const ad = soz === undefined ? null : yazilanKanunAdi(soz, no);
  const fark = ad === null ? null : adUyusmazligi(ad, no, adlar);
  if (fark === null) return null;
  const sahibi = fark.sahibi === null ? "" : `; bu ad ${fark.sahibi} sayılı kanunun`;
  // Numaralar 1960'ta baştan başladı: 6570 bugün İstanbul Tahkim Merkezi Kanunu'dur, 1955'te Gayrimenkul Kiraları Hakkında Kanun'du.
  const eski = Number(no) > ESKI_SERI_SON_NO ? "" : "; aynı numaralı eski bir kanun da olabilir; numarayı değiştirmeden önce kanunun adına ve tarihine bakın";
  return `atıfta yazan ad (${kirp(ad!, 80)}) ${no} sayılı kanunun kaynaktaki adıyla uyuşmuyor (${adlar.map((a) => kirp(a, 80)).join("; ")})${sahibi}: numara ya da ad yanlış yazılmış, ya da kanunun adı sonradan değişmiş olabilir${eski}`;
}

/**
 * Hükmü açıklayan söz. `soz`: `atif_N: ` önü olmadan (çağrının ortak notunda atıf adları sözün içindedir). Atıfta yazan kanun adı uyuşmuyorsa bunu söyleyen not başa eklenir. `yer`: hükmün kendi notunun
 * `zarf.sorgu_yorumu.notlar`daki dizini; `null`: söz araç yanıtında yoktur, yalnız buradadır.
 */
export type HukumNotu = { soz: string; yer: number | null };

/** Zarfın yanında çağıran koda verilenler (`toplu_sorgu`); hiçbiri araç yanıtına girmez. Atıf numaraları 0'dan başlar: `zarf.sonuclar[i]`. Kümeler ve haritalar artan sıradadır. */
export type KunyeDogrulaDetayi = {
  zarf: Zarf;
  /** Tutmayan ve yerine aday aranabilecek atıflar. OLUMLU listedir: burada olmayan atıfta, hükmü ne olursa olsun, aday aranmaz. */
  adayAranir: ReadonlySet<number>;
  /**
   * `adayAranir`daki kararlardan esas numarası denetlenemeyenler: arşiv kurulu değil, kararları bu günü kapsamıyor ya da son günü okunamadı (`arsivinSonGunu`). Karar numarası yakın bir esasın olabilir, bunu gören yok: adayın yanında esas
   * numarasının da denetlenmesi istenir.
   */
  esasDenetlenemedi: ReadonlySet<number>;
  /**
   * Arşive bakılamadığı için hükmü ya da adayı yarım kalan karar atıfları ve nedeni. Sonucun alanlarından okunamaz: `bilinmiyor` + `bulunamadi` kapsam eksiğinde de verilir; karar numarasının arşivdeki sahibi
   * sorulamadıysa `var: false` yerinde kalır, yalnız aday aranamaz. `cagri_payi` sonraki çağrıda hemen, `sure` ve `hata` yeniden sorulunca düzelebilir; `kota` ay sonuna dek düzelmez.
   */
  yarimKalan: ReadonlyMap<number, ArsivEngeli>;
  /** Kaynağın (kapsam yılı, yayım gecikmesi, Danıştay seçkisi) içermeyebileceği kararlar: «yok» ve «uyuşmuyor» gerçek bir karar için de çıkar. `adayAranir`daki atıf burada olamaz. */
  kapsamEksik: ReadonlySet<number>;
  /**
   * `var: true` ve hata kodu yok, ama not okunmadan kullanılamaz: maddenin yerinde iptal ya da değişiklik notu var, Anayasa Mahkemesi iptalini anan dipnotu var, madde yalnız ağaçta ya da yalnız değiştirilmiş
   * hükümler arasında bulundu, kanunun metni okunamadı, numarayı başka bir kanun da taşıyor, atıfta yazan ad bakılan kanunun değil ya da alıntı kesik. Bu ayrım sonucun alanlarından okunamaz; hepsinin `hukumNotu` doludur.
   */
  ihtiyat: ReadonlySet<number>;
  /** Atfın hükmünü açıklayan söz. `null`: hüküm temiz, açıklama gerekmiyor. Yalnız bir not kalacaksa bu kalmalıdır: yazım, daire ve tarih notları listede öndedir. */
  hukumNotu: readonly (HukumNotu | null)[];
  /** Kanun atfında bakılan kanun: maddenin bulunduğu kaydın adı, bulunmadıysa numarayı taşıyan ayrı kanunların adları (`; ` ile). Kanun kaynakta yoksa ya da alınamadıysa atıf burada değildir. */
  bakilanKanunlar: ReadonlyMap<number, { no: string; ad: string }>;
  /** Atfın uyarıları: tek başına sorulsaydı `zarf.uyari`de duracaklar (`zarf.uyari` bütün atıflarınkini birleştirir). Uyarısı olmayan atıf burada değildir. */
  atifUyarilari: ReadonlyMap<number, readonly string[]>;
  /** Atfın yanıtsız kalan istekleri (kanununki bütün atıflarınındır). `kaynak_erisilemedi` alıp burada olmayan atıfta kaynak yanıt vermiştir, yanıtı kanıt olamamıştır: yeniden sormak bir şey değiştirmez. */
  engeller: ReadonlyMap<number, ReadonlySet<IstekEngeli>>;
};

/**
 * Açık atfı kendi ayıklayan çağıranın metinden bildikleri; açık atfın şemasında yerleri yoktur. Hepsi `atiflar`daki numarayladır (0'dan): `atifAnahtari` iki ayrı sözle anılan aynı maddeyi ayırmaz. İlk üçü
 * `atiflariAyiklaDetay`ın aynı adlı alanlarıdır. `sozler`: atfın yazıldığı söz («5327 sayılı Türk Ceza Kanunu m. 3»); kanunun adı ondan okunur.
 */
export type AcikAtifBilgisi = { gecersizFikra?: ReadonlySet<number>; tanimdanGelen?: ReadonlyMap<number, TablodakiKanun>; zincirdenGelen?: ReadonlySet<number>; sozler?: ReadonlyMap<number, string>; hukumsuz?: boolean };

/**
 * Atıfları doğrular (bkz. dosya başı). Geçersiz girdi `GirdiHatasi` fırlatır (araç hatası); kaynak sorunları atıf başına `bilinmiyor` + hata kodu
 * olarak zarfta döner.
 */
export async function kunyeDogrula(ctx: FederasyonBaglami, ham: unknown): Promise<Zarf> {
  return (await kunyeDogrulaDetay(ctx, ham, {}, true)).zarf;
}

const ARALIK_NOTU_ONEKI = "aralik: ";
/** Notta adı yazılan en çok madde ve örnek `atiflar` girdisindeki en çok atıf. */
const ARALIK_AD_AZAMI = 6;
const ARALIK_ORNEK_AZAMI = 2;

/** Aralık yazılmış atıfta sorulmayan maddeler; aradakiler kendiliğinden açılmaz (süre ve yanlış «yok»), ne denetlenmediği ve nasıl sorulacağı yazılır. Hepsi ayrıca sorulduysa `null`. */
function aralikNotu(araliklar: readonly MaddeAraligi[], kesilen: number, atiflar: readonly Oge[]): string | null {
  if (araliklar.length === 0) return null;
  const sorulan = new Set(atiflar.flatMap((a) => (a.tur === "kanun" ? [`${a.no}|${a.madde}`] : [])));
  const eksikler: { no: string; maddeler: string[]; toplam: number }[] = [];
  for (const { no, bas, son } of araliklar) {
    const [ilk, sonu] = [maddeNoCoz(bas), maddeNoCoz(son)];
    if (ilk === null || sonu === null) continue;
    const maddeler: string[] = [];
    let toplam = 0;
    for (let i = Number(ilk.sayi); i <= Number(sonu.sayi); i++) {
      const madde = maddeNoYaz({ onek: ilk.onek, sayi: String(i), harf: "" });
      if (sorulan.has(`${no}|${madde}`)) continue;
      toplam++;
      if (maddeler.length < ARALIK_AD_AZAMI) maddeler.push(madde);
    }
    if (toplam > 0) eksikler.push({ no, maddeler, toplam });
  }
  if (eksikler.length === 0 && kesilen === 0) return null;
  const liste = eksikler.map(({ no, maddeler, toplam }) => `${no} ${maddeler.map((m) => `m.${m}`).join(", ")}${toplam > maddeler.length ? ` … (toplam ${toplam} madde)` : ""}`).join("; ");
  if (eksikler.length === 0) return `${ARALIK_NOTU_ONEKI}${kesilen} madde aralığının araları DENETLENMEDİ; maddeleri atiflar ile sorun`;
  const fazlasi = kesilen === 0 ? "" : `; ve ${kesilen} aralık daha`;
  const ornek = eksikler[0]!.maddeler.slice(0, ARALIK_ORNEK_AZAMI).map((m) => `{tur:"kanun",no:"${eksikler[0]!.no}",madde:"${m}"}`);
  return `${ARALIK_NOTU_ONEKI}madde aralığının yalnız yazılan uçları doğrulandı; ${liste}${fazlasi} DENETLENMEDİ. Gerekenleri atiflar ile sorun, örn. atiflar:[${ornek.join(",")}]`;
}

/** `kunyeDogrula`nın zarfı ve zarfta görünmeyen ayrımlar. `ic` hükmü ve notu metinden ayıklanan atfınki gibi yapar; yalnız `sozler` zarfı değiştirmez. `yalnizZarf`: çağıran öbür ayrımları okumaz. */
export async function kunyeDogrulaDetay(ctx: FederasyonBaglami, ham: unknown, ic: AcikAtifBilgisi = {}, yalnizZarf = false): Promise<KunyeDogrulaDetayi> {
  const girdi = girdiDogrula(KunyeDogrulaGirdisi, sozleriAt(ham));
  const ortak: Ortak = { durumlar: new Durumlar(), uyarilar: [], notlar: [], ihtiyat: new Set(), hukumNotlari: new Map(), detayNotlari: new Map(), bakilanlar: new Map() };
  const ayiklanan = girdi.metin === undefined ? null : atiflariAyiklaDetay(girdi.metin, true);
  const metinTarihleri = new Map((ayiklanan?.atiflar ?? []).flatMap((a) => (a.tur === "karar" && a.tarih !== undefined ? [[atifAnahtari(a), a.tarih] as const] : [])));
  const acik: Oge[] = (girdi.atiflar ?? []).map((ham, i) => {
    const a = acikAtifiNormallestir(ham, i + 1, ortak);
    // Aynı karar açık atıfta tarihsiz verildi diye metnin öne sürdüğü tarih denetimsiz kalmaz (ayıklayıcı metnin iki anışını da böyle birleştirir).
    const tarih = a.tur === "karar" && a.tarih === undefined ? metinTarihleri.get(atifAnahtari(a)) : undefined;
    if (a.tur !== "karar" || tarih === undefined) return a;
    ortak.notlar.push(`atif_${i + 1}: karar tarihi (${tarih}) metindeki aynı atıftan alındı`);
    return { ...a, tarih };
  });
  const acikAnahtarlar = new Set(acik.map(ogeAnahtari));
  const tumu: Oge[] = [...acik, ...(ayiklanan?.atiflar ?? []).filter((a) => !acikAnahtarlar.has(atifAnahtari(a)))];
  const duzenlemeler = girdi.metin === undefined ? null : duzenlemeAtiflari(girdi.metin);
  const metindekiDuzenlemeler = duzenlemeler?.atiflar ?? [];
  if (duzenlemeler?.tavanAsildi === true) {
    uyariEkle(ortak, "sonuc_tavani_kesildi");
    ortak.notlar.push("metinde 100'den fazla tekil yönetmelik/tebliğ atfı var: ilk 100'ü alındı");
  }
  /** Metinden doğrulanan yönetmelik/tebliğ atfının sözü (`atiflar`daki sırayla). */
  const duzenlemeSozleri = new Map<number, string>();
  // Açık + ayıklanan toplamı da `ATIFLAR_AZAMI`'yı aşmaz: fazlası sonuçlara eklenmez (yanıtı ve işi sınırlar).
  const atiflar = tumu.slice(0, ATIFLAR_AZAMI);

  if (ayiklanan !== null) {
    ortak.notlar.push(`metinden ayıklanan atıf: ${ayiklanan.atiflar.length}`);
    const aralikSozu = aralikNotu(ayiklanan.araliklar, ayiklanan.kesilenAralik, atiflar);
    if (aralikSozu !== null) ortak.notlar.push(aralikSozu);
    if (ayiklanan.metinKesildi) ortak.notlar.push("metin çok uzun: yalnız ilk 200.000 karakteri okundu");
    if (ayiklanan.atifTavaniAsildi) {
      uyariEkle(ortak, "sonuc_tavani_kesildi");
      ortak.notlar.push("metinde 100'den fazla tekil atıf var: ilk 100'ü alındı");
    }
    if (ayiklanan.genelKurulYazimi !== null) ortak.notlar.push(`metindeki Genel Kurul numarasından ortadaki daire atıldı (${ayiklanan.genelKurulYazimi}): kaynağın künyesi böyle yazar`);
    // Doğrulanmayan türdeki atfın numarası «biçim tanınmadı» sayılmaz: türü ve bakılacağı araç ayrıca söylenir.
    const atifNumaralari = new Set(ayiklanan.atiflar.flatMap((a) => (a.tur === "karar" ? [a.esas_no, a.karar_no].filter((n) => n !== undefined) : [])));
    const desteklenmeyen = desteklenmeyenAtiflar(girdi.metin!.slice(0, ATIF_METIN_AZAMI), atifNumaralari);
    const turNotu = desteklenmeyenNotu(desteklenmeyen, uyusmazlikEtkinMi(ctx.manifestler), new Set([...(ctx.manifestler.kapali ?? []).map((k) => k.kimlik), ...((ctx.manifestler.kaynaklar as Record<string, { durum?: string } | undefined>)["sayistay"]?.durum === "aktif" ? [] : ["sayistay"])]), aihmEtkinMi(ctx.manifestler));
    // Uyarı kodu yalnız sayılan atıf için: hafif kademe bir olasılıktır.
    if (desteklenmeyen.turler.size > 0) uyariEkle(ortak, "ayiklanamayan_atif_olasi");
    if (turNotu !== null) ortak.notlar.push(turNotu);
    const okunmayan = ayiklanan.ayiklanamayanNumara - [...desteklenmeyen.numaralar].filter((n) => !atifNumaralari.has(n)).length;
    if (okunmayan > 0) {
      uyariEkle(ortak, "ayiklanamayan_atif_olasi");
      ortak.notlar.push(
        `metinde ${okunmayan} olası atıf numarası ayıklanamadı: hiçbir atfın parçası olmayan ${okunmayan} adet YYYY/N numarası var (atıf biçimi tanınmamış olabilir; tanınan biçimler metin alanının açıklamasındadır)`,
      );
    }
    if (ayiklanan.cozulemeyenKanunMaddesi > 0) {
      uyariEkle(ortak, "ayiklanamayan_atif_olasi");
      ortak.notlar.push(
        `metinde kanunu tanınmayan ya da kanununa bağlanamayan ${ayiklanan.cozulemeyenKanunMaddesi} madde anışı var, doğrulanmadı ("aynı Kanun'un 5. maddesi", "BK m. 41" gibi): "5510 sayılı Kanun m. 53" biçiminde ya da atiflar ile (madde "53", "geçici 20") yeniden sorun`,
      );
    }
    if (ayiklanan.atiflar.length === 0 && acik.length === 0 && metindekiDuzenlemeler.length === 0 && turNotu === null) ortak.notlar.push("metinde tanınan atıf bulunamadı (atıf biçimi tanınmamış olabilir; tanınan biçimler metin alanının açıklamasındadır)");
  }
  if (tumu.length > atiflar.length) {
    uyariEkle(ortak, "sonuc_tavani_kesildi");
    ortak.notlar.push(`toplam ${tumu.length} atıf (açık + metinden): ilk ${atiflar.length}'i alındı, ${tumu.length - atiflar.length} atıf sonuçlara eklenmedi (en çok ${ATIFLAR_AZAMI})`);
  }

  let sonuclar: DogrulamaSonucu[] = [];
  const adayAranir = new Set<number>();
  const esasDenetlenemedi = new Set<number>();
  const yarimKalan = new Map<number, ArsivEngeli>();
  const kapsamEksik = new Set<number>();
  const ihtiyat = new Set<number>();
  const bakilanKanunlar = new Map<number, { no: string; ad: string }>();
  const adNotlari = new Map<number, string>();
  const atifUyarilari = new Map<number, readonly string[]>();
  let engeller: KunyeDogrulaDetayi["engeller"] = new Map();
  let duzenlemeBakilamadi: Sebep | null = null;
  if (atiflar.length > 0 || metindekiDuzenlemeler.length > 0) {
    const butce = yeniButce(ctx);
    const izlenen = ucusIzle(ctx);
    let suredeAskida: readonly string[] = [];
    void butce.doldu.then(() => (suredeAskida = izlenen.ucanlar())); // ilk bağlanan: süren zincirler sonuçlarını yazmadan önce bakar
    // Metindeki geçersiz/tanınamayan fıkra işareti, aynı madde açık atıf olarak da verilmiş (tekilleştirilmiş) olsa bile korunur: temkinli yön (metin fıkra iddia ediyordu). Öbür ikisi açık atfa geçmez.
    const gecersizFikra = new Set<number>();
    const tanimdanGelen = new Map<number, TablodakiKanun>();
    const zincirdenGelen = new Set<number>();
    for (const [i, a] of atiflar.entries()) {
      const [acikMi, anahtar] = [i < acik.length, ogeAnahtari(a)];
      const kanun = acikMi ? ic.tanimdanGelen?.get(i) : ayiklanan?.tanimdanGelen.get(anahtar);
      if (ayiklanan?.gecersizFikra.has(anahtar) || (acikMi && ic.gecersizFikra?.has(i))) gecersizFikra.add(i + 1);
      if (kanun !== undefined) tanimdanGelen.set(i + 1, kanun);
      if (acikMi ? ic.zincirdenGelen?.has(i) : ayiklanan?.zincirdenGelen.has(anahtar)) zincirdenGelen.add(i + 1);
    }
    const g: Gorev = {
      ...ortak,
      ctx: izlenen.ctx,
      butce,
      arsiv: arsivAl(ctx),
      arsivler: new Map(),
      arsivOndenMs: 0,
      arsivOndenKapali: false,
      arsivUyanik: false,
      arsivAsildi: null,
      kunyesiYok: new Map(),
      hizSiniri: null,
      yanitsizlar: new Map(),
      kanunHatalari: new Map(),
      atifUyarilari: new Map(),
      metinUyarilari: new Map(),
      kaynakEngeli: false,
      kovaDolu: false,
      istekPayiDoldu: false,
      adayAranir: new Set(),
      esasDenetlenemedi: new Set(),
      yalnizZarf,
      alintiAzami: Math.min(MADDE_ALINTISI_AZAMI, Math.floor(MADDE_ALINTISI_TOPLAM / Math.max(1, atiflar.filter((a) => a.tur === "kanun").length))),
      yarimKalan: new Map(),
      kapsamEksik: new Set(),
      onbellektenGelen: new Set(),
      gecersizFikra,
      tanimdanGelen,
      zincirdenGelen,
      kararlar: new Map(),
      esaslar: new Map(),
      kanunlar: new Map(),
      kanunHukumleri: new Map(),
      onbellek: yanitOnbellegi(),
      onbellektenKanunlar: new Map(),
      gecenGunler: [],
      adiYazilacak: new Map(),
      belgeSayisi: 0,
      duzenlemeAdlari: new Map(),
      duzenlemeSiniriAsildi: false,
      sinirDisi: new Set(),
      duzenlemeBakilamadi: null,
    };
    try {
      const islenen = await atiflariIsle(g, atiflar);
      await duzenlemeleriIsle(g, atiflar, islenen, metindekiDuzenlemeler, duzenlemeSozleri);
      duzenlemeBakilamadi = g.duzenlemeBakilamadi;
      sonuclar = atiflar.map((a, i) => islenen.get(i) ?? butceAsildiSonucu(a));
      for (const [i, atif] of atiflar.entries()) {
        const s = islenen.get(i);
        if (s === undefined) continue;
        const bakilan = g.bakilanlar.get(i + 1);
        if (bakilan !== undefined) bakilanKanunlar.set(i, { no: bakilan.no, ad: (bakilan.bulunan === undefined ? bakilan.adlar : [bakilan.bulunan]).map((ad) => kirp(ad, 80)).join("; ") });
        const adNotu = bakilan === undefined ? null : yanlisAdNotu(i < acik.length ? ic.sozler?.get(i) : ayiklanan?.yerler.get(ogeAnahtari(atif)), bakilan);
        if (adNotu !== null) adNotlari.set(i + 1, adNotu);
        // Adı başka bir kanunun olan atıfta yanlış yazılan numaradır (ya da addır): atıf düzeltilecektir, yerine başka madde aranmaz.
        if (g.adayAranir.has(s) && adNotu === null) {
          adayAranir.add(i);
          if (atif.tur === "karar" && (g.arsiv === null || g.esasDenetlenemedi.has(i + 1))) esasDenetlenemedi.add(i);
        }
        const neden = g.yarimKalan.get(i + 1);
        if (neden !== undefined) yarimKalan.set(i, neden);
        if (g.kapsamEksik.has(s)) kapsamEksik.add(i);
        // Kanun atfının kendi `eslesme_belirsiz`i ve yanıtsız kalan isteği hükmün değerlerinde görünmeyebilir (madde bulundu, kalkıp kalkmadığı görülemedi). Öbür hükümlerde kuşkuyu `var` ya da `hata_kodu` zaten söyler.
        const uyarilari = benzersiz([...(g.atifUyarilari.get(i + 1) ?? []), ...(g.kanunHukumleri.get(i + 1)?.uyarilar ?? []), ...(olumsuzMu(s) ? ["olumsuz_bulgu_var"] : [])]);
        if (uyarilari.length > 0) atifUyarilari.set(i, uyarilari);
        const kuskulu = adNotu !== null || g.ihtiyat.has(i + 1) || g.detayNotlari.has(i + 1) || g.yanitsizlar.has(i + 1) || g.kanunHukumleri.get(i + 1)?.uyarilar.includes("eslesme_belirsiz") === true;
        if (kuskulu && s.var === true && s.hata_kodu === null) ihtiyat.add(i);
      }
      // Metinden ayıklanan atıf (açıklar öndedir) çıkarıldığı sözü taşır: madde yanlış kanuna bağlandıysa ajan bunu sözden görür. Söz yalnız yanıttadır, günlüğe yazılmaz.
      sonuclar = sonuclar.map((s, i) => (i < acik.length ? s : { ...s, atif: { ...s.atif, metindeki: duzenlemeSozleri.get(i) ?? ayiklanan!.yerler.get(ogeAnahtari(atiflar[i]!)) } }));
      // Hükmün metni çağrı toplamıyla sınırlıdır.
      let hukumToplami = 0;
      const metinsizler: string[] = [];
      sonuclar = sonuclar.map((s, i) => {
        if (s.hukum === undefined || s.hukum === null) return s;
        const { hukum, ...gerisi } = s;
        if (ic.hukumsuz === true) return gerisi;
        if (metinsizler.length === 0 && hukumToplami + hukum.metin.length <= HUKUM_TOPLAM) {
          hukumToplami += hukum.metin.length;
          return s;
        }
        metinsizler.push(`atif_${i + 1}`);
        return gerisi;
      });
      if (hukumToplami > 0) ortak.notlar.push(HUKUM_NOTU);
      if (metinsizler.length > 0) ortak.notlar.push(`hukum metni verilmeyen atıflar (çağrı başına en çok ${HUKUM_TOPLAM} karakter): ${metinsizler.join(", ")}; mevzuat_getir ile okuyun`);
      if (g.duzenlemeAdlari.size > 0) ortak.notlar.push(`Bakılan yönetmelik/tebliğ: ${[...g.duzenlemeAdlari].map(([no, ad]) => `${no} ${ad}`).join("; ")}`);
      if (g.adiYazilacak.size > 0) ortak.notlar.push(`Bakılan kanunlar: ${[...g.adiYazilacak].map(([no, ad]) => `${no} ${ad}`).join("; ")}`);
      ortak.notlar.sort((a, b) => notunAtifi(a) - notunAtifi(b)); // işleme sırası girdi sırası değildir: atıf notları numaraya göre okunsun (genel notlar önde kalır)
      const onbellekten = [...g.onbellektenGelen].sort((a, b) => a - b).map((i) => `atif_${i}`);
      if (onbellekten.length > 0) ortak.notlar.push(`künyesi önbellekten gelen atıflar: ${onbellekten.join(", ")} (kaynaktan en çok ${KUNYE_TTL_SN / 86_400} gün önce alındı, canlıya yeniden sorulmadı)`);
      if (g.onbellektenKanunlar.size > 0) ortak.notlar.push(`kaydı ya da metni önbellekten okunan kanunlar: ${[...g.onbellektenKanunlar].map(([no, ms]) => `${no} (${alinmaYaz(ms)})`).join(", ")}`);
      const devre = g.yanitsizlar.size > 0 ? await acikDevre(g) : null;
      const engelli = new Set([...g.yanitsizlar].flatMap(([no, hatalar]) => (hatalar.has("hiz_siniri") || BEKCI_RETLERI.some((ret) => hatalar.has(ret)) || (devre !== null && hatalar.has(devre.sebep)) ? [no] : [])));
      engeller = new Map([...g.yanitsizlar].map(([no, hatalar]) => [no - 1, hatalar]));
      const yanitsiz = atiflar.flatMap((_, i) => (!islenen.has(i) || engelli.has(i + 1) ? [`atif_${i + 1}`] : []));
      if (yanitsiz.length > 0) {
        // Çağrının kendi payı bittiyse kaynağın sınırı dolmuş değildir: başka engel yoksa beklemek gerekmez.
        const yalnizPay = g.istekPayiDoldu && !g.kovaDolu && !g.kaynakEngeli && devre === null;
        const sureBitti = butceBitti(ctx, butce) && atiflar.some((_, i) => !islenen.has(i) && !g.sinirDisi.has(i));
        const sayiSiniri = islenen.size < atiflar.length && (g.sinirDisi.size > 0 || g.duzenlemeSiniriAsildi || !sureBitti);
        const nedenler = [
          ...(engelli.size > 0 && !yalnizPay ? [devre === null || devre.sebep === "hiz_siniri" ? "kaynağın hız sınırı doldu" : `kaynak engelledi: ${devre.sebep}`] : []),
          ...(engelli.size > 0 && g.istekPayiDoldu ? ["bu toplu çağrının istek payı doldu"] : []),
          ...(sureBitti ? ["butce_asildi: çağrının 50 sn süresi doldu"] : []),
          ...(sayiSiniri ? [`butce_asildi: çağrı başına en çok ${BELGE_SINIRI} ayrı kanun ya da karar${g.duzenlemeSiniriAsildi ? ` (yönetmelik/tebliğ en çok ${DUZENLEME_SINIRI})` : ""}`] : []),
        ];
        const bekleme = Math.max(g.kaynakEngeli ? ENGEL_PENCERESI_MS : 60_000, (devre?.bitis ?? 0) - saatAl(ctx).simdi());
        const neZaman = yalnizPay && islenen.size === atiflar.length ? "yalnız bunları hemen" : `${sureMetni(bekleme)} sonra yalnız bunları`;
        const not = `yanıt alınamayan atıflar: ${yanitsiz.join(", ")} (${nedenler.join("; ")}); ${neZaman} yeniden sorun`;
        ortak.notlar.push(not);
        for (const i of atiflar.keys()) if (!islenen.has(i)) ortak.hukumNotlari.set(i + 1, not); // atfın kendi notu yoktur
      }
      // Yanıtı süre dolana dek gelmeyen kaynak görünür kalır. Açık devre sorgusundan SONRA yazılır: askıdaki bekçiye bir de durumu sorulmaz.
      for (const kaynak of suredeAskida) g.durumlar.ekle(kaynak, "erisilemedi", "zaman_asimi");
    } finally {
      butce.birak();
    }
  }
  const kisaltilan = atiflar.flatMap((a, i) => (a.tur === "karar" && (a.alinti?.length ?? 0) > SONUC_ALINTI_AZAMI ? [`atif_${i + 1}`] : []));
  if (kisaltilan.length > 0) ortak.notlar.push(`yanıtta alıntısı ${SONUC_ALINTI_AZAMI} karaktere kısaltılan atıflar: ${kisaltilan.join(", ")}; yeniden sorarken özgün alıntıyı gönderin`);
  if (sonuclar.some((s) => s.yururlukte === "bilinmiyor")) ortak.notlar.push('yururlukte "bilinmiyor": yürürlük Aşama 1\'de doğrulanmaz, "yürürlükte" demek değildir');

  // Kesin olumsuz bulgu (atıf yok / künye uyuşmuyor / alıntı yok) "otomatik devam" ettirmez: uyarı, `ajanIpucu` kuralı gereği ipucunu `proceed_with_caveat` yapar.
  if (sonuclar.some(olumsuzMu)) uyariEkle(ortak, "olumsuz_bulgu_var");
  // Sonuç yoksa ve yönetmelik aramasına bakılamadıysa «baktım, yok» denmez.
  const sebep = sonuclar.length === 0 ? duzenlemeBakilamadi : null;
  const durum = sonuclar.length > 0 ? ("sonuc_var" as const) : sebep === null ? ("sonuc_yok" as const) : ("kaynak_erisilemedi" as const);
  const uyari = benzersiz(ortak.uyarilar);
  const kaynaklarDurumu = ortak.durumlar.liste();
  const metinSonucsuz = girdi.metin !== undefined && girdi.metin.trim() !== "" && sonuclar.length === 0;
  let ipucu: AjanIpucu = ajanIpucu({ durum, uyari, kaynaklar_durumu: kaynaklarDurumu, kapsam_notu: null });
  if (ipucu === "auto_proceed" && (metinSonucsuz || ortak.ihtiyat.size > 0 || sonuclar.some(belirsizMi) || ortak.notlar.some((n) => n.startsWith(ARALIK_NOTU_ONEKI)))) ipucu = "proceed_with_caveat";

  const notlar = notlariTopla(benzersiz(ortak.notlar));
  const yerler = new Map(notlar.map((not, i) => [notunSozu(not), i]));
  const zarf = Zarf.parse({
    durum,
    sebep,
    uyari,
    kaynak: kaynaklarDurumu.map((k) => k.kaynak).join(","),
    kaynaklar_durumu: kaynaklarDurumu,
    sorgu: sorguOzeti(girdi),
    sorgu_yorumu: { terimler: null, maddeler: null, notlar },
    toplam: sonuclar.length,
    kapsam_notu: null,
    sonuclar,
    belgeler: [],
    agent_action_hint: ipucu,
    olcum_zamani: istanbulZamani(saatAl(ctx).simdi()),
  });
  const hukumNotu = sonuclar.map((_, i): HukumNotu | null => {
    const detay = ortak.detayNotlari.get(i + 1);
    const not = ortak.hukumNotlari.get(i + 1);
    const asil = detay ?? (not === undefined ? undefined : notunSozu(not));
    const sozler = [adNotlari.get(i + 1), asil].filter((s) => s !== undefined);
    return sozler.length === 0 ? null : { soz: sozler.join("; "), yer: detay !== undefined || asil === undefined ? null : (yerler.get(asil) ?? null) };
  });
  return { zarf, adayAranir, esasDenetlenemedi, yarimKalan, kapsamEksik, ihtiyat, hukumNotu, bakilanKanunlar, atifUyarilari, engeller };
}
