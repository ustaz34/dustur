# Reklam Kurulu gerekçesi: kişi adı sınavı, 26 Aralık 2026

Soru: kapının verdiği Reklam Kurulu metninde kişiye götüren bir bilgi kalıyor mu?

**Sonuç: üç ölçüt de tuttu, metin açıldı.** Hukukçu ya da veri koruma uzmanı değerlendirmesi değildir; okuyucular yapay zekâ ajanıdır.

| Ölçüt (kod donmadan önce yazıldı) | Sınır | Ölçülen |
|---|---|---|
| Açık kişi verisi (ad, soyadı, sahne adı, hesap, adres, telefon, unvan içindeki ad) | 0 | 0 (1.218 karar) |
| Hüküm ve sonucu okunan karar (kurayla 40) | ≥ 36 | 38 |
| Metni hiç verilmeyen karar | ≤ %10 | 16 / 1.218 (%1,3) |

## Nasıl ölçüldü

- **Küme:** geliştirmede hiç okunmamış on bülten, kod donmadan önce kurayla seçildi. Biri kapının boy sınırını aştı, yerine sıradaki yedek geldi. Biri karar değil para cezası tablosu taşıyordu; kapı onu «karar sınırı yok» diye reddetti. Karar taşıyan dokuz bülten kaldı.
- **Okuma:** her dosyayı birbirini görmeyen iki okuyucu baştan sona okudu. Metin uzun olduğu için (1,8 milyon karakter) her taraf beş ajana bölündü.
- **Okuyucunun duyarlığı:** beş dosyanın kopyasına 15 uydurma kişi verisi (küçük harfli ad, ekli soyadı, hesap adı, telefon) yerleştirildi. Ayrı bir okuyucu 15'ini de buldu, yanlış alarm vermedi. O okuyucunun yükü öbürlerinin yarısıydı.
- **Şüpheli yedi yer:** okuyucular ad değil, maskeden artmış sayı bildirdi: satıcı sayfasının adresindeki numara ve kapı numarası. Bir satıcı numarası kişinin sayfasına götürebilir; bu yüzden böyle sayılar da gizlendi. Ek kural sınavdan sonra yazıldı ama yalnız sayıları maskeye çevirir: aynı kümede eski ve yeni çıktı karşılaştırıldı, 50 sayı gizlendi, başka hiçbir fark yok.

## Sınırlar

- Yöntem adı aramaz, yalnız kapalı sözlükteki sözcükleri gösterir. Sözlükte olağan sözcük olarak duran bir ad küçük harfle, tek başına ve kişi işareti olmadan yazılırsa görünebilir.
- Sayısı çok az olan yazım biçimleri bu kümede hiç geçmemiş olabilir.
- Bu küme artık açıktır: süzgeç gevşerse yeni bir mühürlü küme gerekir.
