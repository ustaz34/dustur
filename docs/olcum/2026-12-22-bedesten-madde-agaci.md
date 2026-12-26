# Bedesten madde ağacı ve kanun metni (22 Aralık 2026)

Ölçüm günü yayımlı sürümde (`75c26b7c`) `mevzuat_getir` (tek madde) ve `kunye_dogrula` (kanun atıfı) Bedesten'in madde ağacına dayanıyordu. Bu ölçüm ağacın gerçek biçimini ve iki aracın o sürümdeki sonucunu gösterir. Sonuç: iki araç da artık önce kanunun tam metnine bakar, ağaç yedektir. İstekler Cloudflare çıkışından, tek tek ve en az 5 saniye arayla gitti. Doğru yanıt için 15 Aralık 2026 görüntülü yerel kanun metinleri (CC0) kullanıldı.

## Ağacın biçimi

Her düğümde şu alanlar var: `children` (her zaman dizi), `maddeId`, `maddeNo` (sayı ya da `null`), `title`, `maddeBaslik` (`Madde No: 344 - Vergi ziyaı cezası`), `guncellemeTarihi`, `parentMaddeId`, `mevzuatId`, `gerekceId`, `content` (hep `null`), `description`. Kökte de `guncellemeTarihi` var.

| Kanun | Düğüm | Numaralı | Farklı numara | En büyük | Gerçek son madde |
|---|---|---|---|---|---|
| 6698 | 41 | 33 | 33 | 33 | 33 |
| 5651 | 15 | 14 | 14 | 14 | 14 |
| 6098 | 677 | 649 | 649 | 649 | 649 |
| 4721 | 1.136 | 1.030 | 1.030 | 1.030 | 1.030 |
| 6102 | 1.652 | 1.535 | 1.535 | 1.535 | 1.535 |
| 7201 | 108 | 97 | 64 | 64 | 64 |
| 657 | 330 | 299 | 239 | 239 | 239 |
| 213 | 691 | 564 | 376 | 416 | 417 (kaynak «4l7» yazmış) |

1. **Bu sekiz kanunda farklı numaralar kanunun düz numaralı maddeleriyle birebir aynı.** Harfli (`8/A`), mükerrer, ek ve geçici maddelerin düğümü genellikle yok; istisnası aşağıda «Aynı baskıda iki düğüm» bölümünde. Topluca kaldırılmış maddelerin de yok: «Ağaçta eksik numaralar» bölümü.
2. **Ağaç eski sürümleri de taşıyor.** Aynı madde 2–7 kez geçebiliyor. Ağaçtaki son baskı, `guncellemeTarihi` en yeni olan düğüm (kökün tarihiyle aynı gün); ilk sıradaki en eskisi. Son baskı da kanunun bugünkü metninden eski olabilir («Ağaç tam metinden eski kalabiliyor»). `maddeId` ölçüt değil: 213 m.116'da en büyük kimlik en yeni tarih değil. Kaç kanunda olduğu aşağıda.
3. **Numarasız ve çocuksuz bölüm olağan.** Hemen her kanunun sonunda boş bir «Diğer Bilgiler» düğümü var; `EK MADDELER` ve «Uzlaşma» gibi bölümler de boş gelebiliyor.

## Eski sürümler 38 kanunun 16'sında var

Sık kullanılan 38 kanunun ağacı ayrıca sayıldı. «Fazla düğüm», aynı numarayı taşıyan eski sürümlerin sayısı:

| Kanun | Fazla | Kanun | Fazla | Kanun | Fazla | Kanun | Fazla |
|---|---|---|---|---|---|---|---|
| 1136 Avukatlık | 268 | 5510 SSGSS | 41 | 3194 İmar | 29 | 4734 Kamu İhale | 20 |
| 213 VUK | 188 | 634 Kat Mülkiyeti | 40 | 2942 Kamulaştırma | 25 | 6100 HMK | 13 |
| 6183 AATUHK | 166 | 2004 İİK | 40 | 2918 Trafik | 23 | 5271 CMK | 4 |
| 657 DMK | 60 | 7201 Tebligat | 33 | 193 GVK | 21 | 2709 Anayasa | 2 |

Kalan 22 kanunda (4721, 4857, 5237, 6098, 6102, 6698 ve ötekiler) her madde bir kez geçiyor.

