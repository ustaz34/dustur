// Maddenin kendi metnindeki istisna cümleleri, fıkra numarasıyla ve birebir (tasarım 2026-12-23 §6.4; plan Görev 6). Yorum eklenmez. Saf.
//
// Kural: emin olunamayan cümle alınmaz. Bulunmaması istisna olmadığını göstermez (`metinler.ts` bunu yanıtta yazar): söz listesi sınırlıdır, en çok üç cümle yazılır; uzun, yarım kalan ve ortasında değişiklik notu taşıyan cümle atlanır.
//   - «ancak» ve «şu kadar ki» yalnız cümle başında ya da bitmiş bir yargının noktalı virgülünden sonra istisnadır; cümle içindeki «ancak» çoğunlukla «yalnız» demektir («… için ancak mahkemeye başvurulabilir»).
//   - «dışında» çoğunlukla yerdir («yurt dışında», «görev alanı dışında»): yalnız sayılan hâller («belirtilen hâller dışında») ve olumsuz yargı («… dışında başka bir ödeme … getirilemez») alınır.
//     «Sayılanlar dışında kalan …» çoğunlukla geride kalanlara ayrı kural koyar, istisna değildir: alınmaz.
//   - «uygulanmaz» bir hükmün uygulanmamasıdır; «ceza uygulanmaz», «faiz uygulanmaz» ve «diğer kanunların aykırı hükümleri uygulanmaz» değil.
//   - «katma değer vergisi hariç» çoğunlukla tutarın nasıl hesaplandığını söyler; yalnız muafiyet ya da vergiler topluluğu anan cümlede istisnadır («her türlü vergi (katma değer vergisi hariç) … muaftır»).
// Fıkra: metinde numara varsa odur, yoksa satır sırasıdır. Bentli ya da düzensiz satırlardan sonrası sayılmaz (`null`); tek fıkralı maddede de `null`dır.
// Metin dış kaynaktan gelir: geçişler doğrusal, kalıplar sınırlıdır.

import { maddeBasliklari } from "../araclar/madde-ayikla";

/** Bir maddeden yazılan en çok cümle; yanıt bunu söyler (`metinler.ts`). */
export const ISTISNA_CUMLE_AZAMI = 3;
/** Daha uzun cümle kesilmez, atlanır: yarım alıntı istisnayı olduğundan geniş gösterebilir. */
const CUMLE_AZAMI = 700;

/** Türkçe küçük harf, aynı uzunlukta: bulunan yer özgün metinde de geçerlidir. */
const kucult = (s: string): string => s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();

// --- maddenin kendi metni ----------------------------------------------------------------------------------------------

const MADDE_BASI = /^\s{0,9}(?:(?:ek|geçici|mükerrer|muvakkat)\s{1,5}){0,3}madde\s{0,5}(?:\d{1,4}(?:\s{0,3}\/\s{0,3}\p{L}{1,3}(?!\p{L}))?)?(?:\s{0,3}\[\d{1,3}\]){0,3}\s{0,5}[-–—:.]{0,2}/u;
/** Metnin ardındaki dipnotları ayıran çizgi. */
const AYIRMA_CIZGISI = /\n\s{0,9}[-–—_]{5}/;
/** «… SAYILI ANA KANUNA İŞLENEMEYEN HÜKÜMLER»: son maddenin ardına eklenmiş, başka kanunların metni. */
const ISLENEMEYEN = /işlenemeyen\s{1,9}(?:\p{L}{1,10}\s{1,9})?(?:hüküm|madde)/u;

/** Başlıktan sonra, komşu maddenin başlığından ve dipnot çizgisinden önceki metin. */
function maddeGovdesi(metin: string): string {
  const basliklar = maddeBasliklari(metin) ?? [];
  const bas = basliklar[0]?.ofset ?? 0;
  const govde = metin.slice(bas, basliklar[1]?.ofset);
  const son = Math.min(...[AYIRMA_CIZGISI, ISLENEMEYEN].map((r) => kucult(govde).search(r)).map((i) => (i < 0 ? govde.length : i)));
  return govde.slice(MADDE_BASI.exec(kucult(govde.slice(0, 200)))?.[0].length ?? 0, son);
}

