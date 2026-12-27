// K-1 kanaryası (docs/karar-sayimi.md B.2): 24 Aralık 2026 denemesinin (`sayim/deneme-kanarya-1`, eski kod `667a6a24`) sayımını yeni kodunkiyle karşılaştırır. Bağımlılıksızdır, ağa çıkmaz; indirilmiş dosyaları okur.
//
//   node karsilastir.mjs yuk <dizin>/deneme      denemenin plan.json'undan üç kanaryanın yüklerini basar
//   node karsilastir.mjs karsilastir <dizin>     <dizin>/deneme ile <dizin>/2027-01-kanarya-1a, 1b, 1c
//
// Çıkış: 0 tutuyor, 1 tutmuyor, 2 dosya eksik ya da komut yanlış. Çıktıda karar kimliği yoktur.
//
// Denemenin aralıkları ayrıdır; `say` işi ise tek kesintisiz aralık sayar. Bu yüzden her aralık ayrı kısmi sürümdür ve sayımları burada toplanır.
//
// Satır satır aynılık beklenmez: denemeden sonra atıf kuralları değişti. Beklenen, `OKUNAN_KANUNLAR` dışında hiçbir fark olmaması; onlarda da sayımın yalnız artmasıdır.

import { gunzipSync } from "node:zlib";

/**
 * Atfı denemeden sonra okunur olan kanunlar. 5253 ve 5510 kanun adları tablosuna girdi: adlarıyla da tanınır. Tablodaki dört haneli eski kanun numaraları ile 2004 artık «sayılı»sız da okunur («1475 m. 14»). Eskiden
 * bunlar kanuna bağlanamayan madde sayılıyordu: başka kanunun maddesi olmaktan çıkan beklenmez. Tek istisna `docs/karar-sayimi.md` B.2'dedir (5510 ya da 5253 adı başka bir kanunun adıyla yan yana).
 */
export const OKUNAN_KANUNLAR = ["2004", "5253", "5510", "1475", "1630", "2634", "2675", "2908", "3713", "4077", "4925", "5607", "6762"];
/** Bir kararın maddesi bunlardan birindedir. */
const ANA_KUMELER = ["madde", "usul", "degistiren", "karsi_oy"];
/** Azalabilen kümeler: karşı oyda ya da değiştiren kanun olarak bilinen madde gövdede de okununca sayıma geçer. */
const GECILEN = ["karsi_oy", "degistiren"];
const SURUM_ONEKI = "2027-01-kanarya-1";
const KOVA_SAYISI = 64;
const YAZILAN_SORUN = 20;

const satirlari = (metin) => metin.split("\n").filter((x) => x !== "").map((x) => JSON.parse(x));
const sayi = (n) => n.toLocaleString("tr-TR");
const arttir = (m, anahtar, n) => void m.set(anahtar, (m.get(anahtar) ?? 0) + n);

// --- denemenin planı -------------------------------------------------------------------------------------------------------

/** Planın aralıkları: ilk ve son künye satırı, satır sayısı. @throws sayılmamış satır içeren aralıkta: yeni iş onu da sayardı */
export function araliklar(plan) {
  return plan.map((adimlar, i) => {
    const l = adimlar.flat().flatMap((p) => p.dilimler).sort((a, b) => a.bas - b.bas);
    if (l.length === 0) throw new Error(`aralık ${i + 1} boş`);
    for (let j = 1; j < l.length; j++) if (l[j].bas !== l[j - 1].son + 1) throw new Error(`aralık ${i + 1} bitişik değil: ${l[j - 1].son} ile ${l[j].bas} arasında sayılmamış satır var`);
    return { bas: l[0].bas, son: l.at(-1).son, satir: l.reduce((t, d) => t + d.satir, 0) };
  });
}

/** Aralık başına bir `say` yükü. */
export const yukler = (plan) => araliklar(plan).map(({ bas, son }, i) => ({ is: "say", surum: `${SURUM_ONEKI}${String.fromCharCode(97 + i)}`, bas, son }));

// --- sayımlar --------------------------------------------------------------------------------------------------------------

function sayimEkle(s, { dagilim, genel }) {
  for (const x of satirlari(dagilim)) arttir(s.dagilim, JSON.stringify(x.slice(0, -1)), x.at(-1));
  for (const x of satirlari(genel)) arttir(s.genel, JSON.stringify(x.slice(0, -1)), x.at(-1));
}
function listeyeEkle(s, madde, kayitlar) {
  const l = s.liste.get(madde);
  if (l === undefined) s.liste.set(madde, [...kayitlar]);
  else l.push(...kayitlar);
}
const bosSayimlar = () => ({ dagilim: new Map(), genel: new Map(), liste: new Map() });

/** Denemenin üç çıktısı (açılmış metinleri). */
export function denemeOku({ dagilim, genel, liste }) {
  const s = bosSayimlar();
  sayimEkle(s, { dagilim, genel });
  for (const [madde, kayitlar] of satirlari(liste)) listeyeEkle(s, madde, kayitlar.map((k) => JSON.stringify(k)));
  return s;
}

