// Kanun numarasının arşivdeki kayıtları (tur 7, Q): güncel seri `tr://kanun/<no>` anahtarındadır, 1960 öncesi seri `bedesten_mevzuat:<id>` ile durur ve numarasından ancak künyesiyle bulunur (`kanun-seri.ts`).
//
// Numara → `tr://kanun/<no>` türetmesi yalnız güncel seri için doğrudur; numarayla ya da adla anılan kanunu arşivde arayan her yer (`mevzuat-kolu.ts`, `ara.ts` atıf araması) buraya sorar.
//
// Maliyet: güncel kayıt tek anahtar okumasıdır. 1960 öncesi kayıt `bedesten_mevzuat:` anahtar aralığında aranır (birkaç yüz künye); yalnız numara o serinin aralığındaysa ve güncel kayıt yoksa ya da numara
// ortaksa (`KAYNAKTA_ORTAK_NOLAR`) çalışır.
//
// Kanun dışı türler de (yönetmelik, tebliğ, KHK, CBK) kaynağın kimliğiyle durur; `tr://yonetmelik/<no>` aynı aralıktan numara ve türle bulunur (`numaraninKayitlari`, tur 23).

import { gorunmezsiz } from "../gorunmez";
import { KAYNAKTA_ORTAK_NOLAR } from "../ortak-numarali-kanunlar";
import { hedefTuruMu, type MevzuatHedefTuru } from "../mevzuat-turleri";
import { MevzuatKunye } from "../tipler";
import { kanunUri, slug } from "../tr-uri";
import type { ArsivBaglami } from "./baglam";
import { ESKI_SERI_KIMLIK_ONEKI, eskiSeriKanunuMu, kanunKaydiSunulur } from "./kanun-seri";

/** 1960 öncesi serinin son kanun numarası. */
export const ESKI_SERI_SON_NO = 7478;

export type KanunKaydi = { kimlik: string; ad: string };
/** Numaranın arşivdeki güncel ve 1960 öncesi kaydı. Bir seride numara tekildir; yine de iki eski kayıt çıkarsa hangisi olduğu bilinmez, `eski` boş kalır. */
export type NumaraKayitlari = { guncel: KanunKaydi | null; eski: KanunKaydi | null };

const adSozleri = (s: string): string[] => slug(s).split("-").filter((x) => !/^(?:ve|veya|ile)?$/.test(x));
/** Aynı sözcük, eki farklı olabilir: `teşkilat` ~ `teşkilatı`. */
const ayniSoz = (a: string, b: string): boolean => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));
/**
 * Numarayı iki seri de taşıyorsa `metin` hangisinin adını söylüyor? 1960 öncesi kanun ancak adının ilk iki sözcüğü yan yana yazılmışsa (`3201 sayılı Emniyet Teşkilat Kanunu`); güncel kanunda ilk sözcüğün ardından adının
 * herhangi bir sözcüğü yeter (`Memurların Yargılanması`). İkisi de ya da hiçbiri söylenmiyorsa `null`. Sözcükler tek tek sayılmaz: bu kanunların uzun adlarındaki `hakkında`, `ile ilgili`, `genel` her ifadede geçer
 * (`657 sayılı Kanun m. 4 hakkında` Harita Genel Müdürlüğü kanunu değildir). Yalnız sıra ve uyarı içindir, güncel kanun bununla elenmez.
 */
export function adiniSoyledigi(metin: string, { guncel, eski }: NumaraKayitlari): KanunKaydi | null {
  const sozler = adSozleri(metin);
  const yazili = (k: KanunKaydi | null, ardindaki: number): boolean => {
    const [ilk, ...kalan] = adSozleri(k?.ad ?? "");
    return ilk !== undefined && sozler.some((s, i) => ayniSoz(s, ilk) && i + 1 < sozler.length && kalan.slice(0, ardindaki).some((x) => ayniSoz(sozler[i + 1]!, x)));
  };
  const [g, e] = [yazili(guncel, Infinity), yazili(eski, 1)];
  return g === e ? null : g ? guncel : eski;
}

/**
 * Numaranın belge kimlikleri, öncelik sırasıyla (madde araması ve atıf araması buna uyar). Ortak numarada güncel kanun önce, 1960 öncesindeki ardında; yalnız `metin` 1960 öncesindekinin adını söylüyorsa sıra değişir. Arşivde
 * güncel kaydı bulunmayan ortak numaranın eski kaydı ancak adı söylenmişse verilir (`mevzuat_getir` yedeği gibi: hangi kanunun arandığı bilinmez).
 */
