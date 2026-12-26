// AB işleminin bölümleri (Tur 22): `kaynak/ab-metni.ts`in yazdığı metinden madde, ek, gerekçe (recital) ve standart hüküm (clause) seçer. Saf modül: ağ, saat ve manifest yok.
//
// Metnin düzeni: `# CHAPTER III — …` bölüm, `## Article 17 — …`, `## ANNEX III — …`, `## Preamble`, `## Notes` ve benzeri parça, `### Clause 8` ek içindeki hüküm. Belgenin kendi satırı `#` ile başlayamaz (`ab-metni.ts` kaçırır).
// Metin İngilizcedir: sorgudaki tür sözü Türkçe de yazılabilir (`madde 17`, `ek III`, `gerekçe 47`, `bölüm II`), aranan söz İngilizce olmalıdır.
// Sorguda numarası yazılıp verilmeyen hiçbir bölüm sessiz kalmaz: notta adıyla yazar, yanıt `sorgu_dar_olabilir` taşır.

export type AbBolumu = { tur: "madde" | "ek" | "hukum" | "giris" | "bolum" | "diger"; /** Karşılaştırma yazımı: `17`, `5a`, `III` → `3`; numarasızsa boş. */ no: string; /** Yalnız türü ve numarası (`Article 17`, `ANNEX III`, `CHAPTER II`); tanınmayan bölümde boş. */ ad: string; baslik: string; bas: number; son: number };

/** Süzgecin çıkardığı bölümün yerine yazılan satır (`ab-metni.ts`). */
export const EK_VERILMEDI = "[Bu bölüm verilmedi: kişi listesi taşıyor ya da taşıyabilir.]";

/** Çok büyük belgede okunmayan eklerin yerine yazılan satır (`adaptorler/cellar.ts`). */
export const EKLER_VERILMEDI = "[Ekler verilmedi: çok büyük.]";
const kapaliMi = (metin: string, b: AbBolumu): boolean => [EK_VERILMEDI, EKLER_VERILMEDI].includes(metin.slice(b.bas, b.son).split("\n", 2)[1]?.trim() ?? "");
const ekKapaliMi = (metin: string, bolumler: readonly AbBolumu[]): boolean => bolumler.some((b) => b.tur === "ek" && kapaliMi(metin, b));
const EKTE_ARANMADI = "ekler verilmedi, orada aranmadı";

const ROMEN: Readonly<Record<string, number>> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
/** `III` ile `3` aynı ektir; `A` harf olarak kalır, `XIa` → `11a`. */
function noYaz(ham: string): string {
  const s = ham.toLowerCase().replaceAll("ı", "i");
  const e = /^([ivxlc]+)([a-z]?)$/.exec(s);
  if (e === null) return s;
  const [romen, harf] = /^[ivxlc]+$/.test(s) ? [s, ""] : [e[1]!, e[2]!];
  return `${[...romen].reduce((t, c, i) => (ROMEN[c]! < (ROMEN[romen[i + 1] ?? ""] ?? 0) ? t - ROMEN[c]! : t + ROMEN[c]!), 0)}${harf}`;
}

const TURLER: readonly (readonly [AbBolumu["tur"], RegExp])[] = [
  ["madde", /^Article ([0-9]+[a-z]{0,2})(?![\p{L}\p{N}])/iu],
  ["ek", /^ANNEX(?: ([IVXLC]+[a-z]?|[0-9]+[a-z]?|[A-Z]))?(?![\p{L}\p{N}])/iu],
  ["hukum", /^Clause ([0-9]+)(?![\p{L}\p{N}])/iu],
  ["giris", /^Preamble$/],
];
const BOLUM_ADI = /^(?:PART|TITLE|CHAPTER|SECTION) ([IVXLC]+|[0-9]+[A-Z]?|[A-Z])(?![\p{L}\p{N}])/iu;

