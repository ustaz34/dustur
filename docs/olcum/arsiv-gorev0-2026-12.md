# Arşiv Görev 0 ölçümü ve kararlar (2026-12-20)

Arşivin tasarımından önce yapılan ölçüm ve maliyet hesabı; metindeki «§» numaraları yayımlanmayan tasarım belgesinindir.
Araçlar: `tools/arsiv-olcum/` (README'de adımlar). Ham sayılar (metinsiz): `docs/olcum/arsiv-gorev0-2026-12-sonuclar.json`.

## 0. Özet ve kapı durumu

**Kapı: durduruldu.** Karar kuralı sağlanmadı, bu yüzden bu belge Vectorize'ı **önermiyor** ve plan, kullanıcı kararı gelene kadar bekliyor (plan Görev 3 Adım 4; spec §5.6). Tasarım belgesinin §5.6 ve §8 bölümleri **güncellenmedi**; önerilen değişiklikler §12'de.

| Başlık | Sonuç |
|---|---|
| Karar kuralı (hibrit − kelime ≥ 5 puan, recall@10) | **Sağlanmadı.** En iyi kelime kolu karşısında en iyi hibrit: toplu **+4,0** (92 → 96 %), yalnız kavram sorularında **+4,2** (91,7 → 95,8 %). Bu 50 soruda sırasıyla 2 ve 1 soruluk farktır; en iyi hibrit, kelime kolunun bulduğu hiçbir soruyu kaybetmedi; eşli sınama anlamlı değil (McNemar p = 0,50). Aynı kökleyici ile eşleştirilen karşılaştırmalar +2 … +6 puan (toplu) arasında dağıldı; eşik ölçüm gürültüsünün içinde. |
| Gömme sıralaması | Hibrit ve vektör kolu **MRR**'yi belirgin artırıyor (en iyi kelime kolu 0,706 → en iyi hibritler 0,74–0,83). Recall@10 farkı küçük. |
| **Asıl bulgu** | Gateway'deki `ftsSorgusu` (Görev 1) bütün terimleri `AND` ile bağlıyor. Doğal dil sorularında (12–16 terim) **50 sorunun 48'inde sıfır sonuç** döner; recall@10 = **% 0**. Aynı terimler `OR` ile bağlanıp BM25 ile sıralanınca % 88–92. Vektör kolu olmadan da Görev 6 bu sorgu kurucuyu değiştirmek zorunda. |
| Reranker | Açılmaz: recall@10 10 yapılandırmanın 9'unda **düşüyor**, 1'inde +1 soru; AYM ve künye sorularında MRR düşüyor. |
| Aylık maliyet (§8 biçimi, ölçülen sayılarla) | **≈ 0,6 – 1,4 $** (256 boyut, hibrit, 30 bin – 300 bin sorgu/ay). Arşiv kalemleri için 5 $ ve toplam için 10 $ eşiğini aşmıyor. Durma nedeni maliyet değil, karar kuralı. |
| Gerçekleşen harcama (tahmini) | **≈ 1,0 $ üst sınır** (dahil kota düşülmezse ≈ 1,5 $; tavan 2 $). Gömme modeli başına gömülen token: gemma 31,92M, bge-m3 ≈ 31,91M (tahmin); tavan 40M. |
| AI Search karşılaştırması | **Ölçülmedi** (§6): 28,5M token'lık ölçüm dizininin alımı ≈ 17,6 $ olurdu (tavan 2 $). Üretim ölçeğinde ≈ 115 $ bir kez + ≈ 22 $/ay. `AI_SEARCH_KARARI = kendi`. |
| Resmî link yoklaması | **Ölçülmedi** (§9): Bedesten'e dürüst `User-Agent` için proje iletişim adresi verilmedi. Her kaynak için `arama_sayfasi`. |
| Geçici kaynaklar | **Hepsi silindi**, `wrangler … list` kanıtı §10'da. |

## 1. Yöntem ve ölçüm dizini

- **Sabit sürümler.** Korpus `mrfg/turkish-court-decisions` commit `e9062174…` (30 Parquet, 11.045.085 satır; `aym_bb` 17.067, `aym_norm` 5.563, `danistay` 386.608, `emsal` 815.702, `yargitay` 9.820.145). Mevzuat tohumu `Deniz1923/turk-hukuku-endeksi` commit `2dc6169a…` (`maddeler.parquet`, 42.458 madde).
- **HF erişimi.** Yalnız HTTP `Range` (altbilgi + gereken sütun/satır grupları); seri, istekler arası ≥ 400 ms, dürüst `User-Agent`. Yerelden ≈ 140 istek (≈ 0,35 GB), Worker'dan 8 `Range` isteği (≈ 94 MB). 5,5 GB'ın tamamı hiç indirilmedi. Canlı Türk devlet sitelerine (mevzuat.gov.tr, resmigazete.gov.tr, Bedesten, AYM) **hiç istek atılmadı**.
- **Değerlendirme seti.** `contract/fixtures/arsiv-degerlendirme.json`, 50 soru (26 mevzuat, 14 AYM, 10 korpus künyesi; 24'ü "yalnız kavram": terimleri madde/karar numarası taşımayan sorular). Set donmuş, ölçümden önce commit'lenmişti; **değiştirilmedi**.
- **Varlık denetimi (karar #2).** 50 altın belgenin 50'si korpus/tohumda var (yalnız varlık; arama sonucuna bakılmadı). Karar belgeleri için `tr-uri` korpus künyesinden aynı üreteçle yeniden üretildi ve `beklenen` ile bire bir eşleşti. **Değiştirme gerekmedi**, `KAYNAK.md` ve sha256 sabitlemesi aynen kaldı.
- **Dizin bileşimi.** 30.552 belge, 48.933 parça, ≈ 28,47M tahmini token (`karakter/3,5`): 50 altın belge (578 parça) + 9.656 mevzuat belgesi (16 altın kanunun tüm 5.656 maddesi + 4.000 rastgele madde) + 887 AYM kararı (14 altın dahil; üretimdeki 22.630 kararın **% 3,9**'u) + 20.009 korpus kararı (Yargıtay 17.809 [10 altın Genel Kurul dahil], Emsal 1.480, Danıştay 720; kaynak payları korpusa orantılı). Parçalama gateway `parcala` ile (`PARCA_HEDEF_TOKEN` 1000).
- **Kollar.** Kelime: D1 FTS5 (içeriksiz, `unicode61 remove_diacritics 0 tokenchars '_'`, kök sütunu), üç kökleyici (`snowball`, `hafif`, `yok`), iki sorgu biçimi (gateway'in `AND`'i ve aynı terimlerin `OR`'u), BM25. Vektör: `embeddinggemma-2` 768 ve 256 boyut (256 = 768'in ilk 256 boyutu, L2 yeniden normalleştirme; API'nin `dimensions: 256` çıktısıyla kosinüs benzerliği ≥ 0,99995 doğrulandı), `bge-m3` 1024. Her kol topK 50. Hibrit: belge düzeyinde RRF (k = 60), parça → belge indirgemesi ilk görülen parçaya göre.
- **Ölçüt.** recall@10 = altın belge ilk 10 belgede mi; MRR = 1/ilk altın belge sırası (50'de bulunmazsa 0). Her sorunun tek altın belgesi vardır.

## 2. Kelime kolu

Gateway'in gerçek `ftsSorgusu`'su (yalnız kök işlevi kola göre değiştirilir) ve aynı terimlerin `OR` ile bağlanmış hâli:

| Yöntem | Toplu (50) | Yalnız kavram (24) | Mevzuat (26) | AYM (14) | Künye (10) |
|---|---|---|---|---|---|
| `kelime:snowball` (`AND`, gateway'in hâli) | 0/50 (0 %) · 0,000 | 0/24 · 0,000 | 0/26 | 0/14 | 0/10 |
| `kelime:hafif` (`AND`) | 2/50 (4 %) · 0,040 | 1/24 · 0,042 | 0/26 | 1/14 | 1/10 |
| `kelime:yok` (`AND`) | 0/50 (0 %) · 0,000 | 0/24 · 0,000 | 0/26 | 0/14 | 0/10 |
| `kelime:snowball_veya` (`OR`) | 45/50 (90 %) · 0,669 | 22/24 (92 %) · 0,684 | 21/26 · 0,570 | 14/14 · 0,701 | 10/10 · 0,883 |
| `kelime:hafif_veya` (`OR`) | 46/50 (92 %) · 0,706 | 22/24 (92 %) · 0,681 | 22/26 · 0,610 | 14/14 · 0,757 | 10/10 · 0,883 |
| `kelime:yok_veya` (`OR`) | 44/50 (88 %) · 0,737 | 20/24 (83 %) · 0,743 | 22/26 · 0,680 | 12/14 · 0,737 | 10/10 · 0,883 |

Hücreler "bulunan/soru (recall@10) · MRR".

- **`AND` bağlama bulgusu.** `snowball` kolunda 50 sorunun 48'i boş sonuç döndü (`hafif` 45, `yok` 50). Sorular 12–16 terimli doğal dil; hepsinin aynı parçada bulunması beklenemez. `ftsSorgusu` kısa anahtar sözcük sorguları için tasarlandı (normal.ts başlık yorumu: "yalnız … terimler `AND` ile bağlanır"). **Görev 6 için sonuç:** doğal dil soruları için `OR` + BM25 (ya da `AND`, boşsa `OR` yedeği) gerekir; bu, vektör kararından bağımsızdır.
- **Kökleyici.** Üç `OR` kolu arasındaki farklar ≤ 2 soru ve hiçbiri anlamlı değil (eşli: `hafif` vs `snowball` 2 – 1; `yok` vs `snowball` 2 – 3; McNemar p = 1,0). recall@10'da `hafif` ≥ `snowball` ≥ `yok`, MRR'de `yok` > `hafif` > `snowball`. Kökleyicisiz kolun MRR'nin yüksek olması, kökleme nedeniyle sahte eşleşmelerin (aynı kök, farklı sözcük) sıralamayı bozduğunu düşündürür; recall'da ise kök, çekim eklerini kapatıyor.
- **Karar:** `KOKLEYICI = snowball`. Gerekçe: fark gürültü düzeyinde; `snowball` bağımsız bir başvuru gerçeklemesiyle 3,5 milyon sözcükte (0 fark) doğrulanmış ve varsayılan; recall'da en yüksek hibritlerden (96 %) biri, `snowball_veya + g256`, bununla çıktı.

## 3. Vektör, hibrit ve reranker

Vektör kolları (tek başına):

| Yöntem | Toplu | Kavram | Mevzuat | AYM | Künye | p50 / p95 gecikme |
|---|---|---|---|---|---|---|
| `vektor:g768` (gemma 768) | 46/50 (92 %) · 0,785 | 21/24 (88 %) · 0,723 | 24/26 · 0,728 | 13/14 · 0,929 | 9/10 · 0,730 | 517 / 1018 ms |
| `vektor:g256` (gemma 256) | 45/50 (90 %) · 0,649 | 22/24 (92 %) · 0,648 | 25/26 · 0,610 | 13/14 · 0,839 | 7/10 · 0,486 | 490 / 919 ms |
| `vektor:b1024` (bge-m3) | 44/50 (88 %) · 0,696 | 23/24 (96 %) · 0,773 | 26/26 · 0,856 | 13/14 · 0,714 | 5/10 · 0,256 | 331 / 738 ms |

Gecikme: sorgu gömme + Vectorize sorgusu, ölçüm Worker'ından, art arda (paralel değil). FTS `OR` kolları p50 ≈ 190 ms, p95 ≈ 280 ms.

- Vektör kolu tek başına en iyi kelime kolu kadar iyi (92 % — 46/50) ve hataları **tamamlayıcı**: g768 yalnız q12, q17, q18'i; `hafif_veya` yalnız q25, q36, q44'ü bulur (3 – 3, p = 1,0).
- Künye soruları (esas/karar numarası) vektör için doğal olarak zayıf (% 50–90); üretimde bunlar D1 `kunye` tablosundan tam eşleşmeyle çözülür, vektöre gitmez.
- **Boyut/model.** g256 ile g768 arasında recall farkı yok (eşli 1 – 2, p = 1,0); bge-m3 kavram sorularında ve mevzuatta en yüksek (96 % / 100 %) ama AYM ve künyede en düşük, 1024 boyut ve token başına 7× pahalı. En ucuz yeterli seçenek **gemma 256**.

Hibrit (belge düzeyinde RRF k = 60). Tam tablo Ek A'da; öne çıkanlar:

| Yöntem | Toplu | Kavram | Mevzuat | AYM | Künye |
|---|---|---|---|---|---|
| `hibrit:snowball_veya+g256` | **48/50 (96 %)** · 0,789 | **23/24 (96 %)** · 0,789 | 24/26 · 0,766 | 14/14 · 0,867 | 10/10 · 0,739 |
| `hibrit:hafif_veya+g768` | 48/50 (96 %) · 0,787 | 23/24 (96 %) · 0,741 | 24/26 · 0,733 | 14/14 · 0,864 | 10/10 · 0,817 |
| `hibrit:yok_veya+g768` | 47/50 (94 %) · **0,834** | 22/24 (92 %) · 0,822 | 24/26 · 0,817 | 13/14 · 0,878 | 10/10 · 0,817 |
| `hibrit:snowball+g768` (gateway'in `AND`'i + g768) | 46/50 (92 %) · 0,760 | 21/24 · 0,702 | 24/26 | 13/14 | 9/10 |

- `AND` kolu boş döndüğü için `hibrit:*(AND)+vektör` fiilen **vektör tek başına** demektir (RRF boş listeyi katmaz).
- En iyi hibritler yalnız **iki soruyu** (q18 sırada 24, q23 hiç) kaçırır. 18 hibrit yapılandırmasından 17'si, aynı kökleyicili kelime kolunun bulduğu hiçbir soruyu kaybetmedi; tek istisna `snowball_veya+g768` (q36'yı kaybetti, 2 soru kazandı).

**Reranker** (`@cf/baai/bge-reranker-base`, hibritin ilk 20 belgesi, belgenin en iyi parçasıyla; 500 istek):

| Yapılandırma | recall@10 reranker kapalı → açık | MRR kapalı → açık |
|---|---|---|
| `snowball_veya+g256` | 96 → 88 % | 0,789 → 0,799 |
| `hafif_veya+g768` | 96 → 88 % | 0,787 → 0,782 |
| `yok_veya+g768` | 94 → 88 % | 0,834 → 0,776 |
| `snowball+g768` (≈ yalnız vektör) | 92 → 94 % | 0,760 → 0,793 |

10 yapılandırmanın 9'unda recall@10 düşüyor (altın belgeyi ilk 10'dan çıkarıyor: q34, q36, q42, q47 …). Mevzuatta MRR artıyor (0,73–0,78 → 0,86–0,89) ama AYM ve künyede düşüyor. Model 512 token'lık pencereli, parçalar ≈ 1000 token; uzun karar parçalarının başı kesiliyor. Sorgu başına ≈ 15,3 bin token (üst sınır, kesme öncesi), ≈ 260 ms. **`RERANKER_ACIK = false`.**

## 4. Karar kuralı

"Hibrit, yalnız kelime aramasından recall@10'da en az 5 puan yüksek değilse Vectorize'ı açmanın maliyeti kullanıcıya gerekçesiyle sorulur." Toplu ve yalnız kavram kümesinde, ikisi de gösteriliyor.

**En iyi ↔ en iyi** (kelime tarafına en elverişli okuma):

| Küme | En iyi kelime kolu | En iyi hibrit | Fark |
|---|---|---|---|
| Toplu (50) | `hafif_veya` 92 % | `snowball_veya+g256` 96 % | **+4,0 puan** (2 soru) → eşik **yok** |
| Yalnız kavram (24) | `snowball_veya` 91,7 % | `snowball_veya+g256` 95,8 % | **+4,2 puan** (1 soru) → eşik **yok** |

**Aynı kökleyici ile eşleştirilmiş** (hibrit − aynı kökleyicili `OR` kelime kolu; her kökleyicinin en iyi hibriti):

| Kökleyici | Toplu | Kavram |
|---|---|---|
| `snowball_veya` | 90 → 96 % (**+6**, g256/b1024); +2 (g768) | 91,7 → 95,8 % (+4,2); g768'de −4,2 |
| `hafif_veya` | 92 → 96 % (**+4**) | 91,7 → 95,8 % (+4,2) |
| `yok_veya` | 88 → 94 % (**+6**) | 83,3 → 91,7 % (**+8,3**) |

**Gömülü (`AND`) kelime kolu karşısında** hibrit +96 puan, ama bu karşılaştırma haksızdır (taban zaten çalışmıyor).

Yorum: Eşik 50 soruda **iki sorunun** tarafına düşüyor; sonuç, hangi kelime tabanının seçildiğine ve hangi hibritin "en iyi" sayıldığına göre +2 ile +8 arasında oynuyor, ayrıca her iki tarafta "18 yapılandırmadan en iyisi" seçildiği için seçim yanlılığı var. Kuralın harfi (en iyi kelime kolu karşısında) sağlanmıyor ⇒ **Vectorize önerilmez (kural gereği)**. Kullanıcıya, kuralın istediği gerekçeyle, şu sorulmalı: *aylık ≈ 0,15–0,84 $ (+ bir kez ≈ 0,30 $) karşılığında MRR'de ≈ +0,08 (0,706 → 0,789) ve recall@10'da 2 soru; en iyi hibrit kelime kolunun bulduğu hiçbir soruyu kaybettirmiyor; ama istatistiksel olarak ayırt edilemiyor, bir kanal (Kuyruk → gömme → Vectorize, atomiklik durumları) ve ≈ 0,5–1 sn ek sorgu gecikmesi getiriyor.*

Eşli kazanç/kayıp (soru kimlikleri; "yalnız A" = A ilk 10'da buldu, B bulamadı; McNemar tam sınama, iki yönlü; son sütun kavram soruları A/B):

| A vs B | yalnız A | yalnız B | ikisi | hiçbiri | p | kavram |
|---|---|---|---|---|---|---|
| `hibrit:snowball_veya+g256` vs `kelime:hafif_veya` | 2 [q12,q17] | 0 | 46 | 2 | 0,500 | 1/0 |
| `hibrit:snowball_veya+g256` vs `kelime:snowball_veya` | 3 [q12,q20,q25] | 0 | 45 | 2 | 0,250 | 1/0 |
| `hibrit:hafif_veya+g768` vs `kelime:hafif_veya` | 2 [q12,q17] | 0 | 46 | 2 | 0,500 | 1/0 |
| `hibrit:yok_veya+g768` vs `kelime:yok_veya` | 3 [q24,q25,q29] | 0 | 44 | 3 | 0,250 | 2/0 |
| `vektor:g768` vs `kelime:hafif_veya` | 3 [q12,q17,q18] | 3 [q25,q36,q44] | 43 | 1 | 1,000 | 1/2 |
| `vektor:g256` vs `kelime:snowball_veya` | 4 [q12,q18,q20,q25] | 4 [q36,q44,q47,q48] | 41 | 1 | 1,000 | 1/1 |
| `vektor:b1024` vs `kelime:snowball_veya` | 5 [q12,q18,q20,q23,q25] | 6 [q36,q43,q44,q46,q47,q48] | 39 | 0 | 1,000 | 2/1 |
| `hibrit:snowball_veya+g256` vs `vektor:g256` | 4 [q36,q44,q47,q48] | 1 [q18] | 44 | 1 | 0,375 | 1/0 |
| `vektor:g256` vs `vektor:g768` | 1 [q25] | 2 [q47,q48] | 44 | 3 | 1,000 | 1/0 |
| `vektor:b1024` vs `vektor:g768` | 2 [q23,q25] | 4 [q43,q46,q47,q48] | 42 | 2 | 0,688 | 2/0 |
| `kelime:hafif_veya` vs `kelime:snowball_veya` | 2 [q20,q25] | 1 [q17] | 44 | 3 | 1,000 | 1/1 |
| `kelime:yok_veya` vs `kelime:snowball_veya` | 2 [q12,q20] | 3 [q24,q29,q36] | 42 | 3 | 1,000 | 0/2 |
| `hibrit+rerank:snowball_veya+g256` vs `hibrit:snowball_veya+g256` | 0 | 4 [q34,q36,q42,q47] | 44 | 2 | 0,125 | 0/2 |

Bütün 666 yöntem çifti `…-sonuclar.json` içinde (`degerlendirme.eslilik`).

## 5. Geçerlilik tehditleri (karar verirken)

1. **Küçük örnek.** n = 50 (kavram n = 24): 1 soru = 2 puan (toplu) / 4,2 puan (kavram). Hiçbir karşılaştırma anlamlı değil.
2. **Dizin üretimden küçük ve farklı.** AYM'de ölçümde 887 karar, üretimde 22.630; 14 AYM sorusu 25× daha az rakiple yarıştı, yani AYM sonuçları büyük olasılıkla iyimser. Öte yandan ölçüm dizini 20 bin Yargıtay/Emsal/Danıştay çeldiricisi içeriyor; üretimdeki **sıcak** dizin yalnız AYM + mevzuat (+ açılanlar). Mevzuat'ta çeldirici 9.656 / üretimde 42.458.
3. **Yapılandırma seçimi yanlılığı.** "En iyi" her iki tarafta da aynı 50 sorudan seçildi.
4. **bge-m3 token sayısı tahmin.** API `usage` döndürmüyor; gemma'nın gerçek/tahmin oranı (1,121) varsayıldı.
5. **Kök sütunu** ayrı bir yapı olarak ölçüldü; BM25 sütun ağırlığı (`normal` / `kok`) ayarlanmadı (varsayılan eşit).
6. Sorular ölçümden önce yazılmıştı ve değişmedi; yine de kavram alt kümesi yazarın elle belirlediği listedir (`adim-degerlendir.mjs` içinde sabit).

## 6. AI Search karşılaştırması: ölçülmedi

Plan Adım 3 "AI Search: `trigram` ve `porter`" ister; karar #7 yalnız harcama tavanı içinde ve **yeni ücretli taahhüt olmadan** izin verir.

- Fiyat (docs, 2026-12-20): ücretsiz kota ayda 5M alım token'ı, 10 GB-ay depolama, 1.000 semantik + 1.000 tam metin sorgusu; aşım: alım **0,75 $/M token**, depolama 2 $/GB-ay, semantik/hibrit sorgu **0,75 $/1.000**, tam metin 0,10 $/1.000. Gömme ve reranker dahil.
- Ölçüm dizinini (28,47M token) alımı ≈ (28,47 − 5) × 0,75 ≈ **17,6 $** (tavan 2 $). Yalnız altın + aday havuzundan "mini dizin" (≤ 5M token, dahil kota içinde) kurulabilirdi, ama ayıklanmış bir havuz, çeldiricisiz olduğu için AI Search'ü haksız öne çıkarır ve karşılaştırma geçerli olmaz.
- Üretim ölçeği tahmini (hesaplı, ölçülmedi): sıcak katman ≈ 158,6M token (`karakter/3,5`; `cl100k` daha yüksek çıkabilir) ⇒ ≈ (158,6 − 5) × 0,75 ≈ **115 $ bir kez**; 30.000 hibrit sorgu/ay ⇒ ≈ **21,8 $/ay** (§8.1 tavanı 10 $/ay). Tek başına maliyet gerekçesiyle sığmıyor.
- **`AI_SEARCH_KARARI = kendi`** (maliyet gerekçesiyle; isabet karşılaştırması yapılmadı). Denetleyici kullanıcıya sorarsa bu belge, ölçümün yapılmadığını ve nedenini açıkça belirtir.
- Hesaba otomatik açılan boş `default` ad alanı dışında AI Search kaynağı oluşturulmadı (`wrangler ai-search list --json` → `[]`; ad alanı ücretsiz, 14:30Z'de `wrangler ai-search list` çağrısıyla otomatik oluşmuş).

## 7. Parquet satır grubu ve içe aktarma yolu

30 dosyanın altbilgisi `Range` ile okundu (30 istek, 15,7 MB): 280 satır grubu, 11.045.085 satır; sayfa/offset dizini **yok**; sıkıştırma ZSTD; dosyalar `karar_tarihi` sıralı.

| Büyüklük | Değer |
|---|---|
| Metin sütunu toplam, açılmış / ZSTD | 34,30 GB / 4,88 GB |
| En büyük açılmış satır grubu (metin) | 167,25 MB (`danistay` dosya 0, grup 4; 13.739 satır) |
| En büyük sıkıştırılmış metin yığını | 31,56 MB (`emsal` dosya 6, grup 3; 10.828 satır; 158,4 MB açılmış) |
| En çok satırlı grup | 111.016 satır |

**Bellek/CPU denemesi** (ölçüm Worker'ında, 128 MB isolate sınırı altında, `hyparquet` `rowStart/rowEnd` pencereleriyle, 2.000 satırlık pencere; yalnız `text` sütunu; her 25. satır gzip'lenir). En büyük **iki** grup da hatasız okundu (2 `Range` isteği; 14,8 MB ve 32,1 MB indirildi). İstemci duvar saati **≈ 5,0 sn** / grup (soğuk başlatma + ağ dahil). Workers'ta `Date.now()` CPU bekleyişinde ilerlemediği için Worker içi CPU ms ölçülemedi; bu yüzden CPU değeri **ölçülmedi**, duvar saati üst sınırdır. Gzip örneklemesi: karakter başına ≈ 0,36–0,37 bayt (≈ 0,34 bayt/bayt) ⇒ tüm metin için gzip paketleri **≈ 11,5 GB** (spec varsayımı 8–10 GB; R2 sınırı 12 GiB'a yakın).

**Karar: `ICE_AKTARMA_YOLU = workflow`.** Gerekçe: en kötü grup bile Worker belleğine pencereli okumayla sığıyor, Containers gerekmiyor. Tasarım kısıtları (Görev 8'e): (a) sayfa dizini olmadığı için bir grup her pencerede yeniden indirilemez; **adım = bir satır grubu** (280 adım; Workflow adım sınırı 10.000), grup içi pencerelerle akıtılır; (b) `limits.cpu_ms` yükseltilmeli (varsayılan 30 sn; en çok 5 dk) ve gerçek CPU süresi Görev 8'de Workers metriklerinden ölçülmeli; (c) adım içi yazma `INSERT OR IGNORE` ile tekrar çalıştırılabilir olmalı; (d) D1 yazma hızı ölçüldü: 100.000 künye 28,8 sn (≈ 3,5 bin satır/sn), yani 11,05M künye ≈ 53 dk yazma süresi, CPU değil G/Ç.

## 8. D1 yazma ve depolama (planlanan şema, plan Görev 4)

10.000 FTS parçası (8.277 belge) ve 100.000 sentetik künye (13 sütun, 3 ikincil dizin; Yargıtay biçiminde gerçekçi uzunluklar). İki sayaç **birebir** örtüştü: Worker'ın `meta.rows_written` toplamı (546.554) + şema (21) = `wrangler d1 info` `rows_written_24h` (546.575). FTS gölge tablo yazımları sayılmıyor; FTS `INSERT`'i 1 satır.

| Ölçü | Değer |
|---|---|
| Parça (`parca` + `UNIQUE(belge_kimlik,sira)` dizini + `parca_fts`) | **3 satır / parça** |
| Belge (`belge` + birincil anahtar dizini) | **2 satır / belge** |
| Künye (satır + birincil anahtar + 3 dizin) | **5 satır / künye** (500.000 / 100.000) |
| D1 boyutu, parçalar (ham + normal + kök + FTS) | **8,68 KB / parça** (10.000 parça + 8.277 belge → 86,8 MB) |
| D1 boyutu, künye | **349 bayt / künye** (100.000 → 34,9 MB) |
| Önceki ana şema (3 içeriksiz FTS + `ham`), karşılaştırma | 4 satır / parça, 370 MB / 48.933 parça (7,6 KB / parça) |

Üretim ölçeğine çarpım: sıcak katman 215.491 parça (bütün AYM 172.413 parça + 42.458 madde 43.078 parça; parça/belge ve karakter/parça oranları ölçüm örnekleminden, spec'in varsayımı 600 bin parça) ⇒ D1 **1,87 GB**; soğuk künye 11,05M ⇒ **3,85 GB**; toplam **5,72 GB** (spec 6 GB varsayımıyla uyumlu; 5 GB dahil). İlk yükleme yazması: künye 55,2M + sıcak 0,78M = **56,0M satır** (ayda 50M dahil ⇒ iki aya bölünürse 0 $, bölünmezse bir kez 6,0 $; spec'in "iki aya böl" kararı geçerli). Tek D1 veritabanı sınırı 10 GB; birleşik ≈ 5,7 GB.

## 9. Korpus `document_id` → resmî link: ölçülmedi

Bedesten/AYM yoklaması (kaynak başına ≤ 5 istek, ≥ 3,5 sn aralıkla, yalnız ölçüm Worker'ından) için araç hazır (`/link` ucu; `OLCUM_UA_ILETISIM` ve `OLCUM_LINK_ACIK=1` olmadan **hiçbir istek atmaz**, kapalı başarısız). Projeye ait, kamuya açık bir iletişim adresi sağlanmadı; kullanıcının kişisel e-postası `User-Agent`'a konmadı. Bu yüzden istek **atılmadı** ve ölçüm yok.

- `KORPUS_LINK_KURALI = arama_sayfasi` her kaynak için (`yargitay`, `danistay`, `emsal`, `aym_norm`, `aym_bb`): doğrulanmamış bir `document_id → Bedesten` eşlemesine güvenilmez.
- Açık nokta: Yargıtay/Emsal/Danıştay `document_id`'leri Deniz1923'teki `karar_id` ile aynı sayısal biçimde (ör. 1038874300); AYM `document_id`'leri UUID ve Bedesten'e değil AYM'nin kendi sistemine ait görünüyor. Tek komutla yeniden koşulur: `OLCUM_UA_ILETISIM=<url> node kosu.mjs dagit --link` ardından yoklama (Worker yeniden kurulumu gerekir).

## 10. Maliyet tablosu (§8 biçimi, ölçülen sayılarla)

Aylık, dahil kotanın üstü. Vectorize hesabı belge formülüyle: `((sorgu + saklanan vektör) × boyut × 0,01/1M) + (saklanan × boyut × 0,05/100M)`; dahil 50M sorgulanan + 10M saklanan boyut, hesaptaki başka bir projenin Vectorize endeksinin (1024 boyut) kullanımı bilinmediği için iki sütun: dahil kota **düşülmüş** / **düşülmemiş**.

| Kalem | Ölçülen / varsayım | Aylık ek |
|---|---|---|
| D1 depolama | Sıcak 1,87 GB + soğuk künye 3,85 GB = 5,72 GB (5 GB dahil) | **≈ 0,54 $** |
| D1 yazma | İlk yükleme 56,0M satır (50M dahil) | iki aya bölünürse **0 $**; bölünmezse bir kez 6,0 $ |
| R2 | gzip paketler ≈ 11,5 GB + ham (10 GB dahil) | **≈ 0,02–0,1 $** |
| Vectorize **256** boyut, 215.491 vektör | saklanan 55M; sorgulanan 63M (30 bin sorgu/ay) – 132M (300 bin) | **0,15 – 0,84 $** (kota düşülmemiş: 0,66 – 1,35) |
| Vectorize **768** boyut | saklanan 165M; sorgulanan 189M – 396M | 1,46 – 3,54 $ (1,97 – 4,04) |
| Vectorize **1024** boyut | saklanan 221M; sorgulanan 251M – 528M | 2,12 – 4,88 $ (2,62 – 5,39) |
| Vectorize 256, tavan 450 bin / 1M vektör (300 bin sorgu) | | 1,47 $ / 2,95 $ |
| Workers AI gömme (bir kez, ≈ 177,8M token) | gemma 0,0017 $/M | **≈ 0,30 $** (bge-m3 0,0118 $/M: ≈ 2,10 $) |
| Reranker (önerilmiyor) | ≈ 15,3 bin token/sorgu (üst sınır) | 1,43 $ (30 bin sorgu) – 14,3 $ (300 bin) |
| Kuyruk, Workflows | dahil | 0 $ |
| AI Search (alternatif, ölçülmedi) | §6 | ≈ 115 $ bir kez + ≈ 22 $/ay |

- **Beklenen aralık (hibrit, gemma 256, sıcak 215 bin vektör):** D1 0,54 + R2 ≈ 0,03 + Vectorize 0,15–0,84 ⇒ **≈ 0,7 – 1,4 $/ay**; yalnız kelime (Vectorize yok): **≈ 0,6 $/ay**. 768 boyutla ≈ 2,0–4,1 $. Hiçbiri 5 $ (arşiv) ya da 10 $ (toplam) eşiğini aşmıyor.
- **Tavan hesabı (§8.1).** D1 depolama, Vectorize'dan önce bağlayıcı sınırdır: parça başına 8,68 KB ile spec'in 6 GiB D1 tavanı (6.442.450.944 B) soğuk künyeden (3,85 GB) sonra ≈ **298 bin parçaya** izin verir (planlanan 215 bin; boşluk ≈ 83 bin). D1 tavanı 10 GB'a çıkarılsa, 256 boyutta Vectorize + D1 + R2 toplamı 5 $'a ≈ **600 bin** vektörde (300 bin sorgu/ay) değer; 768 boyutta ≈ 275 bin.
- **Gerçekleşen harcama (bu görev, tahmini; Workers AI/Vectorize panosundan çapraz kontrol önerilir):** gemma 31.921.084 token (API `usage`) ≈ 0,054 $; bge-m3 ≈ 31,91M token (tahmin) ≈ 0,38 $; reranker 7,66M token (tahmin) ≈ 0,024 $; Vectorize 3 endeks × 48.933 vektör (saklanan 100,2M boyut; sorgulanan ≈ 100M; endeksler birkaç saat yaşadı) ≤ 0,55 $ (dahil kota düşülerek; kota hiç düşülmezse ≤ 1,05 $); D1 yazma toplam 742 bin satır ve ≈ 0,49 GB (dahil kota içinde, 0 $). **Toplam ≲ 1,0 $** (dahil kota düşülerek; düşülmezse ≲ 1,5 $; tavan 2 $). Gömme tavanı (≤ 40M token / model): gemma 31,92M, bge ≈ 31,91M (tahmin).

## 11. Görev 4 sabitleri

Vectorize açılmazsa ve açılırsa iki dal; kullanıcı kararı gelene kadar plan bekler.

| Sabit | Değer | Not |
|---|---|---|
| `KOKLEYICI` | `snowball` | §2; fark gürültü düzeyinde |
| Sorgu biçimi (Görev 6'ya) | doğal dil için `OR` + BM25 (`AND` boşsa `OR` yedeği) | `ftsSorgusu` değişmeli; vektörden bağımsız |
| `EMBED_MODELI` | `@cf/google/embeddinggemma-2` | **yalnız Vectorize açılırsa** |
| `VEKTOR_BOYUTU` | `256` | **yalnız Vectorize açılırsa**; 768 ile recall farkı yok, maliyet 3× |
| `RERANKER_ACIK` | `false` | §3 |
| `VEKTOR_TAVANI` | `290000` (256 boyut) | 6 GiB D1 tavanı bağlayıcı (§10); D1 tavanı 10 GB olursa ≈ 600 bin |
| `D1_YAZMA_TAVANI_AYLIK` | `45000000` | spec §8.1; ilk yükleme 56,0M ⇒ 2 ay |
| `VEKTOR_SORGU_TAVANI_GUNLUK` | `10000` | ≈ 300 bin/ay; 256 boyut + 215 bin vektörde 0,84 $/ay |
| `ICE_AKTARMA_YOLU` | `workflow` | §7 |
| `KORPUS_LINK_KURALI` | `arama_sayfasi` (`yargitay`, `danistay`, `emsal`, `aym_norm`, `aym_bb`) | §9; ölçülmedi, kapalı başarısız |
| `AI_SEARCH_KARARI` | `kendi` | §6; ölçülmedi, maliyet gerekçesi |
| D1 yazma katsayıları | parça 3, belge 2, künye 5 satır; 8,68 KB/parça, 349 B/künye | `kota` sayaçları için |
| R2 gzip paket tahmini | ≈ 11,5 GB (12 GiB tavanın % 89'u) | tavana yakın |

## 12. Tasarım belgesine işlenecek değişiklikler (YAPILMADI: kapı durdu)

- §5.6 Sonuçlar: bu belgenin §0–§9'u; 5. madde (Parquet) ve 6. madde (D1 yazma) kesinleşti; 4. madde (AI Search) ve 7. madde (link) **ölçülemedi**, nedenleriyle.
- §5.3: sorgu kurucunun doğal dil için `OR`/BM25 olması; `ftsSorgusu`'nun `AND` hâli yalnız kısa anahtar sözcük sorguları için.
- §8: tablo yukarıdaki §10 ile değişir: D1 sıcak 1,87 GB (spec 3 GB), soğuk künye 3,85 GB (spec 2,5–3), R2 paketleri ≈ 11,5 GB (spec 8–10), sıcak vektör sayısı 215 bin (spec 600 bin), Vectorize 256 boyutta 0,15–0,84 $ (spec 1,2 $). "Beklenen aralık" ≈ 0,6–1,4 $/ay.
- §8.1: D1 tavanı bağlayıcı kalem; `R2_BAYT_TAVANI` 12 GiB paket tahmininin (≈ 11,5 GB) hemen üstünde, gerekirse yükseltilmeli ya da paket sıkıştırma (blok düzeyi) değerlendirilmeli.

## 13. Geçici kaynakların silinmesi (kanıt)

Hiçbiri `arsiv-olcum*` dışındaki kaynağa dokunmadı. İlk `temizle` çalışması Worker'ı ve üç Vectorize endeksini sildi; D1 silmeleri yer tutuculu depo yapılandırması nedeniyle başarısız oldu (hata düzeltildi: `-c wrangler.yerel.jsonc`); ikinci çalışma iki D1 veritabanını sildi. Son durum (kimlikler ve e-posta maskeli):

```
wrangler d1 list --json                  → []                                  (arsiv-olcum, arsiv-olcum-yazma yok)
wrangler vectorize list                  → yalnız başka bir projenin endeksi (1024, cosine)   (arsiv-olcum-256/-768/-1024 yok)
wrangler r2 bucket list                  → başka bir projenin kovası, loop-hukuk-ham   (arsiv-olcum* hiç oluşturulmadı)
wrangler deployments list --name arsiv-olcum → "This Worker does not exist on your account. [code: 10007]"
wrangler ai-search list --json           → []                                  (yalnız otomatik `default` ad alanı var)
```

Hesaptaki başka hiçbir Worker/D1/KV/R2/Vectorize kaynağına (`ustaz-hukuk`, `loop-hukuk-ham`, başka proje kaynakları) dokunulmadı; faturalama ve harcama ayarlarına dokunulmadı. Yerel `.durum/` dizini (git dışı) yalnız silinmiş kaynakların adresini ve anahtarını tutar; kullanım dışı.

## Ek A. Bütün hibrit yapılandırmaları

(Hücre: bulunan/soru (recall@10) · MRR.)

| Yöntem | Toplu (50) | Kavram (24) | Mevzuat (26) | AYM (14) | Künye (10) |
|---|---|---|---|---|---|
| `hibrit:snowball+g768` | 46/50 (92%) · 0.760 | 21/24 (88%) · 0.702 | 24/26 (92%) · 0.700 | 13/14 (93%) · 0.893 | 9/10 (90%) · 0.730 |
| `hibrit:snowball+g256` | 45/50 (90%) · 0.626 | 22/24 (92%) · 0.627 | 25/26 (96%) · 0.584 | 13/14 (93%) · 0.804 | 7/10 (70%) · 0.486 |
| `hibrit:snowball+b1024` | 44/50 (88%) · 0.670 | 23/24 (96%) · 0.752 | 26/26 (100%) · 0.825 | 13/14 (93%) · 0.679 | 5/10 (50%) · 0.256 |
| `hibrit:hafif+g768` | 46/50 (92%) · 0.788 | 21/24 (88%) · 0.723 | 24/26 (92%) · 0.700 | 13/14 (93%) · 0.929 | 9/10 (90%) · 0.820 |
| `hibrit:hafif+g256` | 45/50 (90%) · 0.640 | 22/24 (92%) · 0.648 | 25/26 (96%) · 0.584 | 13/14 (93%) · 0.792 | 7/10 (70%) · 0.574 |
| `hibrit:hafif+b1024` | 44/50 (88%) · 0.677 | 23/24 (96%) · 0.773 | 26/26 (100%) · 0.825 | 13/14 (93%) · 0.643 | 5/10 (50%) · 0.339 |
| `hibrit:yok+g768` | 46/50 (92%) · 0.785 | 21/24 (88%) · 0.723 | 24/26 (92%) · 0.728 | 13/14 (93%) · 0.929 | 9/10 (90%) · 0.730 |
| `hibrit:yok+g256` | 45/50 (90%) · 0.649 | 22/24 (92%) · 0.648 | 25/26 (96%) · 0.610 | 13/14 (93%) · 0.839 | 7/10 (70%) · 0.486 |
| `hibrit:yok+b1024` | 44/50 (88%) · 0.696 | 23/24 (96%) · 0.773 | 26/26 (100%) · 0.856 | 13/14 (93%) · 0.714 | 5/10 (50%) · 0.256 |
| `hibrit:snowball_veya+g768` | 46/50 (92%) · 0.789 | 21/24 (88%) · 0.791 | 23/26 (88%) · 0.778 | 13/14 (93%) · 0.790 | 10/10 (100%) · 0.817 |
| `hibrit:snowball_veya+g256` | 48/50 (96%) · 0.789 | 23/24 (96%) · 0.789 | 24/26 (92%) · 0.766 | 14/14 (100%) · 0.867 | 10/10 (100%) · 0.739 |
| `hibrit:snowball_veya+b1024` | 48/50 (96%) · 0.739 | 23/24 (96%) · 0.784 | 24/26 (92%) · 0.783 | 14/14 (100%) · 0.752 | 10/10 (100%) · 0.608 |
| `hibrit:hafif_veya+g768` | 48/50 (96%) · 0.787 | 23/24 (96%) · 0.741 | 24/26 (92%) · 0.733 | 14/14 (100%) · 0.864 | 10/10 (100%) · 0.817 |
| `hibrit:hafif_veya+g256` | 48/50 (96%) · 0.773 | 23/24 (96%) · 0.746 | 24/26 (92%) · 0.736 | 14/14 (100%) · 0.867 | 10/10 (100%) · 0.739 |
| `hibrit:hafif_veya+b1024` | 48/50 (96%) · 0.743 | 23/24 (96%) · 0.733 | 24/26 (92%) · 0.763 | 14/14 (100%) · 0.796 | 10/10 (100%) · 0.619 |
| `hibrit:yok_veya+g768` | 47/50 (94%) · 0.834 | 22/24 (92%) · 0.822 | 24/26 (92%) · 0.817 | 13/14 (93%) · 0.878 | 10/10 (100%) · 0.817 |
| `hibrit:yok_veya+g256` | 47/50 (94%) · 0.796 | 22/24 (92%) · 0.783 | 24/26 (92%) · 0.793 | 13/14 (93%) · 0.842 | 10/10 (100%) · 0.739 |
| `hibrit:yok_veya+b1024` | 47/50 (94%) · 0.771 | 22/24 (92%) · 0.771 | 24/26 (92%) · 0.827 | 13/14 (93%) · 0.764 | 10/10 (100%) · 0.636 |

## Ek B. Reranker'lı hibritler (ilk 20 belge yeniden sıralanır, kalanlar özgün sırada arkada)

| Yöntem | Toplu (50) | Kavram (24) | Mevzuat (26) | AYM (14) | Künye (10) |
|---|---|---|---|---|---|
| `hibrit+rerank:snowball_veya+g768` | 45/50 (90%) · 0.800 | 22/24 (92%) · 0.770 | 24/26 (92%) · 0.880 | 13/14 (93%) · 0.761 | 8/10 (80%) · 0.646 |
| `hibrit+rerank:snowball_veya+g256` | 44/50 (88%) · 0.799 | 21/24 (88%) · 0.790 | 24/26 (92%) · 0.880 | 12/14 (86%) · 0.795 | 8/10 (80%) · 0.595 |
| `hibrit+rerank:snowball_veya+b1024` | 44/50 (88%) · 0.805 | 21/24 (88%) · 0.808 | 24/26 (92%) · 0.859 | 12/14 (86%) · 0.793 | 8/10 (80%) · 0.679 |
| `hibrit+rerank:hafif_veya+g768` | 44/50 (88%) · 0.782 | 21/24 (88%) · 0.777 | 24/26 (92%) · 0.886 | 12/14 (86%) · 0.725 | 8/10 (80%) · 0.589 |
| `hibrit+rerank:hafif_veya+g256` | 44/50 (88%) · 0.789 | 21/24 (88%) · 0.798 | 24/26 (92%) · 0.886 | 12/14 (86%) · 0.748 | 8/10 (80%) · 0.592 |
| `hibrit+rerank:hafif_veya+b1024` | 44/50 (88%) · 0.796 | 21/24 (88%) · 0.791 | 24/26 (92%) · 0.843 | 12/14 (86%) · 0.794 | 8/10 (80%) · 0.678 |
| `hibrit+rerank:yok_veya+g768` | 44/50 (88%) · 0.776 | 21/24 (88%) · 0.765 | 24/26 (92%) · 0.886 | 12/14 (86%) · 0.669 | 8/10 (80%) · 0.641 |
| `hibrit+rerank:yok_veya+g256` | 45/50 (90%) · 0.785 | 21/24 (88%) · 0.783 | 24/26 (92%) · 0.886 | 12/14 (86%) · 0.700 | 9/10 (90%) · 0.642 |
| `hibrit+rerank:yok_veya+b1024` | 43/50 (86%) · 0.762 | 21/24 (88%) · 0.763 | 24/26 (92%) · 0.843 | 12/14 (86%) · 0.673 | 7/10 (70%) · 0.674 |
| `hibrit+rerank:snowball+g768` | 47/50 (94%) · 0.793 | 22/24 (92%) · 0.777 | 25/26 (96%) · 0.863 | 13/14 (93%) · 0.760 | 9/10 (90%) · 0.656 |
