# Üç kurul sitesine erişim denemesi (2026-12-23)

Soru: Reklam Kurulu, Rekabet Kurumu ve Sermaye Piyasası Kurulu (SPK) siteleri Cloudflare çıkışından açılıyor mu, karar listesi okunabiliyor mu?

**Sonuç.** Üçü de yanıt verdi ve listeleri düz HTML olarak geldi. **Kaynak eklenmedi:** onay yalnız birer deneme içindi (kullanıcı, 23 Aralık 2026). Kapı bu sitelere istek atmaz.

| Site | Adres | Zaman (UTC) | HTTP | Süre | Bayt | Listede görülen | CAPTCHA işareti |
|---|---|---|---|---|---|---|---|
| Reklam Kurulu | `ticaret.gov.tr/tuketici/ticari-reklamlar/reklam-kurulu-kararlari` | 16:58:40 | 200 `text/html` | 2.273 ms | 109.978 | 228 dosya bağlantısı | yok |
| Rekabet Kurumu | `www.rekabet.gov.tr/tr/Kararlar` (1. sayfa) | 16:58:49 | 200 `text/html` | 311 ms | 71.795 | 10 karar | yok |
| SPK | `spk.gov.tr/spk-bultenleri/2026-yili-spk-bultenleri` | 16:58:56 | 200 `text/html` | 1.343 ms | 52.971 | 32 bülten | yok |

**Yöntem.** Ölçüm Worker'ı üzerinden, Cloudflare çıkışından, her adrese tek GET; yeniden deneme yok, yönlendirme izlenmedi. Betik ve hedefler `tur7/kurul-deneme` dalındadır (`7aaaf3ea`). Ham yanıtlar depo dışında durur.

**Ölçülmeyenler.** Karar ve bülten dosyalarının kendisi, ikinci sayfa, arama, art arda isteklerde sitelerin tutumu. Kullanım koşulları bu denemede incelenmedi. SPK'nin kişi adı taşıyan ceza listelerine istek atılmadı.
