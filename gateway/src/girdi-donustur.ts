// Girdinin doğrulamadan ÖNCEKİ güvenli düzeltmeleri ve yanlış alan adının doğrusu (Tur 33). Yayımlanan JSON Şeması değişmez: `anyOf` bazı istemcilerde sorun çıkarır. Saf modül.
//
// Ajan numarayı sayı (`{"mevzuat_no": 6098, "madde": 49}`), sayıyı yazı (`{"yil": "2027"}`) olarak gönderebiliyor. Yalnız kayıpsız çeviri yapılır: güvenli tam sayı ↔ yalnız rakamdan oluşan dizgi.

import { slug } from "./tr-uri";

/** Dizgi bekleyip rakamla yazılabilen alanlar. Serbest metin (`metin`, `sorgu`) buraya girmez. */
const NUMARA_ALANLARI: ReadonlySet<string> = new Set(["mevzuat_no", "kanun_no", "no", "madde", "depo_no"]);
const RAKAMLAR = /^[0-9]{1,15}$/;
/** `m. 344`, `Madde 5/A`, `madde ek 4`: baştaki «madde» sözü numaranın parçası değildir (Tur 44). `ek`, `geçici`, `mükerrer` öneki kalır. */
const MADDE_SOZU = /^\s*(?:madde|md\.?|m\.)\s*(?=[0-9]|ek\s|ge[çc][iİ]c[iİ]\s|m[üu]k(?:errer|\.))/iu;

/** Şemaya bağlı girdi çevirisi (ör. kanun kısaltması → numara): yalnız işaretlenen alanda uygulanır, yayımlanan şema değişmez. */
const CEVIRICILER = new WeakMap<object, (deger: string) => string>();
export function girdiCevirici(sema: object, cevir: (deger: string) => string): void {
  CEVIRICILER.set(sema, cevir);
}

/** Aracın hiç taşımadığı bir alanın yazılabildiği şema için hazır cümle (ör. söz araması olmayan araca `sorgu`). */
const ALAN_CUMLELERI = new WeakMap<object, Readonly<Record<string, string>>>();
export function alanCumlesiEkle(sema: object, cumleler: Readonly<Record<string, string>>): void {
  ALAN_CUMLELERI.set(sema, cumleler);
}
export const alanCumlesi = (sema: unknown, yazilan: string): string | null => {
  const c = ALAN_CUMLELERI.get(sema as object);
  return c !== undefined && Object.hasOwn(c, yazilan) ? c[yazilan]! : null;
};

type Def = { type: string; shape?: Record<string, unknown>; innerType?: unknown; element?: unknown; options?: unknown[]; out?: unknown; entries?: Record<string, unknown> };
export const tanimi = (sema: unknown): Def | null => (sema as { _zod?: { def?: Def } } | null)?._zod?.def ?? null;

/** `optional`, `default`, `nullable`, `pipe` sargıları açılmış şema. */
export function sade(sema: unknown): unknown {
  const def = tanimi(sema);
  if (def?.type === "optional" || def?.type === "default" || def?.type === "nullable") return sade(def.innerType);
  return def?.type === "pipe" ? sade(def.out) : sema;
}

/** Serbest söz listeleri: tek metnin kaç öğe demek olduğu bilinemez; yanlış tek öğe aboneliği sessiz bırakır (Tur 44). */
const TEK_SARILMAZ: ReadonlySet<string> = new Set(["konular", "kurullar"]);
/** Birden çok değer yazıldığını gösteren ayraçlar: böyle bir metin tek öğe sayılmaz, bölünmez de. */
const AYRAC = /[,;\n]/;

