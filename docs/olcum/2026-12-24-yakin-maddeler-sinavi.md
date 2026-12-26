# `yakin_maddeler`: canlı kabul ölçümü (24 Aralık 2026)

Ölçülen: `mevzuat_ara`nın konu aramasına eklenen `yakin_maddeler` listesi, konu sözlüğü ve `kanun_dili` alanı. Önceki sürüm `3fc31957`, yeni sürüm `f32d66d8` (21.40'ta yayımlandı). Bütün çağrılar canlı kapıya, art arda ve en az 5 saniye arayla yapıldı. Hukukçu denetimi yoktur; doğru maddeler ölçümden önce kanun metninden yazıldı.

## Düzen

- **Mühürlü küme:** 60 konu. Kod ve sözlük dondurulana kadar açılmadı; uygulayan ve inceleyen ajanlar görmedi. Sonuca bakılarak hiçbir ayar yapılmadı.
- **Kanundaki adlar:** `kanun_dili`ne yazılan adları, yalnız konuları gören ayrı bir ajan kendi bilgisinden yazdı. 60 konunun 45'ine ad yazdı, 15'ini boş bıraktı.
- **164 konu:** sözlük hazırlanırken bilinen kümedir. Yalnız gerileme, boyut ve maliyet ölçüsüdür; «doğru madde yanıtta» sayısı bağımsız kanıt sayılmaz.

## Sonuç

| Ölçü | Geçme sınırı | Önce | Sonra | Durum |
|---|---|---|---|---|
| 60 konu, konu + kanundaki ad: doğru madde yanıtta | ≥ 5 artış, eksilen 0 | 33 | **57** | geçti (eksilen 0) |
| 60 konu, yalnız konu: doğru madde yanıtta | (ayrıca yazılır) | 33 | 37 | eksilen 0 |
| 60 konu, sözlüğün eklediği yanlış madde | en çok 1 konu | – | 0 | geçti |
| 164 konu, `sonuclar`da ilk beşte doğru madde | önceden doğru olanların hiçbiri düşmez | 135 | 135 | geçti (düşen 0) |
| `kira tespit davası` | 6098 m.344 görünür | yok | var | geçti |
| 164 konu, ortanca yanıt uzunluğu | ≤ 12.810 karakter | 11.646 | 12.706 | geçti |
| 164 konu, `fts_rows_read` ortancası | ≤ 148.277 | 134.798 | 143.782 | geçti |
| `kanun_ici_hata` | 0 | – | 0 | geçti |

164 konunun hepsinde yanıt geldi; ortanca süre iki sürümde de 4 saniye, `fts_ms` ortancası 98 → 106.

## Ne işe yaradı

- 60 konuda kazanılan 24 maddenin 21'ini ajanın yazdığı kanundaki ad, 3'ünü sözlük getirdi. Ad yazılmayınca kazanç 4'tür (3 sözlük, 1 aynı kanunun öbür maddeleri).
- Doğru madde kazanılan konularda yalnız `yakin_maddeler`dedir: `sonuclar`ın içeriği ve sırası değişmedi.
- 60 konunun 3'ünde doğru madde yanıtta yoktur.

## «Yanlış madde» hükmü

Sözlük mühürlü kümede 5 konuda madde yazdı; ikisinde anahtarda olmayan madde vardı. Hükmü, ölçümün amacını bilmeyen ayrı bir ajan kanun metnini okuyarak verdi: 6098 m.345 ilgili; 6098 m.179 ve m.180 komşu (doğru madde m.182 de listede); 2577 m.11 ilgili. Aynı ajanın uyarısı: «zımni ret» girişi 2577 m.11'in yanında m.10'u da göstermeli; ilk kez işlem istenen başvuruda geçmiş süre düşülmez. Sonraki sözlük turuna yazıldı.

## Sınırlar

- Ölçüm maddenin yanıtta bulunup bulunmadığına bakar; ajanın onu açıp doğru kullandığını göstermez.
- Kanundaki adları yazan ajan bu işi tek başına, konu listesine bakarak yaptı; gerçek kullanımda ajan alanı boş bırakabilir.
- Madde başlıkları 15 Aralık 2026 günlü metindendir.
