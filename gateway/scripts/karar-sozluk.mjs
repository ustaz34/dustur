// Karar metinlerinin kapalı sözlükleri (okuyan: `src/kaynak/karar-suzgeci.ts`). Her biri öncekilere EKTİR: yalnız onlarda olmayanı taşır, kapıda birleşirler.
//   karar   `src/kaynak/karar-sozluk.json`: Uyuşmazlık Mahkemesi ve TBB Disiplin Kurulu; Reklam sözlüğüne ek
//   tihek   `src/kaynak/tihek-sozluk.json`: TİHEK; ikisine ek
//
//   node scripts/karar-sozluk.mjs --kararlar <dizin> [--tur karar|tihek] [--onbellek <dizin>] [--cikti <dosya>] [--liste]
//
//   --kararlar   yayımlanmış yargı kararlarının yerel önbelleği (`tools/arsiv-olcum/.durum/grup-onbellek`, git dışında): `[{ text }]` dizileri. Karar metni depoya girmez, bu yüzden CI'da üretilemez.
//   --onbellek   mevzuat tohumunun dizini (varsayılan `.tohum-onbellek`); tohum indirilmez
//   --liste      yazmaz, sözlüğe girenleri basar: her üretimden sonra elle okunur
//
// OLAĞAN SÖZCÜK: küçük harfle en az 50 ayrı kararda geçiyor; ya da mevzuatta en az 8 kez ve en az 30 kararda; ya da kurumların uyguladığı kanunlarda en az 3 kez ve en az 10 kararda. Yalnız ad olarak kullanılan sözcük hiçbir yoldan girmez.
// TİHEK'te bunlara iki kapı eklenir, çünkü yerel önbellekteki yargı kararları ayrımcılık ve infaz sözlerini az taşır: ilgili kanunlarda en az 8 kez (`reklam-sozluk.mjs` kuralı) ya da TİHEK'in doğrudan uyguladığı kanunlarda (`oz`) en az 2 kez, ikisinde de en az 5 kararda.
// BELİRSİZ: ad ya da soyadı da olan (`reklam/adlar.txt`, `karar/adlar-ek.txt`; TİHEK'te `tihek/adlar-ek.txt` de) ya da kararlarda bir kişi sözünün (`Hâkimi`, `Av.`) ardından büyük harfle yazılmış sözcük. Reklam sözlüğünün olağan saydığı sözcük de burada belirsiz
// olabilir: kapıda belirsiz üstündür.
// ÖBEK: `karar/obekler.txt`, `tihek/obekler.txt`.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { ONBELLEK_DIZINI, TOHUM, tohumYukle } from "./kural-dogrula/tohum.mjs";
import { AD_DEGIL, adlar, DURUM, GIRMEZ, IKI_HARFLI, katla, KUCUK_SOZCUK, sade } from "./reklam-sozluk.mjs";

const BURASI = dirname(fileURLToPath(import.meta.url));
const sozlukYolu = (ad) => join(BURASI, "..", "src", "kaynak", `${ad}-sozluk.json`);
const EN_AZ_KARAR = 50;
const [EN_AZ_MEVZUAT, MEVZUATLA_KARAR] = [8, 30];
const [EN_AZ_ILGILI, ILGILIYLE_KARAR] = [3, 10];
/** `oz`ü olan türün kapıları: ilgili kanunlardaki ve `oz` kanunlardaki en az geçiş; ikisinde de sözcük en az bu kadar kararda yazılmış olmalıdır (kanunun yazıp kararların kullanmadığı çekimler sözlüğü doldurur). Olağan söz hangi kapıdan girerse girsin `oz`de de en az YALNIZ_OZ kez geçmelidir. */
const [YALNIZ_ILGILI, YALNIZ_OZ, KANUNLA_KARAR] = [8, 2, 15];

/** Mevzuatta bundan çok geçen sözcük (`dava`, `üç`) kişi sözünün ardında yazıldı diye belirsiz sayılmaz. */
const GENEL_MEVZUAT = 300;

