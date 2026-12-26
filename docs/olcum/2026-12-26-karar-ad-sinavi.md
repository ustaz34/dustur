# Uyuşmazlık Mahkemesi ve Barolar Birliği kararları: kişi verisi sınavı, 26 Aralık 2026

Soru: kapının verdiği Uyuşmazlık Mahkemesi ve Türkiye Barolar Birliği (TBB) disiplin kararı metninde kişiye götüren bir bilgi kalıyor mu?

**Sonuç: ilk sınav kaldı, süzgeç düzeltildi, yeni kararlarla ikinci sınav geçti.** Hukukçu ya da veri koruma uzmanı değerlendirmesi değildir; okuyucular yapay zekâ ajanıdır.

| Ölçüt (ilk sınavdan önce yazıldı, ikincide değişmedi) | Sınır | Birinci sınav | İkinci sınav |
|---|---|---|---|
| Açık kişi verisi geçen karar (ad, unvan içindeki ad, telefon, kimlik numarası, adres) | 0 | **1** (sicil numarası) | 0 |
| Hem hükmü hem gerekçesi okunan karar | ≥ 18 / 20 | 19 | 20 |
| Metni hiç verilmeyen karar | ≤ 2 / 20 | 1 | 0 |

## Nasıl ölçüldü

- **Küme:** her sınavda on Uyuşmazlık, on TBB kararı. Kararlar istekten önce kurayla seçildi, daha önce okunan her karar dışarıda bırakıldı. İki sınavın ortak kararı yoktur.
- **Kod:** her sınav, dondurulmuş bir commit'in ayrı kopyasında kuruldu. Okuyuculara yalnız kapının vereceği metin gitti.
- **Okuma:** her kararı birbirini görmeyen iki okuyucu baştan sona okudu.

## Birinci sınav neden kaldı

Yirmi kararda açık ad çıkmadı, ama bir TBB kararında sicil numarası açıktı; iki okuyucu da buldu. Süzgeç o zamana kadar yalnız sözcüklere bakıyordu. Bunun üzerine sayılar için de kapalı bir liste yazıldı: tarih, kanun, madde, esas ve karar numarası, tutar, oran, süre ve sıra görünür; geri kalan üç ve daha çok haneli her sayı gizlenir. Sicil, plaka, seri ve tutanak sözünün yanındaki sayı kaç haneli olursa olsun gizlenir.

## İkinci sınavın üç şüpheli yeri

Okuyucular üç yeri «emin değilim» diye bildirdi. Hükümlerini ana oturum verdi, üçü de kişi verisi sayılmadı:

- bir belediye encümen kararının numarası: kurumun karar numarasıdır;
- bir idari kararın evrak sayısından kalan bölüm: kişinin numarası değildir;
- rakamlarını mahkemenin kendisinin noktayla kapattığı bir plaka: aracı göstermez.

## Sınavdan sonra eklenen kural: kopyalama uyarısı

İkinci sınavın okunması sırasında bazı Uyuşmazlık Mahkemesi kararlarının metninde «izinsiz kopyalanması ve dağıtılması hukuki sorumluluk gerektirir» uyarısı görüldü. Bunun üzerine yeni bir kural yazıldı: bu uyarıyı taşıyan kararın metni hiç verilmez, yalnız künyesi, resmî bağlantısı ve nedeni verilir.

Bu kural ikinci sınavın kümesine sonradan uygulandığında **on Uyuşmazlık kararının üçü metinsiz kalıyor**, on TBB kararının hepsi açılıyor. Yani bugünkü kapı yirmi kararın **17'sinin** metnini verir. Tablodaki «metni hiç verilmeyen karar ≤ 2» ve «okunan karar ≥ 18» sınırları bu yeni hâlde **tutmaz**.

Metin yine de açıldı. Açık kişi verisi ölçütü bundan etkilenmez: kural yalnız metin eksiltir. Üç karar süzgecin yetersizliğinden değil, belgenin kendi yasağından ötürü kapalıdır. Bu karar ölçütlerden sonra verildi ve burada bu yüzden ayrıca yazıldı.

## Sınırlar

- Yirmi kararlık küme küçüktür: «hiç çıkmadı», «hiç çıkmaz» demek değildir.
- Süzgeç ad aramaz, yalnız kapalı sözlükteki sözcükleri gösterir. Olağan bir sözcükle aynı yazılan bir ad küçük harfle ve kişi işareti olmadan yazılırsa görünebilir.
- Gizlenen adres sözünün ardındaki iki haneli kapı numarası açık kalabilir.
- Zararsız bazı sözler de `[…]` olur. Tam metin için resmî bağlantıyı açın.
- Taraf ve vekil satırları, heyet, raportör, imza ve karşı oy verilmez. TBB'de baro kararından önceki anlatım verilmez.
- İki küme de artık açıktır: süzgeç gevşerse yeni bir mühürlü küme gerekir.
