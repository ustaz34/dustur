# Bütün kararlarda anlam araması denemesi (29 Aralık 2026)

**Hüküm: açık konularda elendi; mühürlü sınava girmedi.** Anlam araması, bütün arşive bu hâliyle kurulmaz. Sınırlar ölçümden önce yazılmıştı.

Soğuk arşivdeki 8,9 milyon karar yalnız numarayla bulunuyor. [Söz araması](2026-12-28-arsivde-soz-aramasi-denemesi.md) iki turda sınırın altında kalmıştı. Bu deneme, soruyu ve kararı aynı sayı uzayına koyan bir modelin (anlam araması) konuyu daha iyi bulup bulmadığını ölçtü. Vektörler geliştiricinin bilgisayarındaki ekran kartında üretildi; canlı sisteme hiçbir şey eklenmedi.

## Küme ve kollar

- 90.021 Yargıtay ve Danıştay kararı (söz denemesinin ikinci turuyla aynı), 1.000 token'lık 151.441 parça.
- Model kapının bugün kullandığı `embeddinggemma-2`, 256 boyut, tam sayıya indirilmiş vektör. Yerel vektörle Cloudflare'inki aynı çıktı (kosinüs 0,99997).
- Konular: söz denemesinin açık 25 + 40 konusu. İlk 10'daki her kararı; kolu, sırayı, puanı görmeyen okuyucular işaretledi (12 okuyucu, 1.188 çift; 120 çift iki kez okundu, 118'inde «ilgili» ya da «değil» ayrımı aynı).
- Söz kolunun eski hükümleri başka okuyuculardandı. 100'ü yeniden okutuldu: 91'i aynı hükmü aldı, «ilgili» sayısı 51'den 49'a indi. Yani aşağıdaki fark okuyucu katılığından gelmiyor.

## Sonuç

| Kol | İlk 10'da ilgili | En az üç ilgili bulan konu | Sözden fark (%90 aralık) |
|---|---|---|---|
| Söz araması | 309/650 (%47,5) | 43/65 | – |
| Anlam araması | 219/650 (%33,7) | 33/65 | −13,8 puan (−19,5 … −8,2) |
| İkisinin birleşimi | **315/650 (%48,5)** | 45/65 | +0,9 puan (−2,5 … +4,5) |
| Anlam, yalnız kararın ilk parçası | 206/650 (%31,7) | 34/65 | −15,8 puan |
| Anlam, öbekli dizin (600 öbekten 32'si okunur) | 206/650 (%31,7) | 29/65 | −15,8 puan |

Geçmek için gereken: ilgili oranı en az %60, sözden en az 10 puan yüksek, konuların dörtte üçünde en az üç ilgili karar. En iyi kol üçünün de altında. Açık konular ayar seçmek içindi; en iyi ayar bile bu kadar uzakken mühürlü 40 konu harcanmadı, kapalı duruyor.

## Neden zayıf

Model Türk hukukunun terimlerini kabaca kavrıyor. «İhalenin feshi usulsüz tebligat» sorusunda yalnız tebligat kısmını yakaladı: ilk 10'un hiçbiri ihaleyle ilgili değildi, söz araması aynı soruda sekiz ilgili karar buldu. Günlük dile yakın konularda ise anlam öne geçti (alkollü sürücünün kasko talebi: 6'ya 1).

## Başka model ya da başka ayar kurtarır mıydı?

Bunu yeniden gömmeden sınamak için söz kolunun önceden okunmuş 1.305 çifti kullanıldı (hiçbiri bir gömme modeline göre seçilmemişti). Ölçü: aynı konuda ilgili kararı ilgisizin önüne koyma oranı (0,5 = rastgele, 1 = kusursuz).

| Model ve ayar | Ayırma gücü | Şimdikinden fark (%90 aralık) |
|---|---|---|
| `embeddinggemma-2`, 256 boyut (şimdiki) | 0,776 | – |
| aynı model, 768 boyut | 0,784 | +0,008 (−0,004 … +0,020) |
| aynı model, ≈400 token'lık parça (aynı koşuda taban 0,774) | 0,765 | −0,008 (−0,034 … +0,019) |
| `qwen3-embedding-0.6b` | 0,794 | +0,018 (−0,020 … +0,057) |
| **`bge-m3`** | **0,831** | **+0,055 (+0,018 … +0,095)** |
| `bge-reranker-base` (yeniden sıralayıcı) | 0,746 | −0,030 (−0,085 … +0,026) |

`bge-m3` belirgin biçimde daha iyi. Söz aramasının okunmuş adaylarını yeniden dizince ilk 10'un ilgilisi 55 konuda %51,8'den %57,1'e çıkıyor (+5,3 puan). Bu gerçek bir kazanç, ama istenen 10 puanın yarısı; üstelik önce bütün arşivin söz dizinini ister, o da kurulmadı.

Bu yüzden 400 token'lık gömme yarıda durduruldu (23 dosyanın 2'si bitmişti) ve `bge-m3` ile bütün küme yeniden gömülmedi.

## Yorumlarken

- Küme arşivin yüzde biridir. 65 konunun 32'sinde bilinen ilgili karar sayısı 10'un altında; o konularda hiçbir yöntem ilk 10'u dolduramaz. Bütün arşivde oranlar her yöntem için daha yüksek çıkabilir, ama bu ölçülmedi.
- Öbekli dizinde burada vektörlerin %5,3'ü okundu. Bütün arşivde okunabilecek pay çok daha küçüktür; kayıp buradakinden büyük olabilir.
- Model karşılaştırması yalnız söz aramasının bulduğu kararlar üzerindedir; sözün hiç bulamadığı kararları ölçmez.
- Okuyucular yapay zekâ ajanıdır, hukukçu değildir.

## Ne işe yaradı

- Karar aramasının bugünkü düzeni doğru: konu için canlı kaynak, numara için arşiv.
- Kapının madde ve kurul kararı aramasındaki model de `embeddinggemma-2`. `bge-m3`ün orada da daha iyi olup olmadığı ayrıca ölçülmeye değer; bu deneme onu göstermez.
