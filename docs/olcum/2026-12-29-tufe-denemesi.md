# TÜFE oranları denemesi (29 Aralık 2026, 2026-12-29)

Amaç: «kiraya en fazla ne kadar zam yapabilirim?» sorusunda TBK m.344'ün kuralının yanında oranı da verebilmek.

## Kaynak sayfa

`https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB+TR/Main+Menu/Istatistikler/Enflasyon+Verileri/Tuketici+Fiyatlari`

- 29 Aralık 2026 10.45, Cloudflare çıkışından: HTTP 200, 97.158 bayt.
- Tek tablo: `Ay-Yıl`, `TÜFE (Yıllık % Değişim)`, `TÜFE (Aylık % Değişim)`; satır `AA-YYYY`, sayılar noktalı.
- 263 ay (2005-01 … 2026-11), boşluk yok.

## Elenen yol

TÜİK veri portalı (`veriportali.tuik.gov.tr`) JavaScript uygulamasıdır; denenen iki uç 404 verdi, gerçek uç belgelenmemiş. Basın siteleri kaynak değildir.

## On iki aylık ortalama: hesap yöntemi

`oran(t) = Σ w(i)·y(t−i) / Σ w(i)`, `i = 0…11`; `y` yıllık % değişim, `w(i)` `t−i−12` ayının aylık değişimlerden zincirlenen endeksi.

Tablodaki ay verinin ayıdır ve izleyen ayın ilk günlerinde açıklanır: basında «Ocak 2026 kira artış oranı» Aralık 2025 verisidir, «Aralık 2026 kira artış oranı» Kasım 2026 verisidir (29 Aralık 2026'da haber aramasıyla doğrulandı). Sorguda kira sözü (kira, kiracı, kontrat, ev sahibi, mal sahibi) varsa yazılan ay kira ayı sayılır ve bir önceki ayın verisi verilir; `zam`, `sözleşme`, `yenile` tek başına kaydırmaz. Emin olunmayan sorgu süzülmez, liste en yeniden başlar ve bunu söyler.

Kaynağı gösterilebilen karşılaştırma beş aydır (basında yayımlanmış oranlar): 2024-11 60,45 · 2025-11 35,91 · 2025-12 34,88 · 2026-11 31,13 aynı; 2026-10 31,23, hesap 31,22.

Yöntem 39 aylık daha geniş bir listeyle seçildi, ama o listenin öbür 35 değerinin kaynağı gösterilemiyor: kanıt sayılmaz. O listede aylık değişimleri zincirleyip iki ortalamayı bölmek 15 ayda son haneyi tutturmadı (iki basamağa yuvarlanmış aylık değerlerin hatası birikir); seçilen yöntem ikisinde 0,01 eksik kaldı (2025-07, 2026-10).

## Ağsız okuma (kayıtlı sayfa, kapının kendi koduyla)

- 263 ay, kayma uyarısı yok.
- On iki aylık ortalama: 2026-11 → 31,13 · 2025-11 → 35,91 · 2024-11 → 60,45 · 2026-10 → 31,22 (basında 31,23) · 2025-07 → 41,12.
- İlk hesaplanabilen ay 2006-12; öncesindeki 23 ayda 24 aylık veri yoktur.
- Yıllık değer ile zincirden hesaplanan yıllık arasındaki en büyük fark 0,037 puan; eşik 0,1.

## Kalan

Canlıda ilk kez yayından sonraki kanaryada görülür.
