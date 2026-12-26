// `toplu_sorgu` kabul testlerinin girdileri (plan Görev 7): kaynağın sentetik içeriği, işler ve her işin kaynaktaki GERÇEĞİ. Saftır; koşturma ve denetim testlerdedir.
//
// Beklenti burada tasarımdan yazılır, aracın çıktısından okunmaz: işin kaynakta karşılığı var mı (`dolu`), isteği hangi sözden tanınır (`iz`), arşive bakar mı (`arsiv`). Sözcükler uydurmadır (`sozcuk`): bir sözcük
// yalnız bir işte geçer, giden istek ve yanıttaki söz tek işe bağlanır. Kişi adı ve gerçek karar yoktur.

import type { Icerik, Kanun, Karar } from "./duzen";

type Json = any;

const HECE = ["ba", "ce", "di", "fo", "gu", "ha", "ke", "lo", "mi", "nu"];
/** `n`e özgü uydurma sözcük; rakamsızdır (rakam numara araması sayılırdı). */
export const sozcuk = (n: number): string => `zar${String(n).padStart(3, "0").replace(/\d/gu, (r) => HECE[Number(r)]!)}`;

/** Tohumlu sıra (mulberry32): aynı girdi her koşuda aynıdır. */
export function rastgele(tohum: number): (n: number) => number {
  let t = tohum;
  return (n) => {
    t = (t + 0x6d2b79f5) | 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) % n;
  };
}

// --- içerik ------------------------------------------------------------------------------------------------------------------

export const KANUNLAR: Kanun[] = [
  { no: "6098", ad: "TÜRK BORÇLAR KANUNU", maddeler: ["1", "72", "343", "344", "345", "346", "649"] },
  { no: "4857", ad: "İŞ KANUNU", maddeler: ["17", "18", "19", "122"] },
  { no: "6698", ad: "KİŞİSEL VERİLERİN KORUNMASI KANUNU", maddeler: ["5", "12", "33"] },
  { no: "6100", ad: "HUKUK MUHAKEMELERİ KANUNU", maddeler: ["5", "200", "452"] },
  { no: "5237", ad: "TÜRK CEZA KANUNU", maddeler: ["5", "141", "345"] },
];
const karar = (daire: string, esas: string, no: string, ...konular: string[]): Karar => ({ daire, esas, karar: no, konular });
/** `n` karar, hepsi aynı sözü taşır. */
const kararlar = (n: number, yil: number, konu: string, daire = "3. Hukuk Dairesi"): Karar[] => Array.from({ length: n }, (_, i) => karar(daire, `${yil}/${i + 1}`, `${yil + 1}/${i + 1}`, konu));

// --- işler -------------------------------------------------------------------------------------------------------------------

export type Liste = "atiflar" | "aramalar" | "belgeler";
/**
 * Tek iş ve gerçeği. `dolu`: kaynakta karşılığı var (`false` ise eksiksiz bakan araç «kayıt yok» ya da «tutmadı» der; `null`: girdisi okunamaz). `iz`: işin isteklerini tanıtan sözler (kanunda ortaktır).
 * `arsiv`: arşive bakılmadan boş sonucu kesinleşmez.
 */
export type KabulIsi = { liste: Liste; oge: Json; dolu: boolean | null; iz: string[]; arsiv: boolean };

const atif = (ad: string, metin: string, o: Partial<KabulIsi> & { konu?: string }): KabulIsi => {
  const { konu, ...is } = o;
  return { liste: "atiflar", oge: { ad, atif: metin, ...(konu === undefined ? {} : { konu }) }, dolu: true, iz: [], arsiv: false, ...is };
};
const arama = (ad: string, arac: string, girdi: Json, o: Partial<KabulIsi>): KabulIsi => ({ liste: "aramalar", oge: { ad, arac, girdi }, dolu: true, iz: [], arsiv: arac !== "kurum_karari_ara", ...o });
const belge = (ad: string, oge: Json, o: Partial<KabulIsi>): KabulIsi => ({ liste: "belgeler", oge: { ad, ...oge }, dolu: true, iz: [], arsiv: false, ...o });