/** Metnin bölümleri, sırasıyla. Bir hüküm sonraki hükme, öbürleri sonraki `#`/`##` satırına kadar sürer. */
export function abBolumleri(metin: string): AbBolumu[] {
  const sonuc: AbBolumu[] = [];
  let [ust, hukum]: [AbBolumu | null, AbBolumu | null] = [null, null];
  for (const e of metin.matchAll(/^(#{1,3}) (.*)$/gm)) {
    const [, duzey, baslik] = e as unknown as [string, string, string];
    const [tur, kalip] = TURLER.find(([, k]) => k.test(baslik)) ?? ["diger", null];
    if (duzey === "###" && tur !== "hukum") continue;
    if (hukum !== null) hukum.son = e.index;
    if (duzey !== "###" && ust !== null) ust.son = e.index;
    const es = (duzey === "#" ? BOLUM_ADI : kalip)?.exec(baslik) ?? null;
    const b: AbBolumu = { tur: duzey === "#" ? "bolum" : tur, no: noYaz(es?.[1] ?? ""), ad: es?.[0] ?? "", baslik, bas: e.index, son: metin.length };
    sonuc.push(b);
    if (duzey === "###") hukum = b;
    else [ust, hukum] = [b, null];
  }
  return sonuc;
}

const kisa = (s: string, azami: number): string => (s.length <= azami ? s : `${s.slice(0, azami - 1).trimEnd()}…`);
const adlar = (b: readonly AbBolumu[]): string[] => b.map((x) => x.baslik.split(" — ")[0]!);
/** `Article 1–99`; tek bölümde `Article 1`. */
const aralik = (b: readonly AbBolumu[]): string => {
  const [ilk, son] = [adlar(b)[0] ?? "", adlar(b).at(-1) ?? ""];
  return ilk === son ? ilk : `${ilk}–${son.replace(/^\S+ /, "")}`;
};
const gerekceSayisi = (metin: string, bolumler: readonly AbBolumu[]): number => bolumler.filter((b) => b.tur === "giris").reduce((n, b) => n + (metin.slice(b.bas, b.son).match(/^\([0-9]{1,3}\) /gm)?.length ?? 0), 0);

/** Süzgeç girişi çıkardıysa nedeni ve biliniyorsa gerekçe sayısı; çıkarmadıysa `null`. */
function kapaliGiris(metin: string, bolumler: readonly AbBolumu[]): string | null {
  const giris = bolumler.filter((b) => b.tur === "giris").map((b) => metin.slice(b.bas, b.son)).find((g) => g.includes(EK_VERILMEDI));
  if (giris === undefined) return null;
  const sayi = /^\[([0-9]+) giriş/m.exec(giris)?.[1];
  return `giriş bölümü kişi listesi taşıyor ya da taşıyabilir${sayi === undefined ? "" : ` (${sayi} giriş gerekçesi var)`}, resmî bağlantıdan okuyun`;
}

const ICINDEKILER_AZAMI = 3_500;
/** Belgenin içindekileri: bölümler madde aralığıyla, bölümü olmayan işlemde maddeler adıyla; ardından ekler ve gerekçe sayısı. */
export function abIcindekiler(metin: string): string {
  const bolumler = abBolumleri(metin);
  const maddeler = bolumler.filter((b) => b.tur === "madde");
  const parcalar: string[] = [];
  const gerekce = gerekceSayisi(metin, bolumler);
  if (gerekce > 0) parcalar.push(`recital 1–${gerekce}`);
  const ustler = bolumler.flatMap((b, i) => (b.tur === "bolum" && !/^(?:Sub)?section /i.test(b.baslik) ? [i] : []));
  if (ustler.length === 0) parcalar.push(...maddeler.map((b) => kisa(b.baslik, 90)));
  for (const [sira, i] of ustler.entries()) {
    const ic = bolumler.slice(i, ustler[sira + 1]).filter((b) => b.tur === "madde");
    parcalar.push(`${kisa(bolumler[i]!.baslik, 110)}${ic.length === 0 ? "" : ` (${aralik(ic)})`}`);
  }
  parcalar.push(...bolumler.filter((b) => b.tur === "ek").map((b) => kisa(b.baslik, 90)));
  const hukumler = bolumler.filter((b) => b.tur === "hukum");
  if (hukumler.length > 0) parcalar.push(aralik(hukumler));
  return kisa(parcalar.join("; "), ICINDEKILER_AZAMI);
}

// --- sorgu -----------------------------------------------------------------------------------------------------------

/** `asil`: harfi ayrı yazılmış numaranın (`14/A`, `14 a`) kendisi. `turler`: aranan bölüm türleri, öncelik sırasıyla. */
type Istenen = { tur: "madde" | "ek" | "hukum" | "gerekce" | "bolum"; no: string; yazim: string; asil?: string; turler?: readonly string[] };
/** Sözcük başı; `i` ve `u` bayrağıyla. */
const kalip = (govde: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}/])${govde}`, "giu");
const SON = "(?![\\p{L}\\p{N}])";
/** `17`, `5a`, `14/A`, `14 a`; işlem numarası (`2016/679`, `95/46`) değil. */
const SAYI = `[0-9]{1,4}(?:[a-z]{1,2}|\\s?/\\s?[a-z]|\\s[a-z])?${SON}(?!\\s?/\\s?[0-9]{2})`;
/** Atılır, madde bütün verilir: `(1)(f)`, `/1-f`, `.1`. */
const FIKRA = `(?:\\([0-9a-z]{1,4}\\)|[./][0-9](?![0-9])(?:[-/.][a-z]${SON})?)`;
const AYRAC = "\\s*(?:,\\s*(?:and|or|ve|veya)(?!\\p{L})|[,&–—-]|(?<!\\p{L})(?:and|or|ve|veya|ile|to|ila)(?!\\p{L}))\\s*";
const SIRA = "(?:\\.|\\s?['’]?\\s?[iıuü]?nc[iıuü])";
const listesi = (no: string): string => `${no}(?:${AYRAC}${no})*`;
/** `5`, `6(1)(f)`, `5, 6 ve 7`, `12-14`. */
const LISTE = `\\s*\\(?(${listesi(`${SAYI}${FIKRA}*`)})\\)?`;
/** `17. madde`, `17'nci madde`, `14/A maddesi`, `17. ve 18. maddeler`. */
const SIRALI = `((?:[0-9]{1,4}(?:\\s?/\\s?[a-z]|[a-z])?${SIRA}?${AYRAC})*[0-9]{1,4}(?:\\s?/\\s?[a-z]|[a-z]?${SIRA}))\\s*`;
const EK_NO = `(?:[IVXLCıi]+[a-z]?|[0-9]{1,3}[a-z]?)${SON}`;
const BOLUM_NO = `(?:[IVXLCıi]+|[0-9]{1,2}|[A-H])${SON}`;
const BOLUMLER: readonly (readonly [string, string, readonly string[]])[] = [
  ["CHAPTER", "chapters?", ["CHAPTER"]],
  ["TITLE", "titles?", ["TITLE"]],
  ["SECTION", "sections?", ["SECTION"]],
  ["PART", "parts?", ["PART"]],
  ["bölüm", "bölüm\\p{L}*", ["CHAPTER", "TITLE"]],
  ["kısım", "k[ıi]s[ıi]?m\\p{L}*", ["PART", "TITLE", "SECTION"]],
];
type Kalip = readonly [Istenen["tur"], string, RegExp, (readonly string[])?];
const KALIPLAR: readonly Kalip[] = [
  ["gerekce", "recital", kalip(`(?:recitals?|gerekçe(?:ler|si|leri)?)${LISTE}`)],
  ["gerekce", "recital", kalip(`${SIRALI}gerekçe\\p{L}*`)],
  ["madde", "Article", kalip(`(?:articles?|art\\.?|madde(?:ler|si|leri)?|md\\.?|m\\.)${LISTE}`)],
  ["madde", "Article", kalip(`${SIRALI}madde\\p{L}*`)],
  ["hukum", "Clause", kalip(`clauses?${LISTE}`)],
  ["ek", "ANNEX", kalip(`(?:annex(?:es)?|ek(?:i|ler)?)\\s+(${listesi(EK_NO)}|[A-Z]${SON})`)],
  ["ek", "ANNEX", kalip(`(?:annex|ek)()${SON}`)],
  ...BOLUMLER.flatMap(([ad, soz, turler]): Kalip[] => [
    ["bolum", ad, kalip(`${soz}\\s+(${listesi(BOLUM_NO)})`), turler],
    ["bolum", ad, kalip(`((?:[IVXLC]+|[0-9]{1,2})${SIRA})\\s*${soz}`), turler],
  ]),
];
const FIKRALAR = new RegExp(`(?<=[0-9a-z)])${FIKRA}`, "giu");
const SIRALAR = new RegExp(`(?<=[0-9IVXLC])${SIRA}(?!\\p{L})`, "giu");
const VE = /\s*(?:,|&|(?<!\p{L})(?:and|or|ve|veya|ile)(?!\p{L}))\s*/iu;
const ARALIK = /^(\S.*?)\s*(?:[–—-]|(?<!\p{L})(?:to|ila)(?!\p{L}))\s*(\S.*)$/iu;
const ISTENEN_AZAMI = 5;

/** Sorgunun numarasıyla andığı bölümler (en çok beş; aralık açılır), beşi aşanların adı (`fazla`) ve kalan sözler. `Article 6(1)(f)` 6. maddedir: madde bütün verilir. */
export function abSorgusu(sorgu: string): { istenen: Istenen[]; fazla: string[]; kalan: string } {
  const istenen: Istenen[] = [];
  const fazla: string[] = [];
  let kalan = sorgu.normalize("NFC");
  for (const [tur, ad, k, turler] of KALIPLAR) {
    const ekle = (ham: string): void => {
      const ayri = tur === "madde" ? /^([0-9]+)(?:\s?\/\s?|\s)([a-z])$/i.exec(ham) : null;
      const no = noYaz(ayri === null ? ham : `${ayri[1]}${ayri[2]}`);
      if (istenen.some((x) => x.tur === tur && x.no === no && x.turler?.[0] === turler?.[0])) return;
      const yazim = `${ad} ${tur === "ek" || tur === "bolum" ? ham.replaceAll("ı", "i").toUpperCase() : ayri === null ? ham : no}`.trim();
      if (istenen.length === ISTENEN_AZAMI) fazla.push(yazim);
      else istenen.push({ tur, no, yazim, ...(ayri === null ? {} : { asil: ayri[1]! }), ...(turler === undefined ? {} : { turler }) });
    };
    kalan = kalan.replace(k, (_, liste: string) => {
      for (const parca of liste.replace(FIKRALAR, "").replace(SIRALAR, "").split(VE).filter((x, i) => x !== "" || i === 0)) {
        const uclar = ARALIK.exec(parca)?.slice(1) ?? [parca];
        const [bas, son] = uclar.map((x) => Number(noYaz(x)));
        if (bas === undefined || son === undefined || !(bas < son)) {
          // Azalan «aralık» fıkradır (`6-1`): madde bütün verilir.
          for (const x of bas! >= son! ? uclar.slice(0, 1) : uclar) ekle(x.trim());
          continue;
        }
        let n = bas;
        for (; n <= son && istenen.length < ISTENEN_AZAMI; n++) ekle(String(n));
        if (n <= son) fazla.push(`${ad} ${n === son ? n : `${n}–${son}`}`);
      }
      return " ";
    });
  }
  return { istenen, fazla, kalan: kalan.replace(/\s+/g, " ").trim() };
}
/** Sorgu giriş gerekçesi istiyor mu: birleştirilmiş metinde yoktur, ilk metin okunur. */
export const abGerekceIsterMi = (sorgu: string): boolean => abSorgusu(sorgu).istenen.some((x) => x.tur === "gerekce");

const DURAK: ReadonlySet<string> = new Set("a an the of to in for on and or by with as at from that is are be not ve ile bir için veya hakkında".split(" "));
/** Karşılaştırma yazımı: küçük harf, sözcükler tek boşlukla, başta ve sonda boşluk (sözcük başı aransın diye). */
const yalin = (s: string): string => ` ${s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Çoğul ekini atar; sözcük başından aranır: `countries` ↔ `country`. */
const kok = (s: string): string => (s.length > 4 ? s.replace(/(?:ies|es|s)$/, "") : s);

const SOZLE_AZAMI_BOLUM = 3;
/** Sözle bulunan bundan uzun maddenin (tanımlar) yalnız ilgili satırları verilir; sözler maddenin adındaysa bütünü. */
const UZUN_BOLUM = 6_000;
const SOZLE_AZAMI_KARAKTER = 12_000;
const ANILAN_AZAMI = 12;
export type AbOzutu = { metin: string; notlar: string[]; uyarilar: string[] };

/** Sözlerin geçtiği bölümler: bütün sözleri taşıyan maddeler, yoksa öyle ekler, o da yoksa sözlerin bir bölümünü taşıyan maddeler; adında geçen öndedir. Yalnız gerekçede geçiyorsa gerekçe verilir. */
function sozle(metin: string, bolumler: readonly AbBolumu[], sorgu: string): AbOzutu | null {
  const sozler = [...new Set(yalin(sorgu).trim().split(" ").filter((s) => s.length > 1 && !DURAK.has(s)).map(kok))];
  if (sozler.length === 0) return null;
  const obek = yalin(sorgu).trimEnd();
  const sayi = (y: string): number => sozler.filter((x) => y.includes(` ${x}`)).length;
  const hepsiVar = (s: string): boolean => sayi(yalin(s)) === sozler.length;
  const adaylar = bolumler
    .filter((b) => b.tur === "madde" || b.tur === "ek")
    .map((b) => {
      const govde = metin.slice(b.bas, b.son).trim();
      const [ad, y] = [yalin(b.baslik), yalin(govde)];
      const [adda, n] = [sayi(ad), sayi(y)];
      return { b, govde, n, puan: (ad.includes(obek) ? 200 : 0) + (adda === sozler.length ? 100 : 0) + (y.includes(obek) ? 40 : 0) + n * 5 + adda * 3 + Math.min(9, y.split(` ${sozler[0]}`).length - 1) / 10 };
    })
    .filter((x) => x.n > 0)
    .sort((x, y) => y.puan - x.puan || x.b.bas - y.b.bas);
  const tamlar = adaylar.filter((x) => x.n === sozler.length);
  const uygun = [tamlar.filter((x) => x.b.tur === "madde"), tamlar, adaylar.filter((x) => x.b.tur === "madde")].find((l) => l.length > 0) ?? [];
  const giris = bolumler.find((b) => b.tur === "giris");
  const gerekceler = giris === undefined ? [] : metin.slice(giris.bas, giris.son).split("\n").filter(hepsiVar).flatMap((s) => /^\(([0-9]{1,3})\) /.exec(s)?.[1] ?? []);
  const gerekceYeri = gerekceler.length === 0 ? [] : [`recital ${gerekceler.slice(0, ANILAN_AZAMI).join(", ")}`];
  if (uygun.length === 0) {
    if (gerekceler.length === 0) return null;
    return { ...numarayla(metin, bolumler, gerekceler.slice(0, 3).map((no) => ({ tur: "gerekce", no, yazim: "" }))), notlar: [`sözler yalnız giriş gerekçelerinde geçiyor: ${gerekceYeri[0]}`] };
  }

  const [secilen, darlar]: [AbBolumu[], AbBolumu[]] = [[], []];
  let sonuc = "";
  for (const { b, govde } of uygun) {
    if (secilen.length === SOZLE_AZAMI_BOLUM) break;
    const satirlar = govde.length <= UZUN_BOLUM || hepsiVar(b.baslik) ? [] : govde.split("\n").slice(1);
    const dar = [satirlar.filter(hepsiVar), satirlar.filter((s) => sayi(yalin(s)) > 0)].find((l) => l.length > 0);
    const parca = dar === undefined ? govde : [`## ${b.baslik}`, "[…]", ...dar.slice(0, 20)].join("\n");
    if (sonuc !== "" && sonuc.length + parca.length > SOZLE_AZAMI_KARAKTER) continue;
    secilen.push(b);
    if (dar !== undefined) darlar.push(b);
    sonuc += `${sonuc === "" ? "" : "\n\n"}${parca}`;
  }
  const obur = [...adlar(tamlar.map((x) => x.b).filter((b) => !secilen.includes(b)).sort((a, b) => a.bas - b.bas)).slice(0, ANILAN_AZAMI), ...gerekceYeri];
  return {
    metin: sonuc,
    notlar: [
      `sorguya en uygun bölümler verildi: ${adlar(secilen).join(", ")}${tamlar.length === 0 ? "; sözlerin hepsi birlikte hiçbir bölümde geçmiyor" : ""}`,
      ...(darlar.length === 0 ? [] : [`${adlar(darlar).join(", ")} uzun: yalnız sözlerin geçtiği satırlar verildi, bütünü için sorguya yalnız adını yazın`]),
      ...(obur.length === 0 ? [] : [`burada da geçiyor: ${obur.join(", ")}`]),
    ],
    uyarilar: tamlar.length === 0 ? ["sorgu_dar_olabilir"] : [],
  };
}

