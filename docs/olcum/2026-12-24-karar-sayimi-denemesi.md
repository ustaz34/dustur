# Karar sayımı denemesi (24 Aralık 2026)

Karşı görüş planı Görev 10, adım 6. Soğuk arşivden seçilen kararlarda hangi maddenin hangi sonuçla geçtiği sayıldı. Amaç bütün arşivi saymanın bedelini ölçmekti. Sonuç türlerini kural tabanlı ayrıştırıcı okur; hukukçu onayı yoktur ve sayılar bir eğilim ya da kazanma olasılığı değildir.

- Kod: `667a6a24` (`karar-sayimi`), içe aktarma Worker'ında (24 Aralık 2026, 10.08'de yayımlandı).
- Ürünler: R2 `sayim/deneme-kanarya-1/` ve `sayim/deneme-deneme-100bin-1/`.

## Sonuç

| | Kanarya | Deneme |
|---|---:|---:|
| İstenen karar | 5.000 | 100.000 |
| Sayılan karar | 5.084 | 97.291 |
| Açılamayan / künyesiz / dağılmış paket | 0 / 0 / 0 | 0 / 0 / 0 |
| Denetim: yeniden okunan 200 karardan aynı çıkan (K5) | 200 | 200 |
| Süre | 1 dk 24 sn | 10 dk |
| D1 okunan satır | 15.087 | 210.310 |
| R2'de kalan | 1,1 MB | 14,5 MB |

- Sayılan ile istenen arasındaki fark yarım paketlerdir: paket, ilk künyesinin düştüğü aralıkta sayılır. Bütün arşivde uç yoktur, hiçbir karar atlanmaz.
- `r2_bayt` sayacı iki işten sonra R2'de duran bayt kadar arttı (9.077.265.897; fark 0). D1'e karar satırı yazılmadı.
- Sonucu okunamayan karar 537 (binde 5,5). Hiç madde anmayan karar 46.295 (%48).
- Bir sayım adımı (`say:3-2`, Danıştay) ilk denemesinin 8. saniyesinde «Worker exceeded CPU time limit» ile düştü, ikinci denemede geçti. Sınır 300 saniyedir; 8 saniyede neden dolduğu bilinmiyor. Tam sayımda da beklenmeli: adımların üç yeniden deneme hakkı var.
- Bellek hatası görülmedi. Workers'ın kendi bellek ve işlemci ölçümüne bakılmadı.

## Kaynağa göre süre

Duvar saatidir (R2 ve D1 beklemesi içinde), adım süreleri saniyeye yuvarlıdır.

| Kaynak | Sayılan | ms / karar | Arşivdeki künye | Tam sayımda süre |
|---|---:|---:|---:|---:|
| Yargıtay | 68.599 | 2,0 | 8.459.764 | 4 sa 40 dk |
| Danıştay | 20.406 | 8,1 | 386.608 | 52 dk |
| AYM bireysel | 5.160 | 24,4 | 17.067 | 7 dk |
| AYM norm | 3.126 | 37,4 | 5.563 | 3 dk |

## Tam sayım tahmini

Bugünkü arşiv (8.869.002 künye) için, denemenin 91 katı:

| Kalem | Tahmin | Bedel |
|---|---|---|
| İşlemci | en çok 20,5 milyon ms (duvar saatinden; gerçek işlemci süresi daha azdır) | dahil kota ayda 30 milyon ms ve hesaptaki öbür Worker'larla ortaktır; hepsi aşımda sayılsa ≈ 0,41 $ |
| D1 okuma | ≈ 19 milyon satır | dahil kotanın binde birinden az |
| D1 yazma | yalnız kota sayaçları, birkaç bin satır | dahil |
| R2 | ≈ 1,3 GB (ara ürünler dâhil), sayaçta 12 GiB tavanın altında | ayda ≈ 0,02 $; ara ürünler silinirse daha az |
| Süre | sırayla ≈ 6 saat | |

**Tek seferlik bedel 1 $'ın altında** (tasarımdaki tahmin ≈ 1 $, en kötü ≈ 3 $ idi).

Tahminin sınırları: Yargıtay'ın eski yılları ile yeni yılları aynı hızda sayılmayabilir; dağılım satırları karar sayısıyla doğru orantılı artmaz; bugünkü birleştirme 150 bin karar içindir, tam sayımda madde listesi kanuna göre bölünecek (Görev 11).

## Zaman

Arşivdeki en yeni Yargıtay kararı 2 Kasım 2021 tarihlidir; daha yenileri 18 Ocak 2027'de sürecek yüklemeyle gelir. Tam sayım o yükleme bitince yapılırsa son beş yıl da sayıma girer. Tam sayım **kullanıcı onayı ister** (bedel ve zaman).
