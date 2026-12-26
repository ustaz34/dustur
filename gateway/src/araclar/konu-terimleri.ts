// Kurum araçlarında sözcük eşleşmesi: KVKK'nın ilgi sırası (`kurum-karari.ts`) ile bülten bölümlerinin süzülmesi (`kurum-belge.ts`, `bulten-getir.ts`) aynı terim kuralını kullanır: arşiv aramasının kuralı
// (`ftsSorgusu`). Saf modül: ağ, saat, manifest yok.

import { ftsSorgusu, hafifKok, kokMetin, normalMetin, SORGU_DURAK_SOZCUKLERI } from "../arsiv/normal";
import type { BultenBolumu } from "../kaynak/bulten";

/** Çağrının süresinden bundan azı kaldıysa kaynağa ek istek atılmaz: kovanın aralığı (5 sn) + bir kaynak isteğinin en uzun süresi (20 sn, `kaynak/istemci.ts`). */
export const EK_ISTEK_PAYI_MS = 25_000;

const DURAK: ReadonlySet<string> = new Set([...SORGU_DURAK_SOZCUKLERI, "hakkında", "ilgili", "ilişkin", "dair", "tarafından", "nedeniyle", "kapsamında", "üzerinden", "amacıyla", "olarak", "olmadan", "olmaksızın"]);
/** `normal`: `normalMetin` biçimi. `not` yalnız arama işleci olarak (`NOT`) duraktır: `öğrenci not bilgisi`. */
export const durakMi = ({ normal, yazim }: { normal: string; yazim: string }): boolean => (normal === "not" ? yazim === "NOT" : DURAK.has(normal));

/** Sözcüğün eşleşeceği terimler: arşiv aramasının kuralı (`ftsSorgusu`), tek kök yetmez (`kaydı` ile `kayıtlar`, `kamera` ile `kameranın` ayrı köklere iner). */
export const sozcukTerimleri = (sozcuk: string): string[] => ftsSorgusu(sozcuk).ifade?.split(" OR ") ?? [];
export function konuTerimleri(konu: string): Set<string> {
  const normal = normalMetin(konu);
  return new Set([...normal.split(" ").map((s) => `normal:"${s}"`), ...kokMetin(normal).split(" ").map((k) => `kok:"${k}"`)]);
}

// --- bülten bölümleri --------------------------------------------------------------------------------------------------------

export const aranacakSozVar = (sorgu: string): boolean => /[\p{L}\p{N}]/u.test(sorgu);

/** Yan yana yazılınca tek belirteç olan söz (`6502 sayılı`, `madde 61`, `61 inci maddesi`). */
const TEK_BELIRTEC = /^(?:kanun|madde)_\S+$/;
const tekHarf = (normal: string): boolean => /^\p{L}$/u.test(normal);

/**
 * Sorgunun aranacak sözcükleri, yazıldığı gibi: `sozcukTerimleri` büyük `I`yı ancak ham yazımdan iki türlü okur (`TAKVIYESI`). Sorguda `İ` de varsa yazan iki harfi ayırıyordur, `I` yalnız `ı`dır (`ftsSorgusu` kuralı).
 * Durak sözcük ve tek harf aranmaz; başka sözcük yoksa onlar aranır. `harfler`: aranmayan tek harfler.
 */
