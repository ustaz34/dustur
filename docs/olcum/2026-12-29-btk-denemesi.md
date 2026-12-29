# BTK Kurul kararları: erişim denemesi (2026-12-29)

Kaynak `btk`, ana makine `www.btk.gov.tr`. İstekler Cloudflare çıkışından, 29 Aralık 2026 günü (Türkiye saati) gitti. Ham yanıtlar depoda tutulmaz.

## İstekler

| İstek | Sonuç |
|---|---|
| `/robots.txt` | 200, metin, 88 bayt |
| `/kurul-kararlari` | 200, sunucuda yazılmış HTML, 474 KB, sayfada 10 karar |
| `/kurul-kararlari?page=2` | 200, 11.–20. kararlar |
| `/kurul-kararlari?search=telsiz` | 200, toplam 48 karar (5 sayfa); görülen satırların konusunda «telsiz» geçiyor |
| `/kurul-kararlari?search=telsiz&page=2` | 200, aynı aramanın 11.–20. kararları, toplam yine 48 |
| `/kurul-kararlari?search=2026/DK-YED/289` | 200, tek sonuç: aranan kararın kendisi |
| `/kurul-kararlari?search=zqxwvk` (anlamsız söz) | 200, toplam 0, satır yok |
| listedeki bir karar PDF'i (`/s3/…`) | 200, `application/pdf`, 412 KB, 6 sayfa, metin katmanı var |

Giriş, captcha ya da güvenlik duvarı görülmedi.

## robots.txt

`User-Agent: *`, `Allow: /`, `Disallow: /api/`, `Disallow: /_next/`. `/kurul-kararlari` ve `/s3/` serbesttir.

## Ölçülen yapı

Satır: konu (`h3`), «Karar tarihi ve no», «İlgili Daire», «Yayım Tarihi», PDF bağlantısı. Toplam sayı (1.912 karar, 192 sayfa) sayfanın betik yükünde ve sayfalama düğmelerinde yazar. Liste karar tarihine göre sıralı değildir.

## Ölçülmeyenler

Aramanın karar metnine bakıp bakmadığı; sitede bütün kurul kararlarının bulunup bulunmadığı. Karar numarasıyla arama tek numarayla denendi.
