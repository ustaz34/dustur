// Sonuç türü ölçümü (K1): gerçek kararlardan mahkeme ve yıla göre katmanlı örnek seçer, kişi adları maskelenmiş hüküm kesitini ve etiketi AYRI dosyalara yazar, sonra okuyanın
// etiketiyle karşılaştırır. Ağa çıkmaz; ekrana karar metni yazmaz, yalnız sayı ve kimlik basar. Kullanım ve kurallar: README.md.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

import { aymKararlari, DEPO, GATEWAY_SRC, kucult, modul, veriYok, yuzde } from "../ozet-olcum/lib.mjs";

const { values: a } = parseArgs({
  options: {
    durum: { type: "string" },
    tohum: { type: "string", default: "20261225" },
    adet: { type: "string", default: "100" },
    bakilmis: { type: "string", multiple: true, default: [] },
    cikti: { type: "string", default: join(DEPO, "tools", "arsiv-olcum", ".durum", "karsi-gorus", "k1") },
    karsilastir: { type: "boolean", default: false },
    dagilim: { type: "boolean", default: false },
  },
});
const cikti = resolve(a.cikti);
const yol = (ad) => join(cikti, `${a.tohum}-${ad}`);

// --- çıktı yeri ------------------------------------------------------------------------------------------------------

/** Bağları çözülmüş yol: var olan en yakın üst dizin çözülür, henüz olmayan kuyruk ardına eklenir. Çözülemiyorsa (kopuk bağ, olmayan sürücü) `null`. */
function gercekYol(y) {
  const kuyruk = [];
  try {
    while (lstatSync(y, { throwIfNoEntry: false }) === undefined) {
      if (dirname(y) === y) return null;
      kuyruk.unshift(basename(y));
      y = dirname(y);
    }
    return join(realpathSync.native(y), ...kuyruk);
  } catch {
    return null;
  }
}
// Kesit gerçek karar metnidir: hangi kopyadan koşulursa koşulsun yalnız git'in yok saydığı dizine (`.gitignore`: tools/arsiv-olcum/.durum/) yazılır.
const izinli = (y) => (gercekYol(y) ?? "").split(sep).join("/").includes("/tools/arsiv-olcum/.durum/");
if (!/^\d+$/.test(a.tohum)) {
  console.error("--tohum yalnız rakam olabilir");
  process.exit(2);
}
if (!["kesit.txt", "etiket.txt", "kimlik.txt"].every((ad) => izinli(yol(ad)))) {
  console.error("--cikti yalnız bir tools/arsiv-olcum/.durum dizininin altında olabilir; gerçek karar kesiti başka yere yazılmaz");
  process.exit(2);
}

// --- karşılaştırma ---------------------------------------------------------------------------------------------------

if (a.karsilastir) {
  const oku = (ad) => new Map(readFileSync(yol(ad), "utf8").split("\n").filter((x) => x.trim() !== "" && !x.startsWith("//")).map((x) => x.trim().split(/\s+/)).map(([no, tur]) => [Number(no), tur]));
  const betik = oku("etiket.txt");
  const elle = oku("elle.txt");
  const katman = new Map(readFileSync(yol("kimlik.txt"), "utf8").split("\n").filter(Boolean).map((x) => x.split("\t")).map(([no, , k]) => [Number(no), k]));
  const eksik = [...betik.keys()].filter((no) => !elle.has(no));
  if (eksik.length > 0) {
    console.error(`elle etiketlenmemiş: ${eksik.join(", ")}`);
    process.exit(1);
  }
  const say = { dogru: 0, okunamadi: 0, yanlis: 0 };
  const satir = [];
  const katmanlar = new Map();
  for (const [no, b] of betik) {
    const e = elle.get(no);
    const sonuc = b === e ? "dogru" : b === "okunamadi" ? "okunamadi" : "yanlis";
    say[sonuc]++;
    const k = katmanlar.get(katman.get(no)) ?? { dogru: 0, okunamadi: 0, yanlis: 0 };
    k[sonuc]++;
    katmanlar.set(katman.get(no), k);
    if (sonuc !== "dogru") satir.push(`  #${no} [${katman.get(no)}] betik=${b} elle=${e} → ${sonuc}`);
  }
  console.log(`tohum ${a.tohum} · ${betik.size} karar: doğru ${say.dogru}, okunamadı ${say.okunamadi}, yanlış ${say.yanlis}`);
  for (const [k, v] of katmanlar) console.log(`  ${k}: doğru ${v.dogru}, okunamadı ${v.okunamadi}, yanlış ${v.yanlis}`);
  console.log(satir.join("\n"));
  process.exit(0);
}

// --- veri ------------------------------------------------------------------------------------------------------------

