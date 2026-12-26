# TİHEK kararları: kişi verisi sınavı, 26 Aralık 2026

Soru: kapının verdiği Türkiye İnsan Hakları ve Eşitlik Kurumu (TİHEK) kararı metninde kişiye götüren bir bilgi kalıyor mu, karar anlaşılıyor mu?

**Sonuç: iki sınav da geçti; metni açan ikincisidir.** Hukukçu ya da veri koruma uzmanı değerlendirmesi değildir; okuyucular yapay zekâ ajanıdır.

| Ölçüt (küme çekilmeden, kod donmadan önce yazıldı; ikincide değişmedi) | Sınır | Birinci sınav | İkinci sınav |
|---|---|---|---|
| Açık kişi verisi geçen karar (ad, unvan içindeki ad, telefon, kimlik ya da sicil numarası, adres) | 0 | 0 | 0 |
| Konusu, gerekçesi ve sonucu okunan karar | ≥ 9 / 10 | 9 | 10 |
| Metni hiç verilmeyen karar | ≤ 1 / 10 | 0 | 0 |

## Nasıl ölçüldü

- **Küme:** her sınavda on karar. Kararlar istekten önce kurayla seçildi; süzgeci yazarken okunan sekiz karar ve ilk sınavın kararları ikinci kuranın dışındadır.
- **Kod:** her sınav dondurulmuş bir commit'le kuruldu. Belge kapının gerçek yolundan geçti; okuyuculara yalnız kapının vereceği metin gitti.
- **Okuma:** her kararı birbirini görmeyen iki okuyucu baştan sona okudu. Bir okuyucunun bulduğu tek açık yer sınavı düşürür. Şüpheli yer bildirilmedi.

## Neden iki sınav

İlk sınavdan sonra bağımsız inceleme kodda kusurlar buldu (satır başına düşen soyadı, yanlış karar tarihi, cümle satırlarının sayfa altlığı sanılıp atılması). Düzeltmeler metni genişlettiği için ilk sonuç yeni koda sayılmadı. İkinci sınavdan önce iki inceleme turu daha yapıldı; şunlar da düzeltildi:

- **Düşen hüküm:** kararda eski bir karar anılıyorsa ya da iki oylama varsa asıl sonuç verilmeyebiliyordu. Artık karar imzadan önceki son oylamada biter; ardında kalan söz varsa yanıt bunu söyler.
- **Ters okunan hüküm:** «ihlal etmemiştir» sözünün olumsuz eylemi gizlenince cümle ihlal varmış gibi okunuyordu. Artık yön gösteren söz de onunla gizlenir. Bu yüzden bir kararda hüküm cümlesinin fiili görünmez; sonuç aynı bölümün öbür bentlerinden okunur.
- **Sayılar:** koğuş, oda, hasta ve protokol numarasıyla doğum günü, denenen bütün yazımlarda gizlenir.

## Sınavdan sonraki kod

Sınav `9baa7c11` ile yapıldı. Sonraki değişiklikler yalnız daha çok gizler (sağlık belgesi numarası, `84 doğumlu` gibi yazımlar) ve hangisinin Kurulun kararı olduğu belirsiz belgede metni kapatır. Sınavın on kararı iki sürümde sözcük sözcük karşılaştırıldı: yeni görünen söz ya da sayı 0, on kararın karar bölümü birebir aynı.

## Yayından sonra: dört uzun karar

Sınavdaki kararlar kısa olduğu için yayından sonra (26 Aralık 2026, 22.21) canlı kapıdan dört uzun karar daha alındı; toplamı yaklaşık 16 bin sözcüktür. Birbirini görmeyen iki yeni okuyucu hepsini baştan sona okudu: açık kişi verisi 0, şüpheli yer 0; dördünde de konu, gerekçe ve sonuç anlaşılıyor. İki okuyucu da ara gerekçede, olumsuz eylemi gizlendiği için ters okunabilecek cümleler gösterdi. Bu yüzden ara gerekçeden alıntı yapmadan önce resmî metne bakın.

## Sınırlar

- On kararlık küme küçüktür: «hiç çıkmadı», «hiç çıkmaz» demek değildir.
- Süzgeç ad aramaz, yalnız kapalı sözlükteki sözcükleri gösterir. Olağan bir sözcükle aynı yazılan bir ad küçük harfle ve kişi işareti olmadan yazılırsa görünebilir.
- Yaş, dosya, soruşturma ve karar numarası bilerek görünür.
- Taraf ve vekil satırları, heyet ve imza verilmez. Bölümleri tanınmayan kararın metni hiç verilmez.
- İki küme de artık açıktır: süzgeç gevşerse yeni bir mühürlü küme gerekir.
