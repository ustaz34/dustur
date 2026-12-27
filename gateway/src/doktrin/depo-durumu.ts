// Makale deposunun günü ve eksikleri: eski depo, son kayıtları alınamayan dergi, eksik ya da eski OpenAIRE dilimi. Aramanın boş dönmesi bunlar yüzünden olabilir.
// `ara.ts` okuduğu depodan (`karsi_tez_tara` yalnız eksik varsa söyler), `kaynak_saglik` nesne listesinden bakar: orada depo açılmaz, D1'e yazılmaz.

import { gunFarki, istanbulZamani } from "../gun";
import { DOKTRIN_ONEKI } from "./depo-tipi";
import { ekDepoAnahtari, OPENAIRE_DILIMLERI, type OpenaireDilimi } from "./openaire";

/** Ayda bir yenilenen deponun olağan yaşı ayın 8'ine dek uzar (`topla.ts` `ERTELEME_GUNU`); bundan eskisi aksamadır. */
export const DEPO_ESKI_GUN = 45;

export type DepoDurumu = {
  /** Ana deponun günü; okunamıyorsa null. */
  tarih: string | null;
  /** Son toplamada alınamayan dergi sayısı; bilinmiyorsa null. */
  eksikDergi: number | null;
  /** Okunabilen dilimlerin nesne adı (`ekDepoAnahtari`) → günü. */
  dilimler: ReadonlyMap<string, string>;
};

/** Nesne adlarından en yeni aylık depo (`DEPO_ONEKI` + `<YYYY-AA>.json.gz`). */
export const sonDepoAnahtari = (anahtarlar: readonly string[]): string | undefined => anahtarlar.filter((k) => /\/kunye-\d{4}-\d\d\.json\.gz$/.test(k)).sort().at(-1);

/** Eksiklerin kısa sözleri; eksik yoksa boş. Yeni yılın dilimi yıl başladıktan `DEPO_ESKI_GUN` gün sonra beklenir: önce toplanacak kayıt da yoktur. */
export function depoEksikleri(d: DepoDurumu, bugun: string, dilimler: readonly OpenaireDilimi[] = OPENAIRE_DILIMLERI): string[] {
  const beklenen = dilimler.filter((x) => gunFarki(`${x.bas}-01-01`, bugun) >= DEPO_ESKI_GUN);
  const eksik = beklenen.filter((x) => !(gunFarki(d.dilimler.get(ekDepoAnahtari(x)) ?? "", bugun) <= DEPO_ESKI_GUN)).length;
  return [
    ...(d.tarih !== null && gunFarki(d.tarih, bugun) > DEPO_ESKI_GUN ? [`${gunFarki(d.tarih, bugun)} gündür yenilenmedi`] : []),
    ...((d.eksikDergi ?? 0) > 0 ? [`${d.eksikDergi} derginin son kayıtları yok`] : []),
    ...(eksik > 0 ? [`OpenAIRE'nin ${eksik}/${beklenen.length} yıl dilimi yok ya da eski`] : []),
  ];
}

/** `kaynak_saglik` notu; depo açılmaz, tek R2 listelemesi. Eksik dergi sayısı nesnenin üst verisindedir (`topla.ts`), onu taşımayan eski depoda bilinmez. */
export async function doktrinDurumNotu(kova: R2Bucket, bugun: string): Promise<string> {
  const { objects } = await kova.list({ prefix: DOKTRIN_ONEKI, include: ["customMetadata"] });
  const anahtar = sonDepoAnahtari(objects.map((o) => o.key));
  const ana = objects.find((o) => o.key === anahtar);
  if (ana === undefined) return "Makale deposu henüz toplanmadı.";
  const gunu = (o: R2Object): string => istanbulZamani(o.uploaded).slice(0, 10);
  const sayi = ana.customMetadata?.eksik_dergi;
  const eksikDergi = sayi === undefined ? null : Number(sayi);
  const sozler = [`Makale deposu ${gunu(ana)} tarihli`, ...depoEksikleri({ tarih: gunu(ana), eksikDergi, dilimler: new Map(objects.map((o) => [o.key, gunu(o)])) }, bugun), ...(eksikDergi === null ? ["eksik dergi bilinmiyor"] : [])];
  return `${sozler.join("; ")}.`;
}