/** Kısmi sürümlerin kovaları, toplanmış. @throws kova eksikse ya da başka sürümünse */
export function kanaryaOku(surumler) {
  const s = { ...bosSayimlar(), surumler: surumler.map(({ ozet }) => ozet) };
  for (const { ozet, genel, kovalar } of surumler) {
    if (kovalar.length !== KOVA_SAYISI || kovalar.some(({ dizin }, k) => dizin.kova !== k || dizin.surum !== ozet.surum)) throw new Error(`${ozet.surum}: kovalar eksik ya da başka sürümün`);
    sayimEkle(s, { dagilim: "", genel });
    for (const { dizin, bin } of kovalar) {
      const uye = (ofset, uzunluk) => gunzipSync(bin.subarray(ofset, ofset + uzunluk)).toString("utf8");
      for (const [madde, { d, l }] of Object.entries(dizin.maddeler)) {
        sayimEkle(s, { dagilim: uye(...d), genel: "" });
        for (const [, , , ofset, uzunluk] of l) listeyeEkle(s, madde, uye(ofset, uzunluk).split("\n").filter((x) => x !== ""));
      }
    }
  }
  return s;
}

// --- karşılaştırma ---------------------------------------------------------------------------------------------------------

const yeri = (l) => l.map((x) => x ?? "tarihsiz").join(", ");
const kanunu = (madde) => madde.slice(0, madde.indexOf("/") < 0 ? undefined : madde.indexOf("/"));
const anahtarlar = (a, b) => new Set([...a.keys(), ...b.keys()]);

/**
 * `sorunlar` boşsa tutuyordur. `artan`: kanun başına `madde` ve `usul` kümelerindeki artış; `eklenen`: kanun başına listeye eklenen kayıt.
 */
export function karsilastir(beklenen, deneme, kanarya) {
  const sorunlar = [];
  const [artan, eklenen] = [new Map(), new Map()];

  for (const { bas, son, satir } of beklenen) {
    const s = kanarya.surumler.find((x) => x.bas === bas && x.son === son);
    if (s === undefined) sorunlar.push(`aralık ${bas}–${son}: bu sınırlarla bitmiş sürüm yok`);
    else if (s.durum !== "tamam") sorunlar.push(`sürüm ${s.surum}: durum ${s.durum}`);
    else if (s.kunye_satiri !== satir) sorunlar.push(`sürüm ${s.surum}: ${s.kunye_satiri} künye satırı saydı, denemede ${satir}`);
  }
  for (const s of kanarya.surumler) if (!beklenen.some((a) => a.bas === s.bas && a.son === s.son)) sorunlar.push(`sürüm ${s.surum} (${s.bas}–${s.son}) denemenin aralığı değil`);
  const karar = kanarya.surumler.reduce((t, s) => t + s.islenen, 0);
  const denemede = [...deneme.genel.values()].reduce((t, n) => t + n, 0);
  if (karar !== denemede) sorunlar.push(`karar sayısı ${denemede} → ${karar}`);

  for (const anahtar of anahtarlar(deneme.genel, kanarya.genel)) {
    const [once, sonra] = [deneme.genel.get(anahtar) ?? 0, kanarya.genel.get(anahtar) ?? 0];
    if (once !== sonra) sorunlar.push(`genel: ${yeri(JSON.parse(anahtar))} ${once} → ${sonra}; mahkeme, daire, yıl ya da hüküm türü değişmemeliydi`);
  }

  /** Okunur olan kanunların maddeleri: küme gözetmeden toplam. */
  const toplamlar = new Map();
  for (const anahtar of anahtarlar(deneme.dagilim, kanarya.dagilim)) {
    const [kume, madde, ...yer] = JSON.parse(anahtar);
    const [once, sonra] = [deneme.dagilim.get(anahtar) ?? 0, kanarya.dagilim.get(anahtar) ?? 0];
    const okunan = OKUNAN_KANUNLAR.includes(kanunu(madde));
    if (okunan && ANA_KUMELER.includes(kume)) {
      const t = toplamlar.get(JSON.stringify([madde, ...yer])) ?? [0, 0];
      toplamlar.set(JSON.stringify([madde, ...yer]), [t[0] + once, t[1] + sonra]);
    }
    if (once === sonra) continue;
    const fark = `dağılım: ${kume} ${madde} (${yeri(yer)}) ${once} → ${sonra}`;
    if (!okunan) sorunlar.push(`${fark}; bu kanunun atfı değişmemeliydi`);
    else if (sonra < once && !GECILEN.includes(kume)) sorunlar.push(`${fark}; yalnız artabilirdi`);
    else if (kume === "madde" || kume === "usul") arttir(artan, kanunu(madde), sonra - once);
  }
  for (const [anahtar, [once, sonra]] of toplamlar) {
    const [madde, ...yer] = JSON.parse(anahtar);
    if (sonra < once) sorunlar.push(`dağılım: ${madde} (${yeri(yer)}) kümelerinin toplamı ${once} → ${sonra}`);
  }

  for (const madde of anahtarlar(deneme.liste, kanarya.liste)) {
    const [once, l] = [new Set(deneme.liste.get(madde) ?? []), kanarya.liste.get(madde) ?? []];
    const sonra = new Set(l);
    const eksik = [...once].filter((k) => !sonra.has(k)).length;
    const yeni = [...sonra].filter((k) => !once.has(k)).length;
    if (sonra.size !== l.length) sorunlar.push(`liste: ${madde} maddesinde yinelenen kayıt var`);
    if (eksik > 0) sorunlar.push(`liste: ${madde} maddesinde ${eksik} kayıt eksik ya da farklı`);
    if (yeni === 0) continue;
    if (OKUNAN_KANUNLAR.includes(kanunu(madde))) arttir(eklenen, kanunu(madde), yeni);
    else sorunlar.push(`liste: ${madde} maddesine ${yeni} kayıt eklendi; bu kanunun atfı değişmemeliydi`);
  }
  return { sorunlar, karar, artan: Object.fromEntries(artan), eklenen: Object.fromEntries(eklenen) };
}

