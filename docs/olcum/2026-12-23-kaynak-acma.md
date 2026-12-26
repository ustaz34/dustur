# Resmî Gazete ve mevzuat.gov.tr: açma denemesi (2026-12-23)

Amaç: `resmi_gazete` ve `mevzuat_gov` kaynaklarının kanaryasını kaydedilmiş gerçek yanıtla doğrulamak (`docs/izinler/resmi_gazete-2026-12-21.md` ve `docs/izinler/mevzuat_gov-2026-12-21.md` §7).

**Yöntem.** `tools/olcum/deneme-kaynak-acma.mjs`, ölçüm Worker'ı üzerinden (Cloudflare çıkışı; Worker çıkış adresini denetler, Cloudflare değilse istek atmaz), dürüst `User-Agent`, her adrese tek istek, yeniden deneme yok, TLS doğrulaması açık. Ham baytlar depo dışında durur. Adaptörler bu baytlarla çevrimdışı koşuldu.

| Sıra | Hedef kimliği | Zaman (UTC) | HTTP | Süre | Bayt | sha256 öneki | CAPTCHA işareti |
|---|---|---|---|---|---|---|---|
| 1 | `rg_fihrist` (2026-12-18) | 16:16:54 | 200 `text/html` | 386 ms | 12.790 | `bd2ec7ef2e67` | yok |
| 2 | `mevzuat_gov_ara` («Türk Borçlar Kanunu», tür 1, `length` 10) | 16:17:01 | 200 `application/json` | 714 ms | 1.598 | `65d758cb818b` | yok |
| 3 | `rg_kalem_htm` (2026-12-18, sıra 1) | 16:17:10 | 200 `text/html` | 169 ms | 126.599 | `e68e5647784f` | yok |
| 4 | `mevzuat_gov_metin` (6698) | 16:17:17 | 200 `text/html` | 763 ms | 207.245 | `83115349f89e` | yok |

**Adaptörlerde bulunan iki fark (düzeltildi).**

- mevzuat.gov.tr arama yanıtında kanun adı `mevAdi` alanındadır; adaptör `mevzuatAdi` bekliyordu ve hiçbir kaydı okuyamazdı.
- Fihristte bazı kalemler yalnız PDF'tir (`YYYYMMDD-N.pdf`; o gün 13 kalemin 2'si) ve listeye girmiyordu. Başlıkların önündeki çizgi de atılıyor artık.

**Düzeltmeden sonra.**

- Fihrist: 14 öge (günün PDF'i ve 13 kalem). Kanaryanın beklediği alanlar (`tarih`, `baslik`, `url`, `tr_uri`) hepsinde dolu, uyarı yok.
- Arama: 2 kayıt (6098 ve 6101). Beklenen alanlar (`mevzuat_no`, `ad`, `tur`, `tertip`, `rg_tarihi`, `rg_sayisi`, `tr_uri`) ikisinde de dolu, uyarı yok (`filtre_yok_sayildi` ve `tertip_bilinmiyor` dahil).
- Kalem metni 46.937, kanun metni 48.625 karakter; bozuk karakter yok. 6698'in 33 maddesinin 33'ü ayıklandı.
- Testteki kayıtlar: arama yanıtı bütün, fihrist kişi adı taşımayan 6 kaleme indirilmiş hâliyle (`gateway/test/kaynak/olculen/`, `gateway/test/kaynak/adaptorler/gercek-yanit.test.ts`).

**Ölçülmeyenler.** Kanun dışındaki türler, `Icerik` ve `Tumu` araması, ikinci sayfa, mükerrer sayı, PDF kaleminin metni, kanaryanın gönderdiği `length` 3 değeri (denemede 10'du) ve art arda isteklerde sitenin tutumu.