/** Giriş gerekçesi; yoksa `null`. Birkaç satır olabilir: sonraki numaraya kadar. */
function gerekceMetni(metin: string, bolumler: readonly AbBolumu[], no: string): string | null {
  const giris = bolumler.filter((b) => b.tur === "giris").map((b) => metin.slice(b.bas, b.son)).join("\n");
  const bas = giris.search(new RegExp(`^\\(${no}\\) `, "m"));
  if (bas < 0) return null;
  const son = giris.slice(bas + 1).search(/^\([0-9]{1,3}\) /m);
  return `Recital ${giris.slice(bas, son < 0 ? undefined : bas + 1 + son).trim()}`;
}

/** İstenen bölüm belgede yok: neyin olduğu. */
function yokNotu({ tur, no, yazim }: Istenen, metin: string, bolumler: readonly AbBolumu[]): string {
  if (tur === "gerekce") {
    const [sayi, kapali] = [gerekceSayisi(metin, bolumler), kapaliGiris(metin, bolumler)];
    return kapali !== null ? `${yazim} verilmedi: ${kapali}` : `${yazim} bulunamadı: ${sayi === 0 ? "bu metinde numaralı giriş gerekçesi yok" : `bu metinde 1–${sayi} var`}`;
  }
  const olan = bolumler.filter((b) => b.tur === tur);
  if (tur === "ek" && metin.includes(EKLER_VERILMEDI)) return `${yazim} verilmedi: ekler çok büyük olduğu için okunmadı, resmî bağlantıdan okuyun`;
  if (tur === "ek") return `${yazim} ${no === "" ? "hangisi olduğu yazılmadı" : "bulunamadı"}: ${olan.length === 0 ? "belgede bu türde bölüm yok" : `belgede ${adlar(olan).slice(0, 30).join(", ")} var`}`;
  // 2021/914'ün `Clause 14`üne Türkçede madde de denir.
  const hukum = tur === "madde" && bolumler.some((b) => b.tur === "hukum" && b.no === no) ? `; belgede Clause ${no} var, sorguya clause ${no} yazın` : "";
  const sayilar = olan.map((b) => parseInt(b.no, 10));
  const arada = /^[0-9]+$/.test(no) && Math.min(...sayilar) < Number(no) && Number(no) < Math.max(...sayilar);
  const var_ = olan.length === 0 ? "belgede bu türde bölüm yok" : `belgede ${aralik(olan)} var`;
  return `${yazim} bulunamadı: ${arada ? `bu sürümde başlığı yok, silinmiş olabilir (${var_})` : var_}${hukum}`;
}