function sozcukleriAyir(sorgu: string): { aranan: string[]; harfler: string[] } {
  const parcalar = (sorgu.includes("İ") ? sorgu.replace(/I/g, "ı") : sorgu).split(/[\s"“”„«»]+/u).filter(aranacakSozVar);
  const sozcukler: string[] = [];
  for (let i = 0; i < parcalar.length; ) {
    const boy = [3, 2, 1].find((n) => i + n <= parcalar.length && TEK_BELIRTEC.test(normalMetin(parcalar.slice(i, i + n).join(" "))));
    const soz = parcalar.slice(i, i + (boy ?? 1)).join(" ");
    if (boy === undefined && normalMetin(soz).includes(" ")) sozcukler.push(...soz.split(/[^\p{L}\p{M}\p{N}'’]+/u).filter(aranacakSozVar)); // `2026/1001`, `e-posta`
    else sozcukler.push(soz);
    i += boy ?? 1;
  }
  const asil = sozcukler.filter((yazim) => {
    const normal = normalMetin(yazim);
    return !durakMi({ normal, yazim }) && !tekHarf(normal);
  });
  if (asil.length === 0) return { aranan: sozcukler, harfler: [] };
  return { aranan: asil, harfler: [...new Set(sozcukler.filter((yazim) => tekHarf(normalMetin(yazim))))] };
}

/** Aranmayan tek harfi söyleyen not, yoksa `null`: `C vitamini` yazana `B vitamini` kararları da gelir. Yalnız sorguya bakar, sonuca göre değişmez. */
export function tekHarfNotu(sorgu: string): string | null {
  const { harfler } = sozcukleriAyir(sorgu);
  return harfler.length === 0 ? null : `tek harf aranmaz: sorgudaki ${harfler.map((h) => `«${h}»`).join(", ")} yok sayıldı, eşleşenlerde bu harfe siz bakın`;
}

/** Kanun numarası metinde `6502 sayılı` diye geçer (`kanun_6502`); yalnız `6502` yazan da onu arıyordur. */
const bolumTerimleri = (sozcuk: string): Set<string> => new Set([...sozcukTerimleri(sozcuk), ...(/^[0-9]+$/.test(normalMetin(sozcuk)) ? [`kok:"kanun_${normalMetin(sozcuk)}"`] : [])]);

/** Ek atılınca kalan bundan kısa kökler karşılaştırılmaz: `kart`, `imar` ayırt eder, `yap` etmez. */
const EN_KISA_KOK = 4;
/**
 * Sorgunun durak olmayan bütün sözcükleri, ekleri `hafifKok` ile atılınca geçen metinler: `seyahat kartı` ↔ `Seyahat Kartları`. Yapım eki ayrı köktür (`temizliği`, `temizleme`). `bolumSuz`dan gevşektir: yalnız o hiçbir şey
 * bulmadığında bakılır, eşleşme kesin sayılmaz.
 */
export function ekFarkiylaUyanlar(metinler: readonly string[], sorgu: string): boolean[] {
  const anahtar = (sozcuk: string): string => {
    const kok = hafifKok(sozcuk);
    return kok.length < EN_KISA_KOK ? sozcuk : kok;
  };
  const anahtarlar = (metin: string): string[] => normalMetin(metin).split(" ").map(anahtar);
  const arananlar = sozcukleriAyir(sorgu).aranan.flatMap(anahtarlar);
  return metinler.map((metin) => {
    const sozcukler = new Set(anahtarlar(metin));
    return arananlar.length > 0 && arananlar.every((a) => sozcukler.has(a));
  });
}

/**
 * Sorgunun durak olmayan BÜTÜN sözcükleri geçen bölümler (başlık + gövde), sıraları korunarak. Kökler sözcük başına bir kez hesaplanır: bültenin aynı sözcükleri her kararda yinelenir, kökleme en pahalı adımdır.
 */
export function bolumSuz(bolumler: readonly BultenBolumu[], sorgu: string): BultenBolumu[] {
  const arananlar = sozcukleriAyir(sorgu).aranan.map(bolumTerimleri);
  if (arananlar.length === 0) return [];
  /** Metnin sözcüğü → uyduğu aranan sözcüklerin sırası. */
  const uyanlar = new Map<string, number[]>();
  const uyan = (sozcuk: string): number[] => {
    const bilinen = uyanlar.get(sozcuk);
    if (bilinen !== undefined) return bilinen;
    const terimler = [...konuTerimleri(sozcuk)];
    const sonuc = arananlar.flatMap((a, i) => (terimler.some((t) => a.has(t)) ? [i] : []));
    uyanlar.set(sozcuk, sonuc);
    return sonuc;
  };
  return bolumler.filter((b) => {
    const kalan = new Set(arananlar.keys());
    for (const sozcuk of normalMetin(`${b.baslik}\n${b.govde}`).split(" ")) {
      for (const i of uyan(sozcuk)) kalan.delete(i);
      if (kalan.size === 0) return true;
    }
    return false;
  });
}
