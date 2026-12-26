# Üç kurulun robots.txt'si ve örnek belgeleri (2026-12-23 ve 2026-12-24)

Soru: Reklam Kurulu (`ticaret.gov.tr`), Rekabet Kurumu (`www.rekabet.gov.tr`) ve Sermaye Piyasası Kurulu (SPK, `spk.gov.tr`) otomatik okumayı yasaklıyor mu; belgeleri açılıyor ve metne çevrilebiliyor mu, ne kadar sürede?

**Sonuç.** Üç sitede de `robots.txt` yayımlanmamış, yasak ya da istek aralığı görülmedi. Denenen üç belge PDF olarak geldi, üçünün de metni okunabiliyor. İki günde 10 istek gitti, hepsi 200 döndü; engel sayfası, CAPTCHA ya da hız sınırı görülmedi. SPK bülteninin yaptırım başlığı dışındaki bir bölümü de kişileri adıyla andığı için SPK'nın metni verilmez.

Bu rapor yalnız adres, sayı ve kalıp yazar: belgelerden ad ya da karar satırı alınmamıştır.

## Yöntem

Ölçüm Worker'ı üzerinden, Cloudflare çıkışından, dürüst `User-Agent` ile; her adrese tek GET, yeniden deneme yok, yönlendirme izlenmedi, TLS doğrulaması açık. Koşucu: `tools/olcum/deneme-kaynak-acma.mjs`. Ham yanıtlar kişi adı taşıyabildiği için depoya girmez: ölçümü yapan makinede, depo klasöründe git'in izlemediği bir dizindedir. Ne zaman silineceklerine henüz karar verilmedi. İzin belgelerindeki «ham kopya tutmaz» sözü yalnız kapı içindir.

## İstekler

**23 Aralık 2026: liste sayfaları** (ayrıntı: `docs/olcum/2026-12-23-kurul-siteleri.md`)

| Adres | Zaman (UTC) | HTTP | Süre | Bayt |
|---|---|---|---|---|
| `ticaret.gov.tr/tuketici/ticari-reklamlar/reklam-kurulu-kararlari` | 16:58:40 | 200 `text/html` | 2.273 ms | 109.978 |
| `www.rekabet.gov.tr/tr/Kararlar` (1. sayfa) | 16:58:49 | 200 `text/html` | 311 ms | 71.795 |
| `spk.gov.tr/spk-bultenleri/2026-yili-spk-bultenleri` | 16:58:56 | 200 `text/html` | 1.343 ms | 52.971 |

**24 Aralık 2026: robots.txt, bir mevzuat sayfası ve üç örnek belge**

| Adres | Zaman (UTC) | HTTP | Süre | Bayt | sha256 öneki |
|---|---|---|---|---|---|
| `ticaret.gov.tr/robots.txt` | 17:01:18 | 200 `text/html` | 2.380 ms | 5.839 | `6d2d7d7dc2e0` |
| `ticaret.gov.tr/tuketici/mevzuat/teblig-ve-kilavuzlar` | 17:01:28 | 200 `text/html` | 1.382 ms | 58.869 | `b841689bfd56` |
| `www.rekabet.gov.tr/robots.txt` | 17:01:36 | 200 `text/html` | 291 ms | 3.636 | `ee2fdc82ce5a` |
| `spk.gov.tr/robots.txt` | 17:01:43 | 200 `text/html` | 431 ms | 1.396 | `8a4d3efdc43a` |
| `ticaret.gov.tr/data/5d1c9edd13b87615344cd4c8/_374_Reklam_Kurulu_Basin_Bulteni.pdf.pdf` (374 sayılı bülten) | 17:02:00 | 200 `application/pdf` | 4.766 ms | 954.362 | `2899a507a209` |
| `www.rekabet.gov.tr/Karar?kararId=124d2ce7-3e0f-481c-880c-d9511a19c769` (26-40/1108-475 sayılı karar) | 17:02:12 | 200 `application/pdf` | 663 ms | 477.523 | `1159040af94b` |
| `spk.gov.tr/data/6b2ae5958f95db2514e44131/2026-92.pdf` (2026/92 sayılı bülten) | 17:02:19 | 200 `application/pdf` | 976 ms | 271.485 | `10fb16492e5f` |

Mevzuat sayfası sonraki dilim için okundu; burada yalnız alt bilgisindeki telif satırı kullanıldı (`docs/izinler/reklam-2026-12-24.md`, §4).

## robots.txt

Üç adres de kural dosyası yerine, **200 koduyla**, «sayfa bulunamadı» diyen bir HTML sayfası döndürdü. Sayfaların yazdığı:

