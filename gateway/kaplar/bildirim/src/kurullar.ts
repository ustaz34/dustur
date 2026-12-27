// Kararı abonelikle izlenebilen kurulların resmî adları. Liste yalnız burada durur: `esles` adı buradan çözer, `aboneligiDenetle` yanlış yazılanın doğrusunu buradan söyler.
// Listede olmak kurulun gazetede ne sıklıkta karar yayımladığını söylemez; listede olmayan kurul da izlenebilir (denetim uyarır).

import { katla } from "../../../src/tr-uri";

/** `kurum`: kurulun bağlı olduğu kurumun adı; başlık ve ajan ikisini de yazabilir. `yanlis`: yaygın ama resmî olmayan ad. */
type Kurul = { ad: string; kurum?: string; kisaltma: string; yanlis?: string };

const KURULLAR: readonly Kurul[] = [
  { ad: "Kişisel Verileri Koruma Kurulu", kurum: "Kişisel Verileri Koruma Kurumu", kisaltma: "KVKK", yanlis: "Kişisel Verilerin Korunması" },
  { ad: "Rekabet Kurulu", kurum: "Rekabet Kurumu", kisaltma: "RK" },
  { ad: "Bilgi Teknolojileri ve İletişim Kurulu", kurum: "Bilgi Teknolojileri ve İletişim Kurumu", kisaltma: "BTK" },
  { ad: "Bankacılık Düzenleme ve Denetleme Kurulu", kurum: "Bankacılık Düzenleme ve Denetleme Kurumu", kisaltma: "BDDK" },
  { ad: "Sermaye Piyasası Kurulu", kisaltma: "SPK" },
  { ad: "Enerji Piyasası Düzenleme Kurulu", kurum: "Enerji Piyasası Düzenleme Kurumu", kisaltma: "EPDK" },
  { ad: "Kamu İhale Kurulu", kurum: "Kamu İhale Kurumu", kisaltma: "KİK" },
  { ad: "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurulu", kurum: "Kamu Gözetimi, Muhasebe ve Denetim Standartları Kurumu", kisaltma: "KGK" },
  { ad: "Sigortacılık ve Özel Emeklilik Düzenleme ve Denetleme Kurulu", kurum: "Sigortacılık ve Özel Emeklilik Düzenleme ve Denetleme Kurumu", kisaltma: "SEDDK" },
  { ad: "Nükleer Düzenleme Kurulu", kurum: "Nükleer Düzenleme Kurumu", kisaltma: "NDK" },
  { ad: "Radyo ve Televizyon Üst Kurulu", kisaltma: "RTÜK" },
  { ad: "Yükseköğretim Kurulu", kisaltma: "YÖK" },
  { ad: "Hâkimler ve Savcılar Kurulu", kisaltma: "HSK" },
  { ad: "Yüksek Seçim Kurulu", kisaltma: "YSK" },
];

/** Ayraçsız, `T.C.`siz, Türkçe harfsiz, noktalama tek boşluk. */
const anahtar = (ad: string): string =>
  katla(ad.replace(/\([^)]*\)?/gu, " "))
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/^ ?t ?c /u, "")
    .trim();

const RESMI: ReadonlyMap<string, string> = new Map(KURULLAR.flatMap(({ ad, kurum }) => [ad, kurum ?? ad].map((a): [string, string] => [anahtar(a), ad])));
const RESMI_OLMAYAN: ReadonlyMap<string, string> = new Map(
  KURULLAR.flatMap(({ ad, kisaltma, yanlis }) => [kisaltma, ...[kisaltma, ...(yanlis === undefined ? [] : [yanlis])].flatMap((x) => [`${x} Kurulu`, `${x} Kurumu`])].map((a): [string, string] => [anahtar(a), ad])),
);

/** Kurul sözü karşılaştırmaya girmez: `Reklam Kurulu` ile `Rekabet Kurulu`nu benzer gösterirdi. */
const ikililer = (a: string): string[] => {
  const s = a.replace(/ ?kuru[lm]u?$/u, "");
  return Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2));
};
/** İki adın harf ikililerinin ortaklığı, 0–1 (Dice). */
function benzerlik(a: string, b: string): number {
  const [x, y] = [ikililer(a), ikililer(b)];
  const kalan = [...y];
  const ortak = x.filter((i) => {
    const yer = kalan.indexOf(i);
    if (yer >= 0) kalan.splice(yer, 1);
    return yer >= 0;
  }).length;
  return x.length + y.length === 0 ? 0 : (2 * ortak) / (x.length + y.length);
}
/** `Enerji Piyasası Kurulu` 0,7; `Yüksek Hakem Kurulu` ile `Yüksek Seçim Kurulu` 0,6'nın altında. */
const BENZERLIK_ENAZ = 0.65;

/** `ad`: yazılanın anlattığı kurulun resmî adı. `resmi`: yazılan zaten odur (ayraçlı kısaltma ve `T.C.` sayılmaz). */
export function kurulTani(yazilan: string): { ad: string; resmi: boolean } | null {
  const a = anahtar(yazilan);
  const resmi = RESMI.get(a);
  if (resmi !== undefined) return { ad: resmi, resmi: true };
  const ad = RESMI_OLMAYAN.get(a);
  return ad === undefined ? null : { ad, resmi: false };
}

/** Tanınmayan ada en yakın resmî ad; benzeri yoksa null. `fazlasiVar`: yazılan, o adın bütün sözlerini taşıyor ve fazlası var (`Yükseköğretim Kalite Kurulu`): yanlış yazım değil, başka bir kurul olabilir. */
export function benzerKurul(yazilan: string): { ad: string; fazlasiVar: boolean } | null {
  const a = anahtar(yazilan);
  const sozler = a.split(" ");
  const kapsanan = [...RESMI].filter(([k]) => k.split(" ").every((s) => sozler.includes(s))).sort(([x], [y]) => y.length - x.length)[0];
  if (kapsanan !== undefined) return { ad: kapsanan[1], fazlasiVar: sozler.length > kapsanan[0].split(" ").length }; // aynı sözler başka sırada: yanlış yazım
  const [ilk] = [...RESMI].map(([k, ad]) => ({ ad, puan: benzerlik(a, k) })).sort((x, y) => y.puan - x.puan);
  return ilk !== undefined && ilk.puan >= BENZERLIK_ENAZ ? { ad: ilk.ad, fazlasiVar: false } : null;
}
