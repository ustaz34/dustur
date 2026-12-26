# Hangi işaret, gösterilen kararın konuyla ilgisini yeni konularda da ayırıyor?
25 Aralık 2026 · 114 etiketli karar, 39 konu · ürün kodu yazılmadı

## İlk kör sınav: etiket kaldı

> **Güncelleme (26 Aralık 2026):** daraltılmış kural yeni kararlarla yeniden sınandı; Yargıtay hukuk ve ceza dairelerinde geçti, Danıştay'da kaldı. Sonuç: `2026-12-26-konu-yeri-etiketi.md`.

Aşağıdaki karara göre yazılan `konu_yeri` etiketinin ilk sürümü yayına çıkmadı. Sınav: 140 karar, mühürlü yarı, tohum `20261225-B`, etiketi görmeyen üç okuyucu; ölçüt önceden yazılıydı.

| Etiket | Okunan | Yanlış | Sınır | Sonuç |
|---|---|---|---|---|
| `degerlendirme`, hukuk daireleri | 60 | 7 | 6 | **kaldı** |
| `degerlendirme`, ceza daireleri | 20 | 5 | 2 | **kaldı** |
| `degerlendirme`, Danıştay | 20 | 7 | 2 | **kaldı** |
| `degerlendirme_disinda` | 40 | 2 | 6 | geçti |

`belirsiz` dışında kalan pay %88: geçti (sınır en az üçte bir).

- **Neden kaldı.** 100 `degerlendirme` etiketinin 19'u yanlış. 18'inde konunun sözcükleri mahkemenin metninde ayrı yerlerde ya da başka anlamda geçiyor: konu eşlemesinin kusuru. Yalnız 1'inde sözün sahibi yanlış (dava türü cümlesi). «Kimin sözü» ayrımı düzeldi; konu eşlemesi bu iş için gevşek.
- **Örneğin sınırı.** Kararlar yerel arşivden konu sözcükleriyle eşlendi, canlı aramadan gelmedi. Ceza ve Danıştay kararlarının «işe iade», «hizmet tespiti» gibi konularla eşleşmesi canlıdakinden sık olabilir.
- **O günkü karar.** Etiket rafta. Bir kez daha denenirse konunun bütün sözcükleri mahkemenin **aynı cümlesinde** aranacak ve etiket yeni bir mühürlü örnekle, aynı ölçütle sınanacak.

## Karar (ana oturum)

Karar elenmez ve yapay zekâ modeli bağlanmaz. Her kararın yanına **metinden doğrulanabilen** bir bilgi yazılır: sorulan konu mahkemenin kendi değerlendirmesinde mi geçiyor, yoksa yalnız özet, taraf anlatımı ya da aktarımda mı. Birinciler önce gösterilir. Bu bir «ilgili» iddiası değildir; bedeli ve dışarıya giden yeni bir metin yoktur. Neden model değil: clef-flash'ın bu işaretten üstün olduğu gösterilemedi, aylık sınırı gömmeyle paylaşıyor ve kişi adı taşıyabilen metin gönderiyor. Etiketin ne kadar işe yaradığı 40 yeni konuyla ölçülmeden oranı söylenmez.

## Düzeltme: «değerlendirmede geçiyor» işareti kusurlu kalıplarla ölçüldü

Bu belgedeki «öz değerlendirme» işareti (E3, E4, B1–B5, gömmenin «öz» sütunu ve «kısa girdi») bölümleri cümle kalıplarıyla ayırıyordu. Kalıp her noktada («...», tarih, «S.K.», «Ltd. Şti.») ve her satır sonunda cümlenin öznesini unutuyordu: tarafın iddiası ve alt mahkemenin gerekçesi mahkemenin sözü sayılıyordu. İşaretin ürüne alınan ilk sürümü aynı kalıpları taşıyordu; bağımsız okumada 45 «değerlendirmede» etiketinin 10'u yanlış çıktı. **Aşağıdaki tablolarda bunlara dayanan satırlar bu kusurla alınmış sayılardır; değiştirilmedi, yeni karar için kullanılmaz.** Tam metin ve Y5 satırları etkilenmez. Baştaki karar geçerlidir: karar elenmez, konunun yeri yazılır.

