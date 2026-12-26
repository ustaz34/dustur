// Kanun maddesinin kenar başlığı, üst başlıklarıyla (`Kira bedeli / Belirlenmesi`). Saf kural: tasarım 2026-12-24-konu-aramasi-design.md §4; her maddesinin örneği test/kenar-basliklari.test.ts `kural_ornekleri`ndedir.
//
// Kanun, maddenin üstüne yalnız kendi düzeyinin başlığını yazar (`II. Belirlenmesi`); bağlı olduğu başlık (`E. Kira bedeli`) önceki maddelerden birinin üstündedir. Bağı numaralar verir: açık başlıklar bir yığında tutulur,
// yeni başlık kendi düzeyindekini ve ondan derin olanları siler.

import { gateway } from "./tohum-kanunlari.mjs";

const { MADDE_HARFI, MADDE_ONEKI, MADDE_TIRESI, YALNIZ_NOT_RE, trKucuk } = gateway;

/** Bundan uzun söz başlık sayılmaz. */
const BASLIK_AZAMI = 300;
/** Yazılan başlığın en çok karakteri, üst başlıklar dahil. */
const YAZILAN_AZAMI = 60;
const AYRAC = " / ";

/** Satır başında `[önek] MADDE N`; 1: sayı, 2 ya da 3: harf (`179/B`, `25a`). Numarasız madde de vardır (`Geçici Madde –`). */
const MADDE_SATIRI_RE = new RegExp(`^[^\\S\\n]*(?:(?:${MADDE_ONEKI})[^\\S\\n]+)*(?:MADDE|Madde|madde)[^\\S\\n]*(?:([0-9]{1,6})(?:[^\\S\\n]*/[^\\S\\n]*([${MADDE_HARFI}]{1,3})|([A-Za-z]))?(?![0-9\\p{L}])|${MADDE_TIRESI})`, "gmu");
/** Dipnot imleri: `[3]`; sözcüğe ya da ondan sonraki iki noktaya yapışık rakam (`reddi2`, `maletme:25`). `m2` gibi sözcüğün kendi rakamı değildir: ondan önce en az üç küçük harf vardır. */
const DIPNOT_RE = /\[[0-9]{1,3}\]|(?<=\p{Ll}{3}:?)[0-9]{1,3}(?![0-9\p{L}])/gu;
const BOLUM_ADI = "(?<!\\p{L})(?:KISIM|BÖLÜM|AYIRIM|FASIL|KİTAP|BAP|KESİM)(?!\\p{L})";
/** Bölüm adı madde başlığına aynı satırda yapışıktır, nerede bittiği anlaşılmaz (`İKİNCİ BÖLÜM Hizmet Şartları …`). */
const BOLUM_RE = new RegExp(BOLUM_ADI, "u");
/** Başlığa yapışık, `BÖLÜM` demeyen bölüm adı (`HACİZ Haciz`, `TATİLLER VE TALİKLER Tatiller`); 1: ilk sözcüğü, 2: başlığın ilk sözcüğü. İkisi aynı değilse dokunulmaz: kısaltmadır (`FATİH Projesi`) ya da başlığı açıklar. */
const YAPISIK_BOLUM_RE = /^(\p{Lu}+)(?: \p{Lu}+)* (?=(\p{Lu}\p{Ll}+)(?!\p{L}))/u;
/**
 * Başlık numarası; 1: `I`, `V` ve `X`ten kurulu, 2: öbür büyük harf, 3: rakam, 4: küçük harf, 5: onun yinelenmesi (`aa`, `aaa`). Adla arasında boşluk olmayabilir (`2.Toplanması`): o zaman ad büyük harfle başlayıp küçük harfle
 * sürer (`T.C.` numara değildir).
 */
const NUMARA_RE = /(?<![^ ])(?:([IVX]{1,6})|([A-ZÇĞİÖŞÜ])|([0-9]{1,2})|([a-zçğıöşü])(\4{0,2})) ?[.)–-](?: |(?=\p{Lu}\p{Ll}))/gu;

