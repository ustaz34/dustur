// Uyuşmazlık Mahkemesi ve TBB Disiplin Kurulu metinlerinin kapalı sözlüğü: `src/kaynak/karar-sozluk.json` (okuyan: `src/kaynak/karar-suzgeci.ts`). Reklam sözlüğüne EKTİR: yalnız onda olmayanı taşır, kapıda ikisi birleşir.
//
//   node scripts/karar-sozluk.mjs --kararlar <dizin> [--onbellek <dizin>] [--cikti <dosya>] [--liste]
//
//   --kararlar   yayımlanmış yargı kararlarının yerel önbelleği (`tools/arsiv-olcum/.durum/grup-onbellek`, git dışında): `[{ text }]` dizileri. Karar metni depoya girmez, bu yüzden CI'da üretilemez.
//   --onbellek   mevzuat tohumunun dizini (varsayılan `.tohum-onbellek`); tohum indirilmez
//   --liste      yazmaz, sözlüğe girenleri basar: her üretimden sonra elle okunur
//
// OLAĞAN SÖZCÜK: küçük harfle en az 50 ayrı kararda geçiyor; ya da mevzuatta en az 8 kez ve en az 30 kararda; ya da kurumların uyguladığı kanunlarda en az 3 kez ve en az 10 kararda. Yalnız ad olarak kullanılan sözcük hiçbir yoldan girmez.
// BELİRSİZ: ad ya da soyadı da olan (`reklam/adlar.txt`, `karar/adlar-ek.txt`) ya da kararlarda bir kişi sözünün (`Hâkimi`, `Av.`) ardından büyük harfle yazılmış sözcük. Reklam sözlüğünün olağan saydığı sözcük de burada belirsiz
// olabilir: kapıda belirsiz üstündür.
// ÖBEK: `karar/obekler.txt`.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { ONBELLEK_DIZINI, TOHUM, tohumYukle } from "./kural-dogrula/tohum.mjs";
import { AD_DEGIL, adlar, DURUM, GIRMEZ, IKI_HARFLI, katla, KUCUK_SOZCUK, sade } from "./reklam-sozluk.mjs";

const BURASI = dirname(fileURLToPath(import.meta.url));
const VARSAYILAN_CIKTI = join(BURASI, "..", "src", "kaynak", "karar-sozluk.json");
/** Boy sınırı: iki kurumun ortak dosyası, paketin toplamına girer. */
const AZAMI_BAYT = 90 * 1024;
const EN_AZ_KARAR = 50;
const [EN_AZ_MEVZUAT, MEVZUATLA_KARAR] = [8, 30];
/** Bu kurumların uyguladığı kanunlar: Uyuşmazlık Mahkemesi, idari ve hukuk yargılaması, kamulaştırma, trafik, kabahatler, sosyal güvenlik, iş, memurlar, belediye, imar, avukatlık. Sözcüğü burada en az üç kez geçmelidir. */
const ILGILI_KANUN = new Set("2247 2577 2576 2575 6100 7036 2942 2918 5326 5510 4857 657 5393 5216 3194 6183 1136 5235".split(" "));
const [EN_AZ_ILGILI, ILGILIYLE_KARAR] = [3, 10];

/** Mevzuatta bundan çok geçen sözcük (`dava`, `üç`) kişi sözünün ardında yazıldı diye belirsiz sayılmaz. */
const GENEL_MEVZUAT = 300;

/** Beş harfe kadar olan olağan sözcük kapıda belirsiz sayılır (`karar-suzgeci.ts`): kısa yalın adların listesi hiç tamamlanmaz. Burada sayılanlar soyadı olmayan bağlaç, ek fiil ve kararın değişmez sözleridir. */
const KISA_MUAF =
  "ve ile veya ya yada da de ki mi mı mu mü ne bu bir o şu ise için her çok daha gibi kadar göre olan olup olur oldu olsa olma var sonra önce ait dair bile ancak hem hiç aynı başka bazı bütün tüm eden eder edip etti etme iken üzere karşı karar madde kanun idare adli yasa tarih nolu kendi bunun buna bunu onun hangi bölüm kabul talep dosya iptal taraf işlem dava ceza görev yetki esas kamu diğer konu şartı yasal";

