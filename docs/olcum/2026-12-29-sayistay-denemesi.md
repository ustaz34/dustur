# Sayıştay daire kararları: erişim denemesi (2026-12-29)

Kaynak `sayistay`, ana makine `www.sayistay.gov.tr`. İstekler Cloudflare çıkışından, 29 Aralık 2026 günü (Türkiye saati) gitti. Ham yanıtlar depoda tutulmaz.

## İstekler

| İstek | Sonuç |
|---|---|
| `/robots.txt` | 200; yalnız `Sitemap:` satırı |
| `/KararlarDaire` | 200, HTML (50 KB), form ve `__RequestVerificationToken`, oturum çerezi |
| `POST /KararlarDaire/DataTablesList` (içerikte «ek ders») | 200, JSON, `recordsTotal` 518, `data` 10 satır; 8,7 sn (jeton sayfası ve 6 sn ara dâhil) |

Giriş, captcha ya da güvenlik duvarı görülmedi.

## Ölçülen yapı

Satır: `Id`, `YARGILAMADAIRESI`, `KARARTRH` (`GG.AA.YYYY`), `KARARNO` (sonu boşluklu), `ILAMNO`, `MADDENO`, `KAMUIDARESITURU`, `HESAPYILI`, `WEBKARARKONUSU`, `WEBKARARMETNI` (aranan sözün çevresi). Aynı karar numarasının her maddesi ayrı satırdır. Form süzgeçleri: daire, karar yılı aralığı, ilam no, idare türü, hesap yılı, konu (yedi konu), içerik sözü.

## İkinci ölçüm (04.47–04.48, Cloudflare çıkışı)

| İstek | Sonuç |
|---|---|
| `ILAMNO` = 409 | `recordsFiltered` 7; yedi satırın yedisi ilam 409 (2, 6 ve 1. daireler): süzüyor |
| `columns[2][search][value]` = 35815 (KARARNO sütunu) | `recordsFiltered` 22.298 (bütün kararlar), dönen 10 satırda 35815 yok: **süzmüyor** |
| «ek ders», `start` = 10 | toplam aynı (518), 10 yeni satır: sayfalama çalışıyor |
| karar yılı 2024–2024 | 664 satır, dönenlerin hepsi 2024 tarihli: yıl aralığı çalışıyor |

Sonuç: karar numarasıyla istek atılmaz; ilam numarasıyla aranır.

## Ölçülmeyenler

Karar sayfası (`/KararlarDaire/Detay/<Id>`), yıl aralığının yalnız bir ucunun verilmesi, sonuçsuz aramanın yanıtı.
