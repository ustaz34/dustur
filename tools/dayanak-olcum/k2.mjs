// K2: kararın andığı madde karardan sonra değişmiş mi? Yerel gerçek kararlardan karar–madde çiftleri seçer, ürün kodunu (`dayanakEkleri`) bellekteki bir arşivle koşar; bakan kişi sonucu maddenin metniyle karşılaştırır.
// Ağa çıkmaz. Karar metni BASILMAZ: yalnız künye ve anılan madde yazılır. Mevzuat metni kamuya açıktır, tarihlerin çevresi basılır.
//   node tools/dayanak-olcum/k2.mjs --dipnotlar <json> --tohum <sayı> [--durum <tools/arsiv-olcum/.durum>] [--adet 10,10,3] [--tablo]
//
// Çiftler okuyucudan BAĞIMSIZ kaba bir ölçüte göre üç kümeye ayrılır (yoksa kaçan not görülmezdi): maddenin metninde ya da dipnot tanımlarında karardan sonraki bir gün yazılı (`degismis` adayı), yalnız önceki 12 ayın
// günü yazılı (`belirsiz` adayı), ikisi de yok (`ayni` adayı; yarısı daha eski not taşır). Gün bir değişiklik notunun olmayabilir: adayın gerçekten değişip değişmediğini bakan kişi söyler.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { DEPO, DURUM, GATEWAY_SRC } from "../ozet-olcum/lib.mjs";

const { values: s } = parseArgs({ options: { durum: { type: "string", default: DURUM }, dipnotlar: { type: "string" }, tohum: { type: "string" }, adet: { type: "string", default: "10,10,3" }, tablo: { type: "boolean", default: false } } });
const tohum = Number(s.tohum);
if (s.tohum === undefined || !Number.isInteger(tohum) || s.dipnotlar === undefined) {
  console.error("kullanım: node tools/dayanak-olcum/k2.mjs --dipnotlar <json> --tohum <tam sayı> [--durum <dizin>] [--adet 10,10,3] [--tablo]");
  process.exit(2);
}
const [degismisAdet, ayniAdet, belirsizAdet] = s.adet.split(",").map(Number);

// --- ürün kodu (Node için paketlenir; Workers modülleri boş sahtedir, bu yolda çağrılmaz) ------------------------------------
const GIRIS = `
  export { dayanakEkleri } from "./dayanak/durum";
  export { KANUN_KABUL_YILI } from "./dayanak/kanun-kabul-yili";
  export { atiflariAyiklaDetay } from "./atif-ayikla";
  export { maddeNoCoz, maddeNoYaz } from "./araclar/madde-ayikla";
  export { KAYNAKTA_OLMAYAN_ADAS, KAYNAKTA_ORTAK_NOLAR } from "./ortak-numarali-kanunlar";
  export { denizMetni } from "./arsiv/ice-aktarma/mevzuat-tohum";
  export { satirlaraHazirla } from "./arsiv/sicak-depo";
  export { parcala } from "./arsiv/parcala";`;
const sahteWorkers = {
  name: "sahte-workers",
  setup(b) {
    b.onResolve({ filter: /^cloudflare:/ }, (a) => ({ path: a.path, namespace: "sahte" }));
    b.onLoad({ filter: /.*/, namespace: "sahte" }, () => ({ contents: "export class WorkflowEntrypoint {} export class WorkerEntrypoint {} export class DurableObject {} export class NonRetryableError extends Error {} export const env = {};" }));
  },
};
const esbuild = createRequire(join(DEPO, "gateway", "package.json"))("esbuild");
const gecici = mkdtempSync(join(tmpdir(), "dayanak-k2-"));
const cikis = join(gecici, "urun.mjs");
await esbuild.build({ stdin: { contents: GIRIS, resolveDir: GATEWAY_SRC, loader: "ts" }, bundle: true, format: "esm", platform: "node", target: "node22", outfile: cikis, logLevel: "error", plugins: [sahteWorkers] });
const urun = await import(pathToFileURL(cikis).href);
rmSync(gecici, { recursive: true, force: true });

// --- veri ----------------------------------------------------------------------------------------------------------------
/** Tabloda olmayan ama 1960 öncesi seriden olan, kararlarda anılan kanunlar (tohumun madde dosyasında tertip yoktur). */
const ESKI_SERI = new Set(["442", "1567", "2313", "4081", "4785", "5434", "5682", "5846", "5953", "6197", "6964", "7258", "7338", "7478"]);
/** Metni komşu maddeyi de taşıyan maddeler: hangi notun kimin olduğu ayrıca incelendi, burada seçilmez. */
const KOMSULU = new Set(["2004/8", "2004/111", "2004/128", "2004/142", "2004/169", "2004/308", "2004/309", "2004/362", "492/138"]);
const kanunlar = new Map(); // no → mevzuat_id → maddeler
for (const m of JSON.parse(readFileSync(join(s.durum, "maddeler.json"), "utf8"))) {
  if (m.tur !== "KANUN" || urun.KAYNAKTA_ORTAK_NOLAR.has(m.mevzuat_no) || urun.KAYNAKTA_OLMAYAN_ADAS.has(m.mevzuat_no)) continue;
  if (!kanunlar.has(m.mevzuat_no)) kanunlar.set(m.mevzuat_no, []);
  kanunlar.get(m.mevzuat_no).push(m);
}
const dipnotlar = new Map(JSON.parse(readFileSync(s.dipnotlar, "utf8")).flatMap((x) => x.results ?? [x]).map((x) => [String(x.mevzuat_id), x.dipnotlar]));

