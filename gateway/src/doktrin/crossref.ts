// Crossref yanıtından makale künyesi (tasarım 2026-12-23 §6.6) ve iki kaynağın ortak temizlik kuralları (`doaj.ts` de kullanır).
//
// Ayrıştırıcı İZİN LİSTESİYLE çalışır: yalnız aşağıda adı geçen alanlar okunur. Makale özeti telif nedeniyle okunmaz; yanıtta gelse de hiçbir alana geçmez.

import { htmlMetne } from "../kaynak/html";
import { metinYaDaNone, nesneMi, tamSayiMi } from "../kaynak/ortak";
import type { DoktrinKunyesi } from "../tipler";
import { trKucuk } from "../turkce";
import type { Dergi } from "./dergiler";

// --- ortak temizlik --------------------------------------------------------------------------------------------

/** Kaynağın kısa metni (başlık, ad): HTML etiketi ve varlıklar çözülür, görünmez karakterler atılır, boşluk teke iner. Metin kalmıyorsa `null`. */
export function duzMetin(ham: unknown): string | null {
  if (typeof ham !== "string") return null;
  let m = ham;
  // İki tur: Crossref başlıklarında çift kodlanmış varlık (`&amp;amp;`, `&lt;i&gt;`) görülür.
  for (let tur = 0; tur < 2 && /[<&]/.test(m); tur++) m = htmlMetne(m);
  return metinYaDaNone(m.replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "").replace(/\s+/g, " ").normalize("NFC"));
}

/** Küçük harfli sözcükler; `ı` ile `i` birleşir: «EDITORIAL» ve «CİLT II» Türkçe küçültmede `ı` alır. */
export const sozcukler = (s: string): string[] => trKucuk(s).replace(/ı/g, "i").split(/[^\p{L}\p{N}]+/u).filter((t) => t !== "");

const KAPAK_SOZLERI = new Set(
  sozcukler(
    "kapak ön arka iç dış jenerik künye içindekiler dizin fihrist sayfa sayfası sayfaları cilt sayı yıl tam tüm ve ile editör editörden editörün notu sunuş önsöz yayın yazı yazım danışma hakem kurul kurulu listesi ilkeleri kuralları " +
      "cover front back inside matter page pages contents content table of index toc volume vol issue no number year full and the editorial editor note from foreword preface board advisory referees reviewers list",
  ),
);
const SAYI_YA_DA_ROMA = /^(?:[0-9]+|m*(?:c[md]|d?c{0,3})(?:x[cl]|l?x{0,3})(?:i[xv]|v?i{0,3}))$/;

/** Kapak, içindekiler, yayın kurulu gibi makale olmayan DOI kaydı: başlık (derginin tam adı çıkınca) yalnız bu sözlerden ve sayılardan oluşur. */
export function kapakKaydiMi(baslik: string, dergiAdi: string): boolean {
  const kalan = ` ${sozcukler(baslik).join(" ")} `.replace(` ${sozcukler(dergiAdi).join(" ")} `, " ");
  return sozcukler(kalan).every((t) => KAPAK_SOZLERI.has(t) || SAYI_YA_DA_ROMA.test(t));
}

/** Yalnız kullanıcı bilgisi taşımayan `https` adresi; değilse `null` (adres `https`e çevrilmez: öyle bir sayfa olduğu bilinmez). */
export function httpsAdresi(ham: unknown): string | null {
  if (typeof ham !== "string") return null;
  try {
    const u = new URL(ham.trim());
    return u.protocol === "https:" && u.username === "" && u.password === "" ? u.href : null;
  } catch {
    return null;
  }
}

/** DOI ve kalıcı linki; DOI biçiminde değilse `null`. `https://doi.org/` ve `doi:` öneki atılır. */
export function doiCoz(ham: unknown): { doi: string; link: string } | null {
  const doi = metinYaDaNone(ham)?.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "");
  if (doi === undefined || !/^10\.[0-9]{4,9}\/\S+$/.test(doi)) return null;
  const link = httpsAdresi(`https://doi.org/${doi.replace(/[%?#]/g, encodeURIComponent)}`);
  return link === null ? null : { doi, link };
}

export function yilCoz(ham: unknown): number | null {
  const yil = typeof ham === "string" && /^\s*[0-9]{4}\s*$/.test(ham) ? Number(ham) : ham;
  return typeof yil === "number" && Number.isInteger(yil) && yil >= 1800 && yil <= 2100 ? yil : null;
}

export const dizi = (ham: unknown): unknown[] => (Array.isArray(ham) ? ham : []);

// --- Crossref --------------------------------------------------------------------------------------------------

/** Creative Commons adresi kısa ada (`CC BY-NC 4.0`), başka lisans adresi olduğu gibi; adres yoksa `null`. */
function lisansCoz(ham: unknown): string | null {
  const adresler = dizi(ham).flatMap((l) => (nesneMi(l) && typeof l.URL === "string" ? [l.URL] : []));
  for (const a of adresler) {
    const cc = /^https?:\/\/creativecommons\.org\/licenses\/(by(?:-nc)?(?:-nd|-sa)?)\/([0-9.]+)/i.exec(a);
    if (cc !== null) return `CC ${cc[1]!.toUpperCase()} ${cc[2]}`;
  }
  return adresler.map(httpsAdresi).find((a) => a !== null) ?? null;
}

