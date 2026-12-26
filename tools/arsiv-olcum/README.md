# Arşiv Görev 0 ölçüm araçları (atılabilir)

Bu dizin, arşiv kurulmadan önceki ölçümün ve maliyet hesabının araçlarıdır. Sonuçlar ve kararlar
`docs/olcum/arsiv-gorev0-2026-12.md` içindedir. Araçlar **üretim kodu değildir**: gateway'in `arsiv/` modüllerini yeniden yazmadan
(esbuild ile paketleyerek) çağırır; ölçüm bitince geçici bulut kaynakları silinir (`kosu.mjs temizle`).

## Kurallar (denetçi için)

- Korpus (`mrfg/turkish-court-decisions`, commit `e906217…`) ve tohum veri (`Deniz1923/turk-hukuku-endeksi`, commit `2dc6169…`) **sabit commit'e** sabitlenir.
  Parquet yalnız HTTP `Range` istekleriyle okunur (altbilgi + gereken sütun/satır grupları); 5,5 GB'ın tamamı indirilmez. HF'ye istekler **tek tek** (seri) atılır.
- Bedesten/AYM resmî-bağlantı yoklaması (`/link`) yalnız ölçüm Worker'ından (Cloudflare çıkışı) yapılır, kaynak başına ≤ 5 istek, istekler arası ≥ 3,5 sn, dürüst
  `User-Agent` (proje iletişim adresi `OLCUM_UA_ILETISIM` ortam değişkeninden gelir; boşsa hiçbir istek atılmaz). Cumhurbaşkanlığı siteleri
  (mevzuat.gov.tr, resmigazete.gov.tr) bu makineden **hiç** çağrılmaz.
- Depoya hesap kimliği, alt alan adı, e-posta, anahtar yazılmaz. Gerçek kaynak kimlikleri ve Worker adresi/anahtarı yalnız git dışı
  `.durum/yerel.json` ve `olcum-worker/wrangler.yerel.jsonc` içindedir. Depodaki `wrangler.jsonc` yer tutuculudur.
- Sorgu metni, belge metni ve kişisel veri günlüğe yazılmaz. Ara çıktılar (`.durum/`) git dışıdır.
- Harcama tavanı: görev toplamı ≤ 2 USD, gömme modeli başına ≤ 40M gömülen token. Gömmeden önce token tahmini günlüğe yazılır.

## Ön koşul

```
cd tools/arsiv-olcum && npm ci
wrangler login            # gateway/node_modules/wrangler kullanılır (lib/wrangler.mjs)
```

## Adımlar (sırayla)

| Adım | Ne yapar |
|---|---|
| `satir-gruplari` | 30 Parquet dosyasının altbilgisi → satır grubu boyutları (`.durum/satir-gruplari.json`) |
| `mevzuat-varlik`, `aym-varlik`, `yargitay-varlik` | 50 altın `beklenen` belgesinin korpus/tohum veride var olduğunu doğrular (yalnız varlık; arama sonucu yok) |
| `veri-hazirla` | İndeks belge kümesi: altın 50 belge + AYM örneklemi + rastgele çeldirici → `parcala` → `.durum/parcalar.jsonl` |
| `kaynak-kur` | Geçici D1 ×2, Vectorize ×3 oluşturur; yerel Worker yapılandırması |
| `dagit [--link]` | Ölçüm Worker'ını dağıtır, `OLCUM_ANAHTAR` sırrını koyar |
| `d1-yaz` | Parçaları FTS5 kolları ile D1'e yazar (3 kök kolu: snowball/hafif/yok) |
| `gomme-kalibrasyon`, `vektor-yaz <gemma\|bge>`, `vektor-bekle <n>` | Gömme + Vectorize yazımı (768/256-d gemma, 1024-d bge-m3) |
| `ara` → `hesapla` → `rerank-calistir` → `hesapla` → `eslilik` | 50 soru; recall@10/MRR; kavram alt kümesi; hibrit RRF; reranker; eşli kazanç/kayıp |
| `yazma-olc`, `yazma-dogrula` | Planlanan şemada D1 `rows_written` ölçümü (10k FTS parçası + 100k künye) |
| `bellek-dene` | Worker içinde Parquet satır grubunu pencereli okuma (Workflow mu Container mı kararı) |
| `maliyet`, `sonuc-derle` | Ölçülen sayıları üretim ölçeğine çarpar (`.durum/maliyet.json`); depoya girecek metinsiz sonuç dosyasını derler |
| `temizle` | Bütün `arsiv-olcum*` kaynaklarını siler ve `wrangler … list` çıktısıyla kanıtlar (`.durum/temizlik-kaniti.txt`). D1 silmeleri gerçek kimlikli yerel yapılandırmayla (`-c wrangler.yerel.jsonc`) yapılır; depodaki yer tutuculu dosya D1'i silemez |

## Yeniden üretim notu

Rastgele seçimler sabit tohumlu (`lib/rastgele.mjs`, tohum 20261220). Soru kümesi donmuştur (`contract/fixtures/arsiv-degerlendirme.json`); ölçüm bu
kümeyi **değiştirmez**. Sonuç dosyası (metin içermez): `docs/olcum/arsiv-gorev0-2026-12-sonuclar.json`.