// --- komut satırı ----------------------------------------------------------------------------------------------------------

const KULLANIM = "Kullanım: node karsilastir.mjs yuk <dizin>/deneme | node karsilastir.mjs karsilastir <dizin>";
class OkumaHatasi extends Error {}

export async function calistir([komut, dizin, ...fazla], yaz) {
  const { existsSync, readdirSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const oku = (...yol) => {
    try {
      const bayt = readFileSync(join(...yol));
      return yol.at(-1).endsWith(".gz") ? gunzipSync(bayt) : bayt;
    } catch {
      throw new OkumaHatasi(`okunamadı: ${join(...yol)}`);
    }
  };
  const metin = (...yol) => oku(...yol).toString("utf8");
  if (!["yuk", "karsilastir"].includes(komut) || dizin === undefined || fazla.length > 0) {
    yaz(KULLANIM);
    return 2;
  }
  try {
    if (komut === "yuk") {
      for (const y of yukler(JSON.parse(metin(dizin, "plan.json")))) yaz(JSON.stringify(y));
      return 0;
    }
    const d = join(dizin, "deneme");
    const plan = araliklar(JSON.parse(metin(d, "plan.json")));
    const deneme = denemeOku({ dagilim: metin(d, "dagilim.json.gz"), genel: metin(d, "genel.json.gz"), liste: metin(d, "liste.json.gz") });
    const adlar = readdirSync(dizin).filter((ad) => ad.startsWith(SURUM_ONEKI)).sort();
    const surumler = adlar.map((ad) => ({
      ozet: JSON.parse(metin(dizin, ad, "ozet.json")),
      genel: metin(dizin, ad, "genel.json.gz"),
      kovalar: Array.from({ length: KOVA_SAYISI }, (_, k) => {
        const yol = join(dizin, ad, "kova", String(k).padStart(2, "0"));
        const kova = JSON.parse(metin(`${yol}.json.gz`));
        const bos = Object.keys(kova.maddeler).length === 0 && !existsSync(`${yol}.bin`); // boş nesne inmemiş olabilir
        return { dizin: kova, bin: bos ? new Uint8Array() : oku(`${yol}.bin`) };
      }),
    }));
    const { sorunlar, karar, artan, eklenen } = karsilastir(plan, deneme, kanaryaOku(surumler));
    const kanunlar = (x) => {
      const l = Object.entries(x);
      return `${sayi(l.reduce((t, [, n]) => t + n, 0))}${l.length === 0 ? "" : ` (${l.map(([no, n]) => `${no}: ${sayi(n)}`).join(", ")})`}`;
    };
    yaz(`karar: ${sayi(karar)}; hüküm türü farkı ${sorunlar.filter((x) => x.startsWith("genel:")).length}`);
    yaz(`yeni okunan kanunlarda artan dağılım: ${kanunlar(artan)}; listeye eklenen kayıt: ${kanunlar(eklenen)}`);
    for (const x of sorunlar.slice(0, YAZILAN_SORUN)) yaz(x);
    if (sorunlar.length > YAZILAN_SORUN) yaz(`… ve ${sorunlar.length - YAZILAN_SORUN} fark daha`);
    yaz(sorunlar.length === 0 ? "TUTUYOR" : `TUTMUYOR: ${sorunlar.length} fark`);
    return sorunlar.length === 0 ? 0 : 1;
  } catch (hata) {
    yaz(hata instanceof OkumaHatasi ? hata.message : `okunamadı: ${hata instanceof SyntaxError ? "bozuk JSON" : hata.message}`);
    return 2;
  }
}

if (typeof process !== "undefined" && process.argv?.[1] !== undefined && import.meta.url?.startsWith("file:")) {
  const { pathToFileURL } = await import("node:url");
  if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await calistir(process.argv.slice(2), (x) => console.log(x));
}