function yazarCoz(ham: unknown): string[] {
  if (!nesneMi(ham)) return [];
  const ad = duzMetin([ham.given, ham.family].filter((p) => typeof p === "string").join(" ")) ?? duzMetin(ham.name);
  return ad === null ? [] : [ad];
}

/**
 * Bir sayfalık yanıt. `gelen` sayfadaki HAM kayıt sayısıdır (atlananlar dâhil), `toplam` sorgunun bütün kayıt sayısı: DOAJ'da sayfalamanın bittiğine çağıran bu ikisiyle karar verir, istenen sayfa
 * boyuyla değil (kaynak istenenden küçük sayfa verebilir). Crossref'te yalnız yeni satır sayılır (`CrossrefSayfasi.kimlikler`).
 */
export type Sayfa = { kayitlar: DoktrinKunyesi[]; gelen: number; toplam: number };

/**
 * `sonraki` yanıttaki imleçtir; Crossref onu son sayfada da verir. Öbür alanlar sayfanın bütün HAM satırlarını anlatır, `kayitlar`a alınmayanlar dâhil:
 * - `kimlikler`: her satırın kimliği, yinelenenler dâhil. DOI'dir (küçük harfli); geçerli DOI'si olmayan satırda satırın kendisidir. Böylece DOI'siz satırlar kaynağın toplamını doldurur, ama
 *   aynı satırın yeniden gelmesi başka bir kaydın eksiğini örtmez. Yalnız karşılaştırılır; saklanmaz, günlüğe yazılmaz.
 * - `issnler`: satırlarda görülen ISSN'ler. `sahipsiz`: `dergiler`den hiçbirine bağlanamayan, `doisiz`: geçerli DOI'si olmayan satır sayısı.
 */
export type CrossrefSayfasi = Sayfa & { sonraki: string | null; kimlikler: string[]; issnler: string[]; sahipsiz: number; doisiz: number };

/**
 * Bir sayfa Crossref yanıtı; sorgu bütün dergileri birden sorar. Kayıt dergisine `ISSN` alanıyla bağlanır: derginin iki ISSN'ini de taşıyan kayıt bir kez yazılır, ISSN'i `dergiler`de olmayan
 * kayıt atılır. DOI'siz, başlıksız ve kapak kayıtları da `kayitlar`a alınmaz.
 * @throws `Error("crossref_yaniti_bozuk")` yanıt beklenen biçimde değilse (ileti sabittir, içerik taşımaz).
 */
export function crossrefAyristir(yanit: unknown, dergiler: readonly Dergi[]): CrossrefSayfasi {
  const ileti = nesneMi(yanit) && yanit.status === "ok" ? yanit.message : null;
  const toplam = nesneMi(ileti) ? ileti["total-results"] : null;
  if (!nesneMi(ileti) || !Array.isArray(ileti.items) || !tamSayiMi(toplam)) throw new Error("crossref_yaniti_bozuk");
  const kayitlar: DoktrinKunyesi[] = [];
  const kimlikler: string[] = [];
  const issnler = new Set<string>();
  let sahipsiz = 0;
  let doisiz = 0;
  for (const ham of ileti.items as unknown[]) {
    const m = nesneMi(ham) ? ham : {};
    const tasidigi = dizi(m.ISSN).flatMap((i) => (typeof i === "string" ? [i.trim().toUpperCase()] : []));
    for (const i of tasidigi) issnler.add(i);
    const sahipleri = dergiler.filter((d) => d.issn.some((i) => tasidigi.includes(i)));
    if (sahipleri.length === 0) sahipsiz++;
    const doi = doiCoz(m.DOI);
    kimlikler.push(doi === null ? JSON.stringify(ham) : `doi:${doi.doi.toLowerCase()}`);
    if (doi === null) {
      doisiz++;
      continue;
    }
    const baslik = [...new Set(dizi(m.title).map(duzMetin))].filter((b) => b !== null).join(" / ");
    if (baslik === "") continue;
    const tarih = nesneMi(m.published) ? dizi(dizi(m.published["date-parts"])[0]) : [];
    for (const dergi of sahipleri) {
      if (kapakKaydiMi(baslik, dergi.ad)) continue;
      kayitlar.push({
        baslik,
        yazarlar: dizi(m.author).flatMap(yazarCoz),
        dergi: dergi.ad,
        yil: yilCoz(tarih[0]),
        cilt: duzMetin(m.volume),
        sayi: duzMetin(m.issue),
        doi: doi.doi,
        link: doi.link,
        lisans: lisansCoz(m.license),
        kaynak: "crossref",
      });
    }
  }
  return { kayitlar, gelen: ileti.items.length, toplam, sonraki: metinYaDaNone(ileti["next-cursor"]), kimlikler, issnler: [...issnler], sahipsiz, doisiz };
}
