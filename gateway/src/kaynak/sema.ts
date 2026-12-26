// İşçi istek gövdesi şemaları (Python `adapters-tr/hukuk_tr/sema.py` karşılığı): `contract/schemas/isci.schema.json` → `islemler.<kaynak>.<islem>`.
//
// Doğrulayıcılar çalışma zamanında DERLENMEZ (Workers `eval`/`new Function` yasaklar): `scripts/isci-sema.mjs` (`npm run isci-sema`) Ajv ile
// önceden üretir ve `src/uretilen/isci-dogrulayici.mjs`'e yazar (izlenir; sema.test.ts güncel olduğunu denetler).
//
// Kendi şeması olmayan kaynak ortak şema kullanır (`ortakSema`): manifestinde `veri` bloğu varsa `islemler.resmi_veri`, yoksa ve `genel_adaptor` taşıyorsa `islemler.liste_belge`. Kurum başına ayrı şema üretilen
// dosyayı büyütürdü. Adresi ve kimliği uyarlayıcı ayrıca manifestin kalıbıyla denetler.
//
// `pattern` ECMA-262 anlamıyla uygulanır (Python'da `ecma_kalibi` çevirisi gerekirdi): burada desenler zaten JS `RegExp`'idir, ayrıca çeviri yoktur.

import type { Dogrulayici } from "../uretilen/isci-dogrulayici.mjs";
import * as dogrulayicilar from "../uretilen/isci-dogrulayici.mjs";

export type { Dogrulayici };

/** Bir işlemin gövde şeması yok (`SemaHatasi` Python'daki gibi yapılandırma hatasıdır: kaynak/istek hatası değildir). */
export class SemaHatasi extends Error {
  constructor(mesaj: string) {
    super(mesaj);
    this.name = "SemaHatasi";
  }
}

/** Üretilmiş dışa aktarım adı: `<kaynak>__<islem>` (üretici bu adların benzersizliğini denetler). */
const dogrulayiciAdi = (kaynak: string, islem: string): string => `${kaynak}__${islem}`;

/** Kaynağın kendi şeması yoksa bakılan ortak şema; `true` `liste_belge`dir, `false` ortak şema yok demektir. */
export type OrtakSema = boolean | "liste_belge" | "resmi_veri";

/** Manifestin söylediği ortak şema. */
export function ortakSema(manifest: object): OrtakSema {
  const { veri, genel_adaptor } = manifest as { veri?: unknown; genel_adaptor?: unknown };
  return veri != null ? "resmi_veri" : genel_adaptor != null;
}

function bul(kaynak: string, islem: string, genel: OrtakSema): Dogrulayici | undefined {
  const ad = dogrulayiciAdi(kaynak, islem);
  if (!Object.hasOwn(dogrulayicilar, ad)) {
    const ortak = genel === true ? "liste_belge" : genel;
    return ortak !== false && kaynak !== ortak ? bul(ortak, islem, false) : undefined;
  }
  const dogrulayici = (dogrulayicilar as Record<string, unknown>)[ad];
  return typeof dogrulayici === "function" ? (dogrulayici as Dogrulayici) : undefined;
}

/** `islemler.<kaynak>.<islem>` şeması (yoksa ve `genel` ise ortak şema) tanımlı mı? (`sema_var_mi`) */
export function semaVarMi(kaynak: string, islem: string, genel: OrtakSema = false): boolean {
  return bul(kaynak, islem, genel) !== undefined;
}

/**
 * `islemler.<kaynak>.<islem>` gövde şemasının doğrulayıcısı (`govde_dogrulayici`; `format: date` denetimi açık). Şema yoksa `SemaHatasi`.
 * `genel`: kaynağın kendi şeması yoksa ortak şema (`ortakSema`). Argüman sırası Python'daki gibidir (`islem` önce, `kaynak` varsayılan `bedesten`).
 */
export function govdeDogrulayici(islem: string, kaynak = "bedesten", genel: OrtakSema = false): Dogrulayici {
  const dogrulayici = bul(kaynak, islem, genel);
  if (dogrulayici === undefined) throw new SemaHatasi(`${kaynak}.${islem}: isci.schema.json içinde gövde şeması yok`);
  return dogrulayici;
}

/**
 * Gövdeyi `islemler.<kaynak>.<islem>` şemasına karşı denetler (`_sema_gecerli_mi`). Şema iletisi ya da geçersiz değer ASLA dışarı çıkmaz.
 * Aşırı iç içe gövdede yığın taşması (`RangeError`) geçersiz sayılır (Python `RecursionError`). Şema yoksa `SemaHatasi` (çağıranın işi).
 */
export function govdeGecerliMi(kaynak: string, islem: string, govde: unknown, genel: OrtakSema = false): boolean {
  const dogrulayici = govdeDogrulayici(islem, kaynak, genel);
  try {
    return dogrulayici(govde) === true;
  } catch (hata) {
    if (hata instanceof RangeError) return false;
    throw hata;
  }
}
