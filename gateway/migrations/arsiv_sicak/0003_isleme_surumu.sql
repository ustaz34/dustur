-- Görev 5 düzeltme turu 1: metin işleme hattının (maskeleme, satır hazırlığı, parçalama) sürümü (`ISLEME_SURUMU`, src/arsiv/sicak-depo.ts).
-- "Özdeş belge" kararına girer: sürüm değişince aynı `ham_sha256`li belge yeniden işlenir. Eski satırlar 0 sayılır ve ilk yeniden yazımda bir kez yeniden işlenir.
ALTER TABLE belge ADD COLUMN isleme_surumu INTEGER NOT NULL DEFAULT 0;