/** Harfli başlıkların sırası. `I`, `H`den de `İ`den de sonra gelebilir (1163 sayılı Kanun: `İ)`, `I)`). */
const HARFLER = "ABCÇDEFGĞHİIJKLMNOÖPRSŞTUÜVX";
/** Düzeyinin ilk numarası. */
const ILK_RE = /^(?:A|I|1|a|aa|aaa)$/;
const ROMA = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

/** `harf`, `onceki` harften hemen sonra mı gelir? Aradaki Türkçe harf atlanmış olabilir (`H.` → `I.`, `U.` → `V.`). */
function ardilMi(onceki, harf) {
  const [i, j] = [HARFLER.indexOf(onceki ?? "?"), HARFLER.indexOf(harf)];
  return i >= 0 && i < j && /^[ÇĞİÖŞÜ]*$/.test(HARFLER.slice(i + 1, j));
}

/**
 * Numaranın düzeyi: `A.` 1, `I.` 2, `1.` 3, `a.` 4, `aa.` 5, `aaa.` 6; `romaUstte` ise `I.` 1, `A.` 2. `I`, `V` ve `X` harf de olabilir: açık harfli başlığın ardılıysa ve Roma sayısı sürmüyorsa harftir; aynı satırda bir
 * harften hemen sonra geliyorsa (`oncekiDuzey` 1) onun ilk alt başlığıdır (`İ) … I- …`). `C` ile `D` her zaman harftir: yüzüncü başlık yoktur.
 */
function duzeyi([, roma, harf, rakam, kucuk, yinelenen], yigin, oncekiDuzey, romaUstte) {
  if (romaUstte && (roma ?? harf) !== undefined) return roma === undefined ? 2 : 1;
  if (rakam !== undefined) return 3;
  if (kucuk !== undefined) return 4 + yinelenen.length;
  if (roma === undefined) return 1;
  const acik = (duzey) => yigin.find((b) => b.duzey === duzey)?.no;
  const suruyor = ROMA.indexOf(roma) > 0 && ROMA.indexOf(roma) === ROMA.indexOf(acik(2)) + 1;
  return oncekiDuzey !== 1 && !suruyor && ardilMi(acik(1), roma) ? 1 : 2;
}

/** Başlığın bir parçası, listeye yazılacak hâliyle: `;` listede ayraçtır, sondaki noktalama ve baştaki yapışık bölüm adı atılır. */
const temizle = (s) =>
  s
    .replace(YAPISIK_BOLUM_RE, (bolum, ilk, basligin) => (trKucuk(ilk) === trKucuk(basligin) ? "" : bolum))
    .replace(/ ?;/g, ",")
    .replace(/[\s:;,.]+$/, "");

/** Son parça; önüne en yakın üst başlıktan başlayarak, sığdıkça üst başlıklar. Tümü büyük harfli üst başlık bölüm adıdır (`GENEL HÜKÜMLER`), atlanır. */
function yaz(son, ustler) {
  if (son.length > YAZILAN_AZAMI) return `${son.slice(0, YAZILAN_AZAMI - 1)}…`;
  let yazilan = son;
  for (const ust of ustler.toReversed()) {
    if (!/\p{Ll}/u.test(ust)) continue;
    if (ust.length + AYRAC.length + yazilan.length > YAZILAN_AZAMI) break;
    yazilan = ust + AYRAC + yazilan;
  }
  return yazilan;
}

/** Maddenin kendi satırı: numarası `maddeNo` (`344`, `ek_2`, `179_b`) olan ilk satır. */
function maddeSatiri(maddeNo, metin) {
  const no = /(?:^|_)([0-9]+(?:_\p{L}+)?)$/u.exec(maddeNo)?.[1];
  for (const m of metin.matchAll(MADDE_SATIRI_RE)) {
    const harf = m[2] ?? m[3];
    if ((m[1] === undefined ? undefined : `${Number(m[1])}${harf === undefined ? "" : `_${trKucuk(harf)}`}`) === no) return m;
  }
  return null;
}

