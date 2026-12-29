# `tr://` adres dilbilgisi

Bu belge `tr://` adreslerinin tek kaynağıdır. İki uygulama bu kurallara uyar ve aynı örnekleri sınar:

- Python: `adapters-tr/hukuk_tr/truri.py` (Task 4).
- TypeScript: `gateway/src/tr-uri.ts` (Task 13).

İki dilin ortak örnekleri `contract/fixtures/tr-uri/` altındadır ve iki test paketi de onları okur: `ornekler.json` (adres, slug ve üretici girdi/çıktı örnekleri; geçerli ve geçersiz adresler) ile `kunyeler.json` (Python adaptörlerinin sentetik girdilerden kurduğu künyeler; TS'in `kunyedenUri` sonucu her satırın `tr_uri` değerine eşit olmalı, `null` dahil). `kunyeler.json` elle düzenlenmez: `adapters-tr/tests/test_kunyeler_ortak.py` üretir ve güncelliğini denetler.

Adres, bir kaydı kaynaktan bağımsız tanımlar. `kimlik` kaynağa özgüdür (`bedesten:<id>`); `tr_uri` ise kaynaktan bağımsızdır. Aynı karar iki kaynakta bulunursa ikisinin `tr_uri` değeri aynı olur.

## Aşama 1 biçimleri

| Tür | Biçim |
|---|---|
| Kanun | `tr://kanun/<no>[/[<önek>-]m<madde>[/f<fıkra>[/b-<bent>]]]` |
| Resmî Gazete | `tr://rg/<YYYY-AA-GG>[/M<n>]/<sira>[/ek<e>][/b<k>]` |
| Yargıtay | `tr://yargitay/<daire-slug>/<esasYil>-<esasNo>/<kararYil>-<kararNo>` |
| Danıştay | `tr://danistay/<daire-slug>/<esasYil>-<esasNo>/<kararYil>-<kararNo>` |
| Anayasa Mahkemesi | `tr://aym/<norm\|bireysel>/<yil>-<no>` |
| Yerel mahkeme | `tr://yerel/<mahkeme-slug>/<esasYil>-<esasNo>/<kararYil>-<kararNo>` |
| İstinaf | `tr://istinaf/<mahkeme-slug>/<esasYil>-<esasNo>/<kararYil>-<kararNo>` |

Alanlar:

- `<no>`, `<fıkra>`, `<n>`, `<sira>`, `<esasNo>`, `<kararNo>` ve AYM'deki `<no>`: rakam dizisidir (`[0-9]+`). Dilbilgisi ve ayrıştırıcı sınırsızdır; ÜRETİCİLER kanun (ve kanun dışı mevzuat) numarasında baştaki sıfırlar atıldıktan sonra en çok 9 hane kabul eder (Python `kanun_uri` → `ValueError`, TS `kanunUri` → `null`; sabit: Python `truri.KANUN_NO_AZAMI_HANE`, TS `KANUN_NO_AZAMI_HANE`). Bu sınır dilbilgisinin alt kümesidir: üretilen her adres geçerlidir.
- `<yil>`, `<esasYil>`, `<kararYil>`: tam dört rakamdır (`[0-9]{4}`).
- `<madde>`: madde numarasıdır. Düz sayı (`5`) ya da harfli madde olabilir; harfli madde `<sayı>/<harf>` biçiminden (`53/A`) `<sayı>-<harf>` biçimine çevrilir: `53/A` → `m53-a`. Harfe YALNIZ slug kuralının 1. adımı (NFC, katlama tablosu, küçük harf, birleşik nokta atımı) uygulanır ve sonuç `[a-z]+` olmalıdır; katlanamayan bir karakter içeren harf (`5/aé`, `5/ß`, `5/a-b`) için madde düzeyi YAZILMAZ ("Tanımsız noktalar"). Adres hiçbir zaman madde numarasından gelen `/` içermez.
- `<önek>`: kanunun düz numarayla yazmadığı maddenin adıdır ve maddenin parçasıdır: `ek` (Ek Madde), `gecici` (Geçici Madde), `muvakkat` (Muvakkat Madde), `mukerrer` (Mükerrer Madde), `ek-gecici` (Ek Geçici Madde). `/m3`, `/gecici-m3` ve `/ek-m3` üç ayrı maddedir. Muvakkat, geçicinin eski yazımıdır: kanunda o numarada yalnız muvakkat madde varsa adres yine `gecici` ile yazılır; `muvakkat` yalnız ikisi de varsa (6831 m. 1–5, 6219 m. 1–2) kullanılır. Ayrık: arama sonucu (`eslesen_maddeler.tr_uri`) kanunun kalanına bakmaz, eşleşen muvakkat maddeyi hep `muvakkat` ile yazar; o adres de aynı maddeyi açar.
- `<YYYY-AA-GG>`: takvimde var olan bir gündür; ay ve gün iki hanelidir. Yıl `0001`–`9999` aralığındadır: `0000` bilerek reddedilir (ABNF'teki `yil` buna izin verse de; Python `date` aralığı).
- `/M<n>`: mükerrer sayı numarası (`n ≥ 1`). Büyük `M` kullanılır. Mükerrer değilse bu parça yazılmaz. `M0` bilerek reddedilir (ABNF'teki `sayi` `0`'a izin verse de).
- `<sira>`: Resmî Gazete'deki kalem sırası. PDF kaleminde `sira = 0` olur.
- `/ek<e>`: kalemin ek dosyası (`e` 1–999, başında sıfır yoktur). Kaynakta kalemin adresine `-<e>` eklenmiş dosyadır (`…/20251226-3-1.pdf`, o yoksa `.htm`). Kalem metninin notu eklerin adreslerini söyler. Arşivde ayrı belge değildir.
- `/b<k>`: tek okumaya sığmayan uzun kalemin `k`. bölümüdür (`k ≥ 2`, başında sıfır yoktur). Kaydın adresi değil OKUMA adresidir: kalemin kanonik adresi hep bölümsüzdür, ilk bölüm de o adresten okunur (`b1` bilerek reddedilir). Künyenin `tr_uri`si ve arşivdeki belge kimliği bölüm taşımaz. Sıradaki bölümün adresini yanıt verir: künyenin `sonraki_bolum` alanı ve not; son bölümde alan yoktur. Bölüm, çok uzun paragraf dışında, paragraf başında başlar; kaynaktaki metin değişmedikçe sınırlar da değişmez.
- `<bent>`: bent harfi ya da numarasıdır; `b-` önekinden sonra yazılır ve slug kuralıyla üretilir (küçük harf, Türkçe karakterler ASCII'ye katlanır). Slug kuralı gereği `-` içerebilir (`b-a-1`); kenarlarında ve art arda `-` bulunmaz.
- `<daire-slug>`, `<mahkeme-slug>`: aşağıdaki slug kuralıyla üretilir. Boş olamaz.
- `<esasYil>-<esasNo>` künyedeki `esas_no` alanından gelir: `"2026/6327"` → `2026-6327`. `karar_no` için de aynısı geçerlidir.
- `<norm|bireysel>`: AYM norm denetimi (`norm`) ya da bireysel başvuru (`bireysel`).

Adres tek biçimlidir (kanonik): şema ve tür küçük harftir; `M` büyük, `m`, `f` ve `b-` küçük harftir; sondaki `/` yoktur; sorgu dizgisi ve parça (`#`) yoktur. Her adres için `uret(ayristir(adres)) == adres` olmalıdır. Ayrıştırma büyük/küçük harfe duyarlıdır.

### Biçimsel dilbilgisi (ABNF benzeri)

```
tr-uri   = "tr://" ( kanun / mevzuat / rg / yuksek / aym / alt-derece / kurul )

kanun    = "kanun/" sayi [ "/" [ onek "-" ] "m" madde [ "/f" sayi [ "/b-" bent ] ] ]
mevzuat  = ( "yonetmelik" / "teblig" / "cbk" / "khk" / "mulga" ) "/" sayi [ "/" [ onek "-" ] "m" madde ]    ; Aşama 3 (Task 6; mulga: F5)
kurul    = "kurul/" slug "/" slug                                              ; Aşama 2 (ayrılmış)
rg       = "rg/" tarih [ "/M" sayi ] "/" sayi [ "/ek" ek ] [ "/b" bolum ]
ek       = %x31-39 0*2DIGIT               ; 1–999
yuksek   = ( "yargitay" / "danistay" ) "/" slug "/" numara "/" numara
alt-derece = ( "yerel" / "istinaf" ) "/" slug "/" numara "/" numara
aym      = "aym/" ( "norm" / "bireysel" ) "/" numara

onek     = "ek" / "gecici" / "muvakkat" / "mukerrer" / "ek-gecici"
madde    = sayi [ "-" 1*%x61-7A ]    ; 5, 53-a (53/A)
numara   = yil "-" sayi              ; <yil>-<no>
tarih    = yil "-" 2DIGIT "-" 2DIGIT
bolum    = %x32-39 / ( %x31-39 1*DIGIT )    ; 2 ya da büyük, başında sıfır yok
yil      = 4DIGIT
sayi     = 1*DIGIT
kelime   = 1*( %x61-7A / DIGIT )
slug     = kelime *( "-" kelime )    ; başta, sonda ve art arda "-" yok
bent     = slug
```

### Örnekler

```
tr://kanun/6698
tr://kanun/6698/m5
tr://kanun/6698/m5/f2/b-f
tr://kanun/5237/m53-a
tr://kanun/6100/gecici-m3
tr://kanun/5651/ek-m4
tr://kanun/193/mukerrer-m20-b
tr://rg/2023-05-08/M1/1
tr://rg/2026-12-18/0
tr://rg/2026-12-10/1/b2
tr://rg/2025-12-26/3/ek1
tr://yargitay/9-hukuk-dairesi/2026-6327/2026-10989
tr://danistay/10-daire/2024-1500/2025-300
tr://aym/bireysel/2019-12345
tr://aym/norm/2020-45
tr://yerel/istanbul-23-asliye-ticaret-mahkemesi/2024-512/2025-880
tr://istinaf/istanbul-bolge-adliye-mahkemesi-3-hukuk-dairesi/2025-100/2025-200
```

Bu örnekler biçim örnekleridir; gerçek kayıt oldukları iddia edilmez.

## Kanun serisi: `tr://kanun/<no>` yalnız güncel seriyi adresler (Görev 12b)

Kanun numarası 1960'ta yeniden başladı: Düstur tertibi 1–3 1960 öncesi eski seridir (numaralar ≤ 7478), tertip 4 ve 5 güncel seridir. `tr://kanun/<no>` yalnız numarayı taşır; eski seride aynı numaralı başka bir kanun olabilir (örn. 9501). Bu yüzden:

- Canlı künye (Bedesten ve mevzuat.gov.tr adaptörleri, Python ve TypeScript) Kanun türünde `tr_uri`yi YALNIZ Düstur tertibi `4` ya da `5` iken üretir. Tertip 1–3 (1960 öncesi) ya da tertibi künyede olmayan, boş, okunamayan ya da 1–5 aralığı dışında olan Kanun künyesinde `tr_uri: null` olur; ajan o kanunu `mevzuat_no` ile çağırır (`tr://kanun/<no>` adresine güvenmez; adres eski seriyi değil güncel seriyi gösterirdi).
- Tertip 1–3 olan künyede `null` beklenen sonuçtur ve sessizdir. Tertibi hiç okunamayan (yok, boş, 1–5 dışı) Kanun künyesinde ek olarak `tertip_bilinmiyor` uyarısı verilir (ajan için `proceed_with_caveat`): `tr_uri: null`un nedeni eski seri değil, eksik veridir. KHK, CBK, yönetmelik ve tebliğ künyeleri tertibe bakmaz ve bu uyarıyı almaz (zaten `tr_uri: null`dur, aşağıya bakın); mülga künye de tertibe bakmaz.
- Numarasını eski serideki bir kanunla paylaşan kanunda (14 numara: 657, 3201, 4483 …) `mevzuat_getir` önce güncel serideki kanuna bakar. Adresle istenip onda bulunan madde uyarısız döner, not adaşını yazar; `mevzuat_no` ile istenen madde `eslesme_belirsiz` taşır. Madde onda yoksa eski kanunun maddesi `eslesme_belirsiz` uyarısıyla döner; o künyenin `tr_uri`si yine `null`dur, adres onu göstermez.
- Kaynakta ne yürürlükteki ne mülga kaydı olan kanun numarasında `mevzuat_getir` `sonuc_yok` ile birlikte `eslesme_belirsiz` döner: adresin bir metin açmaması kanunun olmadığını göstermez (3182, 4389 ve 5680 gerçek kanunlardır, kaynakta yokturlar). Kanun dışı türlerin bulunamayan adresi bu uyarıyı taşımaz.
- Arşivde `belge` kimliği `tr://kanun/<no>` olan kayıt yalnız güncel seridir. 1960 öncesi kanun (tertip 1–3) kaynak kimliğiyle (`bedesten_mevzuat:<mevzuatId>`) yazılır, `tr_uri`si ve eşleşen maddelerinin adresi `null`dur; iki serinin aynı numaralı kanunları iki ayrı belgedir (tur 7). Tertibi olmayan, boş ya da okunamayan Kanun yazılmaz ve sunulmaz; `tr://kanun/<no>` kimliğinde duran 1960 öncesi kayıt da sunulmaz (arşiv aramasında nota "kanun serisi belirsiz" düşer). Kuyruk tüketicisi, günlük takip ve Deniz1923 tohumu yazarken (tohumun kısmi `mvdelibas` kaynağı tertipsiz yazar ve açılmadan önce seri kuralına bağlanması şarttır, bkz. spec §5.5c), `mevzuat_ara` arşiv kolu ve `mevzuat_getir` arşiv yedeği okurken aynı kuralı uygular.
- Numarayla ya da adıyla anılan kanun arşivde önce güncel seride, o yoksa 1960 öncesi seride aranır (`arsiv/kanun-numarasi.ts`); numaradan 1960 öncesi kanuna adres türetilmez. 14 ortak numarada `mevzuat_ara`, 1960 öncesindeki kanun için `mevzuat_no` ile çağrı önermez (çağrı önce güncel kanunu getirir), künyenin `resmi_link`ini gösterir.
- `kunyedenUri` (yalnız TypeScript: `gateway/src/tr-uri.ts`; Python'da böyle bir işlev YOKTUR, Python adaptörleri `kanun_uri`yi künyeyi kurarken doğrudan çağırır) anlamı DEĞİŞMEZ: Kanun türünde tertibe bakmadan `tr://kanun/<no>` üretir. Seri koşulu künyeyi kuran adaptörde (yukarıdaki `tr_uri` kuralı) ve arşiv yazıcılarında uygulanır.

## Kanun dışı mevzuat biçimleri (Aşama 3, Task 6)

| Tür | Biçim | Bedesten türü (`mevzuatTur` kodu) |
|---|---|---|
| Yönetmelik | `tr://yonetmelik/<mevzuat_no>[/[<önek>-]m<madde>]` | `YONETMELIK` (Bakanlar Kurulu), `CB_YONETMELIK` (Cumhurbaşkanlığı), `KKY` (kurum ve kuruluş), `UY` (üniversite) |
| Tebliğ | `tr://teblig/<mevzuat_no>[/[<önek>-]m<madde>]` | `TEBLIGLER` |
| Cumhurbaşkanlığı kararnamesi | `tr://cbk/<mevzuat_no>[/[<önek>-]m<madde>]` | `CB_KARARNAME` |
| Kanun hükmünde kararname | `tr://khk/<mevzuat_no>[/[<önek>-]m<madde>]` | `KHK` |

Biçim `tr://<tur>/<mevzuat_no>[/[<önek>-]m<madde>]`'dir. `<mevzuat_no>`, `<önek>` ve `<madde>` kanundakiyle AYNI kuralları taşır: `<mevzuat_no>` rakam dizisidir (`[0-9]+`; üreticiler baştaki sıfırlar atıldıktan sonra en çok 9 hane yazar) ve `<madde>` düz sayı (`5`) ya da harf eki (`53/A` → `m53-a`) olur; "Tanımsız noktalar" aynen geçerlidir. Fıkra (`/f`) ve bent (`/b-`) parçaları bu türlerde YOKTUR; ek parça içeren adres geçersizdir. Madde yoksa bütün metin istenir.

`<mevzuat_no>` mevzuat.gov.tr/Bedesten'in mevzuat numarasıdır (`mevzuat_ara` sonucundaki `mevzuat_no`); türler arasında tekil DEĞİLDİR (KHK 375 ile Kanun 375 farklı metinlerdir). Bu yüzden çözücü numarayı tür koduyla birlikte sorgular. `yonetmelik` dört Bedesten türünü kapsar ve numara bu dört tür arasında tekil olmayabilir: birden çok kayıt eşleşirse çözücü ilkini kullanır ve `eslesme_belirsiz` uyarısı verir. Tür kodları ölçüldü (`docs/olcum/2026-12-mevzuat-turleri.json`); `CB_KARAR`, `CB_GENELGE` ve `TUZUK` türlerine adres tanımlı DEĞİLDİR. `MULGA` türlerinin adresi aşağıdaki bölümdedir.

Bu dört türün adresi künyeden ÜRETİLMEZ: Python adaptörleri bu türler için `tr_uri: null` verir ve `kunyeler.json` eşliği bunu korur; adresi çağıran `mevzuat_ara` sonucundaki `mevzuat_no` ve türden kurar. `gateway/src/tr-uri.ts` `mevzuatUri` üreticisi vardır, Python karşılığı yoktur.

```
tr://yonetmelik/46293
tr://yonetmelik/46293/m5
tr://teblig/46269
tr://cbk/1/m3
tr://khk/375/m53-a
```

Bu örnekler biçim örnekleridir; gerçek kayıt oldukları iddia edilmez.

## Mülga mevzuat (F5)

| Tür | Biçim | Bedesten türü (`mevzuatTur` kodu) |
|---|---|---|
| Yürürlükten kaldırılmış mevzuat | `tr://mulga/<mevzuat_no>[/[<önek>-]m<madde>]` | `MULGA` |

Adres, kaynağın yürürlükten kaldırılmış metinler için tuttuğu kaydı gösterir: 818 sayılı Borçlar Kanunu, 765 sayılı Türk Ceza Kanunu. Biçim yukarıdaki türlerle AYNIDIR (fıkra ve bent yoktur).

- Asıl tür (kanun, KHK, Cumhurbaşkanlığı kararnamesi) adreste yazmaz. `MULGA` arama süzgeci kaynağın üç mülga türünü (mülga kanun, KHK ve CBK) birlikte getirir ve bu 168 kayıt arasında yinelenen numara yoktur (canlı ölçüm, 2026-12-22).
- Yürürlükteki kanunla aynı numarayı taşıyabilir ve AYRI kayıttır: `tr://kanun/506` yürürlükteki metin, `tr://mulga/506` o kanunun kaldırılmış hükümleridir. Bu metin yürürlükte değildir; geçiş hükümleri bazı maddelerini uygulatmayı sürdürebilir (HMK geçici m. 3, 5320 m. 8).
- Künyeden ÜRETİLİR: kaynağın mülga türündeki her künyenin `tr_uri`si bu adrestir (Python `mulga_uri`, TS `kunyedenUri`; `kunyeler.json` eşliği). Kanun adresinin tersine Düstur tertibine bakılmaz: 818, 765 ve 743'ün tertibi 3'tür.
- Mülga belge arşive yazılmaz ve arşivden sunulmaz.

```
tr://mulga/818
tr://mulga/818/m125
tr://mulga/1475/m13-a
```

Bu örnekler biçim örnekleridir; o maddelerin kaynakta bulunduğu iddia edilmez.

## Ayrılmış biçimler (Aşama 2)

Ayrıştırıcılar bu türü tanır (`tur` alanı döner). Çözücü, kaynağı bağlı olmayan kurullar için `kaynak_aktif_degil` döner. Tek bağlı kurul KVKK'dır (Görev 7): `tr://kurul/kvkk/<yıl>-<karar_no>` (örn. `tr://kurul/kvkk/2024-2196`) `kvkk` kaynağına çözülür ve KVKK künyeleri bu adresi üretir. Aşama 1 künyeleri bu adresi üretmez (`tr_uri: null`).

```
tr://kurul/<kurul>/<karar_no>
```

## Slug kuralı

Slug, mahkeme ve daire adlarını adrese ve karşılaştırmaya uygun ASCII dizgiye çevirir. Üç uygulama da şu adımları bu sırayla uygular:

1. **NFC, küçük harf ve ASCII katlama.** Dizgi önce NFC'ye normalleştirilir (ayrışık `S` + U+0327, `Ş` olur). Sonra Türkçe harfler şöyle çevrilir:

   | Girdi | Çıktı |
   |---|---|
   | `I`, `ı`, `İ` | `i` |
   | `Ş`, `ş` | `s` |
   | `Ğ`, `ğ` | `g` |
   | `Ü`, `ü` | `u` |
   | `Ö`, `ö` | `o` |
   | `Ç`, `ç` | `c` |
   | `Â`, `â` | `a` |
   | `Î`, `î` | `i` |
   | `Û`, `û` | `u` |

   Diğer ASCII büyük harfler küçültülür. Birleşik nokta (U+0307) atılır: `i̇` (`i` + U+0307; birçok kütüphane `İ`'yi böyle küçültür) `i` olur. Tablo dışındaki ASCII dışı karakterler katlanmaz; 3. adımda ayırıcı sayılır.
2. **"(Kapatılan)" öneki atılır.** Katlamadan sonra dizgi `(kapatilan)` ile başlıyorsa bu önek ve ardındaki boşluklar silinir. Yalnız baştaki TEK önek atılır: ikinci bir önek (`(Kapatılan)(Kapatılan) 9. Daire` → `kapatilan-9-daire`), sondaki önek (`9. Daire (Kapatılan)` → `9-daire-kapatilan`) ve baştaki boşluktan sonra gelen önek (`  (Kapatılan) 9. Daire` → `kapatilan-9-daire`: dizgi `(kapatilan)` ile BAŞLAMADIĞI için) atılmaz.
3. **Ayırıcılar `-` olur.** `[a-z0-9]` dışındaki her karakter dizisi tek bir `-` olur.
4. **Kenar `-` silinir.** Baştaki ve sondaki `-` atılır.

Sonuç boş kalırsa adres üretilemez (`<…-slug>` boş olamaz).

| Girdi | Slug |
|---|---|
| `9. Hukuk Dairesi` | `9-hukuk-dairesi` |
| `(Kapatılan)15. Ceza Dairesi` | `15-ceza-dairesi` |
| `(Kapatılan) 11. Hukuk Dairesi` | `11-hukuk-dairesi` |
| `Hukuk Genel Kurulu` | `hukuk-genel-kurulu` |
| `İstanbul 23. Asliye Ticaret Mahkemesi` | `istanbul-23-asliye-ticaret-mahkemesi` |
| `Iğdır Asliye Hukuk Mahkemesi` | `igdir-asliye-hukuk-mahkemesi` |
| `ŞANLIURFA 2. Asliye Hukuk Mahkemesi` | `sanliurfa-2-asliye-hukuk-mahkemesi` |
| `İZMİR 5. Asliye Hukuk Mahkemesi` | `izmir-5-asliye-hukuk-mahkemesi` |
| `Ankara BAM 4. Hukuk Dairesi` | `ankara-bam-4-hukuk-dairesi` |
| `Hâkimler ve Savcılar Kurulu` | `hakimler-ve-savcilar-kurulu` |
| `Îdare Mahkemesi 2. Dairesi` | `idare-mahkemesi-2-dairesi` |
| `Mahkûmiyet Dairesi` | `mahkumiyet-dairesi` |

Daire ve mahkeme adlarının karşılaştırılması (daire sözlüğü aramaları; Python Yargıtay adaptörü) kenar boşlukları atıldıktan sonra iki tarafı da slug'a çevirerek yapılır ve iki basamaklıdır. (1) Başlığın tam slug'ı, `(Kapatılan)` öneki DAHİL, karşılaştırılır: önekli bir ad (`(Kapatılan) 9. Hukuk Dairesi` → `kapatilan-9-hukuk-dairesi`) yalnız kapatılmış başlığa eşleşir, aynı dairenin etkin başlığına sessizce düşmez (yoksa `bilinmeyen_ad`). (2) Önek TAŞIMAYAN bir ad tam başlığa eşleşmezse, sözlükteki başlıklardan baştaki `(Kapatılan)` öneki atılarak bakılır; böylece yalnız kapatılmış hâli bulunan bir daire öneksiz yazılışla da bulunur. Yani önek, adı yazanın tarafında bir fark YARATIR (önekli yazılış yalnız kapatılmışı bulur); fark yaratmayan yalnızca harf biçimi (büyük/küçük harf, Türkçe harf katlaması), ardışık boşluklar ve öneksiz yazılışın kapatılmış başlığa geri düşüşüdür. Başlangıç ve sondaki boşluk karşılaştırmadan önce atılır, bu yüzden fark korumaz (slug kuralının kendisi ise baştaki boşluktan sonra gelen öneki atmaz: yukarıdaki sınırlar `slug` için geçerlidir). Adaptörün önek tanıma deseni slug'ınkinden biraz gevşektir (`( Kapatılan )` gibi parantez içi boşluklu yazılışı da önek sayar); sözleşme olarak yalnız yukarıdaki iki basamak sabittir. `kunyeBul` ise adres üzerinde BİREBİR bir anahtar aramasıdır: çağıran adresi önce `ayristir` + `uret` ile kanonik biçime getirir; `kunyeBul` kanonik olmayan adresi düzeltmez, bulamaz.

## Tanımsız noktalar

Dilbilgisi düz sayılı (`5`), harf ekli (`53/A` → `m53-a`; ek bir ya da birkaç harf olabilir: `5/ab` → `m5-ab`) ve önekli (`geçici 3` → `gecici-m3`, `mükerrer 20/B` → `mukerrer-m20-b`; Tur 5) madde numaralarını tanımlar. Üretici önekli maddeyi yalnız KANONİK yazımıyla alır: küçük harfli Türkçe önek (`ek`, `geçici`, `muvakkat`, `mükerrer`, `ek geçici`), tek boşluk, numara. Kullanıcının yazdığını (`Geçici Madde 3`, `geç. 3`, `257 mükerrer`) kanonik yazıma kapının `maddeNoCoz` işlevi çevirir; üretici başka yazımı tahmin etmez.

Seçilen davranış (iki dilde aynı; `contract/fixtures/tr-uri/ornekler.json`): madde düzeyi yazılmayıp kanun düzeyine inilir, `null` dönülmez. Harf ekinin yazılabilmesi için `<sayı>/<harf>` biçiminde olması, harfin Unicode harflerinden oluşması ve slug'ın 1. adımından sonra `[a-z]+` kalması gerekir; aksi halde (`Ek Madde 1`, `gecici 3`, `5 mükerrer`, `5/A/2`, `5/a-b`, `5/aé`, `5/ß`) kanun düzeyine inilir. Katlanamayan karakter ASLA sessizce atılıp başka bir maddenin adresi (`5/aé` → `m5-a`) üretilmez.
