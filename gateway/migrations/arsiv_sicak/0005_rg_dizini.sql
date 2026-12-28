-- Resmî Gazete yönetmelik/tebliğ dizini (`src/arsiv/rg-dizini.ts`): `mevzuat_getir`, metne işlenmiş son değişiklikten sonraki günlerin listelerine bakılıp bakılmadığını buradan söyler.
-- `rg_sayfa`: hangi fihrist sayfasına bakıldı (`mukerrer` 0 = günün ana sayısı). `tam`: sayfanın bütün kalemleri okundu; `eksik`: tanınmayan bağlantı, sonuç tavanı ya da bilinen ama henüz
-- okunmamış mükerrer (yer tutucu satır, `kalem` NULL); `yok`: 404, o gün gazete yok. `okundu` İstanbul zamanıdır: gün bitmeden okunan sayfa (`substr(okundu,1,10) <= gun`) bakılmış sayılmaz.
CREATE TABLE rg_sayfa (
  gun TEXT NOT NULL,
  mukerrer INTEGER NOT NULL DEFAULT 0,
  durum TEXT NOT NULL CHECK (durum IN ('tam', 'eksik', 'yok')),
  kalem INTEGER,
  okundu TEXT NOT NULL,
  PRIMARY KEY (gun, mukerrer)
) WITHOUT ROWID;

-- Yalnız yönetmelik ve tebliğ kalemleri (ve onları değiştiren/kaldıran başlıklar). Kişi adı taşıyabilen kalemler yazılmaz. `duz`: ASCII'ye katlanmış, sözcükleri tek boşlukla ayrık başlık.
CREATE TABLE rg_baslik (
  gun TEXT NOT NULL,
  mukerrer INTEGER NOT NULL DEFAULT 0,
  sira INTEGER NOT NULL,
  baslik TEXT NOT NULL,
  duz TEXT NOT NULL,
  PRIMARY KEY (gun, mukerrer, sira)
) WITHOUT ROWID;
