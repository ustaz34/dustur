-- Görev 8: içe aktarma kaydına `daire_normal_surumu` (src/arsiv/soguk.ts `DAIRE_NORMAL_SURUMU`). `kunye.daire_normal` içe aktarma anında `daireNormal` ile yazılır; kısaltma tablosu
-- değişirse (sürüm artar) o dosyanın eski sürümle yazılmış satırlarıyla yenileri karışmasın diye içe aktarma sürüm uyuşmazlığında DURUR (korpus.ts).
-- Boş (NULL): kayıt bu göçten önce açılmıştı; içe aktarma yalnız hiç grup yazılmamış (`satir_grubu = 0`) kaydın sürümünü doldurur.
ALTER TABLE ice_aktarma ADD COLUMN daire_normal_surumu TEXT;