export function numaraSirasi(no: string, metin: string, kayit: NumaraKayitlari): string[] {
  const guncel = kayit.guncel?.kimlik ?? kanunUri(no);
  if (kayit.eski === null) return guncel === null ? [] : [guncel];
  if (!KAYNAKTA_ORTAK_NOLAR.has(no)) return [kayit.guncel?.kimlik ?? kayit.eski.kimlik];
  const eskisi = adiniSoyledigi(metin, kayit) === kayit.eski;
  if (kayit.guncel === null) return eskisi ? [kayit.eski.kimlik] : guncel === null ? [] : [guncel];
  return eskisi ? [kayit.eski.kimlik, kayit.guncel.kimlik] : [kayit.guncel.kimlik, kayit.eski.kimlik];
}

const GUNCEL_KAYIT_SQL = "SELECT kimlik, kunye_json FROM belge WHERE kimlik IN (SELECT value FROM json_each(?1)) AND tur = 'mevzuat'";
/** Aralığın üst sınırı `;`, `:`den sonraki karakterdir. */
const KAYIT_SQL = `SELECT kimlik, kunye_json FROM belge WHERE kimlik >= '${ESKI_SERI_KIMLIK_ONEKI}' AND kimlik < '${ESKI_SERI_KIMLIK_ONEKI.slice(0, -1)};' AND tur = 'mevzuat'
  AND json_extract(kunye_json, '$.mevzuat_no') IN (SELECT value FROM json_each(?1))`;
const ESKI_KAYIT_SQL = `${KAYIT_SQL} AND json_extract(kunye_json, '$.tertip') IS NOT NULL`;

type Satir = { kimlik: string; kunye_json: string };

async function oku(ab: ArsivBaglami, sql: string, degerler: readonly string[]): Promise<{ kimlik: string; k: MevzuatKunye }[]> {
  if (degerler.length === 0) return [];
  const { results } = await ab.env.ARSIV_SICAK.prepare(sql).bind(JSON.stringify(degerler)).all<Satir>();
  return results.flatMap(({ kimlik, kunye_json }) => {
    const k = MevzuatKunye.safeParse(JSON.parse(gorunmezsiz(kunye_json)));
    return k.success ? [{ kimlik, k: k.data }] : [];
  });
}

/** Kanun dışı türün (`tr://yonetmelik|teblig|khk|cbk/<no>`) arşivdeki kayıtları; numara bir türde tekil olmayabilir. D1 hatası çağırana çıkar. */
export async function numaraninKayitlari(ab: ArsivBaglami, no: string, tur: MevzuatHedefTuru): Promise<KanunKaydi[]> {
  return (await oku(ab, KAYIT_SQL, [no])).filter(({ k }) => hedefTuruMu(k.tur, tur)).map(({ kimlik, k }) => ({ kimlik, ad: k.ad }));
}

/** `nolar` (baştaki sıfırsız kanun numaraları) → arşivdeki kayıtlar; her numara için bir girdi döner. D1 hatası çağırana çıkar. */
export async function numaraninKanunlari(ab: ArsivBaglami, nolar: readonly string[]): Promise<Map<string, NumaraKayitlari>> {
  const cikti = new Map<string, NumaraKayitlari>(nolar.map((no) => [no, { guncel: null, eski: null }]));
  for (const { kimlik, k } of await oku(ab, GUNCEL_KAYIT_SQL, nolar.flatMap((no) => kanunUri(no) ?? []))) {
    const kayit = nolar.find((no) => kanunUri(no) === kimlik);
    if (kayit !== undefined && kanunKaydiSunulur(kimlik, k)) cikti.get(kayit)!.guncel = { kimlik, ad: k.ad };
  }
  const eskiler = (await oku(ab, ESKI_KAYIT_SQL, nolar.filter((no) => Number(no) <= ESKI_SERI_SON_NO && (cikti.get(no)!.guncel === null || KAYNAKTA_ORTAK_NOLAR.has(no))))).filter(({ k }) => eskiSeriKanunuMu(k));
  for (const no of nolar) {
    const [ilk, ...oburleri] = eskiler.filter(({ k }) => k.mevzuat_no === no);
    if (ilk !== undefined && oburleri.length === 0) cikti.get(no)!.eski = { kimlik: ilk.kimlik, ad: ilk.k.ad };
  }
  return cikti;
}