const SEVIYE: Readonly<Record<string, number>> = { PART: 0, TITLE: 1, CHAPTER: 2, SECTION: 3 };
const bolumTuru = (b: AbBolumu): string => b.ad.split(" ")[0]!.toUpperCase();
const seviye = (b: AbBolumu): number => SEVIYE[bolumTuru(b)] ?? 4; // tanınmayan: `Subsection`
/** Bölümün sonu: aynı ya da üst düzeyde yeni bölüm, ek ya da son bölüm. */
function bolumSonu(bolumler: readonly AbBolumu[], i: number): number {
  let j = i + 1;
  while (j < bolumler.length && (bolumler[j]!.tur === "madde" || (bolumler[j]!.tur === "bolum" && seviye(bolumler[j]!) > seviye(bolumler[i]!)))) j += 1;
  return j;
}
const ekBolumleri = (metin: string): { bas: number; ad: string; tur: string; no: string }[] =>
  [...metin.matchAll(/^### (.*)$/gm)].flatMap((e) => {
    const es = BOLUM_ADI.exec(e[1]!);
    return es === null ? [] : [{ bas: e.index, ad: es[0], tur: es[0].split(" ")[0]!.toUpperCase(), no: noYaz(es[1]!) }];
  });
/** Ekin içindeki bölüm (`### Section C`): sonraki aynı ya da üst düzey bölüme, yoksa ekin sonuna kadar. */
function ektekiler(metin: string, bolumler: readonly AbBolumu[], { no, turler }: Istenen): { ek: AbBolumu; govde: string }[] {
  const basliklar = ekBolumleri(metin);
  return basliklar.flatMap((x, i) => {
    const ek = bolumler.find((b) => b.tur === "ek" && b.bas < x.bas && x.bas < b.son);
    if (ek === undefined || x.no !== no || !turler!.includes(x.tur)) return [];
    const sonraki = basliklar.slice(i + 1).find((y) => SEVIYE[y.tur]! <= SEVIYE[x.tur]!)?.bas ?? ek.son;
    return [{ ek, govde: metin.slice(x.bas, Math.min(sonraki, ek.son)).trim() }];
  });
}
/** `chapter II`, `section 1`: bölümün madde listesi; tek bölümse ve sığıyorsa metni de. Üst ve alt bölüm birlikte yazıldıysa yalnız üsttekinin içindeki alt bölüm. */
function bolumle(metin: string, bolumler: readonly AbBolumu[], istenen: readonly Istenen[], ekler: readonly string[]): AbOzutu {
  const ekte = istenen.map((x) => ektekiler(metin, bolumler, x).filter(({ ek }) => ekler.length === 0 || ekler.includes(ek.no)));
  const yerleri = istenen.map(({ no, turler }, k) => ekler.length > 0 && ekte[k]!.length > 0 ? [] : turler!.map((t) => bolumler.flatMap((b, i) => (b.tur === "bolum" && b.no === no && bolumTuru(b) === t ? [i] : []))).find((l) => l.length > 0) ?? []);
  const icinde = (ic: number, dis: number): boolean => dis < ic && ic < bolumSonu(bolumler, dis);
  const hepsi = yerleri.flat();
  const [parcalar, notlar, uyarilar]: [string[], string[], string[]] = [[], [], []];
  const ustMu = (yer: readonly number[]): boolean => yer.some((dis) => hepsi.some((ic) => icinde(ic, dis))); // alt bölümü ayrıca istenmiş
  const tek = yerleri.filter((yer) => !ustMu(yer)).length === 1;
  let okunacak = "";
  for (const [k, istek] of istenen.entries()) {
    const yer = yerleri[k]!;
    const [ilk] = ekte[k]!;
    if (yer.length === 0 && ilk !== undefined) {
      const eki = [...new Set(ekte[k]!.map((x) => x.ek.ad))].join(", ");
      if (ekler.length > 0) notlar.push(`${istek.yazim} ${eki} içinde`);
      else {
        parcalar.push(ilk.govde);
        notlar.push(ekte[k]!.length === 1 ? `${istek.yazim} ${eki} içinde, oradan verildi` : `${istek.yazim} ekte ${ekte[k]!.length} yerde geçiyor (${eki}), ilki verildi; ekini de yazın`);
        if (ekte[k]!.length > 1) uyarilar.push("eslesme_belirsiz");
      }
      continue;
    }
    if (yer.length === 0) {
      const olan = bolumler.filter((b) => b.tur === "bolum" && istek.turler!.includes(bolumTuru(b)));
      const ekteki = ekBolumleri(metin).filter((x) => istek.turler!.includes(x.tur)).map((x) => x.ad);
      const olanlar = [...(olan.length === 0 ? [] : [`belgede ${aralik(olan)}`]), ...(ekteki.length === 0 ? [] : [`eklerde ${[...new Set(ekteki)].slice(0, ANILAN_AZAMI).join(", ")}`])];
      const kapali = ekKapaliMi(metin, bolumler);
      if (ekler.length > 0) notlar.push(`${istek.yazim} ${kapali ? `okunamadı: ${EKTE_ARANMADI}` : "istenen ekte bulunamadı"}`);
      else notlar.push(`${istek.yazim} bulunamadı: ${olanlar.length === 0 ? "belgede bu türde bölüm yok" : `${olanlar.join(", ")} var`}${kapali ? `; ${EKTE_ARANMADI}` : ""}`);
      uyarilar.push("sorgu_dar_olabilir");
      continue;
    }
    if (ustMu(yer)) continue;
    const icteki = yer.filter((ic) => hepsi.some((dis) => icinde(ic, dis)));
    const ustler = istenen.filter((_, j) => yerleri[j]!.length > 0 && seviye(bolumler[yerleri[j]![0]!]!) < seviye(bolumler[yer[0]!]!));
    if (icteki.length === 0 && ustler.length > 0) {
      notlar.push(`${ustler.map((x) => x.yazim).join(", ")} içinde ${istek.yazim} yok`);
      uyarilar.push("sorgu_dar_olabilir");
      continue;
    }
    const secilen = icteki.length > 0 ? icteki : yer;
    for (const i of secilen) {
      const b = bolumler[i]!;
      const maddeler = bolumler.slice(i, bolumSonu(bolumler, i)).filter((x) => x.tur === "madde");
      const ust = secilen.length === 1 ? undefined : bolumler.slice(0, i).findLast((x) => x.tur === "bolum" && seviye(x) < seviye(b));
      const liste = [`# ${ust === undefined ? "" : `${ust.ad || ust.baslik} › `}${b.baslik}${maddeler.length === 0 ? "" : ` (${aralik(maddeler)})`}`, ...maddeler.map((x) => kisa(x.baslik, 120))].join("\n");
      const govde = metin.slice(b.bas, bolumler[bolumSonu(bolumler, i) - 1]!.son).trim();
      const sigar = tek && secilen.length === 1 && govde.length <= SOZLE_AZAMI_KARAKTER;
      parcalar.push(sigar ? `${liste}\n\n${govde}` : liste);
      if (!sigar) okunacak ||= maddeler[0]?.ad.toLowerCase() ?? "";
    }
    if (secilen.length > 1) {
      notlar.push(`${istek.yazim} belgede ${secilen.length} yerde geçiyor, hepsi listelendi; üst bölümünü de yazın`);
      uyarilar.push("eslesme_belirsiz");
    }
  }
  if (okunacak !== "") notlar.push(`bölümün yalnız madde listesi verildi: okumak istediğiniz maddeyi sorguya yazın (${okunacak})`);
  return { metin: parcalar.join("\n\n"), notlar, uyarilar };
}