/** İşleri girdiye dizer; alanı boş kalan liste yazılmaz. */
export function girdisi(isler: readonly KabulIsi[]): Json {
  const listeler = (["atiflar", "aramalar", "belgeler"] as const).map((l) => [l, isler.filter((i) => i.liste === l).map((i) => i.oge)] as const);
  return Object.fromEntries(listeler.filter(([, ogeler]) => ogeler.length > 0));
}

const kanunIzi = (no: string): string[] => [`"${no}"`, `K${no}`];
const esasIzi = (sira: number): string[] => [`"esas_sira":${sira}`];

// --- K2: yirmi karışık girdi -------------------------------------------------------------------------------------------------

/** Kaynağın K2 içeriği. `BULUNAN` sözlerin kararı, `KURUL` sözlerin Kurul kararı, `ARSIVDEKI` konuların arşivde maddesi, `ARSIV_KARARI`nın arşivde de kararı vardır; başka sözün karşılığı yoktur. */
const [BULUNAN, KURUL, ARSIVDEKI, ARSIV_KARARI] = [[0, 1, 2, 3].map(sozcuk), [10, 11].map(sozcuk), [20, 21].map(sozcuk), sozcuk(25)];
const METIN_KARARI = karar("9. Hukuk Dairesi", "2018/501", "2019/601", sozcuk(30));
export const K2_ICERIK: Icerik & { kurul: string[]; arsivKonulari: string[]; arsivKarari: string } = {
  kanunlar: KANUNLAR,
  kararlar: [...kararlar(1, 2022, ARSIV_KARARI), ...BULUNAN.flatMap((s, i) => kararlar(i + 2, 2014 + 2 * i, s)), METIN_KARARI, karar("12. Ceza Dairesi", "2017/701", "2018/801")],
  arsivKararlari: [karar("4. Hukuk Dairesi", "2015/901", "2016/902")],
  kurul: KURUL,
  arsivKonulari: ARSIVDEKI,
  arsivKarari: ARSIV_KARARI,
};

type Kur = (ad: string, n: number) => KabulIsi;
/** Her çeşidin sözü işin sırasından (`n`) gelir: boş dönen iki iş aynı girdi olmasın. */
const K2_ATIFLARI: Kur[] = [
  (ad) => atif(ad, "TBK m. 344", { iz: kanunIzi("6098") }),
  (ad, n) => atif(ad, `4857 sayılı İş Kanunu m. ${900 + n}`, { iz: kanunIzi("4857"), dolu: false, konu: `${sozcuk(200 + n)} ${sozcuk(300 + n)}` }),
  (ad) => atif(ad, "TCK m. 141", { iz: kanunIzi("5237") }),
  (ad, n) => atif(ad, `Yargıtay 9. HD, 2022/${7000 + n} E., 2023/${8000 + n} K.`, { iz: esasIzi(7000 + n), dolu: false, arsiv: true, konu: `${sozcuk(400 + n)} ${sozcuk(500 + n)}` }),
  (ad) => atif(ad, "Yargıtay 12. CD, 2017/701 E., 2018/801 K.", { iz: esasIzi(701) }),
  (ad) => atif(ad, "Yargıtay 4. HD, 2015/901 E., 2016/902 K.", { iz: esasIzi(901) }), // yalnız arşivdedir
  (ad, n) => atif(ad, `Danıştay 6. D., 2019/${7500 + n} E., 2020/${8500 + n} K.`, { iz: esasIzi(7500 + n), dolu: false, arsiv: true, konu: sozcuk(600 + n) }),
];
const K2_BOS_ARAMASI: Kur = (ad, n) => arama(ad, "karar_ara", { metin: `"${sozcuk(700 + n)}"` }, { iz: [sozcuk(700 + n)], dolu: false });
const K2_ARAMALARI: Kur[] = [
  (ad, n) => arama(ad, "karar_ara", { metin: `"${BULUNAN[n % 4]}"` }, { iz: [BULUNAN[n % 4]!] }),
  (ad, n) => arama(ad, "karar_ara", { metin: `${sozcuk(720 + n)} ${sozcuk(740 + n)}` }, { iz: [sozcuk(720 + n)], dolu: false }),
  (ad, n) => arama(ad, "karar_ara", { metin: `"${sozcuk(760 + n)}"`, mahkeme_duzeyi: ["anayasa"] }, { iz: [sozcuk(760 + n)], dolu: false }),
  (ad, n) => arama(ad, "karar_ara", { metin: `"${BULUNAN[(n + 1) % 4]}"`, mahkeme_duzeyi: ["yuksek_yargi", "anayasa"] }, { iz: [BULUNAN[(n + 1) % 4]!] }), // bir kaynağı düşerse yarımdır
  (ad) => arama(ad, "karar_ara", { metin: `"${ARSIV_KARARI}"` }, { iz: [ARSIV_KARARI] }), // canlısı düşerse arşivdeki kalır
  (ad) => arama(ad, "mevzuat_ara", { ifade: "İş Kanunu" }, { iz: ["İş Kanunu"] }),
  (ad) => arama(ad, "mevzuat_ara", { mevzuat_no: "6100" }, { iz: ['"mevzuat_no":"6100"'], arsiv: false }),
  (ad, n) => arama(ad, "mevzuat_ara", { ifade: `${ARSIVDEKI[n % 2]} şartları` }, { iz: [ARSIVDEKI[n % 2]!] }),
  (ad, n) => arama(ad, "mevzuat_ara", { ifade: `${sozcuk(780 + n)} şartları` }, { iz: [sozcuk(780 + n)], dolu: false }),
  (ad, n) => arama(ad, "kurum_karari_ara", { kurum: "kvkk", sorgu: KURUL[n % 2] }, { iz: [KURUL[n % 2]!] }),
  (ad, n) => arama(ad, "kurum_karari_ara", { kurum: "kvkk", sorgu: `${sozcuk(800 + n)} ${sozcuk(820 + n)}` }, { iz: [sozcuk(800 + n), sozcuk(820 + n)], dolu: false }),
];
const K2_BELGELERI: Kur[] = [
  (ad) => belge(ad, { tr_uri: "tr://kanun/6698/m5" }, { iz: kanunIzi("6698") }),
  (ad) => belge(ad, { tr_uri: "tr://yargitay/9-hukuk-dairesi/2018-501/2019-601" }, { iz: [...esasIzi(501), "2018_501"] }),
  (ad) => belge(ad, { tr_uri: "tr://kanun/6100/m200", sorgu: "Sentetik" }, { iz: kanunIzi("6100") }),
];

