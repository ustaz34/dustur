// Gazete metninin ortak okuması: düzleştirme, tırnak içi (yeni metin), metnin kendi maddeleri, jetonlar. Anlam çıkarmaz.
//
// Kaynağın metni bozuk gelebilir: HTML kaynağındaki satır sonu sözcüğün ortasında boşluk olur (`Kanu nun`, `mad- desinin`), tırnak kapanmayabilir ya da açılış imiyle kapanır.
//   - Bölünmüş sözcük yalnız sonuç bilinen bir hukuk sözcüğüyse birleştirilir (`ANAHTAR`); başka sözcüğe dokunulmaz.
//   - Kapanmayan tırnak sonraki maddeyi yutamaz: sırası gelen (en çok üç ilerideki) ve değiştirme cümlesiyle başlayan `MADDE n –` satırı tırnağı bitirir. O maddenin tırnakları iç içe değil, en yakın kapanışla eşlenir.
// Yerler (`bas`, `son`) düzleştirilmiş metnindir. Metin dış kaynaktan gelir: her adım uzunlukla doğrusaldır.

import { trKucuk } from "../turkce";

/** `s`: karşılaştırma biçimi (Türkçe küçük, şapkasız, kesme imsiz). `alinti`: tırnağıyla birlikte bütün parça. */
export type Jeton = { tur: "soz" | "sayi" | "tarih" | "im" | "alinti"; s: string; bas: number; son: number; buyuk: boolean; satirBasi: boolean };
/** Metnin kendi maddesi (tırnaktaki değil). `baslikSonu`: `MADDE n –`den sonrası; başlıksız metinde `bas`. */
export type KendiMadde = { bas: number; son: number; baslikSonu: number };

export function duzlestir(metin: string): string {
  return metin
    .normalize("NFC")
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/gu, " ")
    .replace(/''|’’|‘‘|``/g, '"');
}

