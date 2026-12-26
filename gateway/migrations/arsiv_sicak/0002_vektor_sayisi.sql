-- Görev 5: belge başına Vectorize'da şu an SAKLANAN vektör sayısı. `kota.vektor_saklanan` sayacının belge bazındaki kaynağıdır (sayaç = belgelerin toplamı, silinen ya da
-- yeniden dizinlenen belgenin farkı `kotaIade` ile geri verilir): `vektorle` yeniden dizinlemede yalnız NET artışı ayırır ve artan eski vektörleri siler/iade eder.
-- 0 = vektörü yok (yeni belge, `yalniz_fts`, ya da vektör yazımı hiç tamamlanmadı). Dizinli DEĞİLDİR (dizin girdisi ayrı yazılmış satır sayılır, bkz. 0001).
ALTER TABLE belge ADD COLUMN vektor_sayisi INTEGER NOT NULL DEFAULT 0;