// --- fıkralar --------------------------------------------------------------------------------------------------------

/** Değişiklik notu ayracı: `(Ek cümle: 13/2/2011-6111/22 md.)`, `(İptal: Anayasa Mahkemesinin 5/7/2018 …)`. */
const NOT_SOZU = /^\((?:[^():]{0,60}(?:^|[\s(]))?(?:değişik|ek|mülga|iptal|yeniden düzenleme)(?!\p{L})[^:\d]{0,60}[:\d]/u;
/** `i`deki `(` ayracının kapandığı yerin sonrası; ayraç yoksa ya da kapanmıyorsa -1. */
function ayracSonu(k: string, i: number): number {
  if (k[i] !== "(") return -1;
  let derinlik = 0;
  for (let j = i; j < Math.min(k.length, i + 1_500); j++) {
    if (k[j] === "(") derinlik++;
    else if (k[j] === ")" && --derinlik === 0) return j + 1;
  }
  return -1;
}

const notSonu = (k: string, i: number): number => (NOT_SOZU.test(k.slice(i, i + 140)) ? ayracSonu(k, i) : -1);
/** Satır yalnız ayraçlardan mı oluşuyor? */
function yalnizAyrac(satir: string): boolean {
  let i = 0;
  for (let j = 0; j >= 0; j = ayracSonu(satir, i)) i = j + (/^\s*/.exec(satir.slice(j))![0].length);
  return i === satir.length;
}

const BENT = /^\s{0,9}(?:\(?\p{L}{1,2}\d?\)|\(?\d{1,3}(?:\)|\.(?!\d)|\s?[-–—])|[ıivx]{1,5}\s?[-–—.)]|\p{L}\s?[-–—.](?=\s)|[-–—•])/u;
const FIKRA_NO = /^\s{0,9}\((\d{1,2})\)(?!\s{0,3}(?:sayılı|numaralı|no))/u;
/** Kaldırılıp metinden çıkarılmış fıkralar yüzünden numara en çok bu kadar atlar. */
const FIKRA_ATLAMA = 5;
const BOSLUK = /\s/;

/** Baştaki boşluk, dipnot imi ve değişiklik notlarından sonrası. */
function notlariAtla(k: string, i: number, son: number): number {
  for (;;) {
    while (i < son && BOSLUK.test(k[i]!)) i++;
    const im = /^\[\d{1,3}\]/.exec(k.slice(i, i + 6));
    const j = im === null ? notSonu(k, i) : i + im[0].length;
    if (j < 0 || j > son) return i;
    i = j;
  }
}

/** Satır cümle sonuyla mı bitiyor (ardından dipnot imi gelebilir)? */
const SATIR_BITTI = /(?:[.!?…][”"’')\]]{0,3}|\p{L}\.\d{1,3})(?:\s{0,3}[[(]\d{1,3}[\])]){0,5}\s{0,9}$/u;
const SATIR_SURER = /[,;:][”"’')\]]{0,3}(?:\s{0,3}[[(]\d{1,3}[\])]){0,5}\s{0,9}$/u;

/** Yalnız nottan oluşan satır, metni kaldırılmış tek bir fıkranın yeri mi? «Mülga ikinci ve üçüncü fıkralar» ile «Mülga cümle» sırayı belirsiz bırakır. */
const kaldirilanFikra = (satir: string): boolean => /mülga|iptal/.test(satir) && !/f[ıi]kralar|cümle|ben[td]|(?:\sve|,)\s(?!mülga|iptal)\p{L}{1,12}\sfıkra/u.test(satir);

type Satir = { bas: number; son: number };
type Fikra = Satir & { no: string | null };

function satirlar(k: string): Satir[] {
  const l: Satir[] = [];
  for (let bas = 0; bas <= k.length; ) {
    const j = k.indexOf("\n", bas);
    const son = j < 0 ? k.length : j;
    if (k.slice(bas, son).trim() !== "") l.push({ bas, son });
    bas = son + 1;
  }
  return l;
}

function fikralar(k: string, govde: string): Fikra[] {
  const l = satirlar(k);
  const nolar = l.map(({ bas, son }) => {
    const m = FIKRA_NO.exec(k.slice(notlariAtla(k, bas, son), son).slice(0, 40));
    return m === null ? null : Number(m[1]);
  });
  const sonuc: Fikra[] = [];
  const ekle = (s: Satir, no: string | null): void => void sonuc.push({ ...s, no });

  if (nolar.some((n) => n === 1)) {
    let onceki = 0;
    let belirsiz = false; // numara başa döndü: içteki listenin numarasıdır, sonrası bilinmez
    for (const [i, s] of l.entries()) {
      const n = nolar[i]!;
      if (n === null && sonuc.length > 0) {
        sonuc.at(-1)!.son = s.son;
        continue;
      }
      const dipnot = n !== null && n > onceki + FIKRA_ATLAMA; // `(64)`: fıkranın değil dipnotun numarası
      belirsiz ||= n !== null && n <= onceki;
      ekle(s, n === null || belirsiz || dipnot ? null : String(n));
      if (!dipnot) onceki = n ?? onceki;
    }
    return sonuc;
  }

  // Numarasız madde: noktayla biten satırdan sonraki satır yeni fıkradır.
  let sira = 0;
  let belirsiz = false;
  let bitti = true;
  for (const { bas, son } of l) {
    const ic = notlariAtla(k, bas, son);
    const satir = k.slice(bas, son);
    if (sonuc.length === 0 && sira === 0 && yalnizAyrac(satir)) {
      if (!/mülga|iptal/.test(satir) || !/f[ıi]kra/.test(satir)) continue; // maddenin kendi notu
      if (kaldirilanFikra(satir) && /(?:mülga|iptal|\(|birinci|ilk)\sfıkra|\(fıkra/.test(satir)) sira++;
      else belirsiz = true;
      continue;
    }
    const bent = BENT.test(k.slice(ic, ic + 12));
    if (bitti && !bent) {
      if (ic >= son && !kaldirilanFikra(satir)) belirsiz = true; // yalnız nottan oluşan satır: ardındaki satırın notu olabilir
      ekle({ bas, son }, belirsiz ? null : String(++sira));
    } else if (sonuc.length > 0) sonuc.at(-1)!.son = son;
    else ekle({ bas, son }, null);
    bitti = SATIR_BITTI.test(satir.slice(-60)) || ic >= son;
    const buyuk = /^\p{Lu}/u.test(govde.slice(son + 1).trimStart().slice(0, 1));
    belirsiz ||= bent || (!bitti && buyuk && !SATIR_SURER.test(satir.slice(-60)));
  }
  return sonuc.length === 1 && sira < 2 ? [{ ...sonuc[0]!, no: null }] : sonuc;
}

// --- cümleler --------------------------------------------------------------------------------------------------------

/** Nokta ile biten ama cümleyi bitirmeyen sözler (küçük harfli). Tek harf ve sıra sayısı ayrıca denetlenir. */
const KISALTMA = /(?:^|[\s(“"'’./])(?:\p{L}|\d{1,3}|[ıivx]{1,5}|md|mad|no|nr|vb|vs|vd|bkz|örn|yy|st|sk|cd|dr|av|prof|doç|yrd|öğr|gör|gen|müd|bşk|ltd|şti|san|tic|tel|art|par|fık|a\.ş|t\.c|k\.h\.k)$/u;
const CUMLE_SONU = /[.!?]/g;
/** Yeni cümlenin başı: büyük harf, rakam, ayraç ya da tırnak. */
const CUMLE_BASI = /^[\p{Lu}\d(“"‘[]/u;

type Cumle = Satir & {
  /** Bağlı olduğu cümleden kopmuş bent, bentleri eksik kalmış giriş ya da içine cetvel satırı girmiş cümle. */
  yarim: boolean;
};

function cumleler(k: string, govde: string, f: Satir): Cumle[] {
  const l: Cumle[] = [];
  let bas = f.bas;
  let bentte = false; // cümle bir listenin girişiyle başladı
  let kopuk = false; // önceki cümle listenin ortasında bitti: ardından gelen bentler girişsizdir
  let yeniSatir = -1;
  /** `i`den sonraki ilk satır sonu. `i` hiç geri gitmez: bilinen satır sonu geçilmediyse yeniden aranmaz, yoksa satırsız metinde her cümle metnin sonuna kadar taranırdı. */
  const satirSonu = (i: number): number => {
    if (yeniSatir >= i) return yeniSatir;
    const j = k.indexOf("\n", i);
    return j < 0 || j > f.son ? f.son : j;
  };
  const bentMi = (i: number): boolean => BENT.test(k.slice(i, i + 12));
  const kapat = (son: number, bentVar: boolean): void => {
    const ic = notlariAtla(k, bas, son);
    const bentli = bentMi(ic);
    if (son > ic) l.push({ bas, son, yarim: (bentte && bentVar) || (kopuk && bentli) || cetvelli(k, govde, ic, son) });
    kopuk = bentVar && (bentte || kopuk || bentli);
    bas = son;
    bentte = false;
  };
  CUMLE_SONU.lastIndex = f.bas;
  yeniSatir = satirSonu(f.bas);
  for (let m = CUMLE_SONU.exec(k); m !== null && m.index < f.son; m = CUMLE_SONU.exec(k)) {
    const i = m.index;
    // Bitmemiş cümlenin altına bent geldi: liste, girişiyle birlikte tek cümledir.
    for (; yeniSatir < i; yeniSatir = satirSonu(yeniSatir + 1)) if (yeniSatir > bas && bentMi(yeniSatir + 1)) bentte = true;
    let son = i + 1;
    while (son < f.son && /[”"’']/.test(k[son]!)) son++;
    let j = son;
    for (let im = /^\s{0,3}[[(]\d{1,3}[\])]/.exec(k.slice(j, j + 9)); im !== null && k[j + im[0].search(/[[(]/)] === "["; im = /^\s{0,3}[[(]\d{1,3}[\])]/.exec(k.slice(j, j + 9))) j += im[0].length;
    if (/\p{L}/u.test(k[i - 1] ?? "")) j += /^\d{1,3}(?=\s{0,9}(?:\n|$))/.exec(k.slice(j, Math.min(j + 14, f.son)))?.[0].length ?? 0; // «uygulanmaz.23»: noktaya bitişik dipnot
    if (j < f.son && !BOSLUK.test(k[j]!) && !(YARGI_SONU.test(k.slice(Math.max(bas, i - 12), i)) && /^(?:\p{Lu}\p{Ll}|\d)/u.test(govde.slice(j, j + 2)))) continue;
    if (k[i] === "." && KISALTMA.test(k.slice(Math.max(bas, i - 12), i)) && !ISTISNA_BASI.test(k.slice(j, j + 16).trimStart())) continue;
    let sonraki = j;
    let satirBasi = false;
    while (sonraki < f.son && BOSLUK.test(k[sonraki]!)) satirBasi = k[sonraki++] === "\n" || satirBasi;
    if (sonraki < f.son && !CUMLE_BASI.test(govde.slice(sonraki, sonraki + 2))) {
      if (!(satirBasi && bentMi(sonraki))) continue;
    }
    const bentGeliyor = sonraki < f.son && satirBasi && bentMi(sonraki);
    if (bentte && bentGeliyor) continue;
    // Listenin bir bendi satır ortasında bitti: kalan bentler varsa giriş yarımdır.
    kapat(son, bentGeliyor || (bentte && !satirBasi && sonraki < f.son && bentKaldi(k, sonraki, f.son)));
    bas = j;
    yeniSatir = satirSonu(j);
  }
  return l;
}
/** Cümlenin içinde bitmemiş bir satırdan sonra büyük harf ya da rakamla başlayan satır var mı? Cetvel satırı ya da başlıktır. */
function cetvelli(k: string, govde: string, bas: number, son: number): boolean {
  const cumle = k.slice(bas, son); // yalnız cümlenin içinde aranır: metnin sonuna kadar taramak süreyi karesel yapar
  for (let i = cumle.indexOf("\n"); i >= 0; i = cumle.indexOf("\n", i + 1)) {
    const j = bas + i;
    const sonraki = govde.slice(j + 1, son).trimStart();
    if (/^[\p{Lu}\d]/u.test(sonraki.slice(0, 1)) && !BENT.test(k.slice(j + 1, j + 13)) && !SATIR_SURER.test(k.slice(Math.max(bas, j - 60), j))) return true;
  }
  return false;
}
/** Bu satırdan sonra hâlâ bent var mı? */
function bentKaldi(k: string, i: number, son: number): boolean {
  const j = k.indexOf("\n", i);
  return j >= 0 && j < son && BENT.test(k.slice(j + 1, j + 13));
}

// --- istisna sözleri ---------------------------------------------------------------------------------------------------

/** Cümle başında istisna bildiren söz. «(Şu kadar ki …»: 193 m.68. */
const ISTISNA_BASI = /^(?:ancak|\(?şu\skadar\s?ki)(?!\p{L})/u;
/** Geniş zamanlı yargının sonu. «-lar» çoğunlukla çoğul ektir («davalar»); «bağlar, başlar» gibi fiiller tek tek sayılır. */
const YARGI_EKI = "(?:(?<!l)[ae]r|[ıioöuü]r|m[ae]z|(?<!\\p{L})(?:baş|bağ|sağ|iş|sak|karşı|tamam|düzen|uygu|ince)l[ae]r)(?:l[ae]r)?";

const SOZLER: readonly RegExp[] = [
  ISTISNA_BASI,
  new RegExp(`${YARGI_EKI};\\s{0,3}(?:ancak|şu\\skadar\\s?ki)(?!\\p{L})`, "u"),
  /(?<!\p{L})saklı(?:dır|\s{1,3}kal(?:mak|mış))(?!\p{L})/u,
  /(?<!\p{L})(?:hük(?:üm|mü|mün)|madde|fıkra|bent|bend|cümle|kanun|kısıtlama|sınırlama|şart|süre|usul)\p{L}{0,12}(?:\s(?!ceza|yaptırım|(?:faiz|zam(?!an)|katsayı|artış|indirim|hapis|hapsi|tedbir|müeyyide)\p{L}{0,6}\suygulan)[^\s.;:]{1,30}){0,12}\suygulana?maz(?!\p{L})/u,
  /(?<![\d)]\s{0,3}\(?)(?<!\p{L})hariç(?!\p{L})/u,
  /(?<!\p{L})(?:h[aâ]ll?er|durumlar|hükümler|istisnalar|sebepler|nedenler|belirtilenler|sayılanlar|öngörülenler|gösterilenler|yazılanlar)[ıi]?n?\s{1,3}dışında(?!\p{L}|\s{1,3}kalan)/u,
];
/** «… dışında başka bir … yapılamaz»: yer adı olmayan her şeyde. */
const DISINDA_OLUMSUZ = /(\p{L}+)\s{1,3}dışında,?\s{1,3}(?:başka|hiçbir|hiç\sbir|herhangi)(?!\p{L})[^;]*(?:m[ae]z(?:l[ae]r)?|değildir|yoktur|yasaktır)\.$/u;
const YER = /^(?:yurt|ülke|türkiye|il|ilçe|belediye|görev\p{L}*|amac\p{L}*|amaç\p{L}*|kapsam\p{L}*|saat\p{L}*|alan\p{L}*|bölge\p{L}*|sınır\p{L}*|mahal\p{L}*|merkez\p{L}*|yer\p{L}*)$/u;
/** Tutarın vergisiz olduğunu söyleyen «hariç»; `VERGI_KUMESI`nden bir söz geçmiyorsa cümle istisna sözü aranırken bu söz yok sayılır. */
const TUTAR_VERGISI = /(?<!\p{L})(?:(?:katma\sdeğer|özel\stüketim)\svergisi|kdv|ötv)\s{1,3}hariç(?!\p{L})/gu;
const VERGI_KUMESI = /(?<!\p{L})(?:muaf|müstesna|istisna|vergi\sgelir|(?:diğer|her\stürlü|herhangi\sbir|hiçbir)\svergi)/u;
const AYKIRI_HUKUM = /(?:aykırı(?:\solan)?|aksine)\shüküm\p{L}*\suygulana?maz/u;
/** Noktadan önceki söz çekimli yargı mı? Ardında boşluk unutulmuşsa da cümle bitmiştir («saklıdır.11 Ocak»); dört harften kısası kısaltma olabilir («Ar.Ge»). */
const YARGI_SONU = new RegExp(`(?<=\\p{L}{4})(?<=${YARGI_EKI})$`, "u");
/** Cümle çekimli bir yargıyla bitiyor: bent parçası ya da başlık değildir. */
const YARGI = new RegExp(`${YARGI_EKI}[”"’']?\\.$`, "u");

/** Listeli cümlede yargı ve istisna sözü girişte («… uygulanmaz:») ya da bentlerden sonraki kapanıştadır; tek bir bendin sözü bütün listeyi istisna yapmaz. */
function istisnaMi(cumle: string): boolean {
  const satir = cumle.split("\n").map((x) => x.trim());
  if (satir.slice(1).some((x) => BENT.test(x))) return istisnaSozu(`${satir[0]!.replace(/\s?[:;,]$/, "")}.`) || (!BENT.test(satir.at(-1)!) && istisnaSozu(satir.at(-1)!));
  return istisnaSozu(cumle);
}

function istisnaSozu(cumle: string): boolean {
  if (!YARGI.test(cumle)) return false;
  const c = VERGI_KUMESI.test(cumle) ? cumle : cumle.replace(TUTAR_VERGISI, "");
  const olumsuz = DISINDA_OLUMSUZ.exec(c);
  if (olumsuz !== null && !YER.test(olumsuz[1]!)) return true;
  return SOZLER.some((s) => s.test(c)) && !(AYKIRI_HUKUM.test(c) && !ISTISNA_BASI.test(c));
}

/** Cümlenin notlardan, fıkra numarasından ve bent iminden sonraki başı. Ardından küçük harf geliyorsa im değil cümlenin sözüdür: «(a) bendi hariç, …». */
function imleriAtla(k: string, govde: string, c: Satir): number {
  let bas = notlariAtla(k, c.bas, c.son);
  for (const kalip of [FIKRA_NO, BENT]) {
    const im = kalip.exec(k.slice(bas, bas + 12));
    if (im === null) continue;
    const sonraki = notlariAtla(k, bas + im[0].length, c.son);
    if (CUMLE_BASI.test(govde.slice(sonraki, sonraki + 2)) || /^\p{L}{1,2}\)/u.test(k.slice(sonraki, sonraki + 3))) bas = sonraki; // «(8) a) …»: iki im art arda
  }
  return bas;
}

/** Maddenin istisna bildiren cümleleri, metindeki sırayla en çok üç. `alinti` metinde birebir geçer. */
export function istisnaCumleleri(maddeMetni: string): { fikra: string | null; alinti: string }[] {
  const govde = maddeGovdesi(maddeMetni);
  const k = kucult(govde);
  const sonuc: { fikra: string | null; alinti: string }[] = [];
  for (const f of fikralar(k, govde)) {
    for (const c of cumleler(k, govde, f)) {
      if (c.yarim) continue;
      const bas = imleriAtla(k, govde, c);
      if (c.son - bas > CUMLE_AZAMI) continue;
      const soz = k.slice(bas, c.son);
      if (!istisnaMi(soz)) continue;
      let notlu = false;
      for (let i = soz.indexOf("("); i >= 0 && !notlu; i = soz.indexOf("(", i + 1)) notlu = NOT_SOZU.test(soz.slice(i, i + 140));
      if (notlu) continue;
      sonuc.push({ fikra: f.no, alinti: govde.slice(bas, c.son) });
      if (sonuc.length === ISTISNA_CUMLE_AZAMI) return sonuc;
    }
  }
  return sonuc;
}

/**
 * Bölüm yayına giriyor mu? Eşik: `tools/dayanak-olcum/istisna.mjs` örneğinde, dar okumada 100 maddenin en az 85'i.
 * Son ölçüm 2026-12-24, tohum 20261228: dar okumada 93/100, geniş okumada 99/100. Okumayı kuralı yazan ajan yaptı, hukukçu onayı yoktur.
 * Ölçümden sonra iki küçük düzeltme yapıldı (boşluksuz nokta, vergisiz tutar): kanunlardaki farkı toplam 8 alıntıdır, ölçüm yinelenmedi. Kural bundan fazla değişirse yeni tohumla yeniden ölçülür.
 */
export const ISTISNA_ACIK: boolean = true;