export const sade = (s: string): string => trKucuk(s).replace(/['’‘´`]/g, "").replace(/â/g, "a").replace(/î/g, "i").replace(/û/g, "u");

// --- tırnak ---------------------------------------------------------------------------------------------------

export const TIRNAKLAR = /["“”„‟«»″＂]/g;
const ACILIS = new Set(["“", "„", "‟", "«"]);
const KAPANIS = new Set(["”", "»"]);
const ONCESI_ACIK = /[\s([\-–—“„«]/;
const SONRASI_KAPALI = /[\s.,;:)\]!?…”»]/;

/** İmin yeri biçiminden önce gelir: `“` sözcüğün sonundaysa kapanış, `”` sözcüğün başındaysa açılıştır. */
export function aciyorMu(metin: string, i: number, derinlik: number): boolean {
  const c = metin[i]!;
  const once = i === 0 || ONCESI_ACIK.test(metin[i - 1]!);
  const sonra = i + 1 >= metin.length || SONRASI_KAPALI.test(metin[i + 1]!);
  if (ACILIS.has(c)) return !(derinlik > 0 && !once && sonra);
  if (KAPANIS.has(c)) return derinlik === 0 && once && !sonra;
  return once !== sonra ? once : derinlik === 0;
}

type Aralik = { bas: number; son: number };

/** Metnin [bas, son) parçasındaki en dış tırnaklar. Tırnaklar eşleşmiyorsa her açılış en yakın kapanışla eşlenir, kalanı açıkta kalır. */
function alintilar(metin: string, bas: number, son: number): Aralik[] {
  const imler = [...metin.slice(bas, son).matchAll(TIRNAKLAR)].map((m) => bas + m.index);
  const dis: Aralik[] = [];
  let derinlik = 0;
  let ilk = 0;
  for (const i of imler) {
    if (aciyorMu(metin, i, derinlik)) {
      if (derinlik++ === 0) ilk = i;
    } else if (derinlik > 0 && --derinlik === 0) dis.push({ bas: ilk, son: i + 1 });
  }
  if (derinlik === 0) return dis;
  const yakin: Aralik[] = [];
  let acik = -1;
  for (const i of imler) {
    if (aciyorMu(metin, i, acik < 0 ? 0 : 1)) acik = i;
    else if (acik >= 0) {
      yakin.push({ bas: acik, son: i + 1 });
      acik = -1;
    }
  }
  return yakin;
}

// --- metnin kendi maddeleri -----------------------------------------------------------------------------------

/** 1: önek, 2: sayı, 3: harf. */
const BASLIK = /(?<![^\n]) ?((?:GEÇİCİ|GEÇICI|EK|Geçici|Ek) )?(?:MADDE|Madde) (\d{1,4})(?: ?\/ ?(\p{Lu}))?(?![\p{L}\d]) ?(?:[-–—‒―−.:]|(?=\())/gu;
/** Değiştirme maddesinin ilk sözü: `(1) 10/5/2005 tarihli ve`, `5346 sayılı`, `Aynı Kanunun`, `Bu Kanun`. */
const DEGISTIRME_BASI = /^[\s\-–—.:]*(?:\(1\)\s*)?(?:\d{1,2}[/.]\d{1,2}[/.]\d{4}\s+tarih|\d{1,5}\s+sayılı|(?:Aynı|Mezk[uû]r|Anılan|Bu|Söz konusu)\s+(?:Kanun|Yönetmeli|Tebliğ|Cumhurbaşkan|Karar))/u;
/** Ardından yeni metin geleceğini söyleyen cümlenin sonu. */
const YENI_METIN_GIRISI = /aşağıdaki[^.\n]{0,200}(?:değiştirilmiş|eklenmiş|düzenlenmiş)tir ?[.:]?\s*$/u;

export function kendiMaddeleri(metin: string): KendiMadde[] {
  const basliklar = [...metin.matchAll(BASLIK)];
  const imler = [...metin.matchAll(TIRNAKLAR)].map((m) => m.index);
  const sonuc: KendiMadde[] = [];
  let beklenen: number | null = null;
  let derinlik = 0;
  let im = 0;
  for (const m of basliklar) {
    for (; im < imler.length && imler[im]! < m.index; im++) derinlik = Math.max(0, derinlik + (aciyorMu(metin, imler[im]!, derinlik) ? 1 : -1));
    const duz = m[1] === undefined && m[3] === undefined;
    const no = Number(m[2]);
    const baslikSonu = m.index + m[0].length;
    const degistirir = DEGISTIRME_BASI.test(metin.slice(baslikSonu, baslikSonu + 80));
    if (derinlik > 0) {
      if (!duz || !degistirir || beklenen === null || no < beklenen || no > beklenen + 3) continue;
    } else if (beklenen !== null && !degistirir && !(duz && no === beklenen)) {
      if (duz || m[3] !== undefined || YENI_METIN_GIRISI.test(metin.slice(Math.max(0, m.index - 300), m.index))) continue; // tırnaksız yazılmış yeni metin
    }
    derinlik = 0;
    if (duz) beklenen = no + 1;
    if (sonuc.length > 0) sonuc.at(-1)!.son = m.index;
    else if (m.index > 0) sonuc.push({ bas: 0, son: m.index, baslikSonu: 0 });
    sonuc.push({ bas: m.index, son: metin.length, baslikSonu });
  }
  return sonuc.length > 0 ? sonuc : [{ bas: 0, son: metin.length, baslikSonu: 0 }];
}

// --- jetonlar -------------------------------------------------------------------------------------------------

const JETON = /(\d{1,2} ?[./-] ?\d{1,2} ?[./-] ?\d{4}(?!\d))|(\d+)|(\p{L}+(?:['’‘´`]\p{L}+)*)|(["“”„‟«»″＂]+|\S)/gu; // eşi olmayan tırnakların dizisi tek imdir
const EK = "(?:l[ae]r)?s?[ıiuü]?(?:n[ıiuü]n|[ıiuü]n|n?[ae]|y[ae]|n?d[ae]|n?d[ae]n|n?daki|n?deki|y?l[ae]|n[ıiuü]|y[ıiuü])?";
const ANAHTAR = new RegExp(
  `^(?:(?:kanun|madde|fıkra|ben[td]|cümle|kararname|yönetmeli[kğ]|tebliğ|ibare|başlı[kğ])${EK}|sayılı|tarihli|tarihinde|tarihinden|yayımı|geçici|mükerrer|hükmünde|cumhurbaşkanlığı|aşağıdaki|şeklinde|şekilde|yürürlüğe|yürürlükten|girer|metninden|[ıiuü]?nc[ıiuü]|(?:değiştiril|eklen|kaldırıl|çıkarıl|düzenlen|ettiril)(?:m[ıi]ş(?:t[ıi]r)?|erek|arak|en|an))$`,
  "u",
);
/** Kendi başına sözcük olan ekler: `Kanun da`, `madde ile`. */
const AYRI = new Set(["da", "de", "ki", "ile", "ve", "ya", "en", "ek", "on", "o", "a", "e"]);
const BOSLUK = /^-?\s+$/;
/** Kaynakta sıra ekine bitişik yazılan söz: `36 ncımaddesinin`. */
const BITISIK_MADDE = /^([ıiuüIİUÜ]?nc[ıiuüIİUÜ])madde/iu;

/** Metnin [bas, son) parçası. Tırnak içi tek jetondur; kesme imi ve bölünmüş sözcük burada çözülür. */
export function jetonla(metin: string, bas: number, son: number): Jeton[] {
  const sonuc: Jeton[] = [];
  const ekle = (tur: Jeton["tur"], i: number, j: number): void => {
    const ham = metin.slice(i, j);
    const s = tur === "soz" ? sade(ham) : ham;
    const onceki = sonuc.at(-1);
    if (tur === "soz" && onceki !== undefined && (onceki.tur === "soz" || onceki.s === "-")) {
      // `Kanu nun`, `mad- desinin`: tire sözcüğe bitişik, ardında boşluk
      const a = onceki.tur === "soz" ? onceki : sonuc.at(-2);
      const birlesik = a === undefined || a.tur !== "soz" ? "" : a.s + s;
      if (birlesik.length < 30 && ANAHTAR.test(birlesik) && BOSLUK.test(metin.slice(a!.son, i)) && !(ANAHTAR.test(a!.s) && AYRI.has(s)) && !AYRI.has(a!.s === "ek" ? "" : a!.s) && metin[j] !== ")") {
        if (onceki.tur !== "soz") sonuc.pop();
        a!.s = birlesik;
        a!.son = j;
        return;
      }
    }
    if (tur === "im" && /['’‘´`]/.test(ham)) return;
    sonuc.push({ tur, s, bas: i, son: j, buyuk: tur === "soz" && /^\p{Lu}/u.test(ham), satirBasi: i === bas || /\n ?$/.test(metin.slice(Math.max(bas, i - 2), i)) });
  };
  const acik = (i: number, j: number): void => {
    for (const m of metin.slice(i, j).matchAll(JETON)) {
      const yer = i + m.index;
      const sira = m[3] === undefined ? null : BITISIK_MADDE.exec(m[3]);
      if (sira !== null) {
        ekle("soz", yer, yer + sira[1]!.length);
        ekle("soz", yer + sira[1]!.length, yer + m[0].length);
        continue;
      }
      ekle(m[1] !== undefined ? "tarih" : m[2] !== undefined ? "sayi" : m[3] !== undefined ? "soz" : "im", yer, yer + m[0].length);
    }
  };
  let yer = bas;
  for (const a of alintilar(metin, bas, son)) {
    acik(yer, a.bas);
    ekle("alinti", a.bas, a.son);
    yer = a.son;
  }
  acik(yer, son);
  return sonuc;
}
