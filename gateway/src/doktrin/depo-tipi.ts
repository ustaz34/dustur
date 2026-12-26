// Doktrin deposunun biçimi (tasarım 2026-12-23 §6.6): ayda bir yazılan tek R2 nesnesi (`ARSIV_PAKET`, gzip JSON) ve yanındaki ek nesneler (OpenAIRE). Makale özeti TUTULMAZ.

import type { DoktrinKunyesi } from "../tipler";

/** `kok`: başlığın `kokMetin(normalMetin(…))` hâli; arama bunda yapılır. */
export type DepoKaydi = DoktrinKunyesi & { kok: string };
export type DoktrinDeposu = { surum: 1; ay: string; toplanma_tarihi: string; kokleyici_surumu: string; eksik_dergiler: string[]; kayitlar: DepoKaydi[] };
/** Doktrin nesnelerinin ortak öneki. */
export const DOKTRIN_ONEKI = "doktrin/v1/";
/** Nesne anahtarı: önek + `<YYYY-AA>.json.gz`. */
export const DEPO_ONEKI = "doktrin/v1/kunye-";

/** Ek depo: OpenAIRE'nin bir yıl dilimi. `ay` dilimin en son toplandığı aydır, tazeliği o gösterir. `kayitlar` yeniden eskiye sıralıdır ve o günkü ana depoda bulunmayanlardır. */
export type EkDepo = Omit<DoktrinDeposu, "eksik_dergiler">;
/** Nesne anahtarı: önek + `<dilim>.json.gz`; her ay üstüne yazılır. */
export const EK_DEPO_ONEKI = "doktrin/v1/ek/openaire-";