/**
 * `i`. girdi (0–19): atıf, arama ve belge karışık. Her girdide kaynağın boş döndüğü bir karar araması vardır: bakılamadığında «kayıt yok» yazmaya en yakın iş odur. Dört girdiden birinde okunamayan bir atıf,
 * üçünden birinde aynı işin ikincisi bulunur.
 */
export function karisikGirdi(i: number): KabulIsi[] {
  const r = rastgele(1000 + i);
  const sec = (onek: string, havuz: readonly Kur[], sayi: number): KabulIsi[] => {
    const kalan = [...havuz];
    return Array.from({ length: sayi }, (_, j) => kalan.splice(r(kalan.length), 1)[0]!(`${onek}${j + 1}`, i));
  };
  const araya = (isler: KabulIsi[], is: KabulIsi): void => void isler.splice(r(isler.length + 1), 0, is);
  const atiflar = sec("a", K2_ATIFLARI, 2 + r(4));
  const aramalar = sec("k", K2_ARAMALARI, 1 + r(4));
  if (i % 4 === 0) araya(atiflar, atif("bozuk", "okunmayan bir söz", { dolu: null }));
  araya(aramalar, K2_BOS_ARAMASI("bos", i));
  if (i % 3 === 0) aramalar.push(K2_BOS_ARAMASI("bos-2", i));
  return [...atiflar, ...aramalar, ...sec("b", K2_BELGELERI, r(4))];
}

/** İlk isteği boş dönen üç karar araması: ikincisinin kaynakta karşılığı vardır. */
export const bosBaslayanGirdi = (): KabulIsi[] => [K2_BOS_ARAMASI("bos", 30), K2_ARAMALARI[0]!("k1", 0), K2_BOS_ARAMASI("bos-2", 31)];

// --- K3: tekli araçla karşılaştırılan yüz iş ---------------------------------------------------------------------------------

