// Konu sözlüğü: günlük addan (`kira tespit`) o konuyu düzenleyen kanun maddesine. Kaynağı `sozluk/konu-sozlugu.yaml`; `scripts/konu-sozlugu.mjs` onu kanun metnine karşı denetleyip derler. Görüş ya da yorum taşımaz, yalnız
// «bu ad şu maddede düzenlenir» der. Saf: D1 okumaz.

import { SORGU_DURAK_SOZCUKLERI, kokMetin, normalMetin } from "./arsiv/normal";
import { gomuluJson } from "./gomulu-json";
import json from "./uretilen/konu-sozlugu.json?raw";

type Madde = { kimlik: string; kanun: string; madde_no: string; tr_uri: string | null };
/**
 * `terimler`: sözcüğün (`normalMetin` yazımıyla) arama terimleri (`kok:"kira"`, `normal:"kiranın"`); Worker'da hesaplanamayacak kadar pahalıdır, derlemede yazılır. `kimlik`: künye kimliği (`bedesten_mevzuat:103273`).
 * `genel`: `yalin` girişin yanında geçebilen, rejim anlatmayan soru sözcükleri (`kaç`, `gün`).
 */
export type KonuSozlugu = { kaynak: { yaml_sha256: string; tohum_sha256: string }; terimler: Record<string, string[]>; genel?: string[]; girisler: { sozler: string[]; haric?: string[]; yalin?: true; maddeler: Madde[] }[] };
/** `soz`: sorguda geçen söz. `tr_uri` 1960 öncesi kanunda `null`dur: madde `kanun` ve `madde_no` ile açılır. */
export type SozlukMaddesi = { soz: string } & Madde;

const uretilen = gomuluJson<KonuSozlugu>(json);

/** Bir sorguya en çok bu kadar madde yazılır. */
export const SOZLUK_MADDE_AZAMI = 5;

const DURAK: ReadonlySet<string> = new Set(SORGU_DURAK_SOZCUKLERI);

/** Okunuşu belirsiz `I`nın yerine konan harf; Türkçede yoktur, `normalMetin` olduğu gibi bırakır. */
const BELIRSIZ_I = "ɨ";
/** Bundan çok `I`lı sözcük (on binde bir) karışık okunmaz: okunuş sayısı her harfte ikiye katlanır. */
const BELIRSIZ_I_AZAMI = 5;

/** Belirsiz harfin `ı` ve `i` okunuşları, sözcük içinde karışık olanlar dâhil (`kɨralɨk` → `kiralık`). Harfleri düzleyip karşılaştırmak yetmez: kökleyici ünlü uyumuna bakar, yanlış okunan sözcüğün kökü de başkadır. */
function okunuslari(sozcuk: string): string[] {
  const [bas, ...kalan] = sozcuk.split(BELIRSIZ_I) as [string, ...string[]];
  if (kalan.length > BELIRSIZ_I_AZAMI) return ["ı", "i"].map((harf) => [bas, ...kalan].join(harf));
  return kalan.reduce((on, parca) => on.flatMap((o) => [`${o}ı${parca}`, `${o}i${parca}`]), [bas]);
}

/** Sonu ayınlı alıntılar iyelikte ünlüyü ikizler: `şuyu` → `şuyuu`, `mevki` → `mevkii`. Çekim üreteci (`ftsSorgusu`) bu yazımı bilmez; sorguda tek ünlülüsü de aranır. */
const IKIZ_UNLU_RE = /(?<=\p{L}{2})([ıiuü])\1$/u;

/** Sorgunun her sözcüğü için terimleri, bütün okunuşlarıyla. Sorguda `I` var, `İ` yoksa `İ` yazılamamış olabilir (`KIRALIK IŞÇI`): her `I` iki türlü de okunur. Küçük `ı` ile `i` ayrıdır. */
function sorguTerimleri(ifade: string): string[][] {
  const metin = ifade.normalize("NFC");
  const belirsiz = metin.includes("I") && !metin.includes("İ");
  return normalMetin(belirsiz ? metin.replaceAll("I", BELIRSIZ_I) : metin).split(" ").map((sozcuk) =>
    okunuslari(sozcuk).flatMap((s) => (IKIZ_UNLU_RE.test(s) ? [s, s.slice(0, -1)] : [s])).flatMap((s) => [`normal:"${s}"`, `kok:"${kokMetin(s)}"`]),
  );
}

type Giris = { sozler: readonly { soz: string; sozcukler: readonly string[] }[]; haric: readonly string[]; bilinen: ReadonlySet<string> | null; maddeler: readonly Madde[] };
type Hazir = { sozcukler: ReadonlyMap<string, readonly string[]>; genel: ReadonlySet<string>; girisler: readonly Giris[] };
const hazirlar = new WeakMap<KonuSozlugu, Hazir>();

