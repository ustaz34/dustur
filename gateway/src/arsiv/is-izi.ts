// Zamanlanmış işlerin izi: her iş bitince `is_durumu`na `is:<ad>` satırı yazar, `kaynak_saglik` eskiyen satırdan işin düştüğünü anlar (`saglik-uyarilari.ts`). Günlük satırı bunu karşılamaz: kimse okumayabilir.
//
// Satır: `{ilk_kosu, son_kosu, son_basari, sonuc: "tamam"|"dustu", hata_adi}`. `ilk_kosu` hiç değişmez: hiç başarmamış işin ömrü oradan sayılır. `son_basari` düşen koşuda korunur. `hata_adi` sabit bir addır (istisna sınıfı ya da işin kendi sonucu); hata iletisi yazılmaz.
// Yazma sayısı: gecede her iş bir satır, on dakikada bir koşan doldurma en çok saatte bir. `kota` sayacına eklenmez: günde ≈ 30 satır, öbür `is_durumu` yazımları gibi (`ice-aktarma/korpus.ts`, SAYILMAYAN YAZIMLAR).

import { istanbulZamani } from "../gun";

/** İş → ömrü (saat): son başarısı bundan eskiyse düşmüştür. 50: her gece koşan iş; bir gece düşerse iki başarının arası 48 saattir, uyarı ikinci düşmeyi bekler (tek düşme nottur). 36: on dakikada bir koşan doldurma. 51: günlük belge metni denemesi; 50'den büyüktür, izi hiç olmayan iş (yayından sonraki ilk gün) düşmüş sayılmaz. 840 (35 gün): ayda bir toplanan depo; her gece yoklanır, ayın ilk günlerinde ertelenebilir. */
export const ZAMANLI_ISLER = { gece_vektor: 50, vektor_doldurma: 36, takip: 50, nobet: 50, sinir_gunu: 50, kanarya: 50, metin_turu: 51, doktrin: 840, openaire: 840 } as const;
export type ZamanliIs = keyof typeof ZAMANLI_ISLER;

/** `is_durumu.ad` öneki. */
export const IS_IZI_ONEKI = "is:";

/** Doldurma aynı sonucu bundan sık yazmaz (bir saat; on dakikalık turun payı düşülür). */
const SEYREK_MS = 55 * 60_000;

/** İstisnanın sabit adı; ad biçiminde değilse `bilinmeyen` (ileti ad alanına konmuş olabilir). */
export const hataAdi = (e: unknown): string => (e instanceof Error && /^\w{1,40}$/.test(e.name) ? e.name : "bilinmeyen");

/**
 * Elle bozulmuş satırı (`yol`daki değerin türü `tur` değil) `bos` kayda çevirir; onarılmasaydı sonraki her yazım düşerdi. Sağlam satıra dokunmaz, yazım saymaz. Yazan deyimle aynı `batch`te koşar.
 */
export const onar = (db: D1Database, ad: string, bos: object, yol: string, tur: string): D1PreparedStatement =>
  db
    .prepare("UPDATE is_durumu SET deger_json = ?2, guncelleme = '' WHERE ad = ?1 AND iif(json_valid(deger_json), json_type(deger_json, ?3), '') IS NOT ?4")
    .bind(ad, JSON.stringify(bos), yol, tur);

/** Tek deyim: iki koşu üst üste binse de `son_basari` kaybolmaz. `?6`: bu andan sonra yazılmış satır, sonucu aynıysa, yeniden yazılmaz. */
const IZ_SQL = `INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, json_object('ilk_kosu', ?2, 'son_kosu', ?2, 'son_basari', ?3, 'sonuc', ?4, 'hata_adi', ?5), ?2)
ON CONFLICT (ad) DO UPDATE SET guncelleme = ?2, deger_json = json_set(excluded.deger_json, '$.ilk_kosu', coalesce(deger_json->>'ilk_kosu', ?2), '$.son_basari', coalesce(?3, deger_json->>'son_basari'))
WHERE guncelleme <= ?6 OR deger_json->>'sonuc' <> ?4`;

/** İşin izini yazar. `neden` null: başarı. Fırlatmaz: iz yazılamaması işi düşürmez. Veritabanı bağlı değilse yazmaz. */
export async function isIziYaz(db: D1Database | undefined, ad: ZamanliIs, neden: string | null, simdiMs: number): Promise<void> {
  const simdi = istanbulZamani(simdiMs);
  try {
    await db?.batch([
      onar(db, IS_IZI_ONEKI + ad, {}, "$", "object"),
      db
        .prepare(IZ_SQL)
        .bind(IS_IZI_ONEKI + ad, simdi, neden === null ? simdi : null, neden === null ? "tamam" : "dustu", neden, ad === "vektor_doldurma" ? istanbulZamani(simdiMs - SEYREK_MS) : "9999"),
    ]);
  } catch {
    console.error(JSON.stringify({ olay: "is_izi_yazilamadi", is: ad }));
  }
}
