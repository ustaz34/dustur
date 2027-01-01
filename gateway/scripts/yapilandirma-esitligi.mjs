// Dağıtım yapılandırması bağlama eşitliği denetimi (R3 I-5).
//
//   npm run yapilandirma-esitligi                                  git dışı yerel kopyalar ↔ izlenen yapılandırmalar (yerel kopya yoksa o çift atlanır)
//   node scripts/yapilandirma-esitligi.mjs --ana <dosya> --yerel <dosya> [--siki]   tek çift (testler için)
//
// Neden: `docs/kurulum.md` §A.4 deploy için git dışı `wrangler.yerel.jsonc` kopyasını söyler; kopya eskiyse (izlenen `wrangler.jsonc`'e sonradan eklenen D1, Vectorize, Queues, cron, servis
// bağlaması, hız sınırlayıcı yoksa) `wrangler deploy` bu bağlamaları SESSİZCE düşürür: gece cron'u, arşiv, kuyruk tüketicisi ve KVKK köprüsü çalışmaz. Bu betik iki dosyanın BAĞLAMA ADLARINI
// karşılaştırır ve eksikleri listeler.
//
// GİZLİLİK: yerel kopya gerçek değer taşır (`UA_ILETISIM`, `database_id`, KV `id` ...). Betik YALNIZ bağlama/değişken ADLARINI okur ve yazdırır; HİÇBİR DEĞER (ne eşleşenin ne farklının)
// stdout/stderr'e girmez. Ayrıştırma hatasında da hata iletisi yazılmaz (`JSON.parse` iletisi dosyanın bir parçasını içerebilir): yalnız "ayrıştırılamadı".
//
// Karşılaştırılan kümeler: `kv`, `r2`, `d1`, `vectorize`, `ai`, `kuyruk_uretici`, `kuyruk_tuketici` (kuyruk adı), `do`, `do_sinifi` (migrations), `servis`, `ratelimit`, `workflow`, `container`, `var` (yalnız
// AD), paketleme ayarları (`modul_kurali`, `takma_ad`, `paketleme`) ve cron SAYISI.
// İki DEĞER de karşılaştırılır, yalnız «farklı» denir, değer yazılmaz: cron ifadeleri (kanaryanın dakikası ve 3–20 arasındaki saati bilerek farklı olabilir) ve `vars.ORTAM`.
// Çıkış: eksik (ana yapılandırmada olup yerelde olmayan) ya da farklı değer varsa 1; `--siki` ile fazla (yerelde olup ana yapılandırmada olmayan) da 1; aksi 0.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const GATEWAY = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Varsayılan çiftler: [yerel, ana]. */
export const VARSAYILAN_CIFTLER = [
  ["wrangler.yerel.jsonc", "wrangler.jsonc"],
  ["wrangler.yerel-ice-aktarma.jsonc", "wrangler.ice-aktarma.jsonc"],
];

// --- JSONC okuyucu (test/yardimci/jsonc.ts ile aynı kurallar; betik testlerden bağımsız çalışsın diye burada) ----------------------------------------------------------------------------------

function dizgiSonu(metin, bas) {
  let j = bas + 1;
  while (j < metin.length && metin[j] !== '"') j += metin[j] === "\\" ? 2 : 1;
  return Math.min(j + 1, metin.length);
}

function yorumlariAt(metin) {
  let cikti = "";
  let i = 0;
  while (i < metin.length) {
    const c = metin[i];
    const sonraki = metin[i + 1];
    if (c === '"') {
      const son = dizgiSonu(metin, i);
      cikti += metin.slice(i, son);
      i = son;
    } else if (c === "/" && sonraki === "/") {
      while (i < metin.length && metin[i] !== "\n") i += 1;
    } else if (c === "/" && sonraki === "*") {
      const son = metin.indexOf("*/", i + 2);
      i = son === -1 ? metin.length : son + 2;
    } else {
      cikti += c;
      i += 1;
    }
  }
  return cikti;
}

function sondakiVirgulleriAt(metin) {
  let cikti = "";
  let i = 0;
  while (i < metin.length) {
    const c = metin[i];
    if (c === '"') {
      const son = dizgiSonu(metin, i);
      cikti += metin.slice(i, son);
      i = son;
    } else if (c === ",") {
      let j = i + 1;
      while (j < metin.length && /\s/.test(metin[j])) j += 1;
      if (metin[j] !== "}" && metin[j] !== "]") cikti += c;
      i += 1;
    } else {
      cikti += c;
      i += 1;
    }
  }
  return cikti;
}

/** JSONC metnini nesneye çevirir; bozuksa `null` (hata iletisi dosyanın parçasını taşıyabileceğinden yutulur). */
export function jsoncCoz(metin) {
  try {
    const ham = JSON.parse(sondakiVirgulleriAt(yorumlariAt(metin)));
    return ham !== null && typeof ham === "object" && !Array.isArray(ham) ? ham : null;
  } catch {
    return null;
  }
}

