// Girdinin doğrulamadan ÖNCEKİ güvenli düzeltmeleri ve yanlış alan adının doğrusu (Tur 33). Yayımlanan JSON Şeması değişmez: `anyOf` bazı istemcilerde sorun çıkarır. Saf modül.
//
// Ajan numarayı sayı (`{"mevzuat_no": 6098, "madde": 49}`), sayıyı yazı (`{"yil": "2027"}`) olarak gönderebiliyor. Yalnız kayıpsız çeviri yapılır: güvenli tam sayı ↔ yalnız rakamdan oluşan dizgi.

/** Dizgi bekleyip rakamla yazılabilen alanlar. Serbest metin (`metin`, `sorgu`) buraya girmez. */
const NUMARA_ALANLARI: ReadonlySet<string> = new Set(["mevzuat_no", "kanun_no", "no", "madde", "depo_no"]);
const RAKAMLAR = /^[0-9]{1,15}$/;

type Def = { type: string; shape?: Record<string, unknown>; innerType?: unknown; element?: unknown; options?: unknown[]; out?: unknown };
const tanimi = (sema: unknown): Def | null => (sema as { _zod?: { def?: Def } } | null)?._zod?.def ?? null;

/** `deger`i `sema`nın beklediği sade türe çevirir; değişen bir şey yoksa AYNI nesne döner. */
export function turDonustur(sema: unknown, deger: unknown, alan = ""): unknown {
  const def = tanimi(sema);
  if (def === null) return deger;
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
    case "string":
      return NUMARA_ALANLARI.has(alan) && typeof deger === "number" && Number.isSafeInteger(deger) && deger >= 0 ? String(deger) : deger;
    case "array": {
      if (!Array.isArray(deger)) return deger;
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
  ["sorgu", "metin", "ifade"],
  ["kimlik", "karar_id", "id"],
  ["mevzuat_no", "kanun_no", "no"],
  ["sayfa", "page"],
];

/** `yazilan` bu araçta yoksa ve bir eş adı varsa o ad; yoksa `null`. */
export function dogruAlanAdi(sema: unknown, yazilan: string): string | null {
  const sekil = tanimi(sema)?.shape;
  if (sekil === undefined || Object.hasOwn(sekil, yazilan)) return null;
  const grup = ES_ADLAR.find((g) => g.includes(yazilan));
  return grup?.find((ad) => Object.hasOwn(sekil, ad)) ?? null;
}
