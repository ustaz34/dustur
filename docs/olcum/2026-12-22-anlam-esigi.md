# Anlam aramasında alt eşik: 0,75

Tarih: 22 Aralık 2026. Soru: Arşivin anlam (vektör) araması ilgisiz belgeyi hangi benzerliğin altında eler?

## Sonuç

1. **Alt eşik 0,75**, karar ve mevzuat için aynı. Ölçülen 50 altın sorunun hiçbirinde doğru belge kaybolmuyor; rastgele bir karar parçasının geçme oranı kısa sorguda %4,5, soru cümlesinde %9,0, mevzuatta %0,8.
2. **Eşik ancak kesin puanla anlamlıdır:** sorgu `returnValues: true` ile atılmalıdır. Vectorize varsayılan olarak yaklaşık puan döndürür ([belgesi](https://developers.cloudflare.com/vectorize/best-practices/query-vectors/)); küçük dizinde bu puan kesin kosinüsle aynı, büyük dizinde ondan belirgin biçimde düşük çıktı.

Eşik neden gerekli: Vectorize, ne kadar uzak olursa olsun en yakın `topK` parçayı döndürür. Vektörü yazılmış karar azken (bugün 10 Yargıtay kararı) her metin aramasına bu kararlar ekleniyordu.

## Yaklaşık ve kesin puan

| Dizin | Vektör | Yaklaşık puan ile kesin kosinüsün farkı |
|---|---|---|
| Canlı `arsiv-vektor` (22 Aralık; 80 sorgu, 4.800 eşleşme) | 594 | 0,000 |
| Görev 0 dizini (20 Aralık; 60 çift) | 48.933 | ortalama 0,080, en çok 0,165 (256 boyut); ortalama 0,091, en çok 0,236 (768 boyut) |

- Görev 0 dizini silindiği için ikinci satır yeniden sınanamıyor: o günkü puanlar, aynı metinlerin bugünkü gömmesinden hesaplanan kosinüsle karşılaştırıldı. Fark, modelin sunumu o günden beri değiştiyse de oluşurdu; iki açıklamada da kesin puan doğru seçimdir.
- `docs/olcum/arsiv-gorev0-2026-12.md`deki vektör kolu bu yaklaşık puanlarla sıralanmıştı; kesin puanla yeniden ölçülmedi.
- Kesin puanın bedeli: ortanca süre mevzuatta 169 → 266 ms (50 eşleşme), kararda 162 → 179 ms (10 eşleşme). `topK` sınırı değişmez (50).
- Gömme, aynı istekteki öbür metinlere bağlı değil: 11 metin tek başına, kısa ve uzun partide 0,9999–1,0000 aynı çıktı.

## Dağılım (kesin kosinüs, 256 boyut)

| Çift | Sayı | p10 | p50 | p90 | p99 | En çok |
|---|---|---|---|---|---|---|
| Altın soru × doğru belgenin en yakın parçası (mevzuat) | 26 | 0,797 | 0,842 | | | 0,883 |
| Altın soru × doğru belgenin en yakın parçası (karar) | 24 | 0,79–0,81 | 0,85 | | | 0,884 |
| Kısa sorgu × ifadeyi en az üç kez taşıyan Yargıtay parçası | 54 | 0,704 | 0,753 | | | 0,827 |
| Kısa sorgu × rastgele Yargıtay parçası | 14.400 | | 0,676 | 0,729 | 0,787 | 0,851 |
| Altın soru × rastgele Yargıtay parçası | 24.000 | | 0,688 | 0,740 | 0,785 | 0,833 |
| Altın soru × rastgele madde | 8.000 | | 0,642 | 0,694 | 0,737 | 0,846 |

Doğru belgede en düşük değer 0,774 (mevzuat) ve 0,777 (karar).

## Eşik tablosu

| Eşik | Kaybolan altın: karar | Kaybolan altın: mevzuat | Geçen rastgele: kısa sorgu × karar | Geçen rastgele: soru × karar | Geçen rastgele: soru × madde |
|---|---|---|---|---|---|
| 0,70 | 0/24 | 0/26 | %28,3 | %44,4 | %9,5 |
| 0,73 | 0/24 | 0/26 | %9,7 | %19,5 | %2,1 |
| **0,75** | **0/24** | **0/26** | **%4,5** | **%9,0** | **%0,8** |
| 0,77 | 0/24 | 0/26 | %2,0 | %4,3 | %0,3 |
| 0,78 | 1/24 | 1/26 | %1,4 | %2,7 | %0,1 |

- 0,77 altın soruları tam sınırda bırakıyor (en düşük 0,774); 0,75 küçük bir pay bırakır.
- Kısa sorguda ilgili ile ilgisiz örtüşüyor. İfadeyi taşıyan kararı zaten sözcük araması bulur; anlam kolunun kattığı, ifadeyi taşımayan ama yakın olan karardır. Eşiği geçen ama sözcüklerle doğrulanmayan sonuç bu yüzden yanıtta ayrıca işaretlenir.
- «Rastgele» parçaların bir bölümü gerçekte ilgilidir (aynı daire, aynı konu): geçme oranları üst sınırdır.

## Yöntem

Görev 0'ın yerel örneklemi (30.552 belge, 48.933 parça): 50 altın soru, 30 kısa sorgu, 480 Yargıtay + 160 AYM + 160 madde parçası (her belgeden bir rastgele parça), altın belgelerin parçaları ve ifadeyi taşıyan 145 parça. Metinler üretimdeki gibi maskelendi ve aynı öneklerle gömüldü (`@cf/google/embeddinggemma-2`, 256 boyut, AI Gateway üzerinden, günlüksüz). Canlı dizine yalnız okuma sorgusu atıldı. Model ya da önek değişirse eşik yeniden ölçülmelidir.
