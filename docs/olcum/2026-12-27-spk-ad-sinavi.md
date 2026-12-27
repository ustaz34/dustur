# SPK bültenleri: kişi verisi sınavı, 27 Aralık 2026

Soru: kapının verdiği Sermaye Piyasası Kurulu (SPK) bülteni metninde kişiye götüren bir bilgi kalıyor mu, bülten anlaşılıyor mu?

**Sonuç: ilk sınavda geçti.** Hukukçu ya da veri koruma uzmanı değerlendirmesi değildir; okuyucular yapay zekâ ajanıdır.

| Ölçüt (küme çekilmeden, kod donmadan önce yazıldı) | Sınır | Sonuç |
|---|---|---|
| Açık kişi verisi geçen bülten (ad, unvan içindeki ad, telefon, kimlik ya da sicil numarası, adres) | 0 | 0 |
| Kararların türü, dayanağı ve varsa tutarı iki okuyucuda da anlaşılan bülten | ≥ 9 / 10 | 10 |
| Metni hiç verilmeyen bülten | ≤ 1 / 10 | 0 |

## Nasıl ölçüldü

- **Küme:** 2025 ve 2026'dan on bülten. İstekten önce kurayla seçildi; süzgeç yazılırken okunan bültenler kuranın dışındadır.
- **Kod:** sınav dondurulmuş bir commit'le (`5dae89b5`) kuruldu. Belge kapının gerçek yolundan geçti; okuyuculara yalnız kapının `depth: "full"` ile vereceği metin gitti (yaklaşık 96 bin karakter).
- **Okuma:** her bülteni birbirini görmeyen iki okuyucu baştan sona okudu. Bir okuyucunun bulduğu tek açık yer sınavı düşürürdü. Şüpheli yer bildirilmedi.
- **Ayrıca makineyle:** aynı bültenlerin ham metninde «Ad SOYAD» biçiminde 130 ayrı söz çifti ve bir bölümü örtülmüş 137 kimlik numarası var. Verilen metinde numaraların hiçbiri yok. Çiftlerden ikisi göründü; ikisi de tablo hücresinin ardından gelen «NOT:» sözüdür, ad değildir.

## Sınavdan önce

Kod beş inceleme turundan geçti; her turu, yazarın raporunu görmeyen bir ajan yaptı. Öne çıkan değişiklikler:

- **Tutar ile kişi eşleşmesi:** yaptırım tablosunun hiçbir satırı verilmez. Yerine tabloda geçen farklı tutarlar, süreler ve maddeler, sahibi söylenmeden yazılır.
- **Kayıt sayısı kaldırıldı:** seyrek yazımlarda yanlış çıkabiliyordu.
- **Süre:** bir düzenli ifade uzun satırda süreyi katlıyordu; düzeltildi.

## Sınırlar

- On bültenlik küme küçüktür: «hiç çıkmadı», «hiç çıkmaz» demek değildir. Bu yüzden her yanıt `ucuncu_kisi_adi_kalabilir` uyarısını taşır.
- Süzgeç ad aramaz, yalnız kapalı sözlükteki sözcükleri gösterir. Olağan bir sözcükle aynı yazılan bir ad küçük harfle ve kişi işareti olmadan yazılırsa görünebilir.
- Şirket adları da gizlidir. Hangi şirkete ya da kişiye ne yaptırım verildiği yalnız resmî bağlantıdaki bültenden okunur.
- 2025 öncesinin bültenleri denenmedi.
- Bu küme artık açıktır: süzgeç gevşerse yeni bir mühürlü küme gerekir.
