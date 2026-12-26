// zod'un `../locales/index.js`i yerine geçer (wrangler.jsonc `alias`).
//
// zod hata iletilerini 60'tan çok dilde taşır ve hepsini `z.locales` altında dışa aktarır: ≈258 KiB, üstelik açılışta. Kapı dil seçmez; zod İngilizceyi kendisi `../locales/en.js`ten kurar.
// Kapı bir gün `z.config(z.locales.tr())` gibi bir dil seçerse o dil buraya eklenir.

export { default as en } from "zod/v4/locales/en.js";
