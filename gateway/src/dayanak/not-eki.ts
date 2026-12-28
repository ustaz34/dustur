// Değişiklik notlarının tarihçeye giren ayrıntısı: değişen yer, iptal kararının sayısı, okunamayan notlar. Notun kendisini `degisiklik-notu.ts` okur. Yalnız ayrı derlenen geçmiş modülü kullanır (`araclar/tarihce-modulu.ts`).

import { trKucuk } from "../turkce";
import { CINS, dipnotNotlari, DIPNOT_IMI, GUN, gunOku, HUKUM_SOZU, IM, IPTAL_SOZU, kendiMaddesi, kisalt, kucult, metinNotlari, PARCA_SOZU, SAYILI, TIRE, TIRELER, TIRNAK, TUR_SOZU, type Aday, type EkOkuyucu, type KararEki, type NotEki } from "./degisiklik-notu";

/** `E.: 2014/177, K.: 2015/49`, `E:2014/62, K:2014/125`, `Esas 2017/1, Karar 2018/2`, `Esas No.:2018/104`. Türkçe küçültülmüş metinde aranır. */
const ESAS_KARAR = /(?<!\p{L})e(?:sas)?[\s.:;]{0,4}(?:(?:sayısı|no)[\s.:]{0,3})?(\d{4}\s?[/-]\s?\d{1,4})[^\d]{1,20}?k(?:arar)?[\s.:;]{0,4}(?:(?:sayısı|no)[\s.:]{0,3})?(\d{4}\s?[/-]\s?\d{1,4})(?!\d)/u;
/** `2013/114 E., 2014/184 K.`, `1992/40 Esas, 1992/55 Karar`. */
const SAYI_ONDE = /(?<![\d/])(\d{4}\/\d{1,4})\s{0,3}e(?:sas)?(?!\p{L})[^\d]{1,20}(\d{4}\/\d{1,4})\s{0,3}k(?:arar)?(?!\p{L})/u;
function aymOku(k: string): NotEki["aym"] {
  const m = SAYI_ONDE.exec(k) ?? ESAS_KARAR.exec(k);
  const [esas, karar] = [m?.[1], m?.[2]].map((x) => x?.replace(/\s?[/-]\s?/, "/")); // `K. 1986/ 28`, `K.: 1963 - 285`
  return esas === undefined || karar === undefined ? null : { esas, karar };
}

/** Tür sözü atılınca parçanın adı kalır: `değişik ikinci fıkra` → `ikinci fıkra`, `ek` → null. */
const YER_DISI = /(?<!\p{L})(?:yeniden (?:düzenle|yürürlü)\p{L}*|düzenleme|ihya|de[ğg]işi\p{L}*|değiştir\p{L}*|mülga|iptal(?: edilen)?|ek|ile birlikte|rg)(?!\p{L})/gu;
function sozunYeri(soz: string): string | null {
  const y = soz.replace(YER_DISI, " ").replace(/[^\p{L}\p{N}()/,. ]/gu, " ").replace(/\s+/g, " ").trim();
  return y !== "" && (PARCA_SOZU.test(y) || HUKUM_SOZU.test(y)) ? y.slice(0, 80) : null;
}

/** Notun hemen önündeki im, yazıldığı gibi: `(3)`, `a)`. */
function onundekiIm(k: string, ham: string, basSonu: number | null, bas: number): string | null {
  const ilk = Math.max(basSonu !== null && bas >= basSonu ? basSonu : 0, bas - 60);
  const once = k.slice(ilk, bas).replace(DIPNOT_IMI, " ");
  const m = IM.exec(once);
  return m === null ? null : ham.slice(ilk + m.index, ilk + m.index + m[0].length).replace(new RegExp(`^[\\s\\])${TIRELER}]+(?=.)`, "u"), "").trim() || null;
}