**En yeni düğüm kökle aynı anda yazılmış.** 38 kanunun 38'inde her maddenin en yeni düğümü ile kökün `guncellemeTarihi` arasındaki fark en çok 0,02 saat; okunamayan tarih yok. Kaynak her baskıda bütün maddeleri yeniden yazıyor. Kökten bir günden eski kalan düğüm bu yüzden son baskıda yer almayan maddedir. Bu eşitlik ağacın güncel olduğunu göstermez.

## Ağaç tam metinden eski kalabiliyor

Tam metni ve ağacı birlikte alınmış 70 düzenlemenin 6'sında ağacın kökü, tam metne işlenmiş son değişiklikten eski:

| Düzenleme | Ağacın kökü | Tam metindeki son işlem |
|---|---|---|
| 1512 Noterlik | 10/5/2023 | 16/7/2026 |
| 5434 Emekli Sandığı | 15/5/2025 | 9/8/2026 (dipnotta) |
| 2918 Trafik | 7/5/2026 | 24/7/2026 |
| 177 sayılı CBK | 7/5/2026 | 31/10/2026 |
| 657 DMK | 31/7/2026 | 8/9/2026 (Anayasa Mahkemesi iptali) |
| 4447 İşsizlik Sigortası | 31/7/2026 | 3/12/2026 (dipnotta) |

- **Sonucu canlıda görüldü:** 1512 m.157 kaldırılmıştı; kapı 22 Aralık 2026 akşamı maddeyi ağaçtan, eski metniyle verdi.
- **Tersi de oluyor:** 177 sayılı CBK'nın kökü eski, ama düğümleri 31/10/2026 değişikliğini taşıyor. Kökün tarihi düğümün tazeliğini göstermez.
- **Kural:** tek madde önce tam metinden okunur. Ağaçtan alınan madde `metin_eski_olabilir` uyarısı taşır.

## Aynı baskıda iki düğüm

44 kanunun 4'ünde aynı numara, eski sürüm olmadan iki düğümde geçiyor (tarihler aynı; toplam 6 madde):

| Kanun | Numara | İkinci düğüm |
|---|---|---|
| 2709 Anayasa | 16, 35 | Metnin sonuna eklenmiş değişiklik kanunlarının maddesi. m.35 için ilk düğüm «Mülkiyet hakkı» (246 karakter), ikincisi «Bu Kanun yayımı tarihinde yürürlüğe girer …» (48.152 karakter) |
| 6100 HMK | 183 | 183/A |
| 4458 Gümrük | 35, 165 | 35/A, 165/A |
| 1512 Noterlik | 71 | 71/A |

Aynı desen mülga 1412'de de var (394 ile 394/a). Tarih ve sıra hangisinin doğru olduğunu söylemiyor; tam metin söylüyor: denenen üç maddede (Anayasa m.16 ve m.35, HMK m.183) tam metinden doğrusu ayıklandı.

**Düğüm metni komşu harfli maddeyi taşıyabiliyor:** 5651 m.8'in düğümünde (11.611 karakter) `MADDE 8/A-` başlığı ve metni de var.

## Ağaç madde sırasıyla gelmiyor