/** Maddenin hükümden sonrasında duran, sonraki maddelere ait satır: bölüm adı (`DÖRDÜNCÜ BÖLÜM`, `FASIL: 2`) ya da metnin sonunda Roma rakamlı başlık (`VIII - İntikal Hükümleri`). */
const SONRAKININ_RE = new RegExp(`^[^\\p{Ll}\\n]*${BOLUM_ADI}[^\\p{Ll}\\n]*$|^[IVX]{1,6} ?[-–] ?\\p{Lu}[^.\\n]{1,60}$(?!\\n)`, "mu");
/** Hüküm olmayan harfler: `Madde 9 ilâ 12`, `Madde 1 -13/E-`, `e) (Mülga: …)`. */
const NUMARA_HARFI_RE = /(?<!\p{L})il[âa](?!\p{L})|(?<=[0-9]\/)\p{L}(?!\p{L})|(?<=^|\s)\p{L}\)/gu;
/** Notun hükmün yokluğunu anlattığı sözler: kaldırılmıştır ya da yalnız başka bir kanunu değiştirir (`… ile ilgili olup yerine işlenmiştir`). `(Değişik: …)` ve `(Ek: …)` bunu söylemez: metin tohumda düşmüştür, madde yürürlüktedir. */
const HUKUM_YOK_RE = /mülga|iptal|ilga|kaldırıl|işlenmi|ile ilgili|dair olup/; // `işlenmi`: «İşlenemeyen Hükümler» hükmün durduğu yerdir

/** İç içe ayraçları tek düzeye indirir: `((a) ve (b) bentleri)` → `(a ve b bentleri)`. */
function ayraclariDuzle(s) {
  for (let onceki; onceki !== s; ) {
    onceki = s;
    s = s.replace(/(\([^()]*)\(([^()]*)\)/g, "$1$2");
  }
  return s;
}

/** Maddenin kendi satırından sonrasında (`metin`) yalnız hükmün yokluğunu anlatan not mu var? Madde iki kez yazılmış, not `İptal: …)` diye ayraçsız başlamış olabilir. */
function hukmuKalmadi(metin) {
  const bolum = metin.search(SONRAKININ_RE);
  const kendi = (bolum < 0 ? metin : metin.slice(0, bolum)).replace(MADDE_SATIRI_RE, " ").replace(NUMARA_HARFI_RE, " ").replace(/\)\s*(?=(?:Mülga|İptal) ?:)/g, "; ");
  return HUKUM_YOK_RE.test(trKucuk(kendi)) && (YALNIZ_NOT_RE.test(kendi) || YALNIZ_NOT_RE.test(ayraclariDuzle(kendi)));
}

