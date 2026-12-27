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
/** Arşiv kaydı taşımıyor ya da o türü hiç tutmuyor: ikisinde de yokluk kanıtı yoktur. */
export const ARSIVDEN_GELMEDI = "arşivden sonuç gelmedi, canlıda olabilir";
