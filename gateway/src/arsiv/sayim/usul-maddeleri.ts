// Sayımda ayrı tutulan kanunlar (tasarım 2026-12-23 §6.2): usul kanunları, değiştiren kanunlar, suç maddesi olmayan ceza hükümleri. Saf.

/**
 * Yargılama usulü, yargı teşkilatı, infaz, harç ve tebligat kanunları. Neredeyse her kararda anılırlar ve kararın konusunu göstermezler: hüküm bölümündeki maddelerin hukukta %96'sı, Danıştay'da %99'u
 * bunlardandır (`olurluk.md` §3; 20.896 karar). Ölçüm kanunun bütünüyle yapıldı, küme bu yüzden madde madde ayrılmaz.
 */
export const USUL_KANUNLARI: ReadonlySet<string> = new Set([
  "1086", // HUMK (mülga)
  "6100", // HMK
  "1412", // CMUK (mülga)
  "5271", // CMK
  "5320", // CMK'nın yürürlük ve uygulama kanunu
  "2577", // İYUK
  "5521", // İş Mahkemeleri Kanunu (mülga)
  "7036", // İş Mahkemeleri Kanunu
  "2575", // Danıştay Kanunu
  "2576", // Bölge idare, idare ve vergi mahkemeleri
  "2797", // Yargıtay Kanunu
  "5235", // Adlî yargı ilk derece ve bölge adliye mahkemeleri
  "2949", // Anayasa Mahkemesi (mülga)
  "6216", // Anayasa Mahkemesi
  "6087", // HSK Kanunu
  "1136", // Avukatlık Kanunu
  "3533", // Kamu idareleri arasındaki davaların tahkimle çözümü
  "5275", // Ceza infaz
  "492", // Harçlar Kanunu
  "7201", // Tebligat Kanunu
]);

/** Usul kanunu dışındaki kanunların kanun yolu maddeleri: İİK 363–366 (icra mahkemesi kararlarında istinaf ve temyiz). */
export const USUL_MADDELERI: ReadonlySet<string> = new Set(["2004/363", "2004/364", "2004/365", "2004/366"]);

export const usulMu = (no: string, madde: string): boolean => USUL_KANUNLARI.has(no) || USUL_MADDELERI.has(`${no}/${madde}`);

/** Ceza kanunlarının genel hükümlerinin son maddesi: teşebbüs, tekerrür, taksit, hak yoksunluğu suç maddesi değildir. 5237'de özel hükümler m.76'da, 765'te (mülga) m.125'te başlar. */
export const GENEL_HUKUM_SONU: ReadonlyMap<string, number> = new Map([
  ["5237", 75],
  ["765", 124],
]);

/** Ceza kararının künyesindeki madde (usul kanunu değilse) suç maddesi olabilir mi? Özel ceza kanunlarında suç ile artırım maddesi ayrılmaz. */
export function sucMaddesiOlabilir(no: string, madde: string): boolean {
  const son = GENEL_HUKUM_SONU.get(no);
  return son === undefined || Number.parseInt(madde, 10) > son; // önekli madde ("geçici 1") sayı değildir: genel hükümdür
}

// --- değiştiren kanun --------------------------------------------------------------------------------------------------

/** Atıfın ardından bakılan karakter; bağlaçtan sonra bakılan sözcük. */
export const ARDI_AZAMI = 160;
export const SOZCUK_AZAMI = 12;

