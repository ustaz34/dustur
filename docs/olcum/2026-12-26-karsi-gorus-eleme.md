# Karşı görüş: konunun yerine göre eleme (26 Aralık 2026)

`karsi_tez_tara` konulu aramada artık her uyan kararı göstermez. Bu belge kuralın neden böyle seçildiğini ve neyin ölçülmediğini yazar.

## Kural

- **Gruplar:** yalnız Yargıtay hukuk ve ceza dairelerinin, konusu mahkemenin kendi gerekçesinde ya da hükmünde geçen kararları. `konu_yeri` ya `degerlendirme`dir (yan yana) ya da `belirsiz`dir ama konunun bütün sözleri yine mahkemenin tek cümlesindedir.
- **`konu_alintisi`:** o cümle, metinden birebir. Sonu hiç kesilmez: yüklem kesilseydi mahkemenin reddettiği görüş onun sözü gibi dururdu. 240 karakteri aşan cümle yalnız baştan kısalır, atlanan yer «…» alır. Konudan cümlenin sonuna kadarı 900 karaktere sığmıyorsa alıntı yazılmaz ve karar gösterilmeyenlere sayılır.
- **Gösterilmeyen:** konusu yalnız iddiada, dosya geçmişinde ya da aktarılan sözde geçen, ya da mahkemenin aktarılabilecek tek bir cümlesinde görülmeyen kararlar. Sayıları, nedenleri ve okunan sonuçları (tür tür) yazar. Gösterilmeyen karar varken yanıt «farklı sonuç bulunamadı» demez.
- **Ölçülmeyen mahkemeler:** genel kurullar `ust_kararlar`da, Danıştay, istinaf, Anayasa Mahkemesi ve dairesi bilinmeyen kararlar yanıtın sonundaki `olculmeyen_kararlar`da. İki bölümde toplam en çok üç karar yazılır, yalnız konusu gerekçenin bir cümlesinde görünenler; öbürleri sayılır. Her sonuç türünden birer karar öne gelir.
- **Gruplar boşsa** kapsam başta bunu (yalnız Anayasa Mahkemesi kararı gösterildiyse ikinci cümlede), nedenini (karar yok ya da var ama sonucu okunamadı) ve sonraki çağrıyı yazar. Ölçülmeyen bölümler büyümez: grupların yerini tutmaz.
- **Yalnız madde sorulduysa** eleme yoktur.

## Ayar kümesi: okunmuş 114 karar, 39 konu

İki eski sınavın kararları (konu başına en çok üç). Hükümler daha önce, metin okunarak verildi. **Bu küme kuralı seçmek için kullanıldı: bağımsız sınav değildir.**

| Gösterilen | Karar | İlgisiz | Kararı kalmayan konu |
|---|---|---|---|
| Eleme yokken (bugünkü süzgeç) | 92 | 36 (%39) | 2 / 39 |
| Yalnız `degerlendirme` | 14 | 0 | 28 / 39 |
| Gruplar (yeni kural) | 17 | 0 | 26 / 39 |
| Ölçülmeyen bölümler | 7 | 1 | 32 / 39 |
| Hepsi (yeni yanıt) | 24 | 1 (%4) | 20 / 39 |

Alıntının cümlenin sonunu taşıması ve tek cümle koşulu gruplardan 6 kararı daha düşürdü (23 → 17); biri ilgisizdi. Gösterilen 24 alıntının hiçbirinde cümlenin sonu kesik değil (önce 30'un 15'inde kesikti).

Önce ölçülmeyen bölümleri gruplar boşken üç karara tamamlayan kural denendi: 36 kararın 19'u ilgisizdi, yanıtın tamamı %34'e çıkıyordu. Vazgeçildi.

Neden `degerlendirme` tek başına yetmedi: ölçülen dairelerde `belirsiz`in üç hâli aynı değil.

| Ölçülen dairede konunun yeri | İlgili | İlgisiz |
|---|---|---|
| `degerlendirme` | 14 | 0 |
| `belirsiz`: mahkemenin sözünde ama yan yana değil | 8 | 1 |
| `belirsiz`: kimin sözü okunamadı ya da bölümler okunamadı | 3 | 3 |
| `degerlendirme_disinda` | 12 | 8 |

Danıştay dairelerinde konusu gerekçede görünmeyen 22 kararın 14'ü ilgisiz. Bu yüzden onlar hiç yazılmaz.

## Aday sayısı ve süre

Kaynağa giden istek artmadı (en çok üç). Arşivden ilk okuma 40 metindir. Gruplara 12'den az karar girdiyse sıradaki Yargıtay dairesi kararlarından 40 metin daha, hâlâ üçten azsa iki kez daha okunur: en çok 160 metin.

- 40 metnin süzülmesi, sonucunun ve konu yerinin okunması yerelde yaklaşık 255 ms işlemci (114 gerçek karar, ortalama 9 bin karakter); üç ek okumanın hepsi yapılırsa yaklaşık 0,8 sn.
- Metinlerin arşivden gelmesi okuma başına en çok 3 sn ile sınırlıdır. Ek okuma sonraki adımların payından almaz; süre kalmadıysa başlamaz. Toplam 45 sn sınırı değişmedi.
- Canlıdaki gerçek artış ölçülmedi.

## Sınırlar

- «Ayrıştıkları nokta» (hangi madde, hangi istisna, usul ya da esas) yapılmadı: yanıt farklı sonuçları yan yana koyar, neden ayrıştıklarını söylemez.
- Örnekte konu başına en çok üç karar var; canlıda 40 ile 160 arası metin okunur. Yukarıdaki «kararı kalmayan konu» canlıdaki sayı değildir, ondan yüksektir.
- Görülmüş yerel kararlarda (40 konu) süzgeçten geçen Yargıtay dairesi kararlarının yaklaşık dörtte biri (3.796'nın 903'ü) gruplara girebiliyor; 40 konunun 9'unda hiçbiri. Son kuralla konu başına 25 karar okunsa 40 konunun yaklaşık 10'unda gruplar boş kalırdı, 50 karar okunsa yaklaşık 9'unda. Daha çok okumak bu konuları doldurmaz: orada boş olduğu ve sonraki adım yazılır.
- Eleme ilgiliyi de atar: konusu değerlendirme dışında kalan 20 kararın 12'si ilgiliydi. Yanıt «gösterilmemesi ilgisiz demek değildir» der.
- Bağımsız sınav canlıda, yeni mühürlü konularla koşulur. Önceden yazılı ölçüt: gösterilen kararda ilgisiz en çok %30, karar gösterilen konu en az 15 / 20.