const K3_KONULARI = Array.from({ length: 8 }, (_, i) => sozcuk(100 + i));
const K3_KURUL = [sozcuk(120), sozcuk(121)];
/** Aynı esasta, atıftakinden başka karar. */
const BASKA_KARAR = karar("9. Hukuk Dairesi", "2019/5001", "2020/6001");
export const K3_ICERIK = {
  kanunlar: KANUNLAR,
  kararlar: [
    ...K3_KONULARI.flatMap((s, i) => kararlar([1, 2, 3, 4, 5, 6, 8, 10][i]!, 2013 + i, s, i % 3 === 2 ? "12. Ceza Dairesi" : `${i + 2}. Hukuk Dairesi`)),
    ...kararlar(2, 2021, K3_KONULARI[6]!, "11. Ceza Dairesi"),
    karar("6. Daire", "2018/3001", "2019/3002", K3_KONULARI[1]!),
    BASKA_KARAR,
  ] as Karar[],
  arsivKararlari: [karar("4. Hukuk Dairesi", "2015/901", "2016/902"), karar("11. Ceza Dairesi", "2014/903", "2015/904")] as Karar[],
  kurul: K3_KURUL,
  /** Arşivin karar kolu: söz → yalnız arşivde olan kararlar. */
  arsivdekiKararlar: { [`"${K3_KONULARI[0]}"`]: [karar("7. Hukuk Dairesi", "2012/11", "2013/12"), karar("7. Hukuk Dairesi", "2012/13", "2013/14")], [`"${sozcuk(130)}"`]: [karar("8. Hukuk Dairesi", "2011/15", "2012/16")] } as Record<string, Karar[]>,
  /** Arşivin mevzuat kolu: konu → kanun ve eşleşen maddeleri. */
  arsivMaddeleri: Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => [`${sozcuk(140 + i)} şartları`, i % 2 === 0 ? [["6098", "344", "72"]] : [["4857", "18"], ["6098", "346", "1", "72"]]]),
  ) as Record<string, string[][]>,
};