/** İki noktalı not yazımı: günü okunamayan (`17/8/1883`, `31/2/2010`) not da sayılır. `(Ek 3 üncü madde …)` değildir. */
const BICIMSIZ_NOT = /^\(\s{0,3}[^():;\d]{0,60}?(?:değişik|mülga|iptal|(?<!\p{L})ek|düzenleme)[^():;\d]{0,40}:\s{0,3}(?:\d|rg|khk)/u;
/** Tarihi yazılmamış değişiklik: `(Mülga)`, `(Değişik ikinci fıkra)`, `(Ek:)`. İçinde gün olan ya da başka kanunu anan ayraç değildir. */
const TARIHSIZ = new RegExp(`^\\(\\s{0,3}(?:(?:son|ilk|\\p{L}{2,9}nc[iıuü])\\s(?:fıkra|cümle|bent|paragraf)\\s)?(?:değişik|mülga|iptal|ek|yeniden düzenleme)(?:\\s(?:son|ilk|\\p{L}{2,9}nc[iıuü]))?(?:\\s(?:fıkra|cümle|bent|paragraf|ibare))?\\s{0,3}(?::[^\\d()]{0,80})?\\)`, "u");

// --- bir ayraçta birden çok işlem (tohumda 22.542 not ayracının 189'unda bir işlem okunmuyordu, 26 Aralık 2026) -----------------------

const MAHKEME_ADI = "ana(?:yasa)?[\\s.]{0,5}mah";
/** Kaldırılmış hükmü geri getiren sözler; türü `yeniden_duzenleme` yazılır, notun metni aynen verilir. */
const GERI_GELEN = /yeniden yürürlü|(?<!\p{L})ihya(?!\p{L})/u;
const TUR_SOZLERI = `${TUR_SOZU}|yeniden yürürlü|(?<!\\p{L})ihya(?!\\p{L})|düzenleme`;
const TURU = new RegExp(TUR_SOZU, "u");
/** `Düzenleme ikinci fıkra: …` neyin yeniden düzenlendiğini söylemez: `degisik`. */
const ekTur = (soz: string): "yeniden_duzenleme" | "degisik" | null => (GERI_GELEN.test(soz) ? "yeniden_duzenleme" : !TURU.test(soz) && soz.includes("düzenleme") ? "degisik" : null);
/** İşlemin başı: `Mülga: 31/5/2006`, `Değişik üçüncü cümle: 23/2/2017`, `İptal: Anayasa Mah…`. */
const ISLEM_BASI = `(?:${TUR_SOZLERI})[^:;()\\d]{0,40}:\\s{0,3}(?:rg|khk|${MAHKEME_ADI}|\\d)`;
const TERS = new RegExp(`^\\(?\\s{0,5}${MAHKEME_ADI}[^()]{0,250}?karar[^()]{0,40}?iptal`, "u");
/** `(8/7/1971 – 1425/7 md. ile gelen … hükmü olup … teselsül ettirilmiştir.; Mülga: …)`: baştaki gün maddenin geldiği kanunundur, değişiklik ondan sonradır. */
const GUNLE_BASLAYAN = new RegExp(`^\\(\\s{0,5}(?:${GUN}|\\d{3,5} sayılı kanun)[^()]{0,400}?${ISLEM_BASI}`, "u");
const ARA = new RegExp(`(?:[.,¸)]|(?<!\\p{L})md\\.?)\\s{0,3}(?=(?:\\p{L}{1,20}\\s{1,2}){0,4}?${ISLEM_BASI})`, "gu");
const ILK_GUN = new RegExp(GUN, "u");
const TUR_BASTA = new RegExp(`^(?:${TUR_SOZLERI})`, "u");
/** `İptal Anayasa Mahkemesinin …`, `İptal üçüncü cümle; Anayasa Mahkemesinin …`: iki nokta yazılmamış (tohumda 11 not). */
const IKI_NOKTASIZ_IPTAL = new RegExp(`(${IPTAL_SOZU}[^:;()\\d]{0,40}?)[;\\s](?=\\s{0,3}${MAHKEME_ADI})`, "gu");
/** Yazım hataları giderilir; uzunluk değişmez, yerler metinle aynı kalır. */
const NOKTALI_VIRGULLU = new RegExp(`((?:${TUR_SOZLERI})[^:;()\\d]{0,40});(?=\\s{0,3}${GUN}\\s{0,3}${TIRE})`, "gu"); // `(Değişik; 12/5/1941 - 4026/1 md.)`
const duzelt = (ic: string): string => ic.replace(NOKTALI_VIRGULLU, "$1:").replace(/mankemesi/g, "mahkemesi").replace(/(?<!\p{L})an\.(?=\s{0,3}mah)/gu, "ana").replace(/(mahkemesi[’'‘]?nin);/gu, "$1,").replace(/(?<!\p{L})([ek]\.);/gu, "$1:").replace(IKI_NOKTASIZ_IPTAL, "$1:").replace(/:\s{0,2}:/g, (x) => `:${" ".repeat(x.length - 1)}`);
/** `(Yeniden Yürürlük: 29/1/1936-2908/1 md.)`: günün ardında kanunun maddesi de olmalı; `(teknik düzenleme: 29/6/2001 tarihli …)` not değildir. */
const TUR_ONDE = new RegExp(`^\\(\\s{0,5}[^():;\\d]{0,60}?(?:${TUR_SOZLERI})[^():;\\d]{0,60}:\\s{0,3}${GUN}\\s{0,3}${TIRE}\\s{0,3}(?:khk\\s{0,3}${TIRE}?\\s{0,3})?\\d{1,5}\\s?/`, "u");
const IPTAL_ONDE = new RegExp(`^\\(\\s{0,5}[^():;\\d]{0,60}?iptal[^():;\\d]{0,40}:\\s{0,3}${MAHKEME_ADI}`, "u");
/** Kaldırmanın günü önde, düzenlemesi `;`den sonra (3332 m.5, 6, 8, 15). */
const ITIBAR = new RegExp(`((?:${TUR_SOZU})[^:;()\\d]{0,40}:\\s{0,3})(${GUN}\\s{1,3}tarihi?\\s{1,3}itibar\\p{L}{1,6}(?:\\s{1,3}ile)?)\\s{0,3}[;,](?=\\s{0,3}${GUN}\\s{0,3}${TIRE})`, "gu");
function itibarOku(k: string, ham: string): ReturnType<EkOkuyucu["itibar"]> {
  const [m] = k.matchAll(ITIBAR);
  if (m === undefined) return null;
  const son = m.index + m[1]!.length;
  return { k: k.slice(0, son) + k.slice(m.index + m[0].length), karar: { gazete: null, yururluk: { gun: gunOku(m[3]!, m[4]!, m[5]!), metin: ham.slice(son, son + m[2]!.length) } } };
}
function parcala(ic: string): string[] {
  const cikti: string[] = [];
  // `Anayasa Mahkemesi’nin; 10/2/2011 tarihli` ve `Mülga: : 31/5/2006`: ikinci im yazım hatasıdır.
  for (const p of duzelt(ic).replace(ITIBAR, (x) => x.replace(/;$/, ",")).split(";")) {
    // İşlem ancak bir günden sonra biter; `4, 5, 6. ncı fıkralar mülga: …`de nokta sıra sayısınındır (6023 m.18).
    const ilkGun = p.search(ILK_GUN);
    let bas = 0;
    for (const m of p.matchAll(ARA)) {
      if (ilkGun < 0 || m.index < ilkGun || (/^\d\./.test(p.slice(m.index - 1, m.index + 1)) && !TUR_BASTA.test(p.slice(m.index + m[0].length)))) continue;
      cikti.push(p.slice(bas, m.index + m[0].length));
      bas = m.index + m[0].length;
    }
    cikti.push(p.slice(bas));
  }
  return cikti;
}
/** İşlem sayılan yazımlar: iptal kararı; tür sözü ve gün; türü tanınmasa da `söz: gün - kanun/madde` (`Yeniden Yürürlük: …`); baştaki `gün - kanun/madde md.;`. */
const ISLEM = new RegExp(
  `(?<!\\p{L})iptal[^:()\\d]{0,40}:\\s{0,3}(?:${MAHKEME_ADI}|[^\\d();:]{3,40}${GUN})|${MAHKEME_ADI}[^()]{0,250}?karar[^()]{0,40}?iptal|(?:${TUR_SOZU})[^:;()\\d]{0,60}:\\s{0,3}(?:(?:rg|khk)\\s{0,3}${TIRE}?\\s{0,3})?${GUN}|(?<!kab[uü]l\\s{0,3}):\\s{0,3}${GUN}\\s{0,3}${TIRE}\\s{0,3}(?:khk\\s{0,3}${TIRE}\\s{0,3})?\\d{1,5}\\s?/|^\\s{0,5}${GUN}\\s{0,3}${TIRE}\\s{0,3}\\d{1,5}\\s?/\\s?\\d{1,3}\\s?md\\.?\\s{0,3};`,
  "gu",
);
/** Günü yazılmamış iptal de işlemdir: `Anayasa Mahkemesince iptal edilmiştir`. */
const SOZLE_IPTAL = new RegExp(`${MAHKEME_ADI}[^();]{0,200}?${IPTAL_SOZU}`, "u");
function beklenen(ic: string): number {
  let n = 0;
  const kalan = duzelt(ic).replace(/\([^()]*\)/g, (x) => " ".repeat(x.length)).replace(ISLEM, () => (n++, ";"));
  return SOZLE_IPTAL.test(kalan) ? n + 1 : n;
}

/** Değişiklik bildiren ama günü ya da kanunu okunamayan dipnot. */
const FIILLI = /(?:değiştiril|eklen|çıkart?ıl|yürürlükten kaldırıl|iptal edil|ihya edil)miş|yürürlüğe kon(?:ul)?muş/u;

// --- mahkeme kararını anan dipnot ---------------------------------------------------------------------------------------------------

const SAYISI = "\\d{4}/\\d{1,4}";
/** İlk yedi grup `DIPNOT_GUNU`nunkidir. Sekizinci (`27/12/2018 tarihli Kararı`) ancak hemen önünde mahkemenin adı varsa sayılır: `15/6/2012 tarihli ve 2012/3305 sayılı Karar` Bakanlar Kurulunundur. */
const GENIS_GUN = new RegExp(
  `${GUN}\\s{1,3}tarih(?:li)?,?\\s{1,3}(?:ve\\s{1,3})?(?:${SAYILI}(${CINS}|resm[iî] gazete)(?:[’'‘]?\\s?[dt]e\\s{1,3}yayımlanan\\s{1,3}${SAYILI}(${CINS}))?|e(?:sas)?(?!\\p{L})|${SAYISI}\\s{0,3}e(?:sas)?(?!\\p{L})|(?:${SAYISI}\\s{1,3}sayılı\\s{1,3})?(?:${MAHKEME_ADI}|(karar)))`,
  "gu",
);
/** Mahkemenin adı ve varsa kararın sayıları; ardından gün gelir. */
const MAHKEMENIN = new RegExp(`${MAHKEME_ADI}\\p{L}{0,9}[.’'‘\`´]?\\p{L}{0,5}[\\s,;]{0,4}(?:(?:e(?:sas)?|k(?:arar)?|no|sayısı|sayılı|ve|${SAYISI})[\\s.:,;]{0,4}){0,12}$`, "u");
const ILK_IPTAL = new RegExp(`${IPTAL_SOZU}[^():;.\\d]{0,40}[:;]\\s{0,3}$`, "u");
/** Gazetenin ardından başka bir düzenleme geliyor: gün onundur. */
const GAZETEDEKI = /^[’'‘]?\s?[dt]e\s{1,3}yayımlanan\s{1,3}(?:\d{1,5}(?:\/\d{1,5})?\s{1,3}sayılı|cumhurbaşkan|bakanlar|tebliğ|yönetmeli)/u;
const mahkemeOnde = (ortulu: string, gun: number): RegExpExecArray | null => MAHKEMENIN.exec(ortulu.slice(Math.max(0, gun - 160), gun));
function dipnotGunleri(ortulu: string): RegExpExecArray[] {
  const ilkMahkeme = ortulu.search(new RegExp(MAHKEME_ADI, "u"));
  return [...ortulu.matchAll(GENIS_GUN)].filter((g) => {
    if (g[8] !== undefined) return mahkemeOnde(ortulu, g.index) !== null;
    // Kararın yayımlandığı gazete ayrı bir düzenleme değildir.
    return !(g[5]?.startsWith("resm") && g[6] === undefined && ilkMahkeme >= 0 && ilkMahkeme < g.index && !GAZETEDEKI.test(ortulu.slice(g.index + g[0].length, g.index + g[0].length + 80)));
  });
}
function kararBasi(ortulu: string, gun: number): number {
  const m = mahkemeOnde(ortulu, gun);
  if (m === null) return gun;
  const bas = gun - m[0].length;
  return bas - (ILK_IPTAL.exec(ortulu.slice(Math.max(0, bas - 60), bas))?.[0].length ?? 0);
}
const GAZETE = [
  `${GUN}\\s{1,3}tarih(?:li)?,?\\s{1,3}(?:ve\\s{1,3})?(\\d{4,5})\\s{1,3}sayılı\\s{1,3}(?:resm[iî]\\s{1,3}gazete|r\\.?\\s?g(?!\\p{L}))`,
  `resm[iî]\\s{1,3}gazete[’'‘]?\\s?[dt]e\\s{1,3}yayım(?:landığı|ı)?(?:\\s{1,3}tarihi?)?(?:\\s{1,3}olan)?\\s{1,3}${GUN}`,
  `(?<!\\p{L})r\\.?\\s?g\\.?\\s?:?\\s{0,3}${GUN}(?:\\s{0,3}(?:${TIRE}|[/,])\\s{0,3}(\\d{4,5})(?!\\d))?`,
].map((x) => new RegExp(x, "gu"));
const KARAR_GUNU = new RegExp(`${GUN}(?!\\s{0,3}tarih(?:li)?,?\\s{1,3}(?:ve\\s{1,3})?\\d{4,5}\\s{1,3}sayılı\\s{1,3}(?:resm|r\\.?\\s?g(?!\\p{L})))`, "u");
/** `yürürlüğe giren` başka bir hükmü anlatır. */
const YURURLUGE = /yürürlüğe\s{1,3}gir(?!en(?!\p{L}))(?:mek\s{1,3}üzere|\p{L}{0,12})/gu;
/** Kararın kendi yürürlüğünü bildiren biçimler. `girecek olan cümle`, `girmesi öngörülen fıkra` iptal edilen hükmü anlatır. */
const GIRER = /^yürürlüğe\s{1,3}gir(?:(?:er|miştir|ecektir|mek\s{1,3}üzere)(?!\p{L})|mesi\p{L}{0,4}(?!\p{L})(?!\s{1,3}(?:\p{L}{2,14}\s{1,3}){0,2}\p{L}{1,14}[ae]n(?!\p{L}))|(?:ecek|miş)(?=\s{0,3}(?:[.,;)]|$)|\s{1,3}(?:olup|ve)(?!\p{L})))/u;
/** Bir notta bakılan en çok yürürlük sözü. */
const YURURLUK_AZAMI = 5;
/** Yürürlük sözünden önceki sözün sonu. */
const SOZ_SONU = /(?:iptal edil\p{L}{1,10}|(?<!\p{L})olup)[,;.]?\s{1,3}|iptaline(?:,|\s{1,3}ve)\s{1,3}|(?:;|\.(?=\s{1,3}\p{L}))\s{1,3}/gu;
const YURURLUK_GUNU = new RegExp(`${GUN}(?:\\s{1,3}(?:tarihinde|günü(?:nde)?))?\\s?\\)?\\s{1,3}$`, "u");
/** Yürürlüğe giren, iptalden sonra getirilen hükümdür: `İptal üzerine eklenen ikinci cümle …`. */
const BASKA_DUZENLEME = /sayılı\s{1,3}kanun|(?<!\p{L})(?:düzenlen|eklen|getiril|değiştiril)\p{L}/u;
/** Yürürlüğün sahibi iptal ya da karardır. Söz sahibini yazmıyorsa: iptalden hemen sonra `yayımı tarihinden başlayarak altı ay sonra (13/9/2015)` ya da `(iptal edilmiş) ve 13/9/2015 tarihinde`; araya başka söz girmez. */
const IPTALIN = new RegExp(`iptal|karar(?!name)|^(?:resm[iî]\\s{1,3}gazete[’'‘]?\\s?[dt]e\\s{1,3})?yayım(?:ı|landığı)\\s{1,3}(?:${GUN}\\s{1,3})?tarihinden\\s{1,3}(?:başlayarak|itibaren)(?!\\p{L})|^ve\\s{1,3}${GUN}(?:\\s{1,3}(?:tarihinde|günü(?:nde)?))?\\s{1,3}$`, "u");
/** Gün ancak cümle onun iptalin olduğunu söylüyorsa ve karardan önce değilse yazılır; öbür sözlerin ilki günsüz kalır. */
function kararYururlugu(ham: string, k: string, tarih: string): KararEki["yururluk"] {
  const ilk = Math.max(0, k.search(new RegExp(MAHKEME_ADI, "u")));
  let belirsiz: KararEki["yururluk"] = null;
  for (const y of [...k.slice(ilk).matchAll(YURURLUGE)].slice(0, YURURLUK_AZAMI)) {
    const once = k.slice(ilk, ilk + y.index);
    const sonuncu = [...once.matchAll(SOZ_SONU)].at(-1);
    const bas = Math.max(sonuncu === undefined ? 0 : sonuncu.index + sonuncu[0].length, once.length - 300);
    const soz = once.slice(bas);
    const metin = kisalt(ham.slice(ilk + bas, ilk + y.index + y[0].length), 400);
    const g = YURURLUK_GUNU.exec(soz);
    const gun = g === null ? null : gunOku(g[1]!, g[2]!, g[3]!);
    if (IPTALIN.test(soz) && !BASKA_DUZENLEME.test(soz) && GIRER.test(k.slice(ilk + y.index, ilk + y.index + 120)) && (gun === null || gun >= tarih)) return { gun, metin };
    belirsiz ??= { gun: null, metin };
  }
  return belirsiz;
}
function kararEki(ham: string, tarih: string): KararEki {
  const k = trKucuk(ham).replace(TIRNAK, (x) => " ".repeat(x.length));
  const gazete = GAZETE.flatMap((x) => [...k.matchAll(x)]).flatMap((m) => {
    const gun = gunOku(m[1]!, m[2]!, m[3]!);
    return gun !== null && gun >= tarih ? [{ gun, sayi: m[4] ?? null }] : []; // karardan önceki gazete iptal edilen hükmündür
  })[0];
  return { gazete: gazete ?? null, yururluk: kararYururlugu(ham, k, tarih) };
}
const KALDIRILIP = /kaldırılmış,?\s(?:olup,?|ve)\s(?:madde\s)?met(?:in|nin)den\s{1,3}$/u;
const YAPAN = /(?:kanunla|kararnameyle|maddesiyle|kararıyla|(?:kanun|kararname|maddesi|kararı)\s{1,3}ile)(?!\p{L})/u;
const ESKI_KAYNAK = /^[^,;]{0,200}?(?:kanunla|kararnameyle|maddesiyle|(?:kanun|kararname|maddesi)\s{1,3}ile)\s{1,3}(?:yeniden\s{1,3})?(?:(?:eklen|değiştiril|düzenlen|getiril|kaldırıl|çıkarıl|konul|gel)[ae]n|değişik)(?!\p{L})(?!\s{1,3}(?:düzenleme|değişiklik))/u;
/** Dipnotun mahkeme kararını anan sözü: iptal ya da yürürlüğü durdurma. */
const KARAR_ANAN = new RegExp(`${MAHKEME_ADI}([^;]{0,400}?)(?:${IPTAL_SOZU}|yürürlü\\p{L}{1,8}\\s{1,3}durdur(?!ul\\p{L}{1,12}\\s{1,3}(?:iste[mnkğ]|tale[pb])))`, "u");

/** Köşeli ayraçsız sayfa dipnotları: çizginin altındaki `(1) Bu kısım 18/5/1987 tarih ve … değiştirilmiştir.` satırları (2981). */
const SAYFA_DIPNOTU = /\n[—–―_]{5,}[^\S\n]*((?:\n\(\d{1,2}\) [^\n]{1,1500})+)/gu;
export const sayfaDipnotlari = (metin: string): string[] => [...metin.matchAll(SAYFA_DIPNOTU)].flatMap((m) => m[1]!.trim().split("\n").map((s) => s.replace(/^\(\d{1,2}\) /, "").trim()));

/** Açılış ayracı yazılmamış not: `Madde 27 – Değişik: 2/5/2001 - 4667/16 md.)`, `… md.) İptal: Anayasa Mahkemesinin … Kararı ile.)` (tohumda 9 maddede 10 işlem). */
const AYRACSIZ = new RegExp(
  `(?:${TUR_SOZU})[^():;\\d]{0,40}:\\s{0,3}(?:${MAHKEME_ADI}[^()]{0,300}?karar[^()]{0,20}|${GUN}\\s{0,3}${TIRE}\\s{0,3}(?:khk\\s{0,3}${TIRE}?\\s{0,3})?\\d{1,5}\\s?/[^():;]{1,20}(?:;[^();]{3,80}){0,5})\\)|iptal\\s{0,3}:\\s{0,3}(\\()(?=\\s{0,3}${MAHKEME_ADI})`,
  "gu",
);
/** Tür sözünden önce gelen parça adı: `e) Birinci ve İkinci fıkralar Mülga : …`. */
const ONDEKI_PARCA = new RegExp(`(?<=[.;:)\\]\\n${TIRELER}]\\s{0,3})(?:\\p{L}{2,14},?\\s{1,3}){1,6}$`, "u");
/** Eksik ayracı önündeki boşluğun yerine koyar: uzunluk ve yerler değişmez. Ayraç içindeki işleme dokunulmaz. */
function ayraciTamamla(k: string): string {
  let harfler: string[] | null = null;
  let derinlik = 0;
  let bakilan = 0;
  for (const m of k.matchAll(AYRACSIZ)) {
    for (; bakilan < m.index; bakilan++) derinlik = k[bakilan] === "(" ? derinlik + 1 : k[bakilan] === ")" ? Math.max(0, derinlik - 1) : derinlik; // `a)` bir şey kapatmaz
    if (derinlik > 0) continue;
    const once = k.slice(Math.max(0, m.index - 80), m.index);
    const parca = ONDEKI_PARCA.exec(once)?.[0] ?? "";
    const yer = m.index - (PARCA_SOZU.test(parca) ? parca.length : 0) - 1;
    if (yer < 0 || !/\s/.test(k[yer]!)) continue;
    harfler ??= k.split("");
    harfler[yer] = "(";
    if (m[4] !== undefined) harfler[m.index + m[0].length - 1] = " "; // `İptal: (Anayasa …)`
  }
  return harfler?.join("") ?? k;
}

export type AyrintiliNot = Aday;
/**
 * Tarihçe için aynı notlar, metindeki sırayla ve tekilleştirilmeden: bir kanun maddenin üç fıkrasını değiştirdiyse üç not döner. `tanimlar`: maddenin dipnot tanımları (`[n]` imi olmadan). `maddeDisi`: metin bir
 * maddenin değil (künye, cetvel); başlık aranmaz. `okunamayan`: değişiklik bildiren ama tarihi okunamayan notlar.
 */
export function ayrintiliNotlar(metin: string, tanimlar: readonly string[], maddeDisi = false): { notlar: AyrintiliNot[]; okunamayan: string[] } {
  const okunamayan: string[] = [];
  const okuyucu: EkOkuyucu = { okunamayan, dipnotGunleri, kaldirilip: KALDIRILIP, yapan: YAPAN, eskiKaynak: ESKI_KAYNAK, kararBasi, kararGunu: KARAR_GUNU, kararEki, itibar: itibarOku, aym: aymOku, tur: ekTur, yer: sozunYeri, im: onundekiIm, gomulu: (k, bas) => TERS.test(k.slice(bas, bas + 400)) || [GUNLE_BASLAYAN, IPTAL_ONDE, TUR_ONDE].some((x) => x.test(duzelt(k.slice(bas, bas + 600)))), parcala, beklenen, ters: (k) => TERS.test(k), kararSayisi: (s) => /^[^\d]{0,15}\d{1,2}\/\d{2,5}\s{1,3}sayılı/u.test(s), tarihsiz: (k, bas) => TARIHSIZ.exec(k.slice(bas, bas + 160))?.[0].length ?? 0, bicimsiz: (k, bas) => BICIMSIZ_NOT.test(k.slice(bas, bas + 60)) };
  const madde = maddeDisi ? { ...kucult(metin), basSonu: null } : kendiMaddesi(metin);
  const notlar = metinNotlari({ ...madde, k: ayraciTamamla(madde.k) }, okuyucu);
  const adsiz: string[] = [];
  for (const t of tanimlar) {
    const once = okunamayan.length;
    const bulunan = dipnotNotlari(t, okuyucu);
    const ortulu = trKucuk(t).replace(TIRNAK, " ");
    const karar = bulunan.some((n) => n.ek.mahkeme) ? null : KARAR_ANAN.exec(ortulu);
    if ((bulunan.length === 0 && FIILLI.test(ortulu)) || (karar !== null && /\d/.test(karar[1]!))) {
      if (okunamayan.length === once) okunamayan.push(kisalt(t)); // dipnot bir kez sayılır
    }
    else if (karar !== null) adsiz.push(kisalt(t));
    notlar.push(...bulunan);
  }
  // Günü yazılmadan anılan iptalin notu maddede okunduysa eksik yoktur.
  if (!notlar.some((n) => n.ek.mahkeme)) okunamayan.push(...adsiz);
  return { notlar, okunamayan };
}
