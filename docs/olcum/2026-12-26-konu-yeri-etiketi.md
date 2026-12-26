# Konu yeri etiketi: iki kör sınav

26 Aralık 2026 · `karsi_tez_tara`, `konu_yeri` alanı

**Kısa sonuç:** ilk sınavda etiket kaldı. Eşleme kuralı daraltıldıktan sonra yeni kararlarla yapılan ikinci sınavda Yargıtay hukuk ve ceza dairelerinde ölçütü tuttu, Danıştay'da tutmadı. Etiket yalnız Yargıtay hukuk ve ceza dairelerinde yazılır.

## Etiket ne söyler

Sorulan konunun sözleri kararın neresinde geçiyor:

- `degerlendirme`: mahkemenin kendi gerekçesinin ya da hükmünün bir cümlesinde, yan yana.
- `degerlendirme_disinda`: orada değil; davanın konusunda, taraf sözünde, önceki kararda, aktarılan metinde ya da karşı oyda.
- `belirsiz`: sözler dağınık, kimin sözü olduğu okunamıyor ya da etiket bu mahkemede yazılmıyor (`konu_yeri_nedeni`).

Etiket kararın konuyu çözdüğünü, hangi tarafı desteklediğini ya da soruyla ilgili olduğunu söylemez.

## Nasıl sınandı

Yerel arşivin yarısı baştan mühürlendi; kural öbür yarıda geliştirildi. Örnek, kod dondurulduktan sonra mühürlü yarıdan çekildi. Etiketi görmeyen üç okuyucu, konunun mahkemenin kendi değerlendirmesinde geçip geçmediğine baktı. Kararları paylaştılar: ikinci sınavda 120 kararı tek okuyucu, 20 kararı üçü de okudu. Ölçüt ilk sınavdan önce yazıldı, ikincide değişmedi. Her mahkeme grubunun ayrı karara bağlanacağı da ikinci okumadan önce yazıldı. Okuyucular yapay zekâ ajanıdır; hukukçu onayı yoktur.

| Etiket | Okunan | En çok yanlış | İlk sınav (25 Aralık, `7186a9c1`) | İkinci sınav (26 Aralık, `4625005f`) |
|---|---|---|---|---|
| `degerlendirme`, hukuk daireleri | 60 | 6 | 7: **kaldı** | 2: geçti |
| `degerlendirme`, ceza daireleri | 20 | 2 | 5: **kaldı** | 2: geçti |
| `degerlendirme`, Danıştay | 20 | 2 | 7: **kaldı** | 3: **kaldı** |
| `degerlendirme_disinda` | 40 | 6 | 2: geçti | 3: geçti |
| `belirsiz` dışında kalan pay | – | en az üçte bir | %88: geçti | %78: geçti |

İkinci örnek yeni 71 konudan ve ilk sınavda ya da geliştirmede kullanılmamış kararlardan çekildi (tohum `20261226-B2`).

## Arada ne değişti

İlk sınavdaki 19 yanlış `degerlendirme`nin 18'i konu eşlemesinden geliyordu: sözcükler mahkemenin metnindeydi ama birbirinden ayrı ya da başka anlamda. Yanlışların çoğunda aynı cümledeydiler, yalnız yan yana değildiler; bu yüzden «aynı cümlede» koşulu yetmedi. Şimdi her sözcük, konuda komşusu olan sözcükle o sırada yan yana da geçmelidir. Bunu tutmayan karar `belirsiz` olur.

## Karar

- **Yazılır:** Yargıtay hukuk ve ceza daireleri.
- **`belirsiz` kalır, nedeni yazılır:** Danıştay (ölçütü tutmadı); genel kurullar, içtihadı birleştirme kararları, istinaf ve Anayasa Mahkemesi (ölçülmedi); dairesi okunamayan karar.
- Yanıt bu sınavın paylarını yazar ve karara dayanmadan önce metnin okunmasını ister.

## Bu ölçümün söyleyemeyeceği

- **Ceza ölçütü sınırda tuttu** (20'de 2). Bu kadar küçük örnekte gerçek yanlış payı yaklaşık %3 ile %30 arasında olabilir.
- `degerlendirme` alan karar sorulan soruyla ilgili olmayabilir; ilgi ölçülmedi. Gösterilen kararların yarısının ilgisiz çıktığı ölçüm (`2026-12-25-karsi-gorus-sinavi.md`) bu etiketle yinelenmedi.
- İkinci örnekteki konular iki–dört sözcüklüdür. Tek sözcüklü konu yalnız ilk örnekte, tek bir sözcükle geçti. Uzun konuda karar çoğu kez `belirsiz` ya da `degerlendirme_disinda` kalır.
- Kararlar yerel arşivden konuyla eşlendi, canlı aramadan gelmedi.