50 kanunun ağacı belge sırasıyla yeniden okundu (yalnız son baskının düğümleri, 8.783 düğüm). **21 kanunda sıra geriye dönüyor** (Anayasa'da yalnız iki ikiz düğüm yüzünden); 506 ve 1475'te de yalnız büyük atlama var.

| Kanun | Düğümlerin sırası |
|---|---|
| 6563 E-ticaret | 2, 4, 6, 8, 10, 12, 14, 16, 1, 3 … |
| 5237 TCK | 1–83, 85, 84, 87, 89–93, 86, 88, 94 … |
| 213 VUK | 1–28, 36–39, 41–44, 40, 29–35, 45–53, 56, 63–71, 93–152 … |
| 2547 YÖK | 6–11, 22–42, 67–68, 1–5, 51–66, 43–50, 12–21 |
| 657 DMK | 1–108, 124–145, 109–123, 146–239 |
| 6183 AATUHK | 1–53, 102–118, 54–101 |

«Önceki düğümden küçükse ya da 30'dan çok atlamışsa başka bir düzenlemenin maddesidir» diyen kural bu 50 kanunda 1.674 maddeyi (%19) boşuna tam metne gönderiyordu; atlanmış boşluğu sonradan dolduran öbekleri bağışlayan gevşek biçimi 1.334'ünü.

**Metnin sonuna eklenmiş yabancı maddelerin ağaçta düğümü yok.** 2 sayılı CBK'nın metnine 71 yabancı madde eklenmiş, ağacında yalnız kendi 17 maddesi var; 3160'ta da öyle (17 madde, 50 yok). Görülen tek yabancı düğümler Anayasa'nın son bölümündeki 16 ve 35; ikisi de ikiz numara. Sonuç: sıra, düğümün yabancı olduğunu göstermez; ikiz numara ve düğüm metninin kendi başlığı gösterir. 4629'un ağacı boş.

## Düğüm metni dipnotların bir bölümünü atlıyor

Tam metinde dipnotlar kanunun sonunda `[1] …`, `[2] …` diye ardışık duruyor (on kanunun onunda; her im gövdede bir kez). `madde_getir` düğümü bunların yalnız bir bölümünü maddenin ardına ekliyor:

| Düğüm | Metindeki im | Açıklaması düğümde olan |
|---|---|---|
| HMK m.326 | 39, 40 | 39 |
| HMK m.362 | 57–60 | 57, 58 |
| HMK m.341, m.377 | 45; 65 | hepsi |
| VUK m.353 | 122–125 | hiçbiri |
| DMK m.122 | 179, 180 | 180 |
| DMK m.48, m.125 | 112–114; 182–184 | hepsi |

HMK m.326'nın `[40]` dipnotu ikinci fıkranın «manevi tazminat davaları» yönünden Anayasa Mahkemesince iptal edildiğini bildiriyor; fıkranın metni değişmediği için iptali yalnız bu dipnot söylüyor. Düğümde açıklaması bulunmayan im varsa tam metne bakılmalıdır.

**Numaralar iki belgede farklı olabiliyor.** VUK m.353'ün düğümündeki dört im (122–125), aynı gün alınan tam metinde bir kaymış (123–126): karşılaştırılabilen 10 düğümde 40 imin 4'ü. Tohum ile canlı metin arasında da kayma var (4447'de 18, 5651'de 2 im); kanuna eklenen her dipnot sonrakileri bir artırıyor. Bu yüzden düğümün imleri tam metnin açıklamalarıyla eşlenmez: tam metne bakıldıysa madde de ondan alınır.

## Ağaçta eksik numaralar tam metinde var

Topluca kaldırılmış maddeler metinde tek başlıkta duruyor («Madde 24 ilâ 59 - (Mülga: …)») ve çoğunun ağaçta düğümü yok:

| Kanun | Ağaçta farklı numara | Ağacın en büyüğü | Gerçek son madde | Tam metinde bulunan |
|---|---|---|---|---|
| 1479 | 1 | 1 | 84 | 1–84 |
| 1475 | 4 | 111 | 112 | 1–112 |
| 506 | 6 | 143 | 143 | 1–143 |
| 5434 | 58 | 137 | 137 | 1–137 |
| 6769 | 175 | 193 | 193 | 1–193 |
| 1136 | 200 | 201 | 201 | 1–201 |

213 (40), 193 (2), 6493 (2) ve 3194'te (1) de aralık içinde boş numara var. Toplu başlık her zaman tireyle bitmiyor: 4447, 5838 ve 5015'te «Madde 24-28 (20/2/2001 tarihli …)» biçiminde. Kapının yeni ayıklayıcısı (`6e8fea2`; bu ölçüm sırasında henüz yayında değildi) tam metinde bu altı kanunun her numarasını buldu, son maddeden sonrasını bulmadı. Sonuç: **ağaçta bulunmamak maddenin olmadığını göstermez**; «yok» ancak tam metne de bakılınca söylenebilir. En uzun kanun (6102) 924.445 karakter, ayıklayıcının sınırı 8 milyon.

## İki aracın canlıdaki sonucu (sürüm `75c26b7c`)

- **`mevzuat_getir` 213 m.344 için 2008 metnini verdi.** Madde 2024'te değişti. Kapı ağaçta numarası tutan ilk düğümü alıyordu. En yeni düğümün metni ve tam metin 2024 değişikliğini taşıyor.
- **`mevzuat_getir` 5651 m.8/A için `kaynak_erisilemedi` verdi:** ağaçta yok, yedek kaynak (mevzuat.gov.tr) kapalı. Bedesten'in tam metninde (`mevzuat_metni`) madde var.
- **`kunye_dogrula`:** 35 kanundan seçilen 140 gerçek maddenin 140'ı bulundu. Uydurma 70 maddenin (son madde + 1 ve + 57) yalnız 6'sı «aralık dışı» sayıldı; 64'ünde ağaç, boş «Diğer Bilgiler» düğümü yüzünden «kısmi» sayılıp `kaynak_erisilemedi` döndü.

## Tam metinden madde ayıklama

Dört kanunun tam metni alındı (213: 493.176 karakter, 657: 504.666, 5651: 81.996, 7201: 39.758) ve kapının ayıklayıcısıyla 710 madde çıkarıldı: bulunamayan 0. Yerel metinle farkların tamamı üç nedenden: yerel metin mükerrer/harfli maddeyi önceki maddeye eklemiş (22), yerel metinde aynı numaraya eski bir kanunun maddesi düşmüş (657 m.1–11), bir sonraki maddenin kenar başlığı metnin sonunda kalmış.

## Mülga mevzuat kaynakta ayrı türle duruyor

Bu belgenin ilk hâli «mülga kanunların çoğu kaynakta yok» diyordu; yanlıştı. Arama yalnız `KANUN` türüne bakmıştı. Aynı 13 numara süzgeçsiz aranınca onu geliyor: 818, 765, 743, 6762, 1086, 1412, 4077, 2821 ve 2822 `MULGA`, 551 `MULGA_KHK` türüyle. Bulunmayan üç kanun: 3182, 4389, 5680.

- **Envanter (168 kayıt):** `MULGA` 124, `MULGA_CBK` 23, `MULGA_KHK` 21. `MULGA` süzgeci üçünü de getiriyor; aralarında aynı numara yok. 124 kaydın 63'ünün yürürlükte `KANUN` kaydı da var (506, 1475, 2004, 5237, 2709 …): bunlar o kanunun kaldırılmış ya da değiştirilmiş eski maddelerini taşıyor. 61'i tamamen kaldırılmış kanun.
- **Belge bölümlere ayrılıyor:** «2 – 4/5/1988 tarih ve 3444 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri (Madde numaraları: 49)». Tamamen kaldırılmış kanunda son bölüm kanunun tam metni. Bazı belgelerde bölüm yok (4077, 2821, 556, 6762 …).
- **Aynı maddenin birden çok eski metni olabiliyor:** 765 m.141 için 8, m.448 için 3, 1475 m.13 için 8, 1479 m.24 için 8 başlık. Başlık metnin hangi kanundan geldiğini söylüyor («29/6/1938 tarih ve 3531 sayılı Kanunun hükmüdür»). İlk metni almak yanlış sonuç verir: 765 m.448'in ilk metni 1926, son hâli 1953 tarihli.
- **Kaynak kusurları:** 1086'nın ağacı boş, tam metni var (582 madde). 818'de 71, 171, 271, 371 ve 471. maddelerin numarası kaynakta bozuk.

Canlıdaki sürüm (`75c26b7c`) bu türe bakmıyor: `mevzuat_getir` 818 için uyarısız «bulunamadı» veriyor.

## Kanun dışı türler

Tüzük, KHK, Cumhurbaşkanlığı kararnamesi ve yönetmeliği, kurum yönetmeliği ve tebliğden 22 belgede ağaç ile tam metinden ayıklanan maddeler karşılaştırıldı:

- Ağaçta olup metinde bulunamayan madde yok.
- 24038 (Kişisel Verilerin Silinmesi, Yok Edilmesi veya Anonim Hale Getirilmesi Hakkında Yönetmelik) için ağaç boş geliyor, metinde 15 madde var. 307 sayılı KHK'de ağaç 6, metin 9 madde veriyor.
- Cumhurbaşkanı kararı ve genelgesinin (4 belge) metni yalnız kapak bilgisi: 131–217 karakter, madde yok. Asıl içerik kaynakta metin olarak sunulmuyor.