| Site | Sayfanın yazdığı |
|---|---|
| `ticaret.gov.tr` | «404», «SAYFA BULUNAMADI» (başlığı «Internal Server Error») |
| `www.rekabet.gov.tr` | «Hata!», «Üzgünüz, aradığınız sayfa bulunamadı!» |
| `spk.gov.tr` | «404 İçerik Bulunamadı», «Sayfa Bulunamadı» |

Hiçbirinde `User-agent`, `Disallow` ya da `Crawl-delay` satırı yok. Manifestlere `robots: yok_404` yazıldı: dosya yok, yalnız sunucu bunu HTTP koduyla değil sayfanın metniyle söylüyor.

## Belgeler

Süreler yüklü bir geliştirme makinesinde üç koşunun en kısası ve en uzunudur.

| | Reklam Kurulu, 374 | Rekabet Kurulu, 26-40/1108-475 | SPK, 2026/92 |
|---|---|---|---|
| Sayfa | 147 | 11 | 6 |
| Karakter | 376.779 | 26.971 | 17.903 |
| PDF'ten metne çevirme | 2,5–3,3 sn | 0,8–1,1 sn | 0,2–0,7 sn |
| Bozuk ya da ayrık harf | 0 | 0 | 0 |
| Belge kendi numarasını yazıyor mu | evet | evet | evet |

- **Reklam:** bültende 162 karar var. Workers çalışma zamanında (yerel, üç koşu) çevirme 3,0, 1,4 ve 1,2 sn; kararlara bölme ve ad maskesi 0,6–0,8 sn sürdü. Kararların 73'ünde tarafın adı görünür (hepsi şirket), 88'inde `[taraf]` yazar, birinde taraf okunamadı. 158 kararın metni verilir, 4'ününki verilmez.
- **Rekabet:** her sayfanın başında yinelenen karar sayısı ve sayfa numarası metinden atılır; başka satır değişmez.
- **SPK:** yaptırımların kendi başlığı var, ama duyuru bölümü de kişilere konan işlem yasağını adlarıyla yazıyor. Başlığa bakarak ayıklamak güvenilir değildir: manifest `metin: yok` der, yalnız künye ve resmî bağlantı verilir.

## Kanaryanın karşılığı

Kanarya her kaynağın liste sayfasını ister. 23 Aralık'ta kaydedilen gerçek sayfalar 24 Aralık'ta uyarlayıcıyla ağsız okundu:

| | Eşik (`beklenen_en_az`) | Okunan satır | Tarihi okunan | Toplam | Biçim kayması uyarısı |
|---|---|---|---|---|---|
| Reklam | 200 | 225 (150–374, hepsi tekil) | 176 | 225 | yok |
| Rekabet | 10 | 10 | 10 | 10.585 | yok |
| SPK | 1 | 30 | 30 | en az 30 (sayfa dolu) | yok |

- Reklam'da 148 bültenin metni okunabilir biçimdedir (PDF ya da DOCX), 77'si eski `.doc` ya da zip'tir: onların yalnız bağlantısı verilir. Tarihi okunmayan 49 satırda tarih sayfada da yazmıyor.
- 23 Aralık raporu SPK için 32 bülten yazar: o sayı kalıba uyan bağlantılardır, ikisi bülten satırı değildir.

## Ölçülmeyenler

- DOCX biçimindeki Reklam bülteni (okunabilir 148 bültenin 109'u) ve eski `.doc` dosyaları.
- Her kurumdan yalnız bir belge okundu: öbür bültenlerin ve kararların düzeni farklı olabilir.
- SPK'nın 2025 öncesi yıl sayfaları ve metin katmanı olmayan Rekabet kararları (21 Aralık araştırması 12 PDF yazar).
- İkinci liste sayfası, Rekabet sitesinin kendi araması, art arda isteklerde sitelerin tutumu.
- Cloudflare'de geçen işlemci süresi ve bellek; üç bültenlik konu taramasının canlı süresi.
- Kullanım koşulları: sitelerin koşul sayfaları aranmadı. Okunan sayfaların altında üç sitede de genel bir hak saklama satırı var; koşul ya da yasal uyarı sayfasına bağlantı yok. 21 Aralık 2026 araştırmasında Reklam Kurulu ve Rekabet Kurumu için ayrı bir koşul ya da telif sayfası bulunamamış ya da okunamamıştı; SPK'da yalnız veri ucunun koşulu aranmıştı (izin belgeleri, §4).
