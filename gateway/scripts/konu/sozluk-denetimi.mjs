// Konu sözlüğünün (`sozluk/konu-sozlugu.yaml`) denetimi: her girişin gösterdiği madde yerel kanun metninde vardır, hükmü durur ve kanıt sözü O maddenin metninde geçer. Saf: dosya okumaz.

import { gateway } from "./tohum-kanunlari.mjs";

const { SORGU_DURAK_SOZCUKLERI, ayristir, ftsSorgusu, kokMetin, normalMetin, sozcukBicimleri, trKucuk } = gateway;

/** Sözlükte geçen 1960 öncesi kanunlar (Düstur tertibi 3): `tr://kanun/<no>` adresleri yoktur. Tohum tertibi taşımaz; sözlüğe bu seriden yeni bir kanun girerse buraya da yazılır. */
export const ESKI_SERI = new Set(["2004", "5846", "6183", "7201"]);

/**
 * `yalin` girişin sözünün yanında geçebilen genel soru sözcükleri: hiçbiri rejim anlatmaz. Kısa tutulur; buraya giren sözcük bütün `yalin` girişlerde bilinir sayılır. `dava` yoktur («davanın ihbarı süresi» iş
 * sözleşmesinin ihbar süresi değildir), `görevli` de (kamu görevlisi).
 */
export const GENEL_SOZCUKLER = "süre kaç gün gündür hafta haftadır ay yıl ne nedir kadar zaman nasıl nereye hangi mahkeme içinde yapılır edilir verilir yazılır verme etme başlar hesaplanır hesaplama dilekçe örneği son karşı".split(" ");

const DURAK = new Set(SORGU_DURAK_SOZCUKLERI);
/** Sözün aranan sözcükleri, dizindeki yazımlarıyla (`src/konu-sozlugu.ts` aynı kuralla böler). */
const sozunSozcukleri = (soz) => normalMetin(soz).split(" ").filter((s) => s !== "" && !DURAK.has(s));
/** Aramanın bu sözcük için baktığı terimler (`kok:"kira"`, `normal:"…"`), yinelenen bir kez. */
const sozcuguTerimleri = (sozcuk) => [...new Set(ftsSorgusu(sozcuk).ifade?.split(" OR ") ?? [])];

/**
 * Tek başına söz olan sözcüğün terimleri. Çok sözcüklü sözde yanlış kökü öbür sözcükler eler, burada elemez: sözcükten KISA kök başka sözcüğün de köküdür (`gabin` → `gap`: GAP; `mola` → `mol`: molla; `kapora` →
 * `kapor`: kaporta). O kök yazılmaz; ona inen çekimler, sözcüğün kendisi dâhil, yazıldığı gibi aranır. `-le`yi (`taşeronla`) `sozcukBicimleri` üretmez, burada eklenir.
 */
function tekSozTerimleri(sozcuk) {
  const terimler = sozcuguTerimleri(sozcuk);
  const kalan = terimler.filter((t) => !(t.startsWith("kok:") && t.slice(5, -1).length < sozcuk.length));
  if (kalan.length === terimler.length) return terimler;
  const ile = `${sozcuk}${/[aeıioöuü]$/u.test(sozcuk) ? "y" : ""}l${/[aıou][^aeıioöuü]*$/u.test(sozcuk) ? "a" : "e"}`;
  const bicimler = [...sozcukBicimleri(sozcuk).bicimler, ile].filter((b) => !kalan.includes(`kok:"${kokMetin(b)}"`));
  return [...new Set([...kalan, ...bicimler.map((b) => `normal:"${b}"`)])];
}

/** Girişlerin `sozler` ve `haric` sözcükleri ile `genel` sözcükler (sıralı) ve `src/konu-sozlugu.ts`in sorguda arayacağı terimleri. `haric` ve `genel` sözcük tek başına karar verir: tek sözcüklü söz gibi aranır (`hakim` → `hak`: hakkı). */
export function sozlukTerimleri(girisler, genel = []) {
  const sozler = [...girisler.flatMap((g) => [...g.sozler, ...(g.haric ?? [])]), ...genel].map(sozunSozcukleri);
  const tekler = new Set(sozler.filter((s) => s.length === 1).flat());
  return Object.fromEntries([...new Set(sozler.flat())].sort().map((s) => [s, tekler.has(s) ? tekSozTerimleri(s) : sozcuguTerimleri(s)]));
}