/** `deger`i `sema`nın beklediği sade türe çevirir; değişen bir şey yoksa AYNI nesne döner. Şemadan zaten geçen değere dokunulmaz (`"bilinmiyor"` diziye sarılmaz). */
export function turDonustur(sema: unknown, deger: unknown, alan = ""): unknown {
  const def = tanimi(sema);
  if (def === null || (sema as { safeParse(d: unknown): { success: boolean } }).safeParse(deger).success) return deger;
  switch (def.type) {
    case "optional":
    case "default":
    case "nullable":
      return turDonustur(def.innerType, deger, alan);
    case "pipe":
      return turDonustur(def.out, deger, alan);
    case "union":
      return (def.options ?? []).reduce<unknown>((d, s) => turDonustur(s, d, alan), deger);
    case "number":
      return typeof deger === "string" && RAKAMLAR.test(deger) ? Number(deger) : deger;
    case "string": {
      if (NUMARA_ALANLARI.has(alan) && typeof deger === "number" && Number.isSafeInteger(deger) && deger >= 0) return String(deger);
      if (typeof deger !== "string") return deger;
      const metin = alan === "madde" ? deger.replace(MADDE_SOZU, "") : deger;
      return CEVIRICILER.get(sema as object)?.(metin) ?? metin;
    }
    case "enum": {
      // Mahkeme adı araçtan araca iki yazımladır (`yargitay`, `Yargıtay`): şema daraltılmadan ikisi de alınır.
      if (alan !== "mahkeme" || typeof deger !== "string") return deger;
      const aranan = slug(deger);
      return Object.values(def.entries ?? {}).find((v) => typeof v === "string" && slug(v) === aranan) ?? deger;
    }
    case "array": {
      if (!Array.isArray(deger)) {
        // Tek değer tek öğeli dizidir. Ayraçlı metin bölünmez: ne kastedildiği bilinmez, ileti doğru biçimi söyler.
        const oge = tanimi(sade(def.element))?.type;
        const tek = typeof deger === "string" && !AYRAC.test(deger) && !TEK_SARILMAZ.has(alan) && (oge === "string" || oge === "enum");
        return tek ? turDonustur(sema, [deger], alan) : deger;
      }
      const yeni = deger.map((d) => turDonustur(def.element, d, alan));
      return yeni.some((d, i) => d !== deger[i]) ? yeni : deger;
    }
    case "object": {
      if (typeof deger !== "object" || deger === null || Array.isArray(deger)) return deger;
      const sekil = def.shape ?? {};
      let degisti = false;
      const cift = Object.entries(deger).map(([ad, d]): [string, unknown] => {
        const yeni = Object.hasOwn(sekil, ad) ? turDonustur(sekil[ad], d, ad) : d;
        degisti ||= yeni !== d;
        return [ad, yeni];
      });
      return degisti ? Object.fromEntries(cift) : deger;
    }
    default:
      return deger;
  }
}

/** Aynı şeyi araçtan araca ayrı adla isteyen alanlar. Liste kapalıdır; öneri yalnız aracın gerçekten taşıdığı addır. */
const ES_ADLAR: readonly (readonly string[])[] = [
  ["tarih_baslangic", "tarih_bas", "bas", "yil_bas", "baslangic_tarihi"],
  ["tarih_bitis", "tarih_bit", "bit", "yil_bit", "bitis_tarihi"],
  ["boyut", "sayfa_boyutu", "limit"],
  ["sorgu", "metin", "ifade", "query", "q", "konu"],
  ["kimlik", "karar_id", "id"],
  ["mevzuat_no", "kanun_no", "no"],
  ["sayfa", "page"],
];

/** Eş ad grubuna girmeyen yanlışlar (yön tektir): aracın taşıdığı adayların hepsi söylenir. */
const YANLIS_ADLAR: Readonly<Record<string, readonly string[]>> = {
  atif: ["metin", "atiflar"],
  mahkeme: ["mahkeme_duzeyi", "daire"],
  sql: ["sema"],
  ddl: ["sema"],
  name: ["ad"],
};

/** `yazilan` bu araçta yoksa ve bir eş adı varsa o ad; yoksa `null`. */
export function dogruAlanAdi(sema: unknown, yazilan: string): string | null {
  const sekil = tanimi(sema)?.shape;
  if (sekil === undefined || Object.hasOwn(sekil, yazilan)) return null;
  if (Object.hasOwn(YANLIS_ADLAR, yazilan)) {
    const adaylar = YANLIS_ADLAR[yazilan]!.filter((ad) => Object.hasOwn(sekil, ad));
    return adaylar.length === 0 ? null : adaylar.join(" ya da ");
  }
  const grup = ES_ADLAR.find((g) => g.includes(yazilan));
  return grup?.find((ad) => Object.hasOwn(sekil, ad)) ?? null;
}