/** Tek cümlesi «… N sayılı X Kanunu ile ilgili olup yerine işlenmiştir» olan madde: ayracı eksik olduğu için not sayılmaz, kendi hükmü de yoktur. */
const ISLENEN_RE = /^[^\p{L}]*(?:[^.;]|\.(?=[0-9]))* olup,? (?:[^.;]* )?işlenmiştir[^\p{L}]*$/u;
/** 1: kanunun numarası, 2: adı (`8 inci maddesinin`den, `(h) bendi`nden ve `ile ilgili`den önce biter). */
const ISLENDIGI_RE = /(?<![0-9])([0-9]{2,5}) [Ss]ayılı (\S+(?: (?![0-9(]|ile ilgili|ilgili )\S+)*)/u;

/** O maddede yazılacak başlık: hükmün işlendiği kanun, eksiz adıyla (`Kanununun` → `Kanunu`, `Kanunun` → `Kanun`, `KHK'nin` → `KHK`); başka maddede `null`. */
function islendigiKanun(metin) {
  const [, no, ad] = (ISLENEN_RE.test(metin) && ISLENDIGI_RE.exec(metin)) || [];
  if (no === undefined) return null;
  const adi = ad.replace(/['’].*$/, "").replace(/Kanun Hükmünde Kararname\S*$/, "KHK").replace(/^(.*[Kk]anun)(u(?!n(?: |$)))?.*$/u, "$1$2");
  return `İşlendiği: ${no} sayılı ${adi}`;
}

/** Maddenin kendi satırından önceki söz: dipnot imsiz, tek boşluklu. */
const ustSoz = (maddeNo, metin) => metin.slice(0, maddeSatiri(maddeNo, metin)?.index ?? 0).replace(DIPNOT_RE, " ").replace(/\s+/g, " ").trim();

/** Kanun, harfi Roma rakamının altına mı yazıyor? Aynı başlıkta `IV. … A. …` geçiyor (Anayasa m. 20), `A. … I. …` hiç geçmiyorsa. */
function romaUstteMi(maddeler) {
  const diziler = [...maddeler].map(([maddeNo, metin]) => [...ustSoz(maddeNo, metin).matchAll(NUMARA_RE)].map((m) => (m[1] ? "R" : m[2] ? "H" : "-")).join(""));
  return diziler.some((d) => d.includes("RH")) && !diziler.some((d) => d.includes("HR"));
}

/**
 * Bir kanunun kenar başlıkları.
 * @param {Map<string, string>} maddeler madde numarasıyla maddenin metni, kanundaki sırayla (`tohumKanunlari`)
 * @returns {{ b: Record<string, string>, y: string[] }} `b`: madde numarasıyla başlık; `y`: hükmü kalmamış maddeler
 */
export function basliklar(maddeler) {
  const b = {};
  const y = [];
  const romaUstte = romaUstteMi(maddeler);
  /** Açık başlıklar, üstteki başta: `{ duzey, no, ad, hukumsuz }`; `hukumsuz`: hükmü kalmamış maddede açılmıştır, kendisi de kaldırılmış olabilir (Anayasa m. 109 `II. Bakanlar Kurulu`), üst başlık olarak yazılmaz. */
  let yigin = [];
  for (const [maddeNo, metin] of maddeler) {
    const satir = maddeSatiri(maddeNo, metin);
    const kendi = satir === null ? "" : metin.slice(satir.index + satir[0].length);
    const hukumsuz = hukmuKalmadi(kendi);
    if (hukumsuz) y.push(maddeNo);
    const islendigi = hukumsuz ? null : islendigiKanun(kendi.replace(/\s+/g, " "));
    if (islendigi !== null) b[maddeNo] = yaz(islendigi, []);

    const soz = ustSoz(maddeNo, metin);
    const numaralar = [...soz.matchAll(NUMARA_RE)];
    if (soz === "" || soz.length > BASLIK_AZAMI || BOLUM_RE.test(soz)) {
      yigin = [];
      continue;
    }
    if (numaralar[0]?.index !== 0) yigin = []; // numarasız söz: üst başlıkları kapatır, kendisi üst başlık olmaz
    let son = temizle(soz);
    let oncekiDuzey;
    numaralar.forEach((m, i) => {
      const duzey = duzeyi(m, yigin, oncekiDuzey, romaUstte);
      const no = m[1] ?? m[2] ?? m[3] ?? m[4] + m[5];
      // düzey açıkken numara baştan başlıyorsa üst başlık değişmiş ama metne girmemiştir (1739 m. 39 `V –`, m. 40 `I –`): eskisi yazılmaz. Üst başlık yazılı olsaydı düzeyi kapatırdı
      if (ILK_RE.test(no) && yigin.some((ust) => ust.duzey === duzey)) yigin = [];
      const ad = temizle(soz.slice(m.index + m[0].length, numaralar[i + 1]?.index));
      yigin = [...yigin.filter((ust) => ust.duzey < duzey), { duzey, no, ad, hukumsuz }];
      oncekiDuzey = duzey;
      son = ad;
    });
    if (hukumsuz || islendigi !== null || son === "") continue;
    b[maddeNo] = yaz(son, yigin.slice(0, -1).filter((ust) => !ust.hukumsuz).map((ust) => ust.ad));
  }
  return { b, y };
}