/** Maddenin metni ve imlerinin tanımları (kaba tarih araması bunun üstündedir). `eksikTanim`: maddede tanımı elde olmayan dipnot var; döküm en çok anılan 35 kanunun tanımlarını taşımaz. */
function maddeHam(no, madde) {
  const l = (kanunlar.get(no) ?? []).filter((m) => {
    const c = urun.maddeNoCoz(m.madde_no);
    return c !== null && urun.maddeNoYaz(c) === madde;
  });
  if (l.length !== 1) return null;
  const metin = `${l[0].madde_baslik ?? ""}\n${l[0].metin}`;
  const kaynak = dipnotlar.get(l[0].mevzuat_id) ?? "";
  const tanimlar = [...new Set([...metin.matchAll(/\[(\d{1,3})\]/g)].map((x) => x[1]))].map((n) => kaynak.split("\n").filter((x) => x.startsWith(`[${n}] `)));
  return { metin: [metin, ...tanimlar.flat()].join("\n"), eksikTanim: tanimlar.some((l) => l.length === 0) };
}
const gunler = (metin) => [...metin.matchAll(/(?<!\d)(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?((?:19|20)\d{2})(?!\d)/g)].map((m) => ({ gun: `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, yer: m.index }));

// --- seçim ---------------------------------------------------------------------------------------------------------------
/** Sabit tohumlu rastgele (mulberry32). */
function rastgele(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const zar = rastgele(tohum);
const dizin = join(s.durum, "grup-onbellek");
const dosyalar = readdirSync(dizin).sort();
const kumeler = { degismis: [], ayni: [], belirsiz: [] };
const hedef = { degismis: degismisAdet, ayni: ayniAdet, belirsiz: belirsizAdet };
const gorulen = new Set();
const kanunSayisi = new Map();
const doldu = () => Object.keys(hedef).every((k) => kumeler[k].length >= hedef[k]);
/** Dosyalar tek tek açılır (bellek), her turda her dosyadan bir dilim: küme tek yılın kararlarıyla dolmaz. */
for (let tur = 0; tur < 4 && !doldu(); tur++) {
  for (const f of dosyalar) {
    if (doldu()) break;
    const kararlar = JSON.parse(readFileSync(join(dizin, f), "utf8"));
    const once = Object.fromEntries(Object.keys(hedef).map((k) => [k, kumeler[k].length]));
    for (let i = 0; i < 250; i++) {
      const k = kararlar[Math.floor(zar() * kararlar.length)];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k.karar_tarihi ?? "")) continue;
      for (const a of urun.atiflariAyiklaDetay(k.text).atiflar) {
        if (a.tur !== "kanun" || gorulen.has(`${a.no}/${a.madde}`) || KOMSULU.has(`${a.no}/${a.madde}`) || (kanunSayisi.get(a.no) ?? 0) >= 4) continue;
        const h = maddeHam(a.no, a.madde);
        if (h === null) continue;
        const ham = h.metin;
        const t = k.karar_tarihi;
        const g = gunler(ham).map((x) => x.gun);
        const birYilOnce = `${Number(t.slice(0, 4)) - 1}${t.slice(4)}`;
        const kume = g.some((x) => x > t) ? "degismis" : g.some((x) => x >= birYilOnce) ? "belirsiz" : "ayni";
        if (kume !== "degismis" && h.eksikTanim) continue; // değişiklik elde olmayan dipnotta yazıyor olabilir (5237 m.53)
        // Bir dosya bir turda her kümeye en çok iki çift verir; `ayni` kümesinin yarısı eski not taşır.
        if (kumeler[kume].length >= hedef[kume] || kumeler[kume].length - once[kume] >= 2) continue;
        if (kume === "ayni" && kumeler.ayni.filter((c) => c.eskiNotlu === g.length > 0).length >= Math.ceil(hedef.ayni / 2)) continue;
        gorulen.add(`${a.no}/${a.madde}`);
        kanunSayisi.set(a.no, (kanunSayisi.get(a.no) ?? 0) + 1);
        kumeler[kume].push({ no: a.no, madde: a.madde, eskiNotlu: g.length > 0, ham, karar: k });
      }
    }
  }
}

// --- arşiv (bellekte D1) ----------------------------------------------------------------------------------------------------
const sql = new DatabaseSync(":memory:");
const gocler = join(DEPO, "gateway", "migrations", "arsiv_sicak");
for (const f of readdirSync(gocler).sort()) sql.exec(readFileSync(join(gocler, f), "utf8"));
const hazirla = (metin) => {
  let d = [];
  const deyim = sql.prepare(metin);
  const o = {
    bind: (...x) => ((d = x), o),
    all: async () => ({ results: deyim.all(...d), meta: { rows_read: 0 } }),
    run: async () => ({ results: [], meta: { changes: Number(deyim.run(...d).changes) } }),
  };
  return o;
};
const db = { prepare: hazirla, batch: async (l) => { const r = []; for (const x of l) r.push(await x.run()); return r; } };
const belgeEkle = sql.prepare("INSERT INTO belge (kimlik, tur, kaynak, kaynak_kolu, kunye_json, tamlik, alinma_zamani, indeks_durumu, kokleyici, kaynak_veri) VALUES (?, 'mevzuat', 'tohum', 'arsiv_tohum', ?, 'tam', '2026-12-23', 'yalniz_fts', 'x', ?)");
const parcaEkle = sql.prepare("INSERT INTO parca (belge_kimlik, sira, madde_no, ham, normal, kok) VALUES (?, ?, ?, ?, '', '')");
const ciftler = Object.entries(kumeler).flatMap(([kume, l]) => l.map((c) => ({ ...c, kume })));
for (const no of new Set(ciftler.flatMap((c) => urun.atiflariAyiklaDetay(c.karar.text).atiflar.flatMap((a) => (a.tur === "kanun" ? [a.no] : []))))) {
  const l = kanunlar.get(no);
  if (l === undefined || new Set(l.map((m) => m.mevzuat_id)).size > 1) continue;
  const eski = (urun.KANUN_KABUL_YILI.get(no) ?? 9999) < 1960 || ESKI_SERI.has(no);
  const id = l[0].mevzuat_id;
  const kimlik = eski ? `bedesten_mevzuat:${id}` : `tr://kanun/${no}`;
  const kunye = { tip: "mevzuat", kaynak: "bedesten_mevzuat", kimlik: `bedesten_mevzuat:${id}`, mevzuat_no: no, ad: l[0].mevzuat_adi, tur: "Kanun", tertip: eski ? "3" : "5", rg_tarihi: null, resmi_link: "https://ornek.test/" };
  belgeEkle.run(kimlik, JSON.stringify(kunye), JSON.stringify({ mevzuat_id: id, dipnotlar: dipnotlar.get(id) ?? undefined }));
  const metin = urun.satirlaraHazirla(urun.denizMetni(l.map((m) => ({ baslik: m.madde_baslik, metin: m.metin }))), "mevzuat");
  for (const p of urun.parcala(metin, "mevzuat").parcalar) parcaEkle.run(kimlik, p.sira, p.madde_no, p.ham);
}
const ab = { env: { ARSIV_SICAK: db }, saat: () => new Date() };

// --- sonuç -------------------------------------------------------------------------------------------------------------------
const kunyeYaz = ({ source, court, esas_no, karar_no, karar_tarihi }) => `${{ yargitay: "Yargıtay ", danistay: "Danıştay " }[source] ?? ""}${court} E. ${esas_no} K. ${karar_no} T. ${karar_tarihi}`;
const tek = (m) => m.replace(/\s+/g, " ");
const ozet = {};
for (const c of ciftler) {
  const [ek] = await urun.dayanakEkleri(ab, [{ metin: c.karar.text, karar_tarihi: c.karar.karar_tarihi }], 60_000);
  const m = ek.dayanak_durumu?.maddeler.find((x) => x.kanun_no === c.no && x.madde === c.madde);
  const durum = m?.durum ?? (ek.dayanak_durumu === null ? ek.notlar.join() : "ilk 20 maddede değil");
  ozet[`${c.kume} → ${durum}`] = (ozet[`${c.kume} → ${durum}`] ?? 0) + 1;
  if (s.tablo) {
    console.log(`  [${JSON.stringify(kunyeYaz(c.karar))}, ${JSON.stringify(c.karar.karar_tarihi)}, ${JSON.stringify(c.no)}, ${JSON.stringify(c.madde)}, ${JSON.stringify(durum)}, ${JSON.stringify(m?.degisiklikler[0]?.tarih ?? null)}],`);
    continue;
  }
  console.log(`\n[${c.kume}] ${kunyeYaz(c.karar)} · ${c.no} m.${c.madde} → ${durum}${m?.neden ? ` (${m.neden})` : ""}`);
  for (const n of m?.degisiklikler ?? []) console.log(`   okunan: ${n.tarih} | ${n.tur} | ${n.kapsam} | ${n.kanun_no ?? "-"} | ${n.kaynak}`);
  // Bakan kişi için: maddede yazılı bütün günler, yenisi önce, çevresiyle.
  for (const g of gunler(c.ham).sort((x, y) => (x.gun < y.gun ? 1 : -1)).slice(0, c.kume === "ayni" ? 12 : 6)) console.log(`   metinde ${g.gun}${g.gun > c.karar.karar_tarihi ? " SONRA" : ""}: … ${tek(c.ham.slice(Math.max(0, g.yer - 60), g.yer + 130))}`);
}
if (!s.tablo) console.log("\n", ozet);