/** Ad listelerinde de geçen, ama bu metinlerin her cümlesinde olağan anlamıyla yazılan sözcükler: küçük harfle ve cümle başında görünür, büyük harfle yalnız öbek içinde. */
const HUKUK_SOZU = new Set("dava hukuk ceza görev görevli yetkili yetki esas kamu diğer konu şartı kurulu ücret yazılı yasal karşı başka bütün tabi md en olmak dahil hariç şekil süre sebep iade ifade türlü kez geri devam hakkı dayalı dayanan".split(" "));
/** Reklam sözlüğünde yalnız öbek olarak duran ikiler. */
const EK_IKILI = new Set(["bu", "şu"]);

/** Ardından kişi adı yazılan söz; yakalanan bir ya da iki sözcük ad sayılır. */
const KISI_ARDI = /(?:H[aâ]kimi?|Sav(?:cısı|cı)|Av\.|Avukat|Raportör|Başkan|Üye|Katip|Kâtip)[ \n]+(\p{Lu}\p{L}+)(?:[ \n]+(\p{Lu}\p{L}+))?/gu;
/** Kişi sözünün ardında büyük harfle yazılan ama ad olmayan sözcükler (`Üye Hâkim`, `Hâkimi Düşüncesi`, `Başkan Vekili`). */
const KISI_ARDI_DEGIL = new Set("düşüncesi hakim hakimi hakimin üye başkan vekili adına danıştay yargıtay mahkemesi kararı karar gereği düşünüldü cumhuriyet savcısı savcı hukuk ceza daire dairesi davacı davalı sayın karşı sayılı türk".split(" "));

const satirlar = (ad) => readFileSync(join(BURASI, "karar", ad), "utf-8").split(/\r?\n/).map((s) => s.trim());
const sirala = (s) => [...s].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** `# ==` satırına kadar her satır bir öbek, sonrasında her sözcük tek başına. */
function obekleriOku() {
  const s = satirlar("obekler.txt");
  const sinir = s.findIndex((x) => x.startsWith("# =="));
  const oku = (parca, ayir) => parca.filter((x) => x !== "" && !x.startsWith("#")).flatMap(ayir);
  return { obekler: oku(s.slice(0, sinir), (x) => [x]), tekler: oku(s.slice(sinir), (x) => x.split(/\s+/)) };
}

function kararSozcukleri(dizin) {
  const [kucuk, kisi] = [new Map(), new Set()];
  let karar = 0;
  for (const dosya of readdirSync(dizin).filter((d) => d.endsWith(".json")))
    for (const { text } of JSON.parse(readFileSync(join(dizin, dosya), "utf-8"))) {
      karar++;
      for (const w of new Set([...text.matchAll(KUCUK_SOZCUK)].map((m) => katla(m[0])))) kucuk.set(w, (kucuk.get(w) ?? 0) + 1);
      for (const m of text.matchAll(KISI_ARDI)) for (const w of m.slice(1).filter(Boolean)) if (!KISI_ARDI_DEGIL.has(katla(w))) kisi.add(katla(w));
    }
  return { karar, kucuk, kisi };
}

async function mevzuatSozcukleri(onbellek) {
  const [hepsi, ilgili] = [new Map(), new Map()];
  for (const [anahtar, metinler] of await tohumYukle({ onbellek, indir: false }))
    for (const m of metinler.join("\n").matchAll(KUCUK_SOZCUK))
      for (const sayi of ILGILI_KANUN.has(anahtar.split("|")[1]) ? [hepsi, ilgili] : [hepsi]) sayi.set(katla(m[0]), (sayi.get(katla(m[0])) ?? 0) + 1);
  return { hepsi, ilgili };
}

