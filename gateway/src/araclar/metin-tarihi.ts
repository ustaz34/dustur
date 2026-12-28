// Mevzuat metni ne zamana dek güncel? Kaynak kurum yönetmeliklerini ve tebliğleri güncel tutmuyor: 20237 sayılı yönetmeliğin metni 10/8/2024-32628 değişikliğinde bitiyor, 24/5/2025-32909
// değişikliği yok. Metin eksik olduğunu söylemez; bilinen en güçlü tarih metne işlenmiş son değişikliktir. Metin madde listesinden (ağaç) döndüyse yalnız listenin baskı günü bilinir; o gün tam metnin günü değildir.
//
// ÖLÇÜLDÜ (Bedesten'in 10 yönetmelik ve tebliğ metni, 1.140 mevzuatlık yerel tohum; 22 Aralık 2026):
//   - Değişen yerin notu hep aynı biçimdedir (1.561 not): `(Değişik ibare:RG-31/12/2024-32769)`; CB yönetmeliğinde ardından karar numarası gelir (`RG-18/8/2022-31927-C.K.-5975/1 md.`).
//   - Metnin sonunda liste durur: `Tebliğde Değişiklik Yapan Tebliğlerin Yayımlandığı Resmî Gazetelerin`, `Tarihi`, `Sayısı`, `1.`, `31/12/2024`, `32769`, `2.` (her hücre ayrı satırda). Ardından ek gelebilir.
//   - Hiç değişmemiş metinde ikisi de yoktur.
//
// Kanun, KHK ve Cumhurbaşkanlığı kararnamesinde değişikliğin notu başka biçimdedir. ÖLÇÜLDÜ (aynı gün; 1.056 metin, 760'ında tarih bulundu):
//   - Kanun notu düzenlemenin gününü ve numarasını yazar: `(Değişik: 4/6/2025-7550/4 md.)`, `(Mülga: 2/7/2018-KHK-700/84 md.)`. Not taşıyan 703 metnin ikisinde gün ya da yıl yanlış yazılmış (4072: «39/6/2001», 2547: «17/8/1883»).
//   - 98 metinde son işlenen, bir Anayasa Mahkemesi iptalidir (6102: 10/9/2025); «Tarihli» büyük harfle de yazılır (KHK 664: 7/12/2023); 5 canlı metinde değişikliği yalnız dipnot söyler (4447: 3/12/2026-7599).
//   - Dipnotun andığı her tarih değişiklik değildir: 213'ünkiler tutar tebliğlerinin Resmî Gazete günleridir.

import type { MetinSecimi } from "../guncel-metin";
import { Tarih } from "../tipler";
import { dipnotBlogu } from "./dipnot";

export interface SonDegisiklik {
  /** `YYYY-AA-GG`. */
  tarih: string;
  /** Resmî Gazete sayısı. */
  sayi: string;
}

/** Ölçülen yazım `RG-31/12/2024-32769`dur. Boşluklu, noktalı ve uzun tireli yazımlar kaynakta ölçülmedi, aynı not sayılır. */
const NOT = /RG[^\S\n]{0,2}[-–][^\S\n]{0,2}([0-9]{1,2})[/.]([0-9]{1,2})[/.]([0-9]{4})[^\S\n]{0,2}[-–][^\S\n]{0,2}([0-9]{4,})/g;
const LISTE_BASI = /Değişiklik Yapan [^\n]{1,80}Resm[îi] Gazetelerin\s+Tarihi\s+Sayısı\s+/g;
const LISTE_SATIRI = /(?:[0-9]{1,3}\.\s+)?([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})\s+([0-9]{4,})[^\n]*\s*/y;

