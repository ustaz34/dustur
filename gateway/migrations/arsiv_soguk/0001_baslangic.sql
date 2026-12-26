-- Arşiv soğuk katmanı (D1 `arsiv-soguk`, bağlama ARSIV_SOGUK): 11M karar künyesi ve içe aktarma ilerlemesi. Karar metni D1'de DEĞİL, R2'de gzip paketlerindedir
-- (`paket`, `ofset`, `uzunluk`: tek karar = bir aralık okuması). Spec: docs/superpowers/specs/2026-12-20-arsiv-temeli-design.md §5.2, §5.5b.
-- Ölçüm: docs/olcum/arsiv-gorev0-2026-12.md §8: künye başına 5 satır yazılır (satır + birincil anahtar + 3 dizin), 349 bayt.
-- Dizin sayısı bu üçle sınırlıdır: her yeni dizin 11M künye için 11M ek satır yazımıdır (ayda 45M yazma tavanı).

CREATE TABLE kunye (
  corpus_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  daire TEXT NOT NULL,
  daire_normal TEXT NOT NULL,
  esas_no TEXT NOT NULL,
  karar_no TEXT,
  karar_tarihi TEXT,
  metin_uzunlugu INTEGER NOT NULL,
  maskeli_sayisi INTEGER NOT NULL,
  paket TEXT NOT NULL,
  ofset INTEGER NOT NULL,
  uzunluk INTEGER NOT NULL,
  raw_sha256 TEXT NOT NULL
);

CREATE INDEX kunye_daire_esas ON kunye(daire_normal, esas_no);
CREATE INDEX kunye_daire_karar ON kunye(daire_normal, karar_no);
-- (source, karar_tarihi) dizini yalnız `karar_tarihi` aralığı için de yeterlidir; ayrı bir (karar_tarihi) dizini açılmaz.
CREATE INDEX kunye_tarih ON kunye(source, karar_tarihi);

-- Hugging Face içe aktarmasının ilerlemesi: sabitlenmiş commit ve dosya başına satır grubu (Workflow adımı = bir satır grubu; tekrar çalıştırılabilir).
CREATE TABLE ice_aktarma (
  dosya TEXT PRIMARY KEY,
  hf_depo TEXT NOT NULL,
  hf_commit TEXT NOT NULL,
  dosya_sha256 TEXT,
  satir_grubu INTEGER NOT NULL,
  tamam INTEGER NOT NULL,
  guncelleme TEXT NOT NULL
);
