// Dört denemede bitmeyen arşiv iletilerinin kalıcı izi: `is_durumu` `kuyruk_olu_iletiler`. Ölü ileti kuyruğunun tüketicisi yoktur, iletiler saklama süresi dolunca düşer; geriye bu kayıt kalır (`kaynak_saglik` notu).
//
// Satır: `{sebepler: {<sebep>: n}, son: [{kimlik, tur, sebep, zaman}]}`; `son` en çok `OLU_ILETI_AZAMI`, sayılar eksilmez. Bozulup onarılan satır `sifirlandi: <zaman>` taşır: sayılar o andan beridir. Sebep sabit addır; belge metni, künye ve hata iletisi yazılmaz.
// D1 yazılamıyorsa iz de yazılamaz (ileti belki tam da bu yüzden düşmüştür): o zaman yalnız günlük satırı kalır.

import { istanbulZamani } from "../gun";
import type { Sebep } from "../tipler";
import { onar } from "./is-izi";
import type { VektorAsamasi } from "./vektor";

/** `is_durumu.ad`. */
export const OLU_ILETILER_ADI = "kuyruk_olu_iletiler";
export const OLU_ILETI_AZAMI = 50;
/** İletinin neden bitmediği: sabit liste. Adı olmayan hata (R2, D1: `Error`) çıktığı adımla adlandırılır. */
export type OluSebep =
  | "ileti_gecersiz"
  | "ham_anahtari_gecersiz"
  | "ham_yok"
  | "ham_cok_buyuk"
  | "ham_okunamadi"
  | "ham_metin_cikaricisi_yok"
  | "metin_cikarilamadi"
  | "arsive_yazilamadi"
  | `adaptor:${Sebep}`
  | `vektor_hatasi:${VektorAsamasi}`;
/** `kimlik` süzülmüş belge kimliğidir; `tur` ve `kimlik` çözülemeyen iletide null. */
export type OluIleti = { kimlik: string | null; tur: "okuma" | "vektor" | null; sebep: OluSebep };

/** Tek deyim: aynı anda koşan tüketiciler birbirinin kaydını ezmez. `?5`: nedenin sayacının JSON yolu. */
const EKLE_SQL = `INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, json_object('sebepler', json_object(?2, 1), 'son', json_array(json(?3))), ?4)
ON CONFLICT (ad) DO UPDATE SET guncelleme = ?4, deger_json = json_set(json_insert(iif(json_array_length(deger_json, '$.son') < ${OLU_ILETI_AZAMI}, deger_json, json_remove(deger_json, '$.son[0]')), '$.son[#]', json(?3)), ?5, coalesce(deger_json->>?5, 0) + 1)`;

/** Partinin ölü iletilerini kayda ekler (ileti başına bir satır yazımı). Fırlatmaz: iz yazılamaması iletinin yeniden denenmesini engellemez. */
export async function oluIletileriYaz(db: D1Database, yeniler: readonly OluIleti[], simdi: Date): Promise<void> {
  if (yeniler.length === 0) return;
  const zaman = istanbulZamani(simdi);
  try {
    await db.batch([
      onar(db, OLU_ILETILER_ADI, { sifirlandi: zaman, sebepler: {}, son: [] }, "$.son", "array"),
      ...yeniler.map((y) => db.prepare(EKLE_SQL).bind(OLU_ILETILER_ADI, y.sebep, JSON.stringify({ ...y, zaman }), zaman, `$.sebepler."${y.sebep}"`)),
    ]);
  } catch {
    console.error(JSON.stringify({ olay: "olu_ileti_izi_yazilamadi", adet: yeniler.length }));
  }
}
