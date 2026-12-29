// `resmi_veri(kaynak: "tufe")` sorgusunun okunması ve ay seçimi. Saf modül: ağ yok.
//
// Sorgu sıralı ögelere ayrılır (ay-yıl çifti, yıl, ay, aralık işareti, kalan sayı), sonra yorumlanır. YANLIŞ AY en kötü sonuçtur: emin olunmayan sorgu süzülmez (liste en yeniden başlar), anlaşılan ise her zaman yazılır.
//
// Tablodaki ay VERİNİN ayıdır ve izleyen ay açıklanır; basında «Ocak 2026 kira artış oranı» Aralık 2025 verisidir. Sorguda kira sözü (kira, kiracı, kontrat, ev sahibi, mal sahibi) varsa yazılan ay kira ayıdır ve
// bir önceki ayın verisi seçilir; yalnız yıl yazılan sorguda kaydırma yoktur. `zam`, `sözleşme`, `yenile` tek başına kaydırmaz (maaş, iş sözleşmesi).
//
// Ayın sıra numarası: `yil * 12 + ay - 1`.

import { trKucuk } from "../turkce";

/** `2026-11` → `2026-11'de`: ayın sayıyla okunuşunun bulunma eki. */
export const aydaYaz = (ay: string): string => `${ay}'${["de", "de", "te", "te", "te", "da", "de", "de", "da", "da", "de", "de"][Number(ay.slice(-2)) - 1]}`;

export const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

export const ayYazimi = (n: number): string => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
/** `Ocak 2026`. */
export const ayAdi = (n: number): string => `${AYLAR[n % 12]} ${Math.floor(n / 12)}`;

export type TufeSorgusu =
  /** `tek`: sorgu tek bir veri ayı istiyorsa o ay. `anlasilan`: yanıta yazılan söz. */
  | { tur: "secim"; uyar: (n: number) => boolean; anlasilan: string; tek: number | null; kira: boolean }
  /** «Güncel», «son»: belirli bir ay istenmiyor. */
  | { tur: "guncel" }
  | { tur: "belirsiz" };

/** `Ağustos` → `agustos`. */
const katla = (s: string): string => trKucuk(s).normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");

const AY_KOKLERI = "oca[kg]|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|arali[kg]";
/** Ayın ve `ayında` gibi sözlerin alabildiği ek; ek sayılmayan uzantılı söz (`marrt`, `march`) ay değildir. */
const EK = "(?:['’][a-z]{1,8}|(?:[dt][ae]n?|[iu]n|n[iu]n|y?[aeiu]|[iu]n[dt][ae]n?|[iu]n[ae]|[iu]n[iu]|l[ae]r[a-z]{0,4})(?:ki)?)?";

/** Sırasıyla: gün.ay.yıl · yıl-ay(-gün) · ay-yıl · «yıl 03» · yıl · «3. ay», «3 ayı» · ay adı · kalan sayı · aralık işareti. */
const OGE = new RegExp(
  [
    "(?<![\\d./])\\d{1,2}[./](0?[1-9]|1[0-2])[./](20\\d\\d)(?!\\d)",
    "(?<!\\d)(20\\d\\d)\\s{0,3}[-./]\\s{0,3}(0?[1-9]|1[0-2])(?:[-./](?:0[1-9]|[12]\\d|3[01]))?(?![\\d])",
    "(?<![\\d./])(0?[1-9]|1[0-2])\\s{0,3}[./-]\\s{0,3}(20\\d\\d)(?!\\d)",
    "(?<!\\d)(20\\d\\d)\\s{1,3}(0[1-9]|1[0-2])(?![\\d./]|\\s{1,3}ay)",
    "(?<![\\d./])((?:19|20)\\d\\d)(?![\\d])(['’]?[a-z]{0,8})",
    // Sayı yalnız noktalı sırada («11. ayında») ya da iyelikli tek ayda («3 ayı») ay numarasıdır; «6 ay» süredir.
    "(?<![\\d./])(0?[1-9]|1[0-2])(?:\\s{0,2}\\.\\s{0,2}ay[a-z]{0,5}|\\s{1,2}ayi)(?![a-z])",
    `(?<![a-z])(${AY_KOKLERI})(${EK})(?![a-z])`,
    "(\\d+)",
    "([-–—]|(?<![a-z])(?:ile|ila)(?![a-z]))",
  ].join("|"),
  "g",
);