if (a.durum === undefined || !isAbsolute(a.durum)) {
  console.error("--durum <tools/arsiv-olcum/.durum dizininin mutlak yolu> gerekli");
  process.exit(2);
}
const durum = resolve(a.durum);
const onbellek = join(durum, "grup-onbellek");
if (!existsSync(onbellek)) veriYok(onbellek);

/** Korpus kaynağının künye `tur` değeri (`gateway/src/arsiv/soguk.ts` `KAYNAK_TURU`). */
const KAYNAK_TURU = { yargitay: "YARGITAY", danistay: "DANISTAYKARAR", emsal: "EMSAL", aym_norm: "AYM_NORM", aym_bb: "AYM_BIREYSEL" };

function* kararlar() {
  for (const f of readdirSync(onbellek).sort())
    for (const o of JSON.parse(readFileSync(join(onbellek, f), "utf8"))) {
      const mahkeme = o.source === "yargitay" ? "Yargıtay" : o.source === "danistay" ? "Danıştay" : (o.court ?? "Emsal");
      yield { kimlik: o.id, kunye: { kaynak: "korpus", tur: KAYNAK_TURU[o.source], mahkeme }, birim: o.court ?? "", tarih: o.karar_tarihi ?? null, metin: o.text };
    }
  // `aymKararlari` kimlik vermez; sırası parçaların belgeye ilk rastlanış sırasıdır.
  const satirlar = (ad) => (existsSync(join(durum, ad)) ? readFileSync(join(durum, ad), "utf8").split("\n").filter(Boolean).map((x) => JSON.parse(x)) : []);
  const belgeler = satirlar("belgeler.jsonl");
  const sira = [...new Set(satirlar("parcalar.jsonl").map((o) => o.b))].filter((b) => /^aym/.test(belgeler[b]?.kaynak ?? ""));
  const metinler = aymKararlari(durum);
  if (metinler.length !== sira.length) throw new Error("AYM belge sayısı tutmuyor");
  for (const [i, { metin, tarih }] of metinler.entries()) {
    const b = belgeler[sira[i]];
    yield { kimlik: b.kimlik, kunye: { kaynak: "korpus", tur: KAYNAK_TURU[b.kaynak], mahkeme: "Anayasa Mahkemesi" }, birim: b.mahkeme ?? "", tarih, metin };
  }
}

const { hukumCoz } = await modul(GATEWAY_SRC, "hukum-ozeti.ts");
const { sonucMahkemesi, sonucTuru } = await modul(GATEWAY_SRC, "sonuc-turu.ts");

/** Katman: işlevin mahkeme türü; Yargıtay hukuk/ceza/genel kurul, Danıştay daire/kurul diye ayrılır. */
function katmani(k) {
  const m = sonucMahkemesi(k.kunye);
  const b = kucult(k.birim);
  if (m === "yargitay") return /kurul/.test(b) ? "yargitay-kurul" : /ceza/.test(b) ? "yargitay-ceza" : "yargitay-hukuk";
  if (m === "danistay") return /kurul/.test(b) ? "danistay-kurul" : "danistay";
  return m;
}
/** 100 kararda katman payı; olurluk ölçümünün 60 kararlık payıyla aynı orantı, üstüne orada hiç bakılmamış Yargıtay genel kurulları. */
const PAY = { "yargitay-hukuk": 26, "yargitay-ceza": 23, "yargitay-kurul": 3, danistay: 14, "danistay-kurul": 3, bam: 12, diger: 9, aym_bireysel: 5, aym_norm: 5 };

const hepsi = [...kararlar()];

if (a.dagilim) {
  // Bütün yerel kararlarda etiket dağılımı ve süre (yalnız sayı).
  const t = new Map();
  let ms = 0;
  for (const k of hepsi) {
    const ozet = hukumCoz(k.metin, { tarih: k.tarih });
    const m = sonucMahkemesi(k.kunye);
    const t0 = performance.now();
    const tur = sonucTuru(ozet, m);
    ms += performance.now() - t0;
    const ad = katmani(k);
    if (!t.has(ad)) t.set(ad, new Map());
    t.get(ad).set(tur, (t.get(ad).get(tur) ?? 0) + 1);
  }
  for (const [ad, s] of t) {
    const n = [...s.values()].reduce((x, y) => x + y, 0);
    console.log(`${ad} (${n}): ${[...s].sort((x, y) => y[1] - x[1]).map(([tur, c]) => `${tur} ${yuzde(c, n)}`).join(" · ")}`);
  }
  console.log(`sonucTuru (özet yazımı dahil) karar başına ${(ms / hepsi.length).toFixed(3)} ms`);
  process.exit(0);
}

// --- seçim -----------------------------------------------------------------------------------------------------------