/** Eğik çizgiden sonra yine tarih geliyorsa not değil aralıktır: `1/1/2020-31/12/2020`. */
const KANUN_NOTU = /([0-9]{1,2})[/.]([0-9]{1,2})[/.]([0-9]{4}) ?[-–] ?(?:KHK ?[-–/] ?)?[0-9]{1,5} ?\/(?! ?[0-9]{1,2}[/.][0-9]{4})/g;
const IPTAL_KARARI = /Anayasa Mahkemesi(?:[’']?nin)? ([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4}) [Tt]arih/g;
/** Yalnız dipnotlarda aranır: madde metni başka kanunları da böyle anar. */
const DIPNOTTAKI_DEGISIKLIK =
  /([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4}) tarih(?:li)? ve [0-9]{1,5} sayılı (?:Resm[îi] Gazete[’'] ?de yayımlanan [0-9]{1,3} sayılı )?(?:Kanun|KHK|Cumhurbaşkanlığı K)/g;

/** Eşleşmenin ilk üç grubu gün, ay ve yıldır. Takvimde olmayan ve `bugun`dan (`YYYY-AA-GG`) sonraki gün yazım hatasıdır: `null`. */
function gunOku([, gun, ay, yil]: RegExpMatchArray, bugun: string): string | null {
  const tarih = `${yil}-${ay!.padStart(2, "0")}-${gun!.padStart(2, "0")}`;
  return tarih <= bugun && Tarih.safeParse(tarih).success ? tarih : null;
}

/** Eşleşmelerin en yeni günü. */
const enYeniGun = (eslesmeler: readonly RegExpMatchArray[], bugun: string): string | null =>
  eslesmeler.reduce<string | null>((son, m) => {
    const gun = gunOku(m, bugun);
    return gun !== null && (son === null || gun > son) ? gun : son;
  }, null);

/** Gaziantep İmar Yönetmeliği'nin `RG-…` yanında kullandığı not (25 Aralık 2026'da kaydedilen metin): `(12/05/2023 tarihinde; Bakanlık tarafından değiştirilmiştir.)`. */
const BAKANLIK_NOTU = /([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})\s+tarihinde;?\s+Bakanlık\s+tarafından/g;
/** Belediyenin yayımladığı yönetmelik metni ne zamana dek güncel? Gün yalnız metindeki değişiklik notundan okunur: metnin andığı en yeni gün başka bir hükmün olabilir. */
export function yonetmelikGuncelligi(metin: string, bugun: string): string {
  const son = enYeniGun([NOT, BAKANLIK_NOTU].flatMap((k) => [...metin.matchAll(k)]), bugun);
  return son === null ? "metnin güncelliği listede yazmıyor" : `metinde yazan son değişiklik notu ${son.split("-").reverse().join(".")} tarihli; sonraki değişiklik işlenmemiş olabilir`;
}

/** Kanun, KHK ve CBK metnine işlenmiş en yeni değişikliğin ya da iptalin günü (`YYYY-AA-GG`); metin söylemiyorsa `null`. */
export function kanunSonDegisikligi(metin: string, bugun: string): string | null {
  const dipnotlar = dipnotBlogu(metin).map((s) => s.metin).join("\n");
  return enYeniGun([...[KANUN_NOTU, NOT, IPTAL_KARARI].flatMap((k) => [...metin.matchAll(k)]), ...dipnotlar.matchAll(DIPNOTTAKI_DEGISIKLIK)], bugun);
}

/** Yönetmelik ve tebliğ metnine işlenmiş en yeni değişiklik; metin söylemiyorsa `null`. */
export function sonDegisiklik(metin: string, bugun: string): SonDegisiklik | null {
  let son: SonDegisiklik | null = null;
  const bak = (m: RegExpMatchArray): void => {
    const tarih = gunOku(m, bugun);
    if (tarih !== null && (son === null || tarih > son.tarih)) son = { tarih, sayi: m[4]! };
  };
  for (const m of metin.matchAll(NOT)) bak(m);
  for (const bas of metin.matchAll(LISTE_BASI)) {
    LISTE_SATIRI.lastIndex = bas.index + bas[0].length;
    for (let m = LISTE_SATIRI.exec(metin); m !== null; m = LISTE_SATIRI.exec(metin)) bak(m);
  }
  return son;
}

/** `2026-12-20` ve `2026-12-20T…` → `20/12/2026`. */
export const gunYaz = (zaman: string): string => zaman.slice(0, 10).split("-").map(Number).reverse().join("/");

/** Metin mevzuat.gov.tr'den döndüyse notlardan biri bu sözle başlar: `scripts/kural-dogrula/kapi.mjs` metnin kaynağını ondan anlar (künye her zaman Bedesten'indir). */
export const GOV_METNI_SOZU = "metin mevzuat.gov.tr'den alındı";

/** Yönetmelik ve tebliğde mevzuat.gov.tr'nin metni seçildiyse `metinTarihiNotu`nun yerine: işlenmiş son değişiklik ve eskiyse Bedesten'deki kopyanın kaldığı gün. */
export function guncelMetinNotu(kimlik: string, { neden, gov, bedesten }: Pick<MetinSecimi, "neden" | "gov" | "bedesten">): string {
  const kopya = neden !== "yeni" ? "" : bedesten === null ? "; Bedesten'deki kopyada değişiklik notu yok" : `; Bedesten'deki kopya ${gunYaz(bedesten.tarih)} (RG ${bedesten.sayi}) değişikliğinde kalmış`;
  return `${GOV_METNI_SOZU} (${kimlik}): ${govGunu(gov, kopya)}`;
}

const govGunu = (son: SonDegisiklik | null, ek = ""): string =>
  son === null
    ? `metinde değişiklik notu yok${ek}. Güncel hâlini Resmî Gazete'de arayın`
    : `işlenmiş son değişiklik ${gunYaz(son.tarih)} (RG ${son.sayi})${ek}. Güncel hâli için ${gunYaz(son.tarih)} gününden sonrasını Resmî Gazete'de arayın`;

/** Arşivdeki yönetmelik ya da tebliğ kaydı için; `kaynak`: kaydın metninin geldiği kaynak. */
export const arsivTarihiNotu = (kaynak: string, tam: string, bugun: string): string =>
  kaynak === "mevzuat_gov" ? `arşivdeki metin mevzuat.gov.tr'dendir: ${govGunu(sonDegisiklik(tam, bugun))}` : metinTarihiNotu(null, tam, bugun);

/** Yönetmelik ve tebliğ için. `tam`: dönen metnin alındığı tam metin; metin madde listesindense yoktur, `baski` listenin yazıldığı gündür. */
export function metinTarihiNotu(baski: string | null, tam: string | undefined, bugun: string): string {
  const son = tam === undefined ? null : sonDegisiklik(tam, bugun);
  const sonrasi = "sonraki değişiklikler metinde yok. Güncel hâli için o günden sonrasını Resmî Gazete'de arayın";
  if (son !== null) return `mevzuatın tam metnine işlenmiş son değişiklik ${gunYaz(son.tarih)} (RG ${son.sayi}): ${sonrasi}`;
  if (tam === undefined && baski !== null) return `kaynak bu metni en son ${gunYaz(baski)} günü yazmış: ${sonrasi}`;
  return "kaynağın bu metni ne zaman yazdığı bilinmiyor: güncel hâlini Resmî Gazete'de arayın";
}
