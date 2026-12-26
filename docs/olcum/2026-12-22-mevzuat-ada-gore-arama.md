# Bedesten mevzuat araması: ada ve numaraya göre arama

22 Aralık 2026, 14:13–14:36. Kaynak: `POST /mevzuat/searchDocuments`. İstekler Cloudflare çıkışından, ≥ 5 sn arayla, tek tek gitti: 50'si canlı kapıdan (`mevzuat_ara` 47, `karar_ara` 3), 75'i geçici ölçüm Worker'ından. Belge metni kaydedilmedi; yalnız ad, tür, numara ve toplam okundu.

**Sonuç:** Kapı bugün yalnız `phrase` gönderiyor. O alan belge metnine de baktığı için ajanın en doğal araması («6098 sayılı Türk Borçlar Kanunu», «İş Kanunu») aranan kanunu çoğu kez ilk sayfada getirmiyor, uyarı da düşmüyor. Kaynağın iki ayrı alanı bunu çözüyor: `mevzuatNo` ve `mevzuatAdi`.

## 1. Kanun ilk 10 sonuçta kaçıncı?

| Aranan | `phrase`: numarayla | `phrase`: yalnız ad | `mevzuatAdi`: yalnız ad | `mevzuatNo` |
|---|---|---|---|---|
| 6098 sayılı Türk Borçlar Kanunu | yok (258 sonuç) | 2 (1.340) | **1** (1) | **1** (1) |
| 4857 sayılı İş Kanunu | yok (378) | yok (7.225) | **1** (5) | **1** (1) |
| 6698 sayılı Kişisel Verilerin Korunması Kanunu | yok (255) | 1 (509) | ölçülmedi | **1** (1) |
| 6102 sayılı Türk Ticaret Kanunu | yok (527) | 3 (2.664) | **1** (1) | **1** (1) |
| 6502 sayılı Tüketicinin Korunması Hakkında Kanun | yok (124) | yok (412; 2. sırada mülga 4077) | **1** (14) | **1** (1) |
| 5237 sayılı Türk Ceza Kanunu | yok (546) | 7 (2.053) | **1** (1) | **1** (1) |
| 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun | yok (23) | 1 (861) | ölçülmedi | **1** (1) |
| 2004 sayılı İcra ve İflas Kanunu | yok (404) | 3 (602) | ölçülmedi | **1** (1) |
| 5651 sayılı Kanun | yok (52) | — | — | **1** (1) |
| 375 sayılı Kanun Hükmünde Kararname | yok (316) | — | — | **1** (1) |
| 2 sayılı Cumhurbaşkanlığı Kararnamesi | yok (368) | — | — | **1** (4: CBK, KHK, genelge, …) |
| 6706 sayılı Cezai Konularda … Kanunu | yok (1) | yok | 0 (adı şapkalı kayıtlı) | **1** (1) |

`<numara> sayılı` ile yapılan 12 aramanın 11'inde kanun ilk sayfada yok; tek istisna 5352 (4. sıra). Neden: sözcüklerin hepsi zorunlu ve arama metne de bakıyor; gelenler o kanunu **anan** belgeler.

## 2. `mevzuatAdi` nasıl arıyor?