export async function uret({ kararlar, onbellek = ONBELLEK_DIZINI }) {
  const reklam = JSON.parse(readFileSync(join(BURASI, "..", "src", "kaynak", "reklam-sozluk.json"), "utf-8"));
  const [reklamOlagan, reklamBelirsiz] = [new Set(reklam.olagan.split(" ")), new Set(reklam.belirsiz.split(" "))];
  const ad = adlar();
  const ek = new Set(satirlar("adlar-ek.txt").filter((s) => !s.startsWith("#")).flatMap((s) => s.split(/\s+/)).filter(Boolean));
  const adMi = (w) => [ad.onAd, ad.soyadi, ek].some((k) => k.has(sade(w)));
  const ekliAd = (w) => !AD_DEGIL.has(w) && [1, 2, 3, 4].some((n) => sade(w).length - n > 2 && DURUM.test(sade(w).slice(-n)) && ad.onAd.has(sade(w).slice(0, -n)));
  const { karar, kucuk, kisi } = kararSozcukleri(kararlar);
  if (karar < 1_000) throw new Error(`${kararlar}: ${karar} karar okundu, en az 1.000 beklenir`);
  const { hepsi: mevzuat, ilgili } = await mevzuatSozcukleri(onbellek);
  const { obekler, tekler } = obekleriOku();
  const kullanilabilir = (w) => !ad.yalniz.has(sade(w)) && !GIRMEZ.has(w) && (w.length > 2 || IKI_HARFLI.has(w) || EK_IKILI.has(w));
  const secilen = [...kucuk].filter(([w, n]) => (n >= EN_AZ_KARAR || (n >= MEVZUATLA_KARAR && (mevzuat.get(w) ?? 0) >= EN_AZ_MEVZUAT) || (n >= ILGILIYLE_KARAR && (ilgili.get(w) ?? 0) >= EN_AZ_ILGILI)) && kullanilabilir(w)).map(([w]) => w);
  const kisiMi = (w) => !HUKUK_SOZU.has(w) && (adMi(w) || ekliAd(w) || (kisi.has(w) && (mevzuat.get(w) ?? 0) < GENEL_MEVZUAT));
  const tekSozler = new Set(tekler.map((w) => w.replace("+", "")));
  const belirsiz = new Set([...secilen, ...reklamOlagan].filter((w) => !reklamBelirsiz.has(w) && !tekSozler.has(w) && kisiMi(w)));
  const olagan = secilen.filter((w) => !reklamOlagan.has(w) && (!reklamBelirsiz.has(w) || HUKUK_SOZU.has(w)) && !belirsiz.has(w));
  const adOlan = [...obekler, ...tekler].filter((o) => {
    const w = o.replace(/[+,]/g, "").split(/\s+/).map(katla);
    return w.some((s) => ad.yalniz.has(sade(s))) || (w.length === 1 && adMi(w[0]));
  });
  if (adOlan.length > 0) throw new Error(`karar/obekler.txt: kişi adı da olabilir: ${adOlan.join(", ")}`);
  for (const [ad_, liste] of Object.entries({ obekler, tekler })) {
    const yinelenen = liste.filter((o, i) => liste.indexOf(o) !== i);
    if (yinelenen.length > 0) throw new Error(`karar/obekler.txt: yinelenen (${ad_}): ${yinelenen.join(", ")}`);
  }
  return { karar, kisiSozu: [...belirsiz].filter((w) => !adMi(w) && !ekliAd(w)).length, sozluk: { tohum_sha256: TOHUM.sha256, muaf: [...new Set([...KISA_MUAF.split(" "), ...HUKUK_SOZU])].join(" "), olagan: sirala(olagan).join(" "), belirsiz: sirala(belirsiz).join(" "), tekler: sirala(tekler).join(" "), obekler: sirala(obekler) } };
}

async function main(argumanlar) {
  const secim = { onbellek: ONBELLEK_DIZINI, cikti: VARSAYILAN_CIKTI };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--liste") secim.liste = true;
    else if (["--kararlar", "--onbellek", "--cikti"].includes(a) && argumanlar[i + 1] !== undefined) secim[a.slice(2)] = resolve(argumanlar[++i]);
    else throw new Error(`bilinmeyen seçenek: ${a}`);
  }
  if (secim.kararlar === undefined || !existsSync(secim.kararlar)) throw new Error("--kararlar <dizin> gerekir (karar önbelleği git dışındadır)");
  const { sozluk, karar, kisiSozu } = await uret(secim);
  const metin = `${JSON.stringify(sozluk, null, 1)}\n`;
  const boy = Buffer.byteLength(metin);
  if (secim.liste) console.log(`BELİRSİZ\n${sozluk.belirsiz}\n\nOLAĞAN\n${sozluk.olagan}`);
  const say = (s) => s.split(" ").length;
  console.log(`${karar} karar · olağan ${say(sozluk.olagan)} · belirsiz ${say(sozluk.belirsiz)} (yalnız kişi sözünün ardından: ${kisiSozu}) · tek söz ${say(sozluk.tekler)} · öbek ${sozluk.obekler.length} · ${boy} bayt`);
  if (boy > AZAMI_BAYT) throw new Error(`sözlük ${boy} bayt, sınır ${AZAMI_BAYT}`);
  if (!secim.liste) writeFileSync(secim.cikti, metin);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