// --- cron ifadeleri --------------------------------------------------------------------------------------------------------------------------------------------------------------------

/** `src/zamanlanmis.ts`teki cron sabitleri (`KANARYA`, `GECE` ...). Kapı bu ifadeleri birebir eşleştirir; tanımadığı her ifade kanaryadır. */
export function cronSabitleri() {
  const metin = readFileSync(join(GATEWAY, "src", "zamanlanmis.ts"), "utf8");
  return Object.fromEntries([...metin.matchAll(/^export const ([A-Z]+)_CRONU = "([^"]+)";/gm)].map((e) => [e[1], e[2]]));
}

/**
 * Kanarya satırı tek biçime indirilir: dakikası tek bir sayı, saati sabittekiyle aynı ya da 3–20 arasında tek bir sayı (docs/kurulum.md §A.4: her kurulum kendi dakika ve saatini yazar), gün, ay ve
 * haftanın günü sabittekiyle aynı. Gerisi ham metniyle karşılaştırılır: kapı sabitleri birebir eşler, fazladan boşluk taşıyan gece ifadesi kanaryaya düşer.
 */
function cronBicimi(ifade, sabitler) {
  const alanlar = String(ifade).trim().split(/\s+/);
  const kanarya = sabitler.KANARYA?.split(" ");
  const baskasi = Object.entries(sabitler).some(([ad, s]) => ad !== "KANARYA" && s === ifade);
  const kanaryaMi =
    !baskasi &&
    kanarya !== undefined &&
    alanlar.length === 5 &&
    /^[0-5]?[0-9]$/.test(alanlar[0]) &&
    (alanlar[1] === kanarya[1] || /^(0?[3-9]|1[0-9]|20)$/.test(alanlar[1])) &&
    alanlar.slice(2).join(" ") === kanarya.slice(2).join(" ");
  return kanaryaMi ? "kanarya" : String(ifade);
}

function cronKumesi(ayar) {
  const sabitler = cronSabitleri();
  return JSON.stringify(dizi(nesne(ayar.triggers).crons).map((c) => cronBicimi(c, sabitler)).sort());
}

// --- bağlama adları -------------------------------------------------------------------------------------------------------------------------------------------------------------------------

const dizi = (x) => (Array.isArray(x) ? x : []);
const nesne = (x) => (x !== null && typeof x === "object" && !Array.isArray(x) ? x : {});
const dizgi = (x) => (typeof x === "string" && x !== "" ? x : null);

/**
 * Yapılandırmadaki bağlama ve değişken ADLARINI (`<tür>:<ad>`, sıralı, tekrarsız) ile cron sayısını çıkarır. Değerler (kimlik, kova/veritabanı adı, alan adı ...) okunmaz.
 *
 * @param {Record<string, unknown>} ayar
 * @returns {{ adlar: string[], cronSayisi: number }}
 */
export function baglamalar(ayar) {
  const adlar = new Set();
  const ekle = (tur, ad) => {
    const d = dizgi(ad);
    if (d !== null) adlar.add(`${tur}:${d}`);
  };
  for (const k of dizi(ayar.kv_namespaces)) ekle("kv", nesne(k).binding);
  for (const k of dizi(ayar.r2_buckets)) ekle("r2", nesne(k).binding);
  for (const k of dizi(ayar.d1_databases)) ekle("d1", nesne(k).binding);
  for (const k of dizi(ayar.vectorize)) ekle("vectorize", nesne(k).binding);
  ekle("ai", nesne(ayar.ai).binding);
  const kuyruklar = nesne(ayar.queues);
  for (const k of dizi(kuyruklar.producers)) ekle("kuyruk_uretici", nesne(k).binding);
  for (const k of dizi(kuyruklar.consumers)) ekle("kuyruk_tuketici", nesne(k).queue);
  for (const k of dizi(nesne(ayar.durable_objects).bindings)) ekle("do", nesne(k).name);
  for (const m of dizi(ayar.migrations)) {
    for (const sinif of [...dizi(nesne(m).new_classes), ...dizi(nesne(m).new_sqlite_classes)]) ekle("do_sinifi", sinif);
  }
  for (const k of dizi(ayar.services)) ekle("servis", nesne(k).binding);
  for (const k of dizi(ayar.ratelimits)) ekle("ratelimit", nesne(k).name);
  for (const k of dizi(ayar.workflows)) ekle("workflow", nesne(k).binding);
  for (const k of dizi(ayar.containers)) ekle("container", nesne(k).class_name);
  for (const ad of Object.keys(nesne(ayar.vars))) ekle("var", ad);
  // Paketleme ayarları: eksikse kapı çalışır ama açılışı yavaşlar, Cloudflare yayını reddedebilir (docs/kurulum.md "Açılış süresi").
  for (const k of dizi(ayar.rules)) for (const desen of dizi(nesne(k).globs)) ekle("modul_kurali", desen);
  for (const ad of Object.keys(nesne(ayar.alias))) ekle("takma_ad", ad);
  for (const ad of ["minify", "keep_names", "find_additional_modules"]) if (ayar[ad] === true) ekle("paketleme", ad);
  if (dizgi(nesne(ayar.build).command) !== null) ekle("paketleme", "build");
  return { adlar: [...adlar].sort(), cronSayisi: dizi(nesne(ayar.triggers).crons).length };
}

/**
 * İki yapılandırmayı karşılaştırır. `eksik`: ana yapılandırmada olup yerelde olmayan adlar; `fazla`: yerelde olup ana yapılandırmada olmayanlar; `cronEksik`: yerelde eksik cron sayısı;
 * `cronFarkli`, `ortamFarkli`: değer farkı (yalnız evet/hayır). Yerelde hiç olmayan `ORTAM` fark değil, eksik addır.
 *
 * @returns {{ eksik: string[], fazla: string[], cronEksik: number, cronFarkli: boolean, ortamFarkli: boolean, anaSayisi: number, yerelSayisi: number }}
 */
export function karsilastir(ana, yerel) {
  const a = baglamalar(ana);
  const y = baglamalar(yerel);
  const yerelKume = new Set(y.adlar);
  const anaKume = new Set(a.adlar);
  return {
    eksik: a.adlar.filter((ad) => !yerelKume.has(ad)),
    fazla: y.adlar.filter((ad) => !anaKume.has(ad)),
    cronEksik: Math.max(0, a.cronSayisi - y.cronSayisi),
    cronFarkli: cronKumesi(ana) !== cronKumesi(yerel),
    ortamFarkli: nesne(ana.vars).ORTAM !== undefined && nesne(yerel.vars).ORTAM !== undefined && nesne(ana.vars).ORTAM !== nesne(yerel.vars).ORTAM,
    anaSayisi: a.adlar.length,
    yerelSayisi: y.adlar.length,
  };
}

/** Bir çifti denetler; satırlar (yalnız adlar ve sayılar) ve çıkış kodunu döner. */
export function ciftiDenetle(anaYol, yerelYol, { siki = false } = {}) {
  const ad = `${yerelYol.split(/[\\/]/).pop()} ↔ ${anaYol.split(/[\\/]/).pop()}`;
  if (!existsSync(yerelYol)) return { satirlar: [`${ad}: yerel kopya yok, atlandı`], kod: 0 };
  if (!existsSync(anaYol)) return { satirlar: [`${ad}: izlenen yapılandırma yok`], kod: 1 };
  const ana = jsoncCoz(readFileSync(anaYol, "utf8"));
  const yerel = jsoncCoz(readFileSync(yerelYol, "utf8"));
  if (ana === null) return { satirlar: [`${ad}: izlenen yapılandırma ayrıştırılamadı`], kod: 1 };
  if (yerel === null) return { satirlar: [`${ad}: yerel kopya ayrıştırılamadı`], kod: 1 };
  const s = karsilastir(ana, yerel);
  const satirlar = [`${ad}: ana ${s.anaSayisi} ad, yerel ${s.yerelSayisi} ad`];
  if (s.eksik.length > 0) satirlar.push(`  EKSİK (ana yapılandırmada var, yerelde yok; deploy bunları DÜŞÜRÜR): ${s.eksik.join(", ")}`);
  if (s.cronEksik > 0) satirlar.push(`  EKSİK cron: yerelde ${s.cronEksik} adet eksik (cron sayısı ana yapılandırmadan az)`);
  if (s.cronFarkli) satirlar.push("  farklı: cron");
  if (s.ortamFarkli) satirlar.push("  farklı: ORTAM (yerel kopyada izlenen dosyadaki değeri bırakın; başka ortamı dosyaya yazmayın, yayın komutunda --var ile verin)");
  if (s.fazla.length > 0) satirlar.push(`  FAZLA (yerelde var, ana yapılandırmada yok): ${s.fazla.join(", ")}`);
  const eksikVar = s.eksik.length > 0 || s.cronEksik > 0 || s.cronFarkli || s.ortamFarkli;
  const kod = eksikVar || (siki && s.fazla.length > 0) ? 1 : 0;
  if (kod === 0) satirlar.push("  eşit");
  return { satirlar, kod };
}

// --- komut satırı ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------

function ana(argv) {
  const secenek = (ad) => {
    const i = argv.indexOf(ad);
    return i === -1 ? null : (argv[i + 1] ?? null);
  };
  const siki = argv.includes("--siki");
  const anaYol = secenek("--ana");
  const yerelYol = secenek("--yerel");
  const ciftler = anaYol !== null && yerelYol !== null ? [[resolve(yerelYol), resolve(anaYol)]] : VARSAYILAN_CIFTLER.map(([y, a]) => [join(GATEWAY, y), join(GATEWAY, a)]);
  let kod = 0;
  for (const [y, a] of ciftler) {
    const sonuc = ciftiDenetle(a, y, { siki });
    for (const satir of sonuc.satirlar) console.log(satir);
    kod = Math.max(kod, sonuc.kod);
  }
  return kod;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = ana(process.argv.slice(2));
}