/** Beş harfe kadar olan olağan sözcük kapıda belirsiz sayılır (`karar-suzgeci.ts`): kısa yalın adların listesi hiç tamamlanmaz. Burada sayılanlar soyadı olmayan bağlaç, ek fiil ve kararın değişmez sözleridir. */
const KISA_MUAF =
  "ve ile veya ya yada da de ki mi mı mu mü ne bu bir o şu ise için her çok daha gibi kadar göre olan olup olur oldu olsa olma var sonra önce ait dair bile ancak hem hiç aynı başka bazı bütün tüm eden eder edip etti etme iken üzere karşı karar madde kanun idare adli yasa tarih nolu kendi bunun buna bunu onun hangi bölüm kabul talep dosya iptal taraf işlem dava ceza görev yetki esas kamu diğer konu şartı yasal";

/** TİHEK metinlerinde bunlara eklenenler. */
const KISA_MUAF_TIHEK =
  "iş ek ekli amacı aynen ayrı çünkü değil diye dışı eğer etmek etmez etmiş halde halen ihlal iddia içi iki ikisi ilan imkan kimse kısmı neden neler niyet olaya olayı olmaz olmuş onlar onu ona oranı oysa önemi önüne puan puanı rapor resen sonuç soru süreç test tıbbi tüzel unsur usulü üzeri yahut yani yaşı yeri yine yön yönde yönü yoksa zaten zira şekli ölçüt fiili tanım defa sevk nakil nakli araç kötü idari zarar para üç";

/** Kapıda bu boya kadar olan olağan sözcük `muaf` değilse belirsizdir (`karar-suzgeci.ts: KISA`). */
const KISA = 5;
/** Soyadı da olan eylem biçimleri (`ödemiş`, `kalmaz`, `kazanır`): `muaf` değilse TİHEK yolunda belirsizdir, ayrıca yazılmaz. Kapıdakinin eşi (`karar-suzgeci.ts`); eşliğini `test/kaynak/tihek-karari.test.ts` denetler. */
export const SOYADI_BICIMI = /(?:m[ıiuü]ş|m[ae]z|(?<![dt])[ıiuü]r)$/;

/** Ad listelerinde de geçen, ama bu metinlerin her cümlesinde olağan anlamıyla yazılan sözcükler: küçük harfle ve cümle başında görünür, büyük harfle yalnız öbek içinde. */
const HUKUK_SOZU = new Set("dava hukuk ceza görev görevli yetkili yetki esas kamu diğer konu şartı kurulu ücret yazılı yasal karşı başka bütün tabi md en olmak dahil hariç şekil süre sebep iade ifade türlü kez geri devam hakkı dayalı dayanan".split(" "));
/**
 * `temel`: ek olunan sözlükler. `adlar`: `adlar-ek.txt`si okunan dizinler. `ilgili`: kurumların uyguladığı kanunlar; sözcüğü burada en az üç kez geçmelidir. `oz`: TİHEK'in doğrudan uyguladıkları. `cekimsiz`: kapıda `cekimler` açıktır. `bitisik`: yer kazanmak için öbekler tek dizgede (`|` ile), belirsizlerden yalnız temelde olağan duran ve kısa olmayanlar yazılır (öbürü yazılmasa da gizlenir ya da belirsizdir). `azami`: boy sınırı (bayt), dosya paketin toplamına girer.
 * karar: Uyuşmazlık Mahkemesi, idari ve hukuk yargılaması, kamulaştırma, trafik, kabahatler, sosyal güvenlik, iş, memurlar, belediye, imar, avukatlık.
 * tihek: TİHEK, Anayasa, şiddetin önlenmesi, engelliler, sosyal hizmet, çocuk koruma, infaz, kolluk, yabancılar, ceza, iş, memurlar, sendika, sağlık, öğretim, ÖSYM, medeni hukuk, borçlar, kişisel veri, bilgi edinme ve dilekçe.
 */