/** Ay ya da yıl olmayan sayılar: yüzde, bu kaynağın büyüklüğünün adı («12 ay ortalaması»), süre kuralı («5 yıldan sonra»), madde ve kanun numarası, ay adından önceki gün. */
const GURULTU: readonly RegExp[] = [
  /%\s{0,3}\d+(?:[.,]\d+)?/g,
  /(?<![\d./])12\s{0,3}ay(?:lik[a-z]*|(?=\s{1,3}ort))/g,
  /(?<![\d./])\d{1,2}\s{0,3}yil(?:lik|dan|den|i asan)[a-z]*(?:\s{1,3}(?:uzun|sonra)[a-z]*)?/g,
  /(?<![a-z])(?:tbk|madde|md\.?|m\.)\s{0,3}\d{1,4}/g,
  /(?<!\d)6098(?!\d)/g,
  new RegExp(`(?<![\\d./-])(?:0?[1-9]|[12]\\d|3[01])\\s{1,3}(?=(?:${AY_KOKLERI}))`, "g"),
];
/** `2024-2026 aralığında`: ay değil, aralık sözü. */
const ARALIK_SOZU = /(20\d\d\s{0,3}(?:-|–|ile|ila|ve)\s{0,3}20\d\d(?:['’]?[a-z]{0,3})?\s{1,3})aralig[a-z]*/g;

const KIRA = /(?<![a-z])(?:kira(?!z)|kontrat|ev ?sahi[bp]|mal sahi[bp])/;
/** «İlk 6 ay», «son 3 ay», «geçtiğimiz 3 ay», «3 ay önceki», «3 ay sonra»: ay numarası değildir, hangi ayların istendiği de hesaplanmaz. */
const SURE = /(?<![a-z])(?:(?:ilk|son|gecen|gectigimiz|gecmis|onceki|onumuzdeki|gelecek|sonraki)\s{1,3}(?:\d{1,3}|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on)\s{0,3}(?:ay|yil)|(?:\d{1,3}|bir|iki|uc|dort|bes|alti|on)\s{0,3}(?:ay|yil)\s{1,3}(?:once|sonra))/;
const YIL_YA_DA_AY = new RegExp(`(?<!\\d)(?:19|20)\\d\\d|(?<![a-z])(?:${AY_KOKLERI})`);
/** «Geçen yıl», «bu ay», «önümüzdeki ocak»: göreli söz. Yıl ve ay ayrıca açıkça yazılı değilse hesap yapılmaz. */
const GORELI = new RegExp(`(?<![a-z])(?:(?:gecen|gectigimiz|bu|gelecek|onumuzdeki|onceki|sonraki|evvelki)\\s{1,3}(?:yil(?!dan)|sene|ay(?:in|ki)?(?![a-z])|${AY_KOKLERI})|seneye)`);
const GUNCEL = /(?<![a-z])(?:son|guncel|su ?an(?:ki|da)?|bugunku)(?![a-z])/;
const ILERIYE = /(?<![a-z])(?:beri|itibaren|bu ?yana|simdiye|bugune|gunumuze|sonra[a-z]*)(?![a-z])/;
/** «Ne kadar» aralık sözü değildir: `kadar` yalnız yıl ya da ayın ardından sayılır. */
const GERIYE = new RegExp(`(?<![a-z])once(?![a-z])[a-z]*|(?<![a-z])once[a-z]+|(?:(?<!\\d)20\\d\\d(?:['’]?[a-z]{1,3})?|yilina|ayina|(?<![a-z])(?:${AY_KOKLERI})[a-z'’]{0,4})\\s{1,3}kadar(?![a-z])`);
const ARASI = /(?<![a-z])aras[iı][a-z]*/;

type Parca = { yil?: number; ay?: number; bas: number; son: number; ayrilma: boolean };
type Oge = { yil: number | null; ay: number | null; bas: number; son: number; ayrilma: boolean };

export function tufeSorgusu(sorgu: string, ilk: number, son: number): TufeSorgusu {
  let s = katla(sorgu).replace(ARALIK_SOZU, "$1arasi ");
  if (SURE.test(s)) return GUNCEL.test(s) && !YIL_YA_DA_AY.test(s) ? { tur: "guncel" } : { tur: "belirsiz" };
  for (const g of GURULTU) s = s.replace(g, " ");

  const [ciftler, yillar, aylar, isaretler]: [Oge[], Parca[], Parca[], number[]] = [[], [], [], []];
  let kalanSayi = false;
  for (const e of s.matchAll(OGE)) {
    const [bas, bitis] = [e.index, e.index + e[0].length];
    const yer = { bas, son: bitis, ayrilma: false };
    const cift = (yil: string, ay: number): number => ciftler.push({ yil: Number(yil), ay, ...yer });
    if (e[1] !== undefined) cift(e[2]!, Number(e[1]) - 1);
    else if (e[3] !== undefined) cift(e[3], Number(e[4]) - 1);
    else if (e[5] !== undefined) cift(e[6]!, Number(e[5]) - 1);
    else if (e[7] !== undefined) cift(e[7], Number(e[8]) - 1);
    else if (e[9] !== undefined) yillar.push({ yil: Number(e[9]), ...yer, ayrilma: /[dt][ae]n$/.test(e[10]!) });
    else if (e[11] !== undefined) aylar.push({ ay: Number(e[11]) - 1, ...yer });
    else if (e[12] !== undefined) {
      const ay = AYLAR.findIndex((a) => katla(a) === e[12]!.replace(/g$/, "k"));
      aylar.push({ ay, ...yer, ayrilma: /[dt][ae]n$/.test(e[13]!) });
    } else if (e[14] !== undefined) kalanSayi = true;
    else isaretler.push(bas);
  }

  const kira = KIRA.test(s);
  if (kalanSayi || (GORELI.test(s) && ciftler.length === 0 && (yillar.length === 0 || aylar.length === 0))) return { tur: "belirsiz" };
  if (ciftler.length + yillar.length + aylar.length === 0) return GUNCEL.test(katla(sorgu)) ? { tur: "guncel" } : { tur: "belirsiz" };

  // Yıl ve ay sayısı eşitse sırayla eşlenir; bir yıl çok aya ya da bir ay çok yıla dağılır; başka karışım belirsizdir.
  const ogeler: Oge[] = [...ciftler];
  const tekil = (p: Parca, yil: number | null, ay: number | null): Oge => ({ yil, ay, bas: p.bas, son: p.son, ayrilma: p.ayrilma });
  if (yillar.length === aylar.length) {
    ogeler.push(...yillar.map((y, i) => ({ yil: y.yil!, ay: aylar[i]!.ay!, bas: Math.min(y.bas, aylar[i]!.bas), son: Math.max(y.son, aylar[i]!.son), ayrilma: y.ayrilma || aylar[i]!.ayrilma })));
  } else if (aylar.length === 0) ogeler.push(...yillar.map((y) => tekil(y, y.yil!, null)));
  else if (yillar.length === 0) ogeler.push(...aylar.map((a) => tekil(a, null, a.ay!)));
  else if (yillar.length === 1) ogeler.push(...aylar.map((a) => tekil(a, yillar[0]!.yil!, a.ay!)));
  else if (aylar.length === 1) {
    // `2024-2026 ocak`: aradaki yıllar da sayılır.
    const [a, b] = [yillar[0]!, yillar[1]!];
    const arada = yillar.length === 2 && isaretler.some((i) => i >= a.son && i < b.bas);
    const liste = arada ? Array.from({ length: Math.abs(b.yil! - a.yil!) + 1 }, (_, i) => Math.min(a.yil!, b.yil!) + i) : yillar.map((y) => y.yil!);
    ogeler.push(...liste.map((yil) => tekil(yillar[0]!, yil, aylar[0]!.ay!)));
  } else return { tur: "belirsiz" };
  ogeler.sort((a, b) => a.bas - b.bas);

  // Kira niyetinde yazılan ay kira ayıdır: verisi bir önceki aydır. Yalnız yıl yazılan öge kaymaz.
  const kaydir = kira ? 1 : 0;
  const uclar = (o: Oge): [number, number] => (o.ay === null ? [o.yil! * 12, o.yil! * 12 + 11] : [o.yil! * 12 + o.ay - kaydir, o.yil! * 12 + o.ay - kaydir]);
  const ayVerisi = (ay: number): number => (ay + 12 - kaydir) % 12;
  const dilim = (bas: number, bitis: number): TufeSorgusu => ({
    tur: "secim",
    uyar: (n) => n >= bas && n <= bitis,
    anlasilan: `veri ayları ${ayYazimi(bas)} … ${ayYazimi(bitis)} arası`,
    tek: null,
    kira,
  });

  const [a, b] = [ogeler[0]!, ogeler[1]];
  const ikiUc = b !== undefined && ogeler.length === 2 && (isaretler.some((i) => i >= a.son && i < b.bas) || ARASI.test(s) || GERIYE.test(s) || a.ayrilma);
  if (ikiUc) {
    if (a.yil === null && b.yil === null) {
      const [bas, boy] = [ayVerisi(a.ay!), (b.ay! - a.ay! + 12) % 12];
      return { tur: "secim", uyar: (n) => (n - bas + 12) % 12 <= boy, anlasilan: `bütün yılların ${AYLAR[bas]} … ${AYLAR[(bas + boy) % 12]} verileri`, tek: null, kira };
    }
    if (a.yil === null || b.yil === null) return { tur: "belirsiz" };
    // «Aralık-Şubat 2026»: yıl yalnız sondaki ayda yazılıysa ilk ay bir önceki yılındır. Başta yazılıysa («2026 aralık-şubat») ne kastedildiği bilinmez.
    if (yillar.length === 1 && aylar.length === 2 && a.ay! > b.ay!) {
      if (yillar[0]!.bas < aylar[1]!.bas) return { tur: "belirsiz" };
      a.yil -= 1;
    }
    const [x, y] = [uclar(a), uclar(b)];
    return x[0] <= y[0] ? dilim(x[0], y[1]) : dilim(y[0], x[1]);
  }
  if (ogeler.length === 1 && a.yil !== null) {
    if (ILERIYE.test(s)) return dilim(uclar(a)[0], Math.max(son, uclar(a)[0]));
    if (GERIYE.test(s)) return dilim(Math.min(ilk, uclar(a)[1]), uclar(a)[1]);
  }

  const tekAylar = new Set<number>();
  const butunYillar: number[] = [];
  const herYil: number[] = [];
  for (const o of ogeler) {
    if (o.yil === null) herYil.push(ayVerisi(o.ay!));
    else if (o.ay === null) butunYillar.push(o.yil);
    else tekAylar.add(uclar(o)[0]);
  }
  const sirali = [...tekAylar].sort((x, y) => x - y);
  const tek = sirali.length === 1 && butunYillar.length === 0 && herYil.length === 0 ? sirali[0]! : null;
  const sozler = [
    ...(sirali.length === 0 ? [] : [tek !== null ? `veri ayı ${ayYazimi(tek)} (${ayAdi(tek + 1)} kira artış oranı)` : `veri ayları ${sirali.slice(0, 12).map(ayYazimi).join(", ")}${sirali.length > 12 ? " …" : ""}`]),
    ...(butunYillar.length === 0 ? [] : [`${[...new Set(butunYillar)].sort().join(" ve ")} ${new Set(butunYillar).size === 1 ? "yılının" : "yıllarının"} bütün ayları${kira ? "; satırdaki kira ayı bilgi.kira_ayi alanında" : ""}`]),
    ...(herYil.length === 0 ? [] : [`bütün yılların ${[...new Set(herYil)].map((m) => AYLAR[m]).join(", ")} verisi`]),
  ];
  return {
    tur: "secim",
    uyar: (n) => tekAylar.has(n) || butunYillar.includes(Math.floor(n / 12)) || herYil.includes(n % 12),
    anlasilan: sozler.join("; "),
    tek,
    kira,
  };
}

/** Seçilen aylar ve yanıta yazılacaklar. */
export type TufeSecimi = { secilen: number[]; notlar: string[]; uyarilar: string[] };

/** `aylar`: tablonun ayları, en yenisi başta; `buAy`: bugünün ay sırası. Verilen satır istenen aydan BAŞKA ise ya da istenen ayın satırı yoksa bunu söyleyen söz de döner. */
export function tufeSecimi(aylar: readonly number[], sorgu: string, kimlik: string | null, buAy: number): TufeSecimi {
  const [ilk, son] = [aylar.at(-1)!, aylar[0]!];
  const tumu: TufeSecimi = { secilen: [...aylar], notlar: [], uyarilar: [] };
  let uyar: (n: number) => boolean;
  let [tek, kira]: [number | null, boolean] = [null, false];
  const notlar: string[] = [];
  if (kimlik !== null) uyar = (n) => kimlik.endsWith(`:${ayYazimi(n)}`);
  else {
    if (sorgu === "") return tumu;
    const o = tufeSorgusu(sorgu, ilk, son);
    if (o.tur === "guncel") return { ...tumu, notlar: ["sorgudan anlaşılan: belirli bir ay istenmiyor, liste en yeniden başlayarak verildi"] };
    if (o.tur === "belirsiz") return { ...tumu, notlar: ["ay ve yıl anlaşılamadı: liste süzülmeden, en yeniden başlayarak verildi (örn. 2026-11, kasım 2026, 2026)"], uyarilar: ["filtre_yok_sayildi"] };
    ({ uyar, tek, kira } = o);
    notlar.push(`sorgudan anlaşılan: ${o.anlasilan}`);
  }
  const secilen = aylar.filter(uyar);
  // Basında anılan ayla sorulmuş olabilir: tablonun sonundan TAM bir sonraki ayda son satır, açıklamasıyla.
  if (kimlik === null && !kira && tek === son + 1) {
    notlar.push(`${ayAdi(tek)} verisi tabloda yok (${ayAdi(tek + 1)} başında açıklanır); ${ayAdi(tek)} kira artış oranı ${ayAdi(son)} verisidir, o satır verildi`);
    return { secilen: [son], notlar, uyarilar: ["eslesme_belirsiz"] };
  }
  const atlanan: number[] = [];
  for (let n = ilk; n <= son && atlanan.length < 6; n++) if (uyar(n) && !aylar.includes(n)) atlanan.push(n);
  if (atlanan.length > 0) notlar.push(`${atlanan.map(ayYazimi).join(", ")} tabloda atlanmış`);
  const sonraki = Array.from({ length: 600 }, (_, i) => son + 1 + i).filter(uyar);
  if (secilen.length > 0) {
    if (sonraki.length > 0) notlar.push(`tablo ${aydaYaz(ayYazimi(son))} bitiyor; sorulan daha sonraki aylar henüz yok`);
    return { secilen, notlar, uyarilar: [] };
  }
  // Bir ayın verisi izleyen ay açıklanır: istenenlerin hepsi bu ay ve sonrasıysa veri kesin yoktur ve tablo bütünüyle okunmuştur.
  const aciklanmadi = sonraki.length > 0 && sonraki[0]! >= buAy && atlanan.length === 0 && !Array.from({ length: 600 }, (_, i) => ilk - 1 - i).some(uyar);
  const tekKiraAyi = kira && tek !== null && tek > son ? tek : null;
  if (aciklanmadi && tekKiraAyi === null) {
    const [ilki, gunu] = [ayYazimi(sonraki[0]!), `${ayAdi(sonraki[0]! + 1)} başında açıklanır`];
    notlar.push(sonraki.length === 1 ? `${ilki} verisi daha açıklanmadı (${gunu})` : `istenen ayların verisi daha açıklanmadı; ilki ${ilki}, ${gunu}`);
  }
  if (tekKiraAyi !== null) notlar.push(`${ayAdi(tekKiraAyi + 1)} kira artış oranı ${ayAdi(tekKiraAyi)} verisidir, ${ayAdi(tekKiraAyi + 1)} başında açıklanır; tablo ${aydaYaz(ayYazimi(son))} bitiyor`);
  else notlar.push(`tufe: tablo ${ayYazimi(ilk)} ile ${ayYazimi(son)} arasını kapsar; tablo ${aydaYaz(ayYazimi(son))} bitiyor`);
  // Kalanında «böyle bir oran yok» denmez: ay atlanmış, tablonun öncesinde ya da açıklanmış ama tabloya daha girmemiş olabilir.
  return { secilen, notlar, uyarilar: aciklanmadi ? [] : ["istemci_tarafi_suzme"] };
}