function rastgele(tohum) {
  let s = tohum >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const kimlikDosyasi = (x) => (existsSync(x) ? readFileSync(x, "utf8").split(/\s+/) : x.split(","));
const bakilmis = new Set(a.bakilmis.flatMap(kimlikDosyasi).filter(Boolean));
const bulunan = hepsi.filter((k) => bakilmis.has(k.kimlik)).length;
if (bulunan !== bakilmis.size) {
  console.error(`--bakilmis: ${bakilmis.size} kimliğin ${bakilmis.size - bulunan} tanesi yerel veride yok`);
  process.exit(2);
}
const r = rastgele(Number(a.tohum));
const adet = Number(a.adet);
const secilen = [];
for (const [ad, pay] of Object.entries(PAY)) {
  const n = Math.round((pay * adet) / 100);
  // Yıla göre orantılı: karıştırılıp yıla göre dizilen katmandan eşit aralıkla, rastgele başlangıçla alınır.
  const l = hepsi.filter((k) => !bakilmis.has(k.kimlik) && katmani(k) === ad).map((k) => [r(), k]).sort((x, y) => x[0] - y[0]).map(([, k]) => k);
  l.sort((x, y) => (x.tarih ?? "").slice(0, 4).localeCompare((y.tarih ?? "").slice(0, 4)));
  if (l.length < n) throw new Error(`${ad}: ${n} karar istendi, ${l.length} var`);
  const bas = r();
  for (let i = 0; i < n; i++) secilen.push({ ...l[Math.floor(((i + bas) * l.length) / n)], katman: ad });
}

// --- kesit -----------------------------------------------------------------------------------------------------------

/**
 * Kişi ve yer adı maskesi: küçük harfle başlayan yazımı en az 30 (sayımın üçte birinde) kararda geçmeyen büyük harfli sözcük ile ad olarak da kullanılan sözcükler ◼ olur; ◼'nin
 * yanındaki büyük harfli sözcük de, kurum ya da hüküm sözü değilse (soyadı yaygın bir sözcük olabilir). Eksiksiz değildir.
 */
const AD_OLABILIR = new Set(
  (
    "ada acar adalet akar akın aksoy aktaş alkan alp altın altun arı arslan asker aslan ateş avcı ay aydın aygün bahadır bahar bakır bal balcı baran barış başak başar bayrak bayram berk bilge bilgin " +
    "bilir boz bozkurt bulut büyük can candan cem cesur ceylan cihan coşkun çağlar çakır çelik çetin çınar çiçek çoban dağ dal demir demirci deniz derin devrim dilek dinç dinçer doğan duman duran durmaz " +
    "dursun duru efe ekinci elmas emin er erdem erdoğan eren erkan erol esen evren ezgi fidan genç gök gönül güç güçlü gül güler gündüz güneş gür gürbüz güven hakan hayat ışık inan inci ipek irade kader " +
    "kalkan kaplan kaptan kara karaca karakaya karataş kartal kaya keser keskin kılıç koç köse kurt kuş kutlu kuzey küçük mutlu nur ocak okur onur orhan öncü önder öz özcan özdemir özen özer özgür özkan " +
    "öztürk pamuk pehlivan pınar polat rüzgar sağlam sakin sarı savaş seçkin sel sert sevgi sevim sevinç sezer sezgin soylu sönmez şahin şeker şen şimşek tamer tan taş taşkın tatlı tekin temel terzi tok " +
    "toprak tuna tunç turan turgut uçar ufuk uğur umut uslu usta uysal uzun ülkü ümit ünal ünlü ünsal yalçın yaman yaşar yavuz yazıcı yener yeşil yıldırım yıldız yılmaz yiğit yurt yüce yücel yüksel zafer " +
    "zeki zengin"
  ).split(" "),
);
const KURUM_VE_HUKUM =
  /^(?:mahkeme|daire|(?:baş)?savcı|hukuk|ceza|bölge|adliye|asliye|ağır|sulh|iş|aile|ticaret|tüketici|icra|idar|idare|vergi|kadastro|kanun|yasa|yargıtay|danıştay|anayasa|kurul|genel|cumhuriyet|başkan|üye|bakan|müdür|belediye|valili|kurum|banka|sigorta|şirket|vekil|müdafi|sanık|katılan|davacı|davalı|mağdur|tebliğ|esas|karar|hük|hüküm|sonuç|temyiz|istinaf|itiraz|istem|talep|dosya|dava|gerek|usul|onan|onama|bozul|bozma|redd|kaldır|ortadan|düş|düzelt|değiştir|iptal|kabul|beraat|iade|gönder|tevdi|mahk|ihlal|kesin|yer|ol[mu]|veril|sayıl|birleş|açık|oy|ek|ile|ve|bu|asıl|birleşen)/u;
const siklik = new Map();
for (const [i, k] of hepsi.entries()) if (i % 3 === 0) for (const w of new Set(k.metin.match(/(?<!\p{L})[a-zçğıöşüâîû]{2,}/gu) ?? [])) siklik.set(w, (siklik.get(w) ?? 0) + 1);
const yanMaske = (w) => (KURUM_VE_HUKUM.test(kucult(w)) ? w : "◼");
const maske = (t) =>
  t.replace(/[^\S\n]+/g, " ").replace(/\n\s*/g, " / ")
    .replace(/\p{Lu}\p{L}*/gu, (w) => ((siklik.get(kucult(w)) ?? 0) >= 30 && !AD_OLABILIR.has(kucult(w)) ? w : "◼"))
    .replace(/(?<=◼ )\p{Lu}\p{L}*/gu, yanMaske)
    .replace(/(?<!\p{L})\p{Lu}\p{L}*(?= ◼)/gu, yanMaske)
    .replace(/\d{7,}/g, "#")
    .replace(/(?:◼[ .,'’-]*){2,}/g, "◼ ");

const BASLIK = /(?:^|\n)[^\p{L}\n]{0,8}(?:[ivx\d]{1,4}\s?[.)-]\s?)?(?:sonuç|s o n u ç|hüküm|h ü k ü m|karar sonucu|karar)\s*(?::|\n|\s(?=yukarıda|açıklanan))/gu;
/** Büyük harfle yazılmış hüküm sözü. */
const HUKUM_SOZU =
  /(?<!\p{L})(?:ONA(?:N?MA(?:LARI)?(?:SI)?NA|NARAK)|ONAYLANMASINA|BOZUL(?:MA(?:LARI|SI)NA|ARAK)|RED(?:Dİ(?:NE)?|LERİNE)|KALDIRILMA(?:SI|LARI)NA|DÜŞ(?:ÜRÜL)?ME(?:Sİ|LERİ)NE|İPTAL(?:İ|LERİ)NE|KABUL(?:Ü|LERİ)NE|BERAAT[A-ZÇĞİÖŞÜ]*N[AE]|İADE(?:Sİ|LERİ)NE|GÖNDERİLMESİNE|TEVDİİ?NE|OLMADIĞINA|İHLAL EDİL(?:ME)?DİĞİNE)(?!\p{L})/gu;
/** Okunacak kesit: kapanıştan önceki son sonuç başlığından kapanışa; başlık yoksa ya da uzaksa son 1.300 karakter. Uzun hükmün ortası atılır. */
function kesit(ozet) {
  const son = ozet.govdeSonu;
  const pencere = Math.max(0, son - 12_000);
  const baslik = [...kucult(ozet.metin.slice(pencere, son)).matchAll(BASLIK)].map((m) => pencere + m.index).filter((i) => son - i > 80).at(-1);
  const bas = Math.min(baslik ?? son, Math.max(0, son - 700));
  const t = ozet.metin.slice(bas, son);
  const uzun = t.length > 2_600;
  // Hüküm sözü kesitin dışında da olabilir (gövdede ayrı bir hükmün onanması): okuyan onu da görmeli.
  const disarida = [...ozet.metin.slice(0, son).matchAll(HUKUM_SOZU)]
    .filter((m) => m.index < bas || (uzun && m.index >= bas + 1_500 && m.index < son - 1_100))
    .map((m) => `  ◦ ${maske(ozet.metin.slice(Math.max(0, m.index - 160), m.index + m[0].length + 40))}`);
  const kesit_ = uzun ? `${maske(t.slice(0, 1_500))} […${t.length - 2_600}…] ${maske(t.slice(-1_100))}` : maske(t);
  return disarida.length === 0 ? kesit_ : `${kesit_}\n  KESİT DIŞINDAKİ HÜKÜM SÖZLERİ (${disarida.length}):\n${disarida.slice(-12).join("\n")}`;
}

mkdirSync(cikti, { recursive: true });
const kesitler = [];
const etiketler = [];
const kimlikler = [];
for (const [i, k] of secilen.entries()) {
  const ozet = hukumCoz(k.metin, { tarih: k.tarih });
  kesitler.push(`#${i + 1} [${k.katman} ${(k.tarih ?? "tarihsiz").slice(0, 4)}] ${kesit(ozet)}`);
  etiketler.push(`${i + 1} ${sonucTuru(ozet, sonucMahkemesi(k.kunye))}`);
  kimlikler.push(`${i + 1}\t${k.kimlik}\t${k.katman}`);
}
writeFileSync(yol("kesit.txt"), kesitler.join("\n\n") + "\n");
writeFileSync(yol("etiket.txt"), etiketler.join("\n") + "\n");
writeFileSync(yol("kimlik.txt"), kimlikler.join("\n") + "\n");
console.log(`${secilen.length} karar seçildi (${bakilmis.size} bakılmış karar dışarıda). ${basename(dirname(yol("x")))}/ altında: ${a.tohum}-kesit.txt (okunacak), -etiket.txt (okumadan önce AÇMAYIN), -kimlik.txt.`);
