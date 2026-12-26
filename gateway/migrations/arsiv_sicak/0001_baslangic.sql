-- Arşiv sıcak katmanı (D1 `arsiv-sicak`, bağlama ARSIV_SICAK): belge, parça, FTS5, kota sayaçları, iş durumu.
-- Spec: docs/superpowers/specs/2026-12-20-arsiv-temeli-design.md §5.2, §5.3, §8.1. Ölçüm: docs/olcum/arsiv-gorev0-2026-12.md §8.
-- Sütun adları bağlayıcıdır (plan Görev 4); sabit kümeleri gateway/src/arsiv/tipler.ts ile aynıdır (test/arsiv/sema.workers.test.ts ikisini karşılaştırır).
-- Dizin sayısı yazma ölçümüne göre sınırlıdır: D1 her ikincil dizin girdisini ayrı yazılmış satır sayar (parça 3, belge 2 satır).

CREATE TABLE belge (
  kimlik TEXT PRIMARY KEY,
  tur TEXT NOT NULL CHECK (tur IN ('mevzuat', 'karar', 'rg')),
  kaynak TEXT NOT NULL,
  -- KaynakKolu: arşivden dönen belgenin hangi koldan geldiği.
  kaynak_kolu TEXT NOT NULL CHECK (kaynak_kolu IN ('canli', 'arsiv_sicak', 'arsiv_soguk', 'arsiv_tohum')),
  kunye_json TEXT NOT NULL,
  -- Tamlik: 'kismi' belge asla tam diye dönmez (spec §5.7).
  tamlik TEXT NOT NULL CHECK (tamlik IN ('tam', 'kismi')),
  alinma_zamani TEXT NOT NULL,
  ham_sha256 TEXT,
  dedupe_anahtari TEXT,
  es_kimlikler_json TEXT NOT NULL DEFAULT '[]',
  -- IndeksDurumu: 'vektor_bekliyor' belge FTS'te bulunur, anlam aramasında bulunmaz; gece Cron'u yeniden kuyruğa atar.
  indeks_durumu TEXT NOT NULL CHECK (indeks_durumu IN ('vektor_bekliyor', 'tamam', 'yalniz_fts')),
  -- Parçaların hangi kökleyici sürümüyle indekslendiği (normal.ts KOKLEYICI_SURUMU); sürüm değişirse yeniden indeksleme gerekir.
  kokleyici TEXT NOT NULL,
  kaynak_veri TEXT
);

-- Aynı karar/belge tek kayıtta toplanır (spec §5.2 Dedupe); anahtarı olmayan belgeler dizine girmez.
CREATE UNIQUE INDEX belge_dedupe ON belge(dedupe_anahtari) WHERE dedupe_anahtari IS NOT NULL;

CREATE TABLE parca (
  rowid INTEGER PRIMARY KEY,
  belge_kimlik TEXT NOT NULL,
  -- 0 tabanlı, bitişik sıra (parcala.ts).
  sira INTEGER NOT NULL,
  madde_no TEXT,
  ham TEXT NOT NULL,
  normal TEXT NOT NULL,
  kok TEXT NOT NULL,
  UNIQUE (belge_kimlik, sira)
);

-- FTS5 dış içerikli (external content) tablo: metin `parca`da durur, dizin burada. `tokenchars '_'`: `madde_5` / `kanun_6098` tek belirteç kalır
-- (normal.ts bu biçimleri üretir). `remove_diacritics 0`: ç ğ ı ö ş ü korunur. Sorgu sıralaması: ORDER BY bm25(parca_fts) (normal.ts FTS_SIRALAMA).
CREATE VIRTUAL TABLE parca_fts USING fts5(
  normal,
  kok,
  content = 'parca',
  content_rowid = 'rowid',
  tokenize = 'unicode61 remove_diacritics 0 tokenchars ''_'''
);

-- `parca` ile `parca_fts`'i senkron tutan tetikleyiciler (FTS5 belgesi, "External Content Tables" bölümündeki biçim).
-- DİKKAT: `parca` üzerinde ASLA `INSERT OR REPLACE` (ya da `REPLACE INTO`) kullanmayın. REPLACE çakışan satırı silerken DELETE tetikleyicisini çalıştırmaz (D1'de
-- `PRAGMA recursive_triggers` açılamaz), eski satırın FTS girdisi artık kalır ve dizin bozulur. Bunun yerine `INSERT … ON CONFLICT (belge_kimlik, sira) DO UPDATE …`
-- (UPDATE tetikleyicisini çalıştırır) ya da önce DELETE, sonra INSERT kullanın.
CREATE TRIGGER parca_fts_ekle AFTER INSERT ON parca BEGIN
  INSERT INTO parca_fts (rowid, normal, kok) VALUES (new.rowid, new.normal, new.kok);
END;

CREATE TRIGGER parca_fts_sil AFTER DELETE ON parca BEGIN
  INSERT INTO parca_fts (parca_fts, rowid, normal, kok) VALUES ('delete', old.rowid, old.normal, old.kok);
END;

-- Yalnız dizinlenen sütunlar değişirse çalışır: `madde_no` gibi başka bir sütunun güncellenmesi FTS satırı yazımıyla D1 yazma kotasını harcamaz.
CREATE TRIGGER parca_fts_guncelle AFTER UPDATE OF normal, kok ON parca BEGIN
  INSERT INTO parca_fts (parca_fts, rowid, normal, kok) VALUES ('delete', old.rowid, old.normal, old.kok);
  INSERT INTO parca_fts (rowid, normal, kok) VALUES (new.rowid, new.normal, new.kok);
END;

-- Harcama sayaçları (kota.ts). Satırlar ilk kullanımda oluşur. TAVAN BURADA TUTULMAZ: kodda durur (tipler.ts, kota.ts KOTA_TAVANLARI), böylece eskimiş bir tavan olamaz.
-- `donem_bas`: akış kalemlerinde (d1_yazilan_satir, vektor_sorgu_gunluk) içinde bulunulan dönemin başı (UTC ISO), dönem değişince `kullanilan` sıfırlanır.
-- Stok kalemlerinde (vektor_saklanan, r2_bayt) sabit "başlangıçtan beri" değeridir ve hiç sıfırlanmaz.
CREATE TABLE kota (
  kalem TEXT PRIMARY KEY,
  donem_bas TEXT NOT NULL,
  kullanilan INTEGER NOT NULL
);

-- Uzun işlerin ilerlemesi (tohum, takip, gece Cron'u): ad → JSON.
CREATE TABLE is_durumu (
  ad TEXT PRIMARY KEY,
  deger_json TEXT NOT NULL,
  guncelleme TEXT NOT NULL
);