const TURLER = {
  karar: { temel: ["reklam"], adlar: ["karar"], azami: 90 * 1024, ilgili: "2247 2577 2576 2575 6100 7036 2942 2918 5326 5510 4857 657 5393 5216 3194 6183 1136 5235" },
  tihek: { temel: ["reklam", "karar"], adlar: ["karar", "tihek"], azami: 12 * 1024, bitisik: true, ilgili: "6701 2709 6284 5378 2828 5395 5275 4675 4681 5402 2559 6713 6458 5901 4857 6331 657 4688 6356 3359 2547 1739 5580 6114 6698 4982 3071", oz: "6701 5378 6284 5275 4675 4681 2828 5395", muaf: KISA_MUAF_TIHEK, cekimsiz: true },
};

/** Reklam sözlüğünde yalnız öbek olarak duran ikiler. */
const EK_IKILI = new Set(["bu", "şu"]);

/** Ardından kişi adı yazılan söz; yakalanan bir ya da iki sözcük ad sayılır. */
const KISI_ARDI = /(?:H[aâ]kimi?|Sav(?:cısı|cı)|Av\.|Avukat|Raportör|Başkan|Üye|Katip|Kâtip)[ \n]+(\p{Lu}\p{L}+)(?:[ \n]+(\p{Lu}\p{L}+))?/gu;
/** Kişi sözünün ardında büyük harfle yazılan ama ad olmayan sözcükler (`Üye Hâkim`, `Hâkimi Düşüncesi`, `Başkan Vekili`). */
const KISI_ARDI_DEGIL = new Set("düşüncesi hakim hakimi hakimin üye başkan vekili adına danıştay yargıtay mahkemesi kararı karar gereği düşünüldü cumhuriyet savcısı savcı hukuk ceza daire dairesi davacı davalı sayın karşı sayılı türk".split(" "));

const satirlar = (dizin, ad) => readFileSync(join(BURASI, dizin, ad), "utf-8").split(/\r?\n/).map((s) => s.trim());
const sirala = (s) => [...s].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** `# ==` satırına kadar her satır bir öbek, sonrasında her sözcük tek başına. */
function obekleriOku(tur) {
  const s = satirlar(tur, "obekler.txt");
  const sinir = s.findIndex((x) => x.startsWith("# =="));
  const oku = (parca, ayir) => parca.filter((x) => x !== "" && !x.startsWith("#")).flatMap(ayir);
  return { obekler: oku(s.slice(0, sinir), (x) => [x]), tekler: oku(s.slice(sinir), (x) => x.split(/\s+/)) };
}