Aynı 92 karar (süzgeçten geçen; 56 ilgili, 36 ilgisiz) düzeltilmiş kodla yeniden koşuldu. Sayılar karar sayısıdır, «ilgili / ilgisiz»:

| Konunun yeri | Araştırma (E3) | Ürün, ilk sürüm | Ürün, düzeltilmiş |
|---|---|---|---|
| Değerlendirmede, k4 (28 / 9) | 20 / 6 | 18 / 4 | 16 / 1 |
| Değerlendirmede, yeni konular (28 / 27) | 24 / 9 | 20 / 3 | 13 / 1 |
| Değerlendirmede, ikisi birden (56 / 36) | 44 / 15 | 38 / 7 | 29 / 2 |
| Belirsiz, ikisi birden | ayrılmıyordu | 2 / 2 | 3 / 6 |
| Değerlendirme dışında, ikisi birden | 12 / 21 | 16 / 27 | 24 / 28 |

- İlk sürüm ile araştırma arasındaki fark, ürünün dava türü cümlesini («Dava, … istemine ilişkindir») değerlendirme saymamasından ve okunamayan yeri ayrı yazmasındandır.
- **Dışında olmak ilgisiz olmak değildir:** düzeltilmiş kodda da dışarıda kalan 52 kararın 24'ü ilgilidir. Kısa onama, alt mahkemenin gerekçesini konuyu yinelemeden benimser. İşaret eleme ölçütü yapılmaz.
- Bu 114 karar düzeltme sırasında tanı için kullanıldı: son sütun bağımsız bir sınav değildir, işaretin doğruluğunu göstermez. Doğruluk, ayrılmış ve açılmamış kararlarda bağımsız okuyucuyla ölçülür.

## Sonuç

**Eleme için hiçbir aday beş ölçütü birden tutmuyor.** Ayıran modeller var (en iyisi clef-2), ama bütçeye sığmıyor. Bütçeye sığanlar ya yeterince elemiyor ya da çok konu boşaltıyor.

Yeni 19 konu, bugünkü süzgeçten geçen 55 karar (28 ilgili). Eşik yalnız öbür konulardan seçildi. **Kalın** = ölçüt tutmuyor.

| Aday | İlgisiz ≤ %30 [%95 GA] | Korunan ≥ %85 (asil /20) | Boşalan ≤ 2 (ilgilisi olan) | Ek süre ≤ 4 sn | Ayda ≤ 3 $ |
|---|---|---|---|---|---|
| Bugünkü kural | **27/55 %49** [33–65] | 28/28 (20) | 0 | – | 0 |
| E3: ad maskesi + öz değerlendirme | 9/33 %27 [13–45] | 24/28 %86 (17) | **4** (1) | 0,2 | 0 |
| Y5: nadirlik ağırlıklı geçiş | **17/43 %40** [23–57] | 26/28 %93 (19) | 1 (0) | ≈ 0 | 0 |
| Gömme, en iyi parça | **11/24 %46** [19–68] | **13/28 %46** (10) | **6** (4) | ölçülmedi | 0,33 |
| bge-reranker-base | **24/41 %59** [44–73] | **17/28 %61** (14) | 0 | 1,4 | 0,53 |
| clef-flash, kısa girdi | **18/40 %45** [30–60] | **22/28 %79** (19) | 2 (1) | 0,8 | 2,43 |
| clef-flash, tam metin | **16/40 %40** [23–56] | 24/28 %86 (19) | 2 (0) | 1,3 | **5,63** |
| clef-2, kısa girdi | **15/40 %38** [21–56] | 25/28 %89 (19) | 1 (0) | 0,8 | **15,35** |
| clef-2, tam metin | **13/40 %33** [18–50] | 27/28 %96 (20) | **3** (1) | 1,0 | **35,57** |
| gemma-4-26b, kısa girdi | 10/35 %29 [16–44] | 25/28 %89 (19) | **3** (0) | 2,7 | **5,55** |
| gemma-4-26b, tam metin | **14/42 %33** [18–49] | 28/28 %100 (20) | 2 (0) | 2,7 | **13,58** |
| clef-flash kısa + E3 | **18/46 %39** [24–55] | 28/28 %100 (20) | 1 (0) | 1,0 | 2,43 |
| clef-flash kısa + Y5 | **19/45 %42** [26–59] | 26/28 %93 (20) | 1 (0) | 0,8 | 2,43 |
| clef-flash kısa + E4 (keşif) | **17/44 %39** [22–56] | 27/28 %96 (19) | 1 (0) | 1,0 | 2,43 |