/** Numarasıyla anılan bölümler, bütün olarak. Hiçbiri yoksa `metin` boştur. */
function numarayla(metin: string, bolumler: readonly AbBolumu[], istenen: readonly Istenen[]): AbOzutu {
  const [parcalar, notlar, uyarilar]: [string[], string[], string[]] = [[], [], []];
  const bul = (tur: Istenen["tur"], no: string): AbBolumu[] => bolumler.filter((b) => b.tur === tur && b.no === no);
  const ver = (uyan: readonly AbBolumu[], yazim: string): void => {
    parcalar.push(metin.slice(uyan[0]!.bas, uyan[0]!.son).trim());
    if (kapaliMi(metin, uyan[0]!)) uyarilar.push("sorgu_dar_olabilir");
    if (uyan.length === 1) return;
    notlar.push(`«${yazim}» başlığı belgede ${uyan.length} kez geçiyor, ilki verildi`);
    uyarilar.push("eslesme_belirsiz");
  };
  for (const istek of istenen) {
    const { tur, no, yazim, asil } = istek;
    if (tur === "bolum") continue;
    const gerekcesi = tur === "gerekce" ? gerekceMetni(metin, bolumler, no) : null;
    const uyan = tur === "gerekce" ? [] : bul(tur, no);
    const asli = asil === undefined ? [] : bul(tur, asil);
    if (gerekcesi !== null) parcalar.push(gerekcesi);
    else if (uyan.length > 0) {
      ver(uyan, yazim);
      if (asli.length > 0) notlar.push(`${yazim} verildi; belgede ${asli[0]!.ad} de var: onu istiyorsanız sorguya harfsiz yazın`);
    } else {
      if (asli.length > 0) ver(asli, asli[0]!.ad);
      notlar.push(asli.length > 0 ? `${yazim} bulunamadı, ${asli[0]!.ad} verildi` : yokNotu(istek, metin, bolumler));
      uyarilar.push("sorgu_dar_olabilir");
    }
  }
  const b = bolumle(metin, bolumler, istenen.filter((x) => x.tur === "bolum"), istenen.filter((x) => x.tur === "ek").map((x) => x.no));
  return { metin: [...parcalar, b.metin].filter((x) => x !== "").join("\n\n"), notlar: [...notlar, ...b.notlar], uyarilar: [...new Set([...uyarilar, ...b.uyarilar])] };
}

