// `nereden`: ajan kararı ya da mevzuatı nereden okuyacağını seçer (Tur 21 G9). Alanın şeması ve ortak sözleri burada, uygulaması `araclar/nereden-zarfi.ts`tedir. Saf modüldür: `federasyon.ts` de içe aktarır.

import { z } from "zod";

/** `otomatik` alanın hiç yazılmamasıyla aynıdır: aracın kendi sırası. */
export const Nereden = z
  .enum(["otomatik", "arsiv", "canli"])
  .optional()
  .describe("Yazılmazsa araç seçer. arsiv: siteye sorulmaz, yeni kayıt eksik olabilir. canli: arşive bakılmaz (mevzuat konusunda madde gelmez), hız sınırı dardır.");

export const YALNIZ_ARSIV_NOTU = "yalnız arşivde arandı, canlı kaynağa sorulmadı";
/** Arşivin veritabanı yanıt vermedi: arandı da bulunamadı diye okunmasın. */
export const ARSIV_OKUNAMADI = "arşiv okunamadı; biraz sonra yeniden deneyin ya da nereden yazmadan canlıya sorun";
/** Arşivin okuma hakkı doldu, arama yapılmadı ya da yarım kaldı: «sonuç gelmedi» denmez. */
export const ARSIV_KOTASI_DOLU = "arşive tam bakılamadı (okuma hakkı doldu), kayıt orada olabilir; nereden yazmadan canlıya sorun";
/** Arşiv bu süzgeçle hiç aramadı: boş yanıt aranıp bulunamadı diye okunmasın. */
export const SUZGECLE_ARANAMADI = "arşiv bu süzgeçle aranamadı: esas ya da karar numarasını ekleyin, tarihi iki ucuyla yazın";
/** Arşivi bağlanmamış kurulum (kendi hesabına kuran kullanıcı): arıza değildir, yeniden denemek işe yaramaz. */
export const ARSIV_YOK_NOTU = "bu kurulumda arşiv yok, canlı kaynağa da sorulmadı: nereden yazmadan yeniden deneyin";
/** Arşiv kaydı taşımıyor ya da o türü hiç tutmuyor: ikisinde de yokluk kanıtı yoktur. */
export const ARSIVDEN_GELMEDI = "arşivden sonuç gelmedi, canlıda olabilir";
