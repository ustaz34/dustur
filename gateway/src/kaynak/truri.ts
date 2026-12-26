// `tr://` adres üreticileri (Python `adapters-tr/hukuk_tr/truri.py` karşılığı). Tek kaynak `contract/tr-uri.md` belgesidir.
//
// Üreticiler gateway'de ZATEN vardır (`../tr-uri.ts`: ayrıştırıcı + Python üreticilerinin harfi harfine karşılıkları; ortak örnekler
// `contract/fixtures/tr-uri/ornekler.json`). Burada ikinci bir gerçekleme YOKTUR: kaynak adaptörleri tek bir yoldan (`./truri`) alsın diye yeniden dışa aktarılır.
//
// Python'la (yeniden dışa aktarılan) TS üreticileri arasındaki farklar (`tr-uri.ts` değiştirilmez; adaptör yazanlar bilsin):
//
// - `kanun_uri` ve `rg_uri` Python'da çağıran hatasında `ValueError` fırlatır; TS `null` döner (kanun numarası rakam dizisi değilse; mükerrer < 1; sıra < 0). Adaptörlerde
//   Python'daki `try/except ValueError` → `null` denetimi olur (`tr_uri_uretilemedi` uyarısı).
// - `rgUri`'nin ilk parametresi Python `date` yerine `YYYY-AA-GG` DİZGESİDİR (takvimde var olan gün olmalı; değilse `null`).
// - `kanunUri` normalleşmiş kanun numarası `KANUN_NO_AZAMI_HANE` (9) haneyi aşarsa `null` döner; Python `kanun_uri` bu üst sınırı uygulamaz (sınırı çağıran
//   `kanun_no_normallestir` ile koyardı). Adaptörler her iki dilde de `kanunNoNormallestir` sonucuyla çağırır, fark gözlenmez.
// - Python `kanun_uri`'de dize olmayan `madde` sessizce kanun düzeyine iner; TS aynısını yapar.
// - Python `mulga_uri(no)` = TS `mevzuatUri("mulga", no)` (hata farkı `kanun_uri` ile aynıdır).

export { aymUri, kanunUri, kararUri, mevzuatUri, mulgaTuruMu, rgUri, slug } from "../tr-uri";