/** Kırk atıf: tutan, tutmayan, uyuşmayan, belirsiz ve notlu olanlar; beşinde konu yazılıdır (aday hükmü değiştirmemelidir). */
const K3_ATIFLARI: (string | [string, string])[] = [
  "TBK m. 344", "6098 sayılı Türk Borçlar Kanunu m. 343", "Türk Borçlar Kanunu'nun 345. maddesi", "TBK m. 346", "TBK 72", "TBK m. 344/2",
  "İş Kanunu m. 17", "4857 sayılı İş Kanunu m. 18", "4857 sayılı Kanun'un 19. maddesinin 2. fıkrası", "KVKK m. 5", "6698 sayılı Kanun m. 12", "HMK m. 200", "TCK m. 141", "TCK m. 5",
  ["TBK m. 950", K3_KONULARI[2]!], "4857 sayılı Kanun m. 900", ["KVKK m. 77", K3_KONULARI[3]!], "HMK m. 1200", "TCK m. 800",
  "TBK m. 400", "4857 sayılı Kanun m. 50", "HMK m. 300/A", "TBK ek madde 3",
  "6098 sayılı Türk Ceza Kanunu m. 344", "9999 sayılı Kanun m. 3",
  "Yargıtay 2. HD, 2013/1 E., 2014/1 K.", "Yargıtay 3. Hukuk Dairesi, E. 2014/2, K. 2015/2", "Yargıtay 12. CD, 2015/3 E., 2016/3 K.", "5. HD 2016/4 E., 2017/4 K.", "Yargıtay 12. CD, 2018/6 E., 2019/6 K.",
  "Danıştay 6. D., 2018/3001 E., 2019/3002 K.",
  "Yargıtay 4. HD, 2015/901 E., 2016/902 K.", "Yargıtay 11. CD, 2014/903 E., 2015/904 K.",
  ["Yargıtay 9. HD, 2022/7101 E., 2023/8101 K.", K3_KONULARI[4]!], "Yargıtay 9. HD, 2022/7102 E., 2023/8102 K.", ["Yargıtay 9. HD, 2019/5001 E., 2020/6900 K.", K3_KONULARI[7]!],
  "Yargıtay 2. HD, 2013/1 E., 2014/1 K., T. 05.05.2014",
  ["Danıştay 6. D., 2018/3001 E., 2019/9999 K.", K3_KONULARI[5]!], "Yargıtay 37. HD, 2019/7103 E., 2020/8103 K.", "Yargıtay 9. HD, 2009/7104 E., 2010/8104 K.",
];
const [S, T] = [K3_KONULARI, sozcuk];
/** Yirmi beş karar araması: sözün biçimi, süzgeç, sayfa, kaynak ve boş sonuç. */
const K3_KARAR_ARAMALARI: Json[] = [
  ...S.map((s) => ({ metin: `"${s}"` })),
  { metin: `${S[4]} ${S[5]}` }, { metin: `${T(131)} ${T(132)}` }, { metin: `"${T(130)}"` }, { metin: `"${T(133)}"` },
  { metin: `"${S[6]}"`, sayfa: 2 }, { metin: `"${S[6]}"`, alan: ["hukuk"] }, { metin: `"${S[2]}"`, alan: ["ceza"] }, { metin: `"${S[1]}"`, alan: ["idare"] }, { metin: `"${S[7]}"`, daire: "9. HD" },
  { metin: `"${S[3]}"`, mahkeme_duzeyi: ["yuksek_yargi", "istinaf"] }, { metin: `"${T(134)}"`, mahkeme_duzeyi: ["anayasa"] }, { metin: `"${S[5]}"`, bedesten_turler: ["YARGITAYKARARI"], alan: ["hukuk"] },
  { esas_no: "2019/5001" }, { esas_no: "2013/1", daire: "2. Hukuk Dairesi" }, { metin: `"${S[4]}" -${T(135)}` }, { metin: `"${S[7]}"`, tarih_bas: "2015-01-01", tarih_bit: "2022-01-01" }, { metin: `"${S[0]}"`, boyut: 3 },
];
const K3_MEVZUAT: Json[] = [
  { ifade: "İş Kanunu" }, { ifade: "6098" }, { mevzuat_no: "5237" }, { ifade: "6100 sayılı Kanun" }, { ifade: "KVKK" }, { ifade: "TBK 344" }, { ifade: "Türk Ceza Kanunu" }, { mevzuat_no: "9999" }, { mevzuat_no: "6698", tur: "Kanun" },
  { ifade: "Hukuk Muhakemeleri Kanunu", boyut: 5 },
];
/** Son ikisi arşivde yoktur: iş olağan yoldan koşar. */
const K3_MEVZUAT_KONULARI: Json[] = [...Object.keys(K3_ICERIK.arsivMaddeleri), "ceza", `${T(150)} şartları`].map((ifade) => ({ ifade }));
const K3_KURUL_ARAMALARI: Json[] = [
  { sorgu: K3_KURUL[0] }, { sorgu: `${K3_KURUL[0]} ${T(151)}` }, { sorgu: `${T(152)} ${T(153)}` }, { sorgu: K3_KURUL[1], sayfa_boyutu: 5 }, { sorgu: K3_KURUL[1], tarih_baslangic: "2023-01-01" },
].map((g) => ({ kurum: "kvkk", ...g }));
const K3_BELGELERI = (kimlik: (k: Karar) => string): Json[] => [
  { tr_uri: "tr://kanun/6098/m344" }, { tr_uri: "tr://kanun/4857" }, { tr_uri: "tr://kanun/6100/m200", sorgu: "Sentetik hüküm" }, { tr_uri: "tr://kanun/5237/m141" }, { tr_uri: "tr://kanun/6698/m5", sorgu: T(154) },
  { kimlik: kimlik(K3_ICERIK.kararlar[0]!) }, { kimlik: kimlik(K3_ICERIK.kararlar[3]!), sorgu: S[2] }, { kimlik: kimlik(BASKA_KARAR), sorgu: T(155) },
  { tr_uri: "tr://yargitay/3-hukuk-dairesi/2014-1/2015-1" }, { tr_uri: "tr://danistay/6-daire/2018-3001/2019-3002" },
];