**«Boşalan ≤ 2» bu örnekte ulaşılamaz bir ölçüttü.** 19 konunun 4'ünde örnekte hiç ilgili karar yok; kusursuz süzgeç de 4 konu boşaltır. Ölçütü değiştirmedim. Yalnız ilgilisi olan konular sayılsaydı E3 beşini de nokta tahminiyle tutardı. Onu yine de önermiyorum: k4'te 9 ilgisizin 3'ünü elerken 28 ilgilinin 8'ini de atıyor, aynı konunun içinde ayırmıyor (0,55) ve kuralı yeni konuların etiket nedenleri okunduktan sonra yazıldı.

## Öneri: eleme yok, kararın yanına etiket (clef-flash, kısa girdi)

| Yeni konular | «Konuyu çözüyor» | Öbürleri («belirsiz») |
|---|---|---|
| Karar sayısı | 23 | 32 |
| İlgisiz | 4 → %17 [0–36] | 23 → %72 |
| İlgili (asil) | 19 (16) | 9 (4) |

- **Gerekçe.** Hiçbir karar kaybolmaz, konu boşalmaz. Etiket iki kümede de ayırıyor: k4'te 2/20, hepsinde 6/43 %14 [3–25] ilgisiz (blok permütasyon p 0,0002). Seçilen eşik yok; modelin en olası seçeneği alınır.
- **Neyi çözmez.** Gösterilen listenin bütünü %49 ilgisiz kalır. «Gösterilende ≤ %30» hedefi tutmuş olmaz; yalnız etiketli grup için söylenebilir, o da sınavdan sonra.
- **Bedelsiz seçenek.** E3 aynı etikete kullanılırsa grup 9/33 %27 ilgisiz, 24/28 ilgili. clef-flash'ın farkı −10 puan [−32…10], hepsinde −11 [−25…1]: **üstünlüğü kanıtlanmadı.** Sınavda ikisi yan yana sınanmalı; fark çıkmazsa E3 seçilir. İkinci yol budur.
- **İki etiket, üç değil.** Modelin «anıyor» dediği 14 kararın 12'si, «belirsiz» dediği 18'in 11'i ilgisiz: ayrı göstermek yanıltır. Tek söz: «belirsiz: konuyu yalnız anıyor olabilir». «İlgisiz» denmez; 20 asilin 4'ü bu grupta.
- **Ne zaman yanılır.** İlgisize «çözüyor» dediği 6 kararın 3'ü, davası konuya dayanan ama yalnız usul çözen kararlar; 2'si yakın kavram (geçici uzaklaştırma yerine kesin çıkarma). Kaçırdığı 7 asilin 4'ü onama.