/** Sorguyla okunan AB metni. Hiçbir şey bulunmazsa içindekiler döner ve `extract_eslesme_yok` düşer. */
export function abOzutu(metin: string, sorgu: string): AbOzutu {
  const bolumler = abBolumleri(metin);
  const { istenen, fazla, kalan } = abSorgusu(sorgu);
  const n = numarayla(metin, bolumler, istenen);
  const okunmayan = istenen.length === 0 ? [] : (kalan.match(/(?<![\p{L}\p{N}/.])[0-9]{1,3}[a-z]?(?![\p{L}\p{N}/])/giu) ?? []);
  if (fazla.length > 0) n.notlar.push(`bir çağrıda en çok ${ISTENEN_AZAMI} bölüm verilir, verilmedi: ${fazla.join(", ")}; ayrıca isteyin`);
  if (okunmayan.length > 0) n.notlar.push(`sorguda hangi bölüme ait olduğu okunamayan numara: ${okunmayan.join(", ")}`);
  const uyarilar = [...n.uyarilar, ...(fazla.length + okunmayan.length > 0 ? ["sorgu_dar_olabilir"] : [])];
  if (n.metin !== "") {
    const tam = !uyarilar.includes("sorgu_dar_olabilir") && !istenen.some((x) => x.tur === "bolum");
    return { metin: n.metin, notlar: [...n.notlar, ...(yalin(kalan).split(" ").every((x) => x === "" || DURAK.has(x)) ? [] : [`${tam ? "numarası yazılan bölümler bütün olarak verildi, " : ""}sorgunun öbür sözleri aranmadı`])], uyarilar: [...new Set(uyarilar)] };
  }
  const s = sozle(metin, bolumler, kalan);
  if (s !== null) return { metin: s.metin, notlar: [...n.notlar, ...s.notlar], uyarilar: [...new Set([...uyarilar, ...s.uyarilar])] };
  const gerekcesiz = gerekceSayisi(metin, bolumler) > 0 ? "" : kapaliGiris(metin, bolumler) === null ? "; bu metinde numaralı giriş gerekçesi yok, orada aranmadı" : "; giriş gerekçeleri verilmedi, orada aranmadı";
  return { metin: `İçindekiler: ${abIcindekiler(metin)}`, notlar: [...n.notlar, ...(kalan === "" ? [] : [`söz bulunamadı: metin İngilizcedir, Türkçe yazdıysanız İngilizcesini ya da madde numarasını yazın${gerekcesiz}${ekKapaliMi(metin, bolumler) ? `; ${EKTE_ARANMADI}` : ""}`])], uyarilar: [...new Set([...uyarilar, "extract_eslesme_yok"])] };
}