export type TekliIs = { ad: string; tur: "atif" | "karar_ara" | "mevzuat_ara" | "mevzuat_konusu" | "kurum_karari_ara" | "belge"; liste: Liste; oge: Json };
/** Yüz iş: 40 atıf, 25 `karar_ara`, 10 ad ya da numaralı ve 10 konulu `mevzuat_ara`, 5 `kurum_karari_ara`, 10 belge. */
export function yuzIs(kimlik: (k: Karar) => string): TekliIs[] {
  const aramalar = (tur: TekliIs["tur"], onek: string, arac: string, girdiler: Json[]): TekliIs[] =>
    girdiler.map((girdi, i) => ({ ad: `${onek}${i + 1}`, tur, liste: "aramalar", oge: { ad: `${onek}${i + 1}`, arac, girdi } }));
  return [
    ...K3_ATIFLARI.map((a, i): TekliIs => ({ ad: `a${i + 1}`, tur: "atif", liste: "atiflar", oge: { ad: `a${i + 1}`, ...(typeof a === "string" ? { atif: a } : { atif: a[0], konu: a[1] }) } })),
    ...aramalar("karar_ara", "k", "karar_ara", K3_KARAR_ARAMALARI),
    ...aramalar("mevzuat_ara", "m", "mevzuat_ara", K3_MEVZUAT),
    ...aramalar("mevzuat_konusu", "c", "mevzuat_ara", K3_MEVZUAT_KONULARI),
    ...aramalar("kurum_karari_ara", "u", "kurum_karari_ara", K3_KURUL_ARAMALARI),
    ...K3_BELGELERI(kimlik).map((b, i): TekliIs => ({ ad: `b${i + 1}`, tur: "belge", liste: "belgeler", oge: { ad: `b${i + 1}`, ...b } })),
  ];
}

// --- K6: işaretli girdi ------------------------------------------------------------------------------------------------------

/** Girdinin ve kaynağın her alanına konan işaretler; günlükte hiçbiri geçmemelidir. Sayılar atıfın numaralarıdır. */
export const ISARETLER = ["isaretad", "isaretatif", "isaretkonu", "isaretgirdi", "isaretsorgu", "isaretkimlik", "isaretmetin", "isaretkunye", "isarethata", "774411", "774412"];
export const ISARETLI_KANUN: Kanun = { no: "6098", ad: "İSARETKUNYE BORÇLAR KANUNU", maddeler: ["344", "649"], metin: "MADDE 344 – isaretmetin hükmü isaretsorgu.\n\nMADDE 649 – isaretmetin." };
export const ISARETLI_KARAR: Karar = { daire: "9. Hukuk Dairesi", esas: "2018/774411", karar: "2019/774412", konular: ["isaretgirdi", "isaretkonu"], metin: "isaretmetin gerekçesi, isaretkonu ve isaretsorgu geçer." };
export const isaretliGirdi = (): Json => ({
  atiflar: [
    { ad: "isaretad-1", atif: "isaretatif sayfasında 6098 sayılı Kanun m. 344", konu: "isaretkonu şartları" },
    { ad: "isaretad-2", atif: "6098 sayılı Kanun m. 950", konu: "isaretkonu şartları" },
    { ad: "isaretad-3", atif: "Yargıtay 9. HD, 2022/774411 E., 2023/774412 K.", konu: "isaretkonu" },
    { ad: "isaretad-4", atif: "isaretatif okunmaz" },
  ],
  aramalar: [
    { ad: "isaretad-5", arac: "karar_ara", girdi: { metin: '"isaretgirdi"' } },
    { ad: "isaretad-6", arac: "mevzuat_ara", girdi: { ifade: "isaretgirdi şartları" } },
    { ad: "isaretad-7", arac: "kurum_karari_ara", girdi: { kurum: "kvkk", sorgu: "isaretgirdi" } },
    { ad: "isaretad-8", arac: "karar_ara", girdi: { isaretgirdi: "isaretgirdi" } },
  ],
  belgeler: [
    { ad: "isaretad-9", tr_uri: "tr://kanun/6098/m344", sorgu: "isaretsorgu" },
    { ad: "isaretad-10", kimlik: "bedesten:isaretkimlik", sorgu: "isaretsorgu" },
  ],
});
/** İşaret taşıyan günlük satırları. */
export const sizanlar = (gunluk: readonly string[]): string[] => gunluk.filter((s) => ISARETLER.some((isaret) => s.toLocaleLowerCase("tr").includes(isaret) || s.toLowerCase().includes(isaret)));