### Üretime bağlanışı
- **Adım:** `yurut.ts`te `grupla`dan sonra, `dayanaklaraBak` ile koşut; yalnız GÖSTERİLEN kararlar. Grup içinde «çözüyor» öne alınır.
- **Çağrı:** karar başına 1. Örnekte konu başına ortalama 10, en çok 19 karar gösterildi. 10 kararda 0,33 sn (p95 0,48) ve ayda 0,81 $; 19'da 0,56 sn ve 1,54 $; 30'da 0,82 sn ve 2,43 $.
- **Girdi:** dava türü cümlesi (≤ 1.000 karakter) + mahkemenin kendi değerlendirmesi (≤ 5.000). Bunun için `isaret.mjs`teki bölümleyici ürüne alınmalı.
- **AI başarısızsa ya da 1,5 sn dolarsa:** karar bugünkü gibi, etiketsiz ve bugünkü sırayla gösterilir; yanıt kaç kararın etiketlenemediğini yazar. Etiketsizlik «ilgisiz» diye okunmaz, karar gizlenmez.
- **Maske:** kapının `maskele`si numaraları (TCKN, IBAN, kart, telefon, e-posta) kapatır, **kişi adlarını kapatmaz**. Kısa girdi taraf bölümlerini dışarıda bırakır ama adsız değildir. `collectLog: false`, `skipCache: true` kalmalı. Cloudflare bu içeriği eğitimde kullanmadığını yazıyor ([belge](https://developers.cloudflare.com/workers-ai/platform/data-usage/)).
- **Geçit sınırı dolarsa:** 429, `AiGatewayError` «2045» ([belge](https://developers.cloudflare.com/ai-gateway/features/spend-limits/)); davranış AI hatasıyla aynıdır. İki tuzak var:
  - Sınır gömmeyle ortak: etiketler 1 $'ı bitirirse gömme de durur. Etikete ayrı geçit ya da kodda ayrı aylık çağrı sayacı gerekir (`gomme_parca_aylik` gibi). Toplam 1 $'ı aşacağından **kullanıcı onayı ister**.
  - `docs/kurulum.md`, sınırın standart faturalı Workers AI çağrılarını saydığını doğrulanmamış sayıyor. Bu koşunun ≈ 0,21 $'ı panelde görünüyor mu, bakılmalı. Harcama sınırları artık «deprecated», yerine Policies geliyor.

## Yeni mühürlü sınav

Sınanan söz: «çözüyor» grubunda ilgisiz < %30 (tek yönlü %95, konu kümeli). Aynı konunun kararları birbirine benziyor (ρ ≈ 0,28), bu yüzden karar değil **konu** sayısı belirler.

| Konu | «Çözüyor» | Gösterilen bütün kararlar | Geçme olasılığı: gerçek oran %10 | %17 | %20 |
|---|---|---|---|---|---|
| 20 | ≈ 71 | ≈ 167 | %88 | **%60** | %44 |
| 30 | ≈ 105 | ≈ 251 | %95 | %71 | %52 |
| **40** | **≈ 141** | ≈ 335 | %98 | **%78** | %59 |
| 60 | ≈ 213 | ≈ 502 | %100 | %89 | %72 |

- **20 konu yetmez.** Gözlenen oran yaklaşık %17'yi aşarsa söz söylenemez; aday iyi olsa bile beşte iki olasılıkla kalır. Önerim 40 konu.
- **Okunacak:** bütün «çözüyor»lar (≈ 141) + konu başına rastgele 2 öbür karar (≈ 80) ≈ 220 karar. 20 konuda ısrar edilirse ≈ 110.
- **Düzen:** konular, soru metni, kısa girdi ve E3 dondurulur; sonra etiketlenir. Okuyucular etiketi görmez; en az 60 karar çift okunur. Metinler kesilmeden okunur.
- **Yazılı ölçütler:** (1) «çözüyor»da ilgisizin üst sınırı < %30; (2) asilin en çok %25'i «belirsiz» (bugün 4/20); (3) clef-flash E3'ten iyi değilse E3. Gerçek oran tam %30 iken bu sınama %7–10 olasılıkla yanlış geçirir; %5 isteniyorsa sınır %97,5'ten alınmalı.

## Ayrıntı

**Ayırma gücü** (AUC; 0,5 = yazı tura). «Konu içi»: aynı konunun ilgili ve ilgisiz kararı doğru sıralanıyor mu, 30 çift. Holm: 33 sınama, konu bloklarını koruyan permütasyon.

| İşaret | Yeni [%95 GA] | Hepsi | Konu içi | Holm p |
|---|---|---|---|---|
| clef-2 tam / kısa | 0,93 [0,87–0,98] / 0,88 | 0,95 / 0,87 | 0,93 / 0,90 | 0,008 / 0,008 |
| gemma tam / kısa | 0,87 [0,78–0,94] / 0,81 | 0,83 / 0,75 | 0,73 / 0,63 | 0,008 / 0,008 |
| clef-flash tam / kısa | 0,82 [0,70–0,92] / 0,73 | 0,87 / 0,75 | 0,87 / 0,77 | 0,008 / 0,011 |
| Y5 | 0,78 [0,65–0,89] | 0,73 | 0,80 | 0,008 |
| E3 / E4 | 0,76 / 0,72 | 0,68 / 0,66 | 0,55 / 0,57 | 0,008 / 0,016 |
| Gömme: öz / en iyi parça / baş | 0,76 / 0,63 / 0,64 | 0,68 / 0,57 / 0,55 | 0,70 / 0,73 / 0,60 | 0,11 / 1 / 1 |
| bge-reranker-base | 0,49 [0,31–0,67] | 0,52 | 0,63 | 1 |

- **Düzeltme:** 1–4 raporunda B4'ün de çoklu sınamadan geçtiğini yazmıştım. O permütasyon konu benzerliğini yok sayıyordu; doğru yolla geçmiyor (0,065). Y5 ve E3 geçiyor.
- **Birleşimler** Holm'dan geçmedi (ham p: + E3 0,023; + E4 0,005; + Y5 0,078).
- **Kısa girdi / tam metin:** tam metin iki Clef'te de daha iyi, bedeli 2,3 katı. clef-2, clef-flash'tan belirgin iyi, bedeli 6,3 katı.
- **clef-2'nin ikinci sorusu** (evet/hayır biçimi, ikincil işaret), tam metin: 10/37 %27, korunan 27/28, boşalan 3, 35,57 $.

**Kümeler arası** (birinde seç, öbüründe ölç; «en az %85 koru» kuralı; asıl kural k4→yeni yönünde çoğu işarette «hepsini tut» diyor):

| İşaret | k4→yeni: ilgisiz, korunan | yeni→k4: ilgisiz (önce %24), korunan |
|---|---|---|
| clef-2 tam | 4/28 %14, 24/28 | 3/30 %10, 27/28 |
| clef-flash tam | 7/27 %26, 20/28 | 5/31 %16, 26/28 |
| clef-flash kısa | 18/44 %41, 26/28 | 5/29 %17, 24/28 |
| gemma tam | 14/42 %33, 28/28 | 4/27 %15, 23/28 |
| Y5 | 17/44 %39, 27/28 | 7/28 %25, 21/28 |

**Karışık çiftler** (başka konunun kararı; model için 228, eşik bütün kümeden): clef-flash kısa 23'ünü, + Y5 2'sini geçiriyor; reranker 39'unu; gömme en iyi parça 4.320'nin 133'ünü.

**Sıralama tek başına yetmiyor.** Konu başına en çok 3 etiketli karar var, ilk 5 **ölçülemez**; aşağıdaki «ilk 5» benzetimdir ve iyimserdir.

| Sıralayan | İlk 1'de ilgisiz (19 konu) | İlk 2 | İlk 5 (benzetim) |
|---|---|---|---|
| Sırasız | %50 | %50 | %49 |
| Y5 | %32 | %45 | %38 |
| clef-flash kısa | %32 | %50 | %41 |
| clef-2 tam | %32 | %39 | %32 |

**Etiket gürültüsü.** Çift okunan 10 kararda okuyucular hiç ayrılmadı (0/10), yani ayrılık üzerinden duyarlılık yapılamıyor; gerçek ayrılık yine de %26'ya kadar olabilir. Onun yerine:
- Usul kararları «ilgili» sayılırsa: E3 %38, clef-2 tam %35, gemma kısa %38; «çözüyor» 2/23.
- Usul kararları «ilgisiz» sayılırsa: E3 %33, clef-2 tam %26, gemma kısa %30; «çözüyor» 4/23.
- yan↔ilgisiz rastgele %10 çevrilirse: E3 %27 [21–33], clef-2 tam %34 [25–39], «çözüyor» %17 [13–22].
- Hiçbir senaryoda beş ölçütü birden tutan aday çıkmadı. **Usul kararının ilgili sayılıp sayılmayacağı, model seçimi kadar etkili:** iki kümede tutarsız etiketlenmiş, sınavdan önce karara bağlanmalı.

**Yöntem.** Konu dışarıda bırakmalı; eşik eğitim konularında «ilgisiz ≤ %30 verenlerden en çok ilgili koruyan». Güven aralıkları konu düzeyinde yeniden örnekleme. Bedel ölçülen token ve ücretsiz pay düşülmeden: günde 50 soru × 30 karar. Süre ölçülen çağrılardan benzetim, 6 eşzamanlı.

**Sınırlar.** 32 karar kesik metinle etiketlendi ve ölçüldü; üretim tam metin görür, uzun kararda davranış ayrı olabilir. 19 konu küçük; aralıklar geniş. Etiketler hukukçu etiketi değil. Yeni konuların etiket nedenleri 1–4 yazılmadan önce okundu; model işaretleri bundan etkilenmedi, E3 ve E4 etkilenmiş olabilir. `bge-reranker-base-v2` katalogda yok (5007), ölçülmedi.