const sozcukleri = (soz: string): string[] => normalMetin(soz).split(" ").filter((s) => !DURAK.has(s));

/**
 * Sözlüğün aramaya hazır hâli, ilk aramada bir kez kurulur. `sozcukler`: terimden sözlük sözcüklerine; `genel`: genel soru ve durak sözcüklerinin terimleri; `girisler`: dosya sırasıyla, sözlerin durak olmayan
 * sözcükleriyle. `bilinen`: `yalin` girişin bütün sözlerinin sözcükleri; `yalin` olmayan girişte `null`.
 */
function hazirla(sozluk: KonuSozlugu): Hazir {
  const hazir = hazirlar.get(sozluk);
  if (hazir !== undefined) return hazir;
  const sozcukler = new Map<string, string[]>();
  for (const [sozcuk, terimler] of Object.entries(sozluk.terimler)) for (const t of terimler) sozcukler.set(t, [...(sozcukler.get(t) ?? []), sozcuk]);
  const genel = new Set([...SORGU_DURAK_SOZCUKLERI.map((s) => `normal:"${s}"`), ...(sozluk.genel ?? []).flatMap((s) => sozluk.terimler[s] ?? [])]);
  const girisler = sozluk.girisler.map(({ sozler, haric = [], yalin, maddeler }) => ({
    sozler: sozler.map((soz) => ({ soz, sozcukler: sozcukleri(soz) })),
    haric: haric.map(normalMetin),
    bilinen: yalin === true ? new Set(sozler.flatMap(sozcukleri)) : null,
    maddeler,
  }));
  const yeni = { sozcukler, genel, girisler };
  hazirlar.set(sozluk, yeni);
  return yeni;
}

/**
 * Sorgunun sözlükteki maddeleri. Söz, durak olmayan BÜTÜN sözcükleri sorguda geçiyorsa tutar; sözcük, aramanın onun için baktığı terimlerden biri sorguda bütün belirteçse geçiyordur. En çok sözcüklü söz kazanır,
 * eşitlikte dosya sırasıyla hepsi; her madde bir kez. Girişin `haric` sözcüklerinden biri geçiyorsa hiçbir sözü tutmaz: sorgu başka rejimi soruyordur (`vergi borcu için ev haczi`).
 * `yalin` girişin sözü geçiyor ama sorguda ne girişin sözlerinde ne genel sözcüklerde olan bir sözcük varsa (`EPDK idari para cezasına itiraz`) rejim bilinmiyordur: giriş susar, geçen en kısa sözünden daha
 * kısa sözler de yazılmaz. Rejimi adıyla anan söz daha uzundur, yazılır (`SGK idari para cezasına itiraz`).
 */
export function sozlukEslestir(ifade: string, sozluk: KonuSozlugu = uretilen()): SozlukMaddesi[] {
  const { sozcukler: dizin, genel, girisler } = hazirla(sozluk);
  const sorgu = sorguTerimleri(ifade);
  const tutan = new Set(sorgu.flat().flatMap((t) => dizin.get(t) ?? []));
  const ozel = sorgu.filter((terimler) => !terimler.some((t) => genel.has(t)));
  let enCok = 1;
  let bulunan: SozlukMaddesi[] = [];
  const susan: number[] = [];
  for (const { sozler, haric, bilinen, maddeler } of girisler) {
    const gecen = sozler.filter(({ sozcukler }) => sozcukler.every((s) => tutan.has(s)));
    if (gecen.length === 0 || haric.some((s) => tutan.has(s))) continue;
    const uzunluklar = gecen.map((s) => s.sozcukler.length);
    if (bilinen !== null && !ozel.every((terimler) => terimler.some((t) => dizin.get(t)?.some((s) => bilinen.has(s))))) {
      susan.push(...uzunluklar);
      continue;
    }
    const uzunluk = Math.max(...uzunluklar);
    if (uzunluk < enCok) continue;
    if (uzunluk > enCok) bulunan = [];
    enCok = uzunluk;
    const { soz } = gecen.find((s) => s.sozcukler.length === uzunluk)!;
    bulunan.push(...maddeler.filter((m) => !bulunan.some((b) => b.kimlik === m.kimlik && b.madde_no === m.madde_no)).map((m) => ({ soz, ...m })));
  }
  if (susan.length > 0 && enCok < Math.min(...susan)) return [];
  return bulunan.slice(0, SOZLUK_MADDE_AZAMI);
}