| Kural | Kanıt |
|---|---|
| Yalnız belgenin adında arar | «İş Kanunu» 5 sonuç; `phrase` 7.225 |
| Sözcükler **yan yana ve sırayla** olmalı | «sicil adli» 0; «Elektronik Ticaretin Düzenlenmesi Kanunu» (arada «Hakkında» yok) 0; «Türkiye Cumhuriyeti Etiyopya» 0 |
| Adın bir parçası yeter | «Borçlar Kanunu» → 6098; «Medeni Kanun» → 4721; «kişisel veri» → 4 belge; «elektronik ticaret» → 7 belge, ilki 6563 |
| Ek duyarsız (kök düzeyi), büyük/küçük harf duyarsız | «kişisel veri» ~ `KİŞİSEL VERİLERİN`; «iş kanunu» = «İş Kanunu» |
| Kök her eki eşitlemiyor | «Türk Borçlar Kanunu» 6101'i (`… KANUNUNUN YÜRÜRLÜĞÜ …`) getirmiyor; «İş Kanunu» `İŞ KANUNUNA İLİŞKİN …` yönetmeliklerini getirmiyor |
| Şapkalı harfi ayrı harf sayar | «Adli Sicil Kanunu» 1, «Adlî Sicil Kanunu» 0; 6706'da tersi |
| Noktalama sorun değil | «… Genel Tebliği (Sıra No: 538)» ile «… Genel Tebliği Sıra No 538» aynı tek belge; «İş Kanunu'nun» = «İş Kanunu» |
| İşleç dili yok | `"İş Kanunu"` 2.253, `Kanun*` 1.860 ilgisiz sonuç; «İş Kanunu -deniz» 0 |
| Numarayı ancak adda yazıyorsa bulur | «6098 sayılı Türk Borçlar Kanunu» 0; «6563 sayılı Elektronik Ticaretin Düzenlenmesi» yalnız o adı taşıyan tebliğleri getiriyor |
| `mevzuatTurList` ve `mevzuatNo` ile birlikte çalışır | «Türk Borçlar Kanunu» + 6098 → 1 |
| `phrase` ile birlikte verilince ikisi de zorunlu görünüyor | «İş Kanunu» + `phrase` «kıdem» → 0 |
| Tanınmayan alan yok sayılır | uydurma alanla ölçütsüz istek 0 sonuç |

Yaygın ama resmî olmayan adlar `mevzuatAdi` ile 0 döner: «Kişisel Verileri Koruma Kanunu», «Tüketiciyi Koruma Kanunu», «Elektronik Ticaret Kanunu», «KVKK». İlk ikisi `phrase` ile de ilk sayfada gelmiyor.

## 3. `mevzuatNo`

- Süzgeçsiz istek o numarayı taşıyan bütün türleri getiriyor; sayı küçük: 1 → 2 belge, 2 → 4, 3 → 2, 818 → 2 (Cumhurbaşkanı kararı ve mülga Borçlar Kanunu), 4077 → 2, 6762 → 1 (mülga).
- İki kodlu tür süzgeci çalışıyor: `["KHK","MULGA"]` 551 → mülga KHK; `["CB_KARARNAME","MULGA"]` 34 → yürürlükteki kararname ve bir mülga kayıt; `["KANUN","MULGA"]` 818 → mülga kanun, 506 → ikisi de.

## 4. `hükûmet`

| Yazım | `mevzuatAdi` | `phrase` («Türkiye Cumhuriyeti …») | Yargıtay ve Danıştay kararları («… konağı») |
|---|---:|---:|---|
| `Hükümeti` | 23 | 445 | 13.126 |
| `Hükûmeti` | 2 | 8 | kaynak reddediyor |
| `Hükumeti` | 0 | 0 | 4.304 |

- **Mevzuatta** `hükumet` yazımı hiçbir şey getirmiyor: şapka kaldırılırken sözcük `hükumet`e değil **`hükümet`e** inmeli.
- **Kararlarda** iki yazım ayrı kümeler getiriyor. Yerelde duran karar metinlerinde `hükümet` 89, `hükûmet` 72, `hükumet` 2 kez geçiyor; kaynağın şapkalı yazımı `hükumet` diye dizinlediği anlaşılıyor (doğrudan ölçülmedi). Tek yazımla arayan, öbür yazımla yazılmış kararları görmez.

## 5. Sayfalama ve sıra

- `mevzuatAdi` ile sayfalama düzgün: «Vergi Usul Kanunu Genel Tebliği» 193 sonuç; 5'lik sayfalarda 1. ve 2. sayfanın ortak belgesi yok, 39. sayfada 3 belge var, 40. sayfa boş ve `total` yine 193.
- Sıralama ölçütü bilinmiyor. Aynı adı taşıyan tebliğler yeniden eskiye geliyor; aranan kanun, adı tam yazıldığında hep başta geldi, tek sözcükte («borçlar», «hukuk», «İş») her zaman değil.