const SIRA = "(?:birinci|ikinci|üçüncü|dördüncü|beşinci|altıncı|yedinci|sekizinci|dokuzuncu|onuncu|inci|ıncı|uncu|üncü|nci|ncı|ncu|ncü)";
/** Maddenin parçasını söyleyen adlar; başka adla kurulan bağlaç ("yollamasıyla", "nedeniyle", "delaletiyle") maddenin değiştirdiğini göstermez. */
const PARCA = "[\\d./'’-]*(?:madde|fıkra|bend|bent|cümle|md|hüküm|hükm)"; // "8.maddesiyle" bitişik de yazılır
/** "5. maddesi ⟨ile⟩", "5. ⟨maddesiyle⟩", "5. maddesi ⟨hükmüyle⟩". */
const ARAC = new RegExp(`^(?:ile|${PARCA}[a-zçğıöşü]*(?:yle|yla))$`, "u");
/** Araya giren ikinci bağlaç: değişiklik onundur ("… 7343 sayılı ⟨Kanunla⟩ değişik"). */
const IKINCI_ARAC = /(?:yle|yla)[.,;:]?$|^ile$|^(?:kanun|kararname)(?:lar|ler)?['’]?l[ae][.,;:]?$/u;
/** Atıfın sözü ile bağlaç arasında kalabilen parçalar: numara, bent harfi, sıra sayısı, "maddesinin … fıkrası". */
const ATIFIN_DEVAMI = new RegExp(`^(?:[\\d.,()/–-]+|\\(?[a-zçğıöşü][).]*|ve|son|(?:\\d+['’]?)?${SIRA}|${PARCA}[a-zçğıöşü]*[.,]?)$`, "u");
/** İki sözcükte aranır: "ile mülga 765 sayılı …" ve "ile yeniden hüküm …" değişiklik değildir. "Maddesi ile getirilen" maddenin kendi içeriğidir. */
const DEGISIKLIK = /^(?:değişikl(?:i[kğ]|e)|değiştir|eklen|yeniden düzenlen|yürürlükten (?:kald|çıkar)|(?:mülga|ilga) (?:edil|ol))/u;
/** Yalın «değişik» yalnız bağlaca bitişikken değişikliktir ("maddesi ile değişik 188. madde"); uzakta ya da bu sözlerin önünde «farklı» demektir ya da başka bir düzenlemeyi niteler. */
const YALIN_DEGISIK = /^değiş(?:ik|en)\p{P}* (?!zaman|tarihler|yerler|kişi|gün|gerekçe|neden|sebep|şekil|biçim)/u;

/**
 * Atıf, başka bir hükmü değiştiren kanunun maddesi mi: "6545 sayılı Kanun'un 81. maddesi ⟨ile değişik⟩ …"? `ard`: atıfın son sözcüğü ve ardı, küçük harfli, tek boşluklu.
 *
 * Yalnız bağlaç atıfın kendi maddesine bitişikse ve değişiklik sözü, araya ikinci bir bağlaç, cümle sonu ya da sözcükten sonra gelen virgül girmeden geliyorsa evet: "344. maddesi ile kurulan hüküm,
 * 7343 sayılı Kanun ile değişik …" 344'ü değiştiren yapmaz. Değiştirilen madde ("344. maddesinde … yapılan değişiklik") de değildir.
 *
 * Bilinen sınır: virgüllü bağlaç ("maddesiyle, 5271 sayılı …"), 12 sözcükten uzak fiil ve "maddesinde yapılan değişiklik" ile anılan değiştiren kanun görülmez, maddesi `maddeler`de kalır (inceleme
 * ölçümü: değiştiren çiftlerin ≈ %7'si). Tersi (uygulanan maddenin değiştiren sayılması) daha zararlıdır, kural bu yüzden dardır.
 */
export function degistirenMi(ard: string): boolean {
  const sozcukler = ard.split(" ");
  const arac = sozcukler.findIndex((x, i) => ARAC.test(x) || (i > 0 && !ATIFIN_DEVAMI.test(x)));
  if (arac < 0 || !ARAC.test(sozcukler[arac]!)) return false;
  for (const [i, x] of sozcukler.slice(arac + 1, arac + 1 + SOZCUK_AZAMI).entries()) {
    const iki = `${x.replace(/^\p{P}+/u, "")} ${sozcukler[arac + 2 + i] ?? ""}`;
    if (DEGISIKLIK.test(iki) || (i === 0 && YALIN_DEGISIK.test(iki))) return true;
    if (IKINCI_ARAC.test(x) || /\p{L}[.,;:]$/u.test(x)) return false;
  }
  return false;
}

/** Maddesi yazılmadan anılan değiştiren kanun: "7499 sayılı Kanunla değişik 362. madde". Küçük harfli metinde aranır. KHK numaraları ayrı seridir, alınmaz. */
export const MADDESIZ_DEGISTIREN =
  /(?<![\d./])(\d{3,5}) sayılı (?:kanun|yasa)(?:['’]?[yi]?la| ile) (?:yapılan |yeniden )?(?=değiş(?:ik|en|tir)|eklen|düzenlen|yürürlükten)/gu;