/** Aramanın kuralıyla: tek başına aranan `sozcuk` bu metinde geçiyor mu? */
function geciyorMu(sozcuk, metin) {
  const terimler = new Set(tekSozTerimleri(sozcuk));
  return normalMetin(metin).split(" ").some((s) => terimler.has(`normal:"${s}"`) || terimler.has(`kok:"${kokMetin(s)}"`));
}

const doluMu = (s) => typeof s === "string" && s.trim() !== "";
const yabanci = (nesne, bilinen) => Object.keys(nesne).filter((alan) => !bilinen.includes(alan));
const duz = (s) => trKucuk(s.replace(/\s+/g, " ").trim());

/** YAML'daki maddenin gösterdiği yer: `{ no, madde_no, tr_uri }`; okunamıyorsa `{ hata }`. */
function yeri({ adres, kanun, madde }) {
  if (adres === undefined) return doluMu(kanun) && doluMu(madde) ? { no: kanun, madde_no: madde, tr_uri: null } : { hata: "ya `adres` ya da `kanun` ile `madde` yazılır" };
  if (kanun !== undefined || madde !== undefined) return { hata: "ya `adres` ya da `kanun` ile `madde` yazılır" };
  const a = ayristir(adres);
  if (a?.tur !== "kanun" || a.parcalar.madde === undefined || a.parcalar.fikra !== undefined) return { hata: `madde adresi okunamıyor: ${adres}` };
  const { no, onek, madde: sayi } = a.parcalar;
  return { no, madde_no: `${onek === undefined ? "" : `${onek}_`}${sayi}`.replaceAll("-", "_"), tr_uri: adres };
}

/**
 * Maddenin kanundaki karşılığı: `{ id, no, madde_no, tr_uri, metin }`; yoksa ya da hangisi olduğu belli değilse `{ hata }`.
 * @param {Map<string, { no: string, maddeler: Map<string, string> }>} kanunlar `tohumKanunlari` çıktısı
 */
export function maddeyiCoz(madde, kanunlar) {
  const y = yeri(madde);
  if (y.hata !== undefined) return y;
  const adi = `${y.no}/${y.madde_no}`;
  const idler = [...kanunlar].filter(([, k]) => k.no === y.no).map(([id]) => id);
  const { mevzuat_id } = madde;
  if (idler.length === 0) return { adi, hata: "kanun tohumda yok" };
  if (mevzuat_id !== undefined && !idler.includes(mevzuat_id)) return { adi, hata: `\`mevzuat_id\` ${mevzuat_id} bu numaranın değil (${idler.join(", ")})` };
  if (mevzuat_id === undefined && idler.length > 1) return { adi, hata: `bu numarayı iki kanun taşıyor, \`mevzuat_id\` gerekli (${idler.join(", ")})` };
  if (ESKI_SERI.has(y.no) !== (y.tr_uri === null)) return { adi, hata: y.tr_uri === null ? "güncel kanun `adres` ile yazılır" : "1960 öncesi kanunun adresi yoktur, `kanun` ve `madde` yazılır" };
  const id = mevzuat_id ?? idler[0];
  const metin = kanunlar.get(id).maddeler.get(y.madde_no);
  return metin === undefined ? { adi, hata: "madde tohumda yok" } : { adi, id, ...y, metin };
}

/** Başlıklarda geçen terimler: terim → `[mevzuat_id, madde_no]` listesi. */
function baslikDizini(basliklar) {
  const dizin = new Map();
  for (const [id, { b }] of Object.entries(basliklar))
    for (const [maddeNo, baslik] of Object.entries(b)) {
      const normal = normalMetin(baslik);
      for (const terim of new Set([...normal.split(" ").map((s) => `normal:"${s}"`), ...kokMetin(normal).split(" ").map((s) => `kok:"${s}"`)])) {
        if (!dizin.has(terim)) dizin.set(terim, []);
        dizin.get(terim).push([id, maddeNo]);
      }
    }
  return dizin;
}

/**
 * Sözlükteki hatalar, girişin ilk sözüyle; boşsa sözlük metne uyar.
 * @param girisler YAML'daki liste
 * @param kanunlar `tohumKanunlari` çıktısı
 * @param basliklar üretilen kenar başlıklarının `kanunlar`ı (`{ [mevzuat_id]: { b, y? } }`)
 * @returns {string[]}
 */