export function kararSozcukleri(dizin) {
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

async function mevzuatSozcukleri(onbellek, ilgiliKanun, ozKanun) {
  const [hepsi, ilgili, oz] = [new Map(), new Map(), new Map()];
  for (const [anahtar, metinler] of await tohumYukle({ onbellek, indir: false })) {
    const no = anahtar.split("|")[1];
    const sayilar = [hepsi, ...(ilgiliKanun.has(no) ? [ilgili] : []), ...(ozKanun.has(no) ? [oz] : [])];
    for (const m of metinler.join("\n").matchAll(KUCUK_SOZCUK)) for (const sayi of sayilar) sayi.set(katla(m[0]), (sayi.get(katla(m[0])) ?? 0) + 1);
  }
  return { hepsi, ilgili, oz };
}

/** Kapının çekim kuralı (`kapali-sozluk.ts: EK`, `cekimMi`); eşliğini `test/kaynak/tihek-karari.test.ts` denetler. */
export const EK = /^(?:l[ıiuü][kğ])?(?:l[ae]r)?(?:[ıiuü]m[ıiuü]z)?(?:[ns]?[ıiuü])?(?:n?[ıiuü]?n|n[ıiuü]|[ny]?[ae]|n?[dt][ae]n?|[yn]?l[ae]|n?c[ae]|[dt][ae]ki)?$/;
const cekimMi = (kokler, w) => Array.from({ length: Math.max(0, w.length - 4) }, (_, i) => w.length - 1 - i).some((n) => {
  const kok = w.slice(0, n);
  return (kokler.has(kok) || (kok.endsWith("ğ") && kokler.has(`${kok.slice(0, -1)}k`))) && EK.test(w.slice(n));
});

export async function uret({ kararlar, onbellek = ONBELLEK_DIZINI, tur = "karar" }) {
  const secim = TURLER[tur];
  const temel = secim.temel.map((t) => JSON.parse(readFileSync(sozlukYolu(t), "utf-8")));
  const [temelOlagan, temelBelirsiz] = ["olagan", "belirsiz"].map((alan) => new Set(temel.flatMap((s) => s[alan].split(" "))));
  const temelTekler = new Set(temel.flatMap((s) => (s.tekler ?? "").replaceAll("+", "").split(" ")));
  const ad = adlar();
  const ek = new Set(secim.adlar.flatMap((dizin) => satirlar(dizin, "adlar-ek.txt")).filter((s) => !s.startsWith("#")).flatMap((s) => s.split(/\s+/)).filter(Boolean));
  const adMi = (w) => [ad.onAd, ad.soyadi, ek].some((k) => k.has(sade(w)));
  const ekliAd = (w) => !AD_DEGIL.has(w) && [1, 2, 3, 4].some((n) => sade(w).length - n > 2 && DURUM.test(sade(w).slice(-n)) && ad.onAd.has(sade(w).slice(0, -n)));
  const { karar, kucuk, kisi } = kararSozcukleri(kararlar);
  if (karar < 1_000) throw new Error(`${kararlar}: ${karar} karar okundu, en az 1.000 beklenir`);
  const kume = (kanunlar) => new Set((kanunlar ?? "").split(" "));
  const { hepsi: mevzuat, ilgili, oz } = await mevzuatSozcukleri(onbellek, kume(secim.ilgili), kume(secim.oz));
  const { obekler, tekler } = obekleriOku(tur);
  const kullanilabilir = (w) => !ad.yalniz.has(sade(w)) && !GIRMEZ.has(w) && (w.length > 2 || IKI_HARFLI.has(w) || EK_IKILI.has(w));
  const secilen = [...kucuk].filter(([w, n]) => (n >= EN_AZ_KARAR || (n >= MEVZUATLA_KARAR && (mevzuat.get(w) ?? 0) >= EN_AZ_MEVZUAT) || (n >= ILGILIYLE_KARAR && (ilgili.get(w) ?? 0) >= EN_AZ_ILGILI)) && kullanilabilir(w)).map(([w]) => w);
  if (secim.oz !== undefined) for (const [sayi, enAz] of [[ilgili, YALNIZ_ILGILI], [oz, YALNIZ_OZ]]) for (const [w, n] of sayi) if (n >= enAz && (kucuk.get(w) ?? 0) >= KANUNLA_KARAR && kullanilabilir(w) && !secilen.includes(w)) secilen.push(w);
  const kisiMi = (w) => !HUKUK_SOZU.has(w) && (adMi(w) || ekliAd(w) || (kisi.has(w) && (mevzuat.get(w) ?? 0) < GENEL_MEVZUAT));
  // Temelin tek sözü (`Kuruluş`) ek türün ad listesindeyse o türde yalnız belirsizdir (`karar-suzgeci.ts: kur`).
  const tekSozler = new Set([...tekler.map((w) => w.replace("+", "")), ...[...temelTekler].filter((w) => !secim.bitisik || !ek.has(sade(w)))]);
  const belirsiz = new Set([...secilen, ...temelOlagan].filter((w) => !temelBelirsiz.has(w) && !tekSozler.has(w) && kisiMi(w)));
  let olagan = secilen.filter((w) => (secim.oz === undefined || (oz.get(w) ?? 0) >= YALNIZ_OZ) && !temelOlagan.has(w) && (!temelBelirsiz.has(w) || HUKUK_SOZU.has(w)) && !belirsiz.has(w));
  if (secim.cekimsiz) { // kapı çekimi kökünden tanır: yalnız kökler yazılır
    const muaf = new Set([...temel.map((s) => s.muaf ?? ""), secim.muaf].flatMap((s) => s.split(" ")));
    const kokMu = (w) => (w.length > KISA || muaf.has(w)) && !belirsiz.has(w) && !temelBelirsiz.has(w); // kapıda belirsizleşen kısa sözcük kök sayılmaz
    const kokler = new Set([...temelOlagan].filter(kokMu));
    olagan = [...olagan].sort((a, b) => a.length - b.length).filter((w) => {
      if (cekimMi(kokler, w)) return false;
      if (kokMu(w)) kokler.add(w);
      return true;
    });
  }
  const adOlan = [...obekler, ...tekler].filter((o) => {
    const w = o.replace(/[+,]/g, "").split(/\s+/).map(katla);
    return w.some((s) => ad.yalniz.has(sade(s))) || (w.length === 1 && w[0] !== "yök" && adMi(w[0])); // soyadı olan «Yok»tur
  });
  if (adOlan.length > 0) throw new Error(`${tur}/obekler.txt: kişi adı da olabilir: ${adOlan.join(", ")}`);
  // `karar`ın üç öbeği Reklam'ınkilerle ortaktır; sınanmış dosya değişmesin diye orada yalnız kendi içindeki yinelemeye bakılır.
  for (const [ad_, liste] of Object.entries({ obekler, tekler })) {
    const temeldeki = new Set(temel.slice(tur === "karar" ? 1 : 0).flatMap((s) => (ad_ === "obekler" ? s.obekler : (s.tekler ?? "").split(" "))));
    const yinelenen = liste.filter((o, i) => liste.indexOf(o) !== i || temeldeki.has(o));
    if (yinelenen.length > 0) throw new Error(`${tur}/obekler.txt: yinelenen (${ad_}): ${yinelenen.join(", ")}`);
  }
  return { karar, kisiSozu: [...belirsiz].filter((w) => !adMi(w) && !ekliAd(w)).length, sozluk: { tohum_sha256: TOHUM.sha256, muaf: secim.muaf ?? [...new Set([...KISA_MUAF.split(" "), ...HUKUK_SOZU])].join(" "), olagan: sirala(olagan).join(" "), belirsiz: sirala(secim.bitisik ? [...belirsiz].filter((w) => temelOlagan.has(w) && w.length > KISA && !SOYADI_BICIMI.test(w)) : belirsiz).join(" "), tekler: sirala(tekler).join(" "), obekler: secim.bitisik ? sirala(obekler).join("|") : sirala(obekler) } };
}

async function main(argumanlar) {
  const secim = { onbellek: ONBELLEK_DIZINI, tur: "karar" };
  for (let i = 0; i < argumanlar.length; i++) {
    const a = argumanlar[i];
    if (a === "--liste") secim.liste = true;
    else if (a === "--tur" && Object.hasOwn(TURLER, argumanlar[i + 1] ?? "")) secim.tur = argumanlar[++i];
    else if (["--kararlar", "--onbellek", "--cikti"].includes(a) && argumanlar[i + 1] !== undefined) secim[a.slice(2)] = resolve(argumanlar[++i]);
    else throw new Error(`bilinmeyen seçenek: ${a}`);
  }
  if (secim.kararlar === undefined || !existsSync(secim.kararlar)) throw new Error("--kararlar <dizin> gerekir (karar önbelleği git dışındadır)");
  const { sozluk, karar, kisiSozu } = await uret(secim);
  const metin = `${JSON.stringify(sozluk, null, 1)}\n`;
  const boy = Buffer.byteLength(metin);
  if (secim.liste) console.log(`BELİRSİZ\n${sozluk.belirsiz}\n\nOLAĞAN\n${sozluk.olagan}`);
  const say = (s) => s.split(" ").length;
  console.log(`${karar} karar · olağan ${say(sozluk.olagan)} · belirsiz ${say(sozluk.belirsiz)} (yalnız kişi sözünün ardından: ${kisiSozu}) · tek söz ${say(sozluk.tekler)} · öbek ${typeof sozluk.obekler === "string" ? sozluk.obekler.split("|").length : sozluk.obekler.length} · ${boy} bayt`);
  const { azami } = TURLER[secim.tur];
  if (boy > azami) throw new Error(`sözlük ${boy} bayt, sınır ${azami}`);
  if (!secim.liste) writeFileSync(secim.cikti ?? sozlukYolu(secim.tur), metin);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
