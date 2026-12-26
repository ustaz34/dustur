// Başlıklarıyla aranan HTML tablosu (Tur 18): taraf tablosu gibi, satırları hücre hücre okunan sayfalar için. Bir hücre yanlış sütundan okunursa yanlış devlete yanlış tarih yazılır; bu yüzden şüpheli tablo hiç okunmaz (`null`).

import { trKucuk } from "../turkce";
import { htmlMetne } from "./html";

type Satir = { hucreler: string[]; birlesik: boolean };
type Tablo = { satirlar: Satir[]; acik: Satir | null; hucreBasi: number | null; bitti: boolean };

/** Yorum ve betik içindeki etiketler tablo sayılmaz; kapanmayan yorum sayfanın sonuna kadardır. */
const GORUNMEYEN = /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;
const ETIKET = /<(\/?)(table|tr|td|th)(?=[\s/>])([^<>]*)>/gi;
const BIRLESIK = /\b(?:col|row)span\s*=\s*(?:["']\s*)?(?!1\b)[0-9]/i;
const duz = (s: string): string => s.replace(/\s+/g, " ").trim();
/** Başlığın karşılaştırma yazımı: `EIF`, `eif` ve `EİF` aynıdır. */
const kucuk = (s: string): string => trKucuk(duz(s)).replaceAll("ı", "i");
/** Bundan uzun hücre başlık değildir: iç içe tablolu sayfada her düzeyin metni yeniden okunmaz. */
const BASLIK_AZAMI = 2000;
/** Başlığın ardındaki dipnot numarası: `EIF 4`, `EIF4`, `EIF [12]`. */
const DIPNOT = /\s*(?:\[[0-9]{1,2}\]|[0-9]{1,2})$/;

/** Sayfadaki tablolar, açılış sırasıyla. İç tablo ayrı tablodur, metni dıştakinin hücresinde de durur. Kapanmayan hücre ve satır, sonrakiyle ya da tablonun kapanışıyla kapanır. */
function tablolariOku(html: string): Tablo[] {
  const hepsi: Tablo[] = [];
  const yigin: Tablo[] = [];
  const hucreyiKapat = (t: Tablo, son: number): void => {
    if (t.hucreBasi !== null) t.acik!.hucreler.push(html.slice(t.hucreBasi, son));
    t.hucreBasi = null;
  };
  for (const e of html.matchAll(ETIKET)) {
    const [kapanis, ad] = [e[1] === "/", e[2]!.toLowerCase()];
    if (ad === "table" && !kapanis) {
      const yeni: Tablo = { satirlar: [], acik: null, hucreBasi: null, bitti: false };
      hepsi.push(yeni);
      yigin.push(yeni);
      continue;
    }
    const t = yigin.at(-1);
    if (t === undefined) continue;
    hucreyiKapat(t, e.index);
    if (ad === "table") {
      t.bitti = true;
      yigin.pop();
    } else if (ad === "tr") {
      t.acik = kapanis ? null : { hucreler: [], birlesik: false };
      if (t.acik !== null) t.satirlar.push(t.acik);
    } else if (!kapanis) {
      if (t.acik === null) t.satirlar.push((t.acik = { hucreler: [], birlesik: false }));
      t.acik.birlesik ||= BIRLESIK.test(e[3]!);
      t.hucreBasi = e.index + e[0].length;
    }
  }
  return hepsi;
}

/** `tabloSatirlari`nın sayfayı bir kez okuyan hâli: aynı sayfada birden çok başlık yazımı denenirken her hücre en çok bir kez metne çevrilir. */
export function tabloOkuyucu(html: string): (basliklar: readonly string[]) => ReturnType<typeof tabloSatirlari> {
  const tablolar = tablolariOku(html.replace(GORUNMEYEN, ""));
  const metinler = Object.create(null) as Record<string, string>;
  const metin = (hucre: string): string => (metinler[hucre] ??= duz(htmlMetne(hucre)));
  return (basliklar) => {
    const aranan = basliklar.map(kucuk);
    const sutunBul = (satir: readonly string[]): number[][] =>
      aranan.map((b) => satir.flatMap((h, i) => {
        const yazan = kucuk(h);
        return yazan === b || yazan.replace(DIPNOT, "") === b ? [i] : [];
      }));
    for (const { satirlar, bitti } of tablolar) {
      for (const [sira, baslik] of satirlar.entries()) {
        if (baslik.hucreler.length < aranan.length) continue;
        const sutunlar = sutunBul(baslik.hucreler.map((h) => (h.length > BASLIK_AZAMI ? "" : metin(h))));
        if (sutunlar.some((s) => s.length === 0)) continue;
        const kalan = satirlar.slice(sira + 1).filter((s) => s.hucreler.length > 0);
        if (!bitti || baslik.birlesik || sutunlar.some((s) => s.length > 1) || kalan.some((s) => s.birlesik || s.hucreler.length !== baslik.hucreler.length)) return null;
        const veri = kalan.map((s) => s.hucreler.map(metin)).filter((s) => sutunBul(s).some((x) => x.length === 0)); // altta yinelenen başlık veri değildir
        return { sutunlar: sutunlar.map((s) => s[0]!), satirlar: veri };
      }
    }
    return null;
  };
}

/**
 * Bütün başlıkları tek satırında taşıyan ilk tablo: `sutunlar` istenen başlıkların sütunları (aynı sırayla), `satirlar` başlığın altındaki satırların bütün hücreleri. Harf büyüklüğüne ve başlığın ardındaki dipnot numarasına bakılmaz.
 *
 * `null`: tablo yok, yarım kalmış, başlık iki sütunda, ya da bir satırın hücre sayısı başlığınkine uymuyor (eksik ya da birleşik hücre). Uymayan satır atlanmaz: hangi hücrenin kaydığı bilinmez.
 */
export function tabloSatirlari(html: string, basliklar: readonly string[]): { sutunlar: number[]; satirlar: string[][] } | null {
  return tabloOkuyucu(html)(basliklar);
}