export function denetle(girisler, kanunlar, basliklar) {
  const hatalar = [];
  const gorulen = new Set();
  let dizin;
  girisler.forEach((ham, i) => {
    const giris = ham ?? {};
    const { sozler, haric, yalin, maddeler, inceleme } = giris;
    if (!Array.isArray(sozler) || sozler.length === 0 || !sozler.every(doluMu)) return void hatalar.push(`${i + 1}. giriş: \`sozler\` boş`);
    const ad = `«${sozler[0]}»`;
    for (const alan of yabanci(giris, ["sozler", "haric", "yalin", "maddeler", "inceleme"])) hatalar.push(`${ad}: bilinmeyen alan: ${alan}`);
    if (inceleme !== "taslak" && inceleme !== "ajan_incelemeli") hatalar.push(`${ad}: \`inceleme\` taslak ya da ajan_incelemeli olmalı: ${inceleme}`);

    if (yalin !== undefined && yalin !== true) hatalar.push(`${ad}: \`yalin\` yalnız true olur: ${yalin}`);
    if (yalin === true && haric !== undefined) hatalar.push(`${ad}: \`yalin\` girişte \`haric\` gereksizdir`); // bilinmeyen her sözcük zaten susturur

    if (haric !== undefined && (!Array.isArray(haric) || haric.length === 0 || !haric.every(doluMu))) hatalar.push(`${ad}: \`haric\` boş`);
    else
      (haric ?? []).forEach((yazilan, sira) => {
        const [sozcuk, ...kalan] = sozunSozcukleri(yazilan);
        if (sozcuk === undefined || kalan.length > 0) return void hatalar.push(`${ad}: \`haric\` tek sözcük olmalı: «${yazilan}»`);
        if (haric.findIndex((h) => normalMetin(h) === sozcuk) < sira) hatalar.push(`${ad}: \`haric\` iki kez yazılmış: «${yazilan}»`);
        const susan = sozler.find((soz) => geciyorMu(sozcuk, soz));
        if (susan !== undefined) hatalar.push(`${ad}: \`haric\` girişin kendi sözünü susturur: «${yazilan}» («${susan}»)`);
      });

    const kendiKanunlari = new Set();
    if (!Array.isArray(maddeler) || maddeler.length === 0) hatalar.push(`${ad}: \`maddeler\` boş`);
    else
      for (const hamMadde of maddeler) {
        const madde = hamMadde ?? {};
        const c = maddeyiCoz(madde, kanunlar);
        const yer = c.adi === undefined ? ad : `${ad} ${c.adi}`;
        for (const alan of yabanci(madde, ["adres", "kanun", "madde", "mevzuat_id", "kanit"])) hatalar.push(`${yer}: bilinmeyen alan: ${alan}`);
        if (c.hata !== undefined) {
          hatalar.push(`${yer}: ${c.hata}`);
          continue;
        }
        kendiKanunlari.add(c.id);
        if (basliklar[c.id]?.y?.includes(c.madde_no)) hatalar.push(`${yer}: maddenin hükmü kalmamış`);
        else if (!doluMu(madde.kanit)) hatalar.push(`${yer}: \`kanit\` boş`);
        else if (!duz(c.metin).includes(duz(madde.kanit))) hatalar.push(`${yer}: kanıt madde metninde yok: «${madde.kanit}»`);
      }

    for (const soz of sozler) {
      const sozcukler = sozunSozcukleri(soz);
      const anahtar = sozcukler.toSorted().join(" ");
      if (gorulen.has(anahtar)) hatalar.push(`«${soz}»: söz iki kez yazılmış`);
      gorulen.add(anahtar);
      if (sozcukler.length !== 1) continue;
      dizin ??= baslikDizini(basliklar);
      const baska = sozcuguTerimleri(sozcukler[0]).flatMap((t) => dizin.get(t) ?? []).find(([id]) => !kendiKanunlari.has(id));
      if (baska !== undefined) hatalar.push(`«${soz}»: tek sözcüklü söz başka kanunun başlığında geçiyor: ${kanunlar.get(baska[0])?.no}/${baska[1]} «${basliklar[baska[0]].b[baska[1]]}»`);
    }
  });
  return hatalar;
}
