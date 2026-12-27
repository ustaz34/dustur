// Gazete metnindeki düzenleme ve madde atıfları, jetonlardan (`jeton.ts`). Atfın değişen mi, yalnız anılan mı olduğuna burada karar verilmez (`degisiklik.ts`).
//
//   - Numaralı düzenleme: `10/5/2005 tarihli ve 5346 sayılı … Kanunun`. Adın içinde başka düzenleme geçebilir (`5252 sayılı Türk Ceza Kanununun Yürürlük ve Uygulama Şekli Hakkında Kanunun`): ad son sözüne kadar okunur.
//   - Numarasız: `aynı Kanunun`, `mezkûr Kanun Hükmünde Kararnamenin`, `Kanunun`, `Türk Ceza Kanununun`, `… yayımlanan X Yönetmeliğinin`.
//   - Madde listesi: `5 inci, 6 ncı ve geçici 7 nci maddeleri`, `11 ila 14 üncü`, `6/A`, `25.`, `Geçici Madde 5`, `on ikinci maddesi`.
// Her bakış sınırlı sayıda jetonadır: süre uzunlukla doğrusaldır.

import { maddeNoCoz, maddeNoYaz } from "../araclar/madde-ayikla";
import { trBuyuk } from "../turkce";
import type { Jeton } from "./jeton";

export type Hal = "yalin" | "gen" | "dat" | "loc" | "abl" | "ins" | "acc";
export type Cekim = { hal: Hal; cogul: boolean; iyelik: boolean };
export type DuzenTuru = "kanun" | "khk" | "cbk" | "kararname" | "yonetmelik" | "teblig" | "tuzuk" | "genelge" | "karar" | "anayasa";
export type Duzen = { adres: string | null; ad: string | null; tur: DuzenTuru };
/** `bas`, `son`: jeton sırası, `son` dışarıda. `ayni`: metinde önce geçene gönderme; `bu`: gazetedeki düzenlemenin kendisi. */
export type DuzenAtfi = Cekim & { t: "duzen"; kaynak: "belli" | "ayni" | "bu"; tur: DuzenTuru; duzenler: Duzen[]; bas: number; son: number };
/** `maddeler` null: madde sözü var, numarası okunamadı. `ortuk`: «maddeleri» sözü listenin sonundaki başka kanunda (`6 ncı, 6446 sayılı Kanunun 14 üncü maddelerinde`). */
export type MaddeAtfi = Cekim & { t: "madde"; maddeler: string[] | null; ortuk: boolean; bas: number; son: number };

const CEKIM = /^(l[ae]r)?(s?[ıiuü])?(?:(n?[ıiuü]n)|(n?[dt][ae](?:ki)?)|(n?[dt][ae]n)|([ny]?[ae])|(y?l[ae])|([ny][ıiuü]))?$/u;
const HALLER: readonly Hal[] = ["gen", "loc", "abl", "dat", "ins", "acc"];

/** `ek`: sözcüğün kökünden sonrası. Ek değilse null (`kanunlaşan`). */
export function cekim(ek: string): Cekim | null {
  const m = CEKIM.exec(ek);
  if (m === null) return null;
  const i = HALLER.findIndex((_, n) => m[n + 3] !== undefined);
  return { hal: i < 0 ? "yalin" : HALLER[i]!, cogul: m[1] !== undefined, iyelik: m[2] !== undefined };
}

const maddeCekimi = (j: Jeton | undefined): Cekim | null => (j?.tur === "soz" && j.s.startsWith("madde") ? cekim(j.s.slice(5)) : null);

// --- düzenleme sözü -------------------------------------------------------------------------------------------

type AdSozu = Cekim & { tur: DuzenTuru; bas: number; son: number; kisa: boolean; yasa?: true };
const KOKLER: readonly [RegExp, DuzenTuru][] = [
  [/^kararname/, "kararname"],
  [/^yönetmeli[kğ]/, "yonetmelik"],
  [/^tebliğ/, "teblig"],
  [/^tüzü[kğ]/, "tuzuk"],
  [/^genelge/, "genelge"],
  [/^anayasa/, "anayasa"],
  [/^khk/, "khk"],
  [/^cbk/, "cbk"],
];
/** Sözcüklerin çoğunu tek bakışta eler: aşağıdaki işlev her adın her sözünde çağrılır. */
const DUZENLEME_BASI = /^(?:kanun|yasa|khk|cbk|cumhurb|karar|yönetm|tebliğ|tüzü|genelge|anayasa)/;
const KARAR_SAHIBI = new Set(["kurulu", "kurul", "cumhurbaşkanı"]);
const YALIN_AD: Readonly<Record<DuzenTuru, readonly [string, string]>> = {
  kanun: ["Kanun", "Kanunu"],
  khk: ["Kanun Hükmünde Kararname", "Kanun Hükmünde Kararnamesi"],
  cbk: ["Cumhurbaşkanlığı Kararnamesi", "Cumhurbaşkanlığı Kararnamesi"],
  kararname: ["Kararname", "Kararnamesi"],
  yonetmelik: ["Yönetmelik", "Yönetmeliği"],
  teblig: ["Tebliğ", "Tebliği"],
  tuzuk: ["Tüzük", "Tüzüğü"],
  genelge: ["Genelge", "Genelgesi"],
  karar: ["Karar", "Kararı"],
  anayasa: ["Anayasa", "Anayasası"],
};

/** `i`deki düzenleme sözü: `Kanununun`, `Kanun Hükmünde Kararnamenin`, `Yönetmeliğe`. */
function adSozu(j: readonly Jeton[], i: number, kararSerbest = false): AdSozu | null {
  const t = j[i];
  if (t?.tur !== "soz" || !DUZENLEME_BASI.test(t.s)) return null;
  const kur = (tur: DuzenTuru, ek: string, son: number, kisa = false): AdSozu | null => {
    const c = cekim(ek);
    return c === null ? null : { ...c, tur, bas: i, son, kisa };
  };
  if (t.s.startsWith("kanun")) {
    if (t.s === "kanuni") return null;
    if (t.s === "kanun" && j[i + 1]?.s.startsWith("hükmünde") === true) return j[i + 2]?.s.startsWith("karar") === true ? (kur("khk", j[i + 2]!.s.slice(9), i + 3) ?? kur("khk", "nin", i + 3)) : null; // kaynakta geçen yazım: `Kararnemenin`
    return kur("kanun", t.s.slice(5), i + 1);
  }
  if (t.s.startsWith("yasa")) {
    const a = kur("kanun", t.s.slice(4), i + 1);
    return a === null ? null : { ...a, yasa: true };
  }
  if (t.s === "cumhurbaşkanlığı" && j[i + 1]?.s.startsWith("kararname") === true) return kur("cbk", j[i + 1]!.s.slice(9), i + 2);
  if (t.s.startsWith("karar") && !t.s.startsWith("kararname")) return kararSerbest || KARAR_SAHIBI.has(j[i - 1]?.s ?? "") ? kur("karar", t.s.slice(5), i + 1) : null;
  for (const [kok, tur] of KOKLER) {
    const m = kok.exec(t.s);
    if (m === null) continue;
    if (tur === "anayasa" && j[i + 1]?.s.startsWith("mahkeme") === true) return null;
    return kur(tur, t.s.slice(m[0].length), i + 1, tur === "khk" || tur === "cbk");
  }
  return null;
}

/** Kararı değiştiren kararda sahibi yazılmayan `… Tespitine İlişkin Kararın`. Başka metinde sayılmaz: orada «karar» çoğu kez mahkemenin ya da kurulun işlemidir. Küçük harflisi yalnız maddesiyle. */
function cekimliKarar(j: readonly Jeton[], i: number): boolean {
  const t = j[i]!;
  if (!/^karar(?:ın|da|dan|a)$/u.test(t.s)) return false;
  return t.buyuk || (t.s === "kararın" && (j[i + 1]?.tur === "sayi" || MADDE_ONEKLERI.has(j[i + 1]?.s ?? "")));
}
/** Belgenin kendi başlığı: `CUMHURBAŞKANI KARARI`, tek başına bir satır. */
function baslikSatiriMi(j: readonly Jeton[], i: number): boolean {
  if (j[i + 1]?.satirBasi === false) return false;
  let k = i;
  while (k > Math.max(0, i - 10) && j[k]!.buyuk && !j[k]!.satirBasi) k--;
  return j[k]!.buyuk && j[k]!.satirBasi;
}

/** Düzenleme adının içinde küçük harfle yazılan sözler. */
const BAGLAC = new Set(["ve", "veya", "ile", "ya", "da", "de", "için", "ila", "dair", "ilişkin", "hakkında", "hakkındaki", "ait", "karşı", "olarak"]);
const HAKKINDA = new Set(["hakkında", "hakkındaki", "dair", "ilişkin", "mahsus", "müteallik", "mütedair"]);
/** Başka düzenlemeyi değiştiren düzenlemenin adındaki büyük harfli söz: `… Değişiklik Yapılmasına`, `… Bazı Maddelerinin Yürürlükten Kaldırılmasına`, `… Bir Bent Eklenmesi`, `… Kabul Edilmesine`. */
const DEGISTIREN_AD = /^(?:değişiklik|değiştiril|kaldırıl|eklen|kabul)/u;
export const MADDE_ONEKLERI = new Set(["ek", "geçici", "geçıcı", "gecici", "mükerrer", "muvakkat"]);
const AD_AZAMI = 60;
/** Birkaç kanunu birden değiştiren kanunun adı hepsini sayar. */
const UZUN_AD_AZAMI = 100;

/** `(`den sonra kapanışın ardı; 30 jetonda kapanmıyorsa null. */
export function ayracSonu(j: readonly Jeton[], i: number): number | null {
  for (let k = i + 1; k < Math.min(j.length, i + 30); k++) if (j[k]!.s === ")") return k + 1;
  return null;
}

const ALT_DUZENLEME: ReadonlySet<DuzenTuru> = new Set(["yonetmelik", "teblig", "tuzuk", "genelge"]);

/** Adın içindeki madde büyük harflidir: `1580 Sayılı Belediye Kanununun 15 inci Maddesinin 58 inci Bendine Tevfikan …`. */
const adIciMadde = (j: readonly Jeton[], k: number): boolean => j[k]?.tur === "sayi" && SIRA_EKI.test(j[k + 1]?.s ?? "") && j[k + 2]?.buyuk === true && /^(?:madde|ben[td]|fıkra)/u.test(j[k + 2]!.s);

/** Ad burada bitmiyorsa asıl son sözü: `Türk Ceza Kanununun` › `Yürürlük ve Uygulama Şekli Hakkında Kanunun`; `X Kanunu` › `ile Bazı Kanunlarda Değişiklik Yapılmasına Dair Kanunun`. */
function adiUzat(j: readonly Jeton[], ad: AdSozu, numaraylaBasliyor = false): AdSozu {
  let son = ad;
  for (let tur = 0; tur < 3; tur++) {
    const ayrac = j[son.son]?.s === "(" ? ayracSonu(j, son.son) : null;
    const devam = ayrac !== null && ayrac - son.son <= 8 ? ayrac : son.son; // `Kararnamenin (KHK/694) Değiştirilerek Kabul Edilmesine Dair Kanunun`
    const ilk = j[devam];
    // `Vergi Usul Kanunu Genel Tebliğinin`: ad kanunun değil, tebliğindir
    if (son.hal === "yalin" && ilk?.buyuk === true && !MADDE_ONEKLERI.has(ilk.s)) {
      let k = son.son;
      while (k < son.son + 6 && j[k]?.buyuk === true && adSozu(j, k) === null) k++;
      const a = adSozu(j, k);
      if (a !== null && !a.cogul && ALT_DUZENLEME.has(a.tur)) {
        son = a;
        continue;
      }
    }
    if (ilk === undefined || (!adIciMadde(j, devam) && ilk.s !== "," && (ilk.tur !== "soz" || MADDE_ONEKLERI.has(ilk.s) || (!ilk.buyuk && !BAGLAC.has(ilk.s))))) return son;
    const degisiklikIster = ilk.s === "," || (ilk.tur === "soz" && !ilk.buyuk && !numaraylaBasliyor);
    let degisiklik = false;
    let araAd = false;
    let bulunan: AdSozu | null = null;
    for (let k = devam; k < Math.min(j.length, devam + UZUN_AD_AZAMI); k++) {
      const t = j[k]!;
      if (t.s === ",") continue;
      if (t.s === "(") {
        const s = ayracSonu(j, k);
        if (s === null) break;
        k = s - 1;
        continue;
      }
      // adın içindeki numara büyük harfle sürer (`41 Sayılı`); küçük harfli `sayılı` yeni atıftır
      if (t.tur === "sayi" && j[k + 1]?.s === "sayılı" && j[k + 1]!.buyuk) continue;
      if (t.tur === "tarih" && j[k + 3]?.tur === "sayi" && j[k + 4]?.s === "sayılı" && j[k + 4]!.buyuk) {
        k += 2;
        continue;
      }
      if (adIciMadde(j, k)) {
        k++;
        continue;
      }
      if (t.tur !== "soz") {
        // `4306 sayılı A Kanunu, B Kanunu ile 24/3/1988 tarihli ve 3418 sayılı Kanunda Değişiklik Yapılması … Hakkında Kanun`: arada numarasız kanun sayılıyorsa hepsi tek addır
        if (araAd && (t.tur === "tarih" || t.tur === "sayi")) bulunan = degisiklikAdi(j, k);
        break;
      }
      if (ilk.s === "," && t.buyuk && adSozu(j, k) !== null) araAd = true;
      if (HAKKINDA.has(t.s)) {
        const a = adSozu(j, k + 1);
        if (a !== null && !a.cogul && (degisiklik || !degisiklikIster)) {
          bulunan = a;
          break;
        }
      }
      if (t.buyuk && DEGISTIREN_AD.test(t.s)) degisiklik = true;
      if (!t.buyuk && !BAGLAC.has(t.s)) break;
    }
    if (bulunan === null) return son;
    son = bulunan;
  }
  return son;
}

/** Adın içinde küçük harfle başka bir numara geçiyor: `566 sayılı … Hakkında` › `551 sayılı … Kararnamede Değişiklik Yapılmasına İlişkin Kanun Hükmünde Kararname`, `399 sayılı … ve` › `233 sayılı … Bazı Maddelerinin Yürürlükten Kaldırılmasına Dair …`. `i`: içteki numara. Ad böyle bitmiyorsa null. */
function degisiklikAdi(j: readonly Jeton[], i: number): AdSozu | null {
  let degisiklik = false;
  for (let k = i; k < Math.min(j.length, i + UZUN_AD_AZAMI); k++) {
    const t = j[k]!;
    if (t.s === "(") {
      const s = ayracSonu(j, k);
      if (s === null) return null;
      k = s - 1;
      continue;
    }
    if (t.s === "," || t.tur === "sayi" || t.tur === "tarih") continue;
    if (t.tur !== "soz") return null;
    if (degisiklik && HAKKINDA.has(t.s)) {
      const a = adSozu(j, k + 1);
      if (a !== null && !a.cogul) return a;
    }
    if (t.s === "ek" && t.buyuk && j[k - 1]!.s.startsWith("kanun")) {
      const a = adSozu(j, k + 1); // `4626 sayılı Kanuna Ek Kanun`
      if (a !== null && !a.cogul) return a;
    }
    if (DEGISTIREN_AD.test(t.s) && (t.buyuk || t.s === "değişiklik")) degisiklik = true;
    if (!t.buyuk && !BAGLAC.has(t.s) && !SIRA_EKI.test(t.s) && !/^(?:sayılı|tarihli|tarih|gün|günlü|değişiklik|yapılmas\p{L}*)$/u.test(t.s)) return null;
  }
  return null;
}

/** Serinin hangi üyesi olduğunu söyleyen ayraç adındandır, hâl eki ardından gelir: `Genel Tebliği (Seri No: 1)’nin`. */
function seriNumarasi(metin: string, j: readonly Jeton[], ad: AdSozu): { ad: AdSozu; ek: string } {
  const son = ALT_DUZENLEME.has(ad.tur) && j[ad.son]?.s === "(" ? ayracSonu(j, ad.son) : null;
  if (son === null || son - ad.son > 12 || !j.slice(ad.son, son).some((t) => t.tur === "sayi")) return { ad, ek: "" };
  const t = j[son];
  const c = t?.tur === "soz" && t.bas - j[son - 1]!.son <= 1 && t.s.length <= 5 && !BAGLAC.has(t.s) ? cekim(t.s) : null;
  return { ad: { ...ad, ...(c === null ? {} : { hal: c.hal }), son: c === null ? son : son + 1 }, ek: ` ${metin.slice(j[ad.son]!.bas, j[son - 1]!.son).replace(/\s+/g, " ")}` };
}

function adMetni(metin: string, j: readonly Jeton[], ilk: number, ad: AdSozu): string | null {
  const soz = ad.yasa === true ? (ad.iyelik ? "Yasası" : "Yasa") : ad.kisa ? (ad.tur === "khk" ? "KHK" : "CBK") : YALIN_AD[ad.tur][ad.iyelik ? 1 : 0];
  if (ilk >= ad.bas) return ad.tur === "anayasa" ? "Türkiye Cumhuriyeti Anayasası" : null;
  return `${metin.slice(j[ilk]!.bas, j[ad.bas]!.bas).replace(/\s+/g, " ").trim()} ${soz}`;
}

/** Kanun hükmünde kararname 2018’den beri çıkmaz, sonuncusu 703’tür: daha büyük numara, adında kararname geçen kanunundur. */
const SON_KHK = 703;

function duzenKur(tur: DuzenTuru, no: string | null, ad: string | null): Duzen {
  const duz = no !== null && /^[1-9]\d{0,4}$/.test(no) ? no : null;
  if (tur === "anayasa") return { adres: "tr://kanun/2709", ad: ad ?? "Türkiye Cumhuriyeti Anayasası", tur };
  if (duz !== null && tur === "khk" && Number(duz) > SON_KHK) return { adres: `tr://kanun/${duz}`, ad, tur: "kanun" };
  if (duz !== null && (tur === "kanun" || tur === "khk" || tur === "cbk")) return { adres: `tr://${tur}/${duz}`, ad, tur };
  if (no !== null && (tur === "karar" || tur === "kararname" || ad === null)) return { adres: null, ad: `${no} sayılı ${ad ?? YALIN_AD[tur][0]}`, tur };
  return { adres: null, ad, tur };
}

/** Numarası olan ama düzenleme olmayanlar: `3 sayılı cetvel`, `32769 sayılı Resmî Gazete`. */
const DUZENLEME_DEGIL = /^(?:cetvel|liste|tarife|tablo|çizelge|pafta|parsel|gazete|kroki|harita|ilan|fasıl|ada$)/u;
/** Addan sonra gelebilecek ama adın parçası olamayacak söz: buraya kadar düzenleme sözü çıkmadıysa numara başka bir şeyindir. */
const AD_BITTI = new Set(["uyarınca", "gereğince", "kapsamında", "göre", "istinaden", "yer", "yayımlanan", "konulan", "yayımlanarak"]);

/** `5346 sayılı`dan sonra yeni bir numara geliyorsa yeri: `2419 sayılı, 18.4.1983 tarihli ve 2817 sayılı … Kanunlar`, `3133 sayılı, 12/6/1943 tarihli, 4431 sayılı`. */
function zincir(j: readonly Jeton[], i: number): number | null {
  let k = i;
  while (j[k]?.s === "," || j[k]?.s === "ve" || j[k]?.s === "ile") k++;
  if (j[k]?.tur === "tarih" && /^tarih(?:li)?$/u.test(j[k + 1]?.s ?? "")) k += j[k + 2]?.s === "ve" || j[k + 2]?.s === "," ? 3 : 2;
  return k > i && j[k]?.tur === "sayi" ? k : null;
}

/** `i`deki sayıdan başlayan numaralı düzenleme atfı: `5346 sayılı … Kanunun`, `5510 ve 6446 sayılı Kanunların`, `2009/14592 sayılı Bakanlar Kurulu Kararı`. `karar`: metin bir karar ya da Cumhurbaşkanlığı kararnamesi. */
export function numaraliDuzen(metin: string, j: readonly Jeton[], i: number, karar = false): DuzenAtfi | null {
  const nolar = [i];
  let k = i + 1;
  let yalinSayi = false; // «sayılı» sözü olmayan numara ancak çoğul düzenleme sözüyle okunur
  while (nolar.length < 40) {
    const sayili = j[k]?.s === "sayılı";
    const n = sayili ? zincir(j, k + 1) : (j[k]?.s === "," || j[k]?.s === "ve" || j[k]?.s === "ile") && j[k + 1]?.tur === "sayi" ? k + 1 : null;
    if (n === null || (sayili && j[n + 1]?.s !== "sayılı" && j[n + 1]?.s !== "," && j[n + 1]?.s !== "ve")) break;
    if (!sayili) yalinSayi = true;
    nolar.push(n);
    k = n + 1;
  }
  let no = j[i]!.s;
  if (nolar.length === 1 && j[k]?.tur === "sayi" && !j[k]!.satirBasi && j[k + 1]?.s === "sayılı" && no.length + j[k]!.s.length === 4) no += j[k++]!.s; // `54 34 sayılı`
  if (j[k]?.s !== "sayılı") return null;
  const egik = j[i - 1]?.s === "/" && j[i - 2]?.tur === "sayi" && j[i - 2]!.son === j[i - 1]!.bas;
  if (egik) no = `${j[i - 2]!.s}/${no}`;
  const ilk = k + 1;
  const kur = (ad: AdSozu, adi: string | null, son: number): DuzenAtfi | null => {
    if (yalinSayi && !ad.cogul) return null; // `6 ve 7, 6446 sayılı Kanunun`: sayılar ayrı okunur
    const duzenler = nolar.length > 1 ? nolar.map((n) => duzenKur(ad.tur, j[n]!.s, null)) : [duzenKur(ad.tur, no, adi)];
    return { t: "duzen", kaynak: "belli", tur: ad.tur, duzenler, hal: ad.hal, cogul: ad.cogul, iyelik: ad.iyelik, bas: i, son };
  };
  // `1322 sayılı Kanunların ve Nizamnamelerin Sureti Neşir … Hakkında Kanun`: çoğul söz adın başıdır; ad sürmüyorsa atıf odur
  const cogulAd = nolar.length === 1 ? adSozu(j, ilk) : null;
  const yedek = cogulAd?.cogul === true ? kur(cogulAd, null, cogulAd.son) : null;
  for (let n = ilk; n < Math.min(j.length, ilk + AD_AZAMI); n++) {
    const t = j[n]!;
    if (t.tur === "alinti") {
      if (n !== ilk) continue;
      // adı tırnak içinde: son sözü düzenleme sözüyse atıf budur
      const ic = metin.slice(t.bas + 1, t.son - 1).trim();
      const m = /(kanun|kararname)(\p{L}*)$/iu.exec(ic);
      const c = m === null ? null : cekim(m[2]!.toLowerCase());
      const devam = adSozu(j, n + 1);
      if (devam !== null) return kur(devam, `${ic} ${YALIN_AD[devam.tur][devam.iyelik ? 1 : 0]}`, devam.son);
      if (m === null || c === null) continue; // `5590 sayılı “Ticaret Odaları” ve “Sanayi Odaları” Kanunu`
      const khk = m[1]!.toLowerCase() === "kararname";
      return kur({ ...c, tur: khk ? "khk" : "kanun", bas: n, son: n + 1, kisa: false }, `${ic.slice(0, m.index)}${YALIN_AD[khk ? "kararname" : "kanun"][c.iyelik ? 1 : 0]}`, n + 1);
    }
    if (t.s === "(") {
      const s = ayracSonu(j, n);
      if (s === null) return null;
      n = s - 1;
      continue;
    }
    if (t.tur === "im") {
      if (t.s === "," || t.s === "-" || t.s === "–" || (t.s === "." && j[n - 1]!.s.length <= 2)) continue;
      return yedek;
    }
    if (t.tur === "tarih" && /^tarih(?:li)?$/u.test(j[n + 1]?.s ?? "") && adSozu(j, n + 2) !== null) {
      n++; // `790 sayılı ve 22/3/1926 tarihli Kanun`
      continue;
    }
    if (t.tur === "tarih" || (t.tur === "sayi" && j[n + 1]?.s === "sayılı" && !j[n + 1]!.buyuk && n !== ilk)) {
      const icteki = degisiklikAdi(j, n);
      if (icteki !== null) return kur(icteki, adMetni(metin, j, ilk, icteki), icteki.son);
      // `2886 sayılı Devlet İhale ve 1050 sayılı Muhasebei Umumiye Kanununun`: türü sondakinden alınır; sondakinin maddesi buna yazılmaz
      if (yedek !== null || nolar.length > 1 || (!j[ilk]!.buyuk && !LISTE_AYRACI.has(j[ilk]!.s))) return yedek;
      for (let k = n + 1; k < Math.min(j.length, n + AD_AZAMI) && (j[k]!.tur !== "im" || j[k]!.s === ","); k++) {
        const a = adSozu(j, k);
        if (a !== null) return { t: "duzen", kaynak: "belli", tur: a.tur, duzenler: [duzenKur(a.tur, no, null)], hal: "gen", cogul: false, iyelik: false, bas: i, son: n };
      }
      return null;
    }
    if (t.tur === "sayi") continue; // `277 sayılı 5237 sayılı Belediye Gelirleri Kanunu ile … Hakkında Kanun`: ikinci numara adın içindedir
    if (DUZENLEME_DEGIL.test(t.s) && (n === ilk || !t.buyuk || t.s.startsWith("gazete"))) return yedek;
    if (!t.buyuk && AD_BITTI.has(t.s)) return yedek; // büyük harflisi addadır: `Olağanüstü Hal Kapsamında Alınan Tedbirlere İlişkin …`
    const ad = adSozu(j, n, n === ilk || (karar && cekimliKarar(j, n)));
    if (ad === null || (ad.cogul && (n !== ilk || nolar.length === 1)) || j[n - 1]?.s === "bazı" || j[n - 1]?.s === "diğer") continue;
    const govde = adiUzat(j, ad, j[ilk]!.tur === "sayi");
    const { ad: tam, ek } = seriNumarasi(metin, j, govde);
    const adi = adMetni(metin, j, ilk, govde);
    return kur(tam, adi === null ? null : `${adi}${ek}`, tam.son);
  }
  return yedek;
}

const AYNI = new Set(["aynı", "mezkur", "anılan", "konusu", "konu", "geçen", "zikredilen", "edilen"]);
const BASKA = new Set(["diğer", "bazı", "ilgili", "özel", "hiçbir", "çeşitli", "her", "başka", "tüm", "bütün", "bir"]);
const ADA_GIRMEZ = new Set(["bu", "işbu", "aynı", "mezkur", "anılan", "söz", "adı", "ekli", "madde"]);

/** Numarasız düzenleme atfı; düzenleme sözü `i`de başlar. `karar`: `numaraliDuzen`deki gibi. */
export function numarasizDuzen(metin: string, j: readonly Jeton[], i: number, karar = false): DuzenAtfi | null {
  const ad = adSozu(j, i, karar && cekimliKarar(j, i));
  if (ad === null || (karar && ad.tur === "karar" && baslikSatiriMi(j, i))) return null;
  const once = j[i - 1]?.s ?? "";
  const kur = (kaynak: DuzenAtfi["kaynak"], duzenler: Duzen[], a: AdSozu = ad): DuzenAtfi => ({ t: "duzen", kaynak, tur: a.tur, duzenler, hal: a.hal, cogul: a.cogul, iyelik: a.iyelik, bas: i, son: a.son });
  if (once === "bu" || once === "işbu" || (once === "ekli" && ad.tur === "karar")) return kur("bu", []);
  if (AYNI.has(once)) return kur("ayni", []);
  if (BASKA.has(once) || ad.cogul) return null;
  if (ad.iyelik || HAKKINDA.has(once) || ad.tur === "anayasa") {
    let ilk = i;
    for (let k = i - 1; k >= Math.max(0, i - 40); k--) {
      const t = j[k]!;
      if (t.s === ")") {
        while (k > 0 && j[k]!.s !== "(") k--;
        continue;
      }
      if (t.s === "," || (t.tur === "soz" && !t.buyuk && BAGLAC.has(t.s))) continue;
      if (t.tur !== "soz" || !t.buyuk || ADA_GIRMEZ.has(t.s) || (adSozu(j, k)?.cogul === false && j[k - 1]?.s !== "bazı")) break;
      ilk = k;
    }
    if (ilk < i || ad.tur === "anayasa") {
      const govde = adiUzat(j, ad);
      const { ad: tam, ek } = seriNumarasi(metin, j, govde);
      const adi = adMetni(metin, j, ilk, govde);
      return kur("belli", [duzenKur(tam.tur, null, adi === null ? null : `${adi}${ek}`)], tam);
    }
  }
  return ad.hal === "yalin" ? null : kur("ayni", []);
}

// --- madde listesi --------------------------------------------------------------------------------------------

const SIRA_EKI = /^[ıiuü]?nc[ıiuü]$/u;
const MADDE_DEGIL = new Set(["sayılı", "tarihli", "numaralı", "yıl", "yıllık", "gün", "ay", ")", "%"]);
const ARALIK_AZAMI = 200;
const LISTE_AYRACI = new Set([",", "ve", "veya", "ile"]);
const TIRELER = new Set(["-", "–", "—"]);
type Kalem = { onek: string; sayi: string; harf: string; ekli: boolean; araligaBagli: boolean };

const yaz = (onek: string, sayi: number | string, harf: string): string | null => {
  const no = maddeNoCoz(`${onek === "" ? "" : `${onek} `}${sayi}${harf === "" ? "" : `/${harf}`}`);
  return no === null ? null : maddeNoYaz(no);
};

/** Listenin maddeleri; aralığı makul değilse ya da numarası okunamıyorsa null. */
function listeyiAc(kalemler: readonly Kalem[]): string[] | null {
  const sonuc: string[] = [];
  let tasinan = "";
  for (const [n, x] of kalemler.entries()) {
    const onek = x.onek !== "" ? x.onek : tasinan;
    tasinan = x.ekli ? "" : onek; // `geçici 1, 2 ve 3 üncü`: önek ortak ekin sayısına kadar sürer
    if (x.araligaBagli) {
      const ilk = kalemler[n - 1]!;
      const fark = Number(x.sayi) - Number(ilk.sayi);
      if (ilk.harf !== "" || x.harf !== "" || fark <= 0 || fark > ARALIK_AZAMI) return null;
      for (let s = Number(ilk.sayi) + 1; s < Number(x.sayi); s++) sonuc.push(yaz(onek, s, "") ?? "");
    }
    const no = yaz(onek, x.sayi, x.harf);
    if (no === null) return null;
    sonuc.push(no);
  }
  return [...new Set(sonuc)];
}

/** `i`de başlayan madde listesi: önek ya da sayı. `okunan.son`: madde çıkmayan son listenin sonu; içinden başlayan liste de aynı yerde biter, yeniden okunmaz. */
export function maddeListesi(j: readonly Jeton[], i: number, okunan: { son: number }): MaddeAtfi | null {
  if (i < okunan.son) return null;
  const kalemler: Kalem[] = [];
  // satır başındaki `2 - 5 inci maddesi`nde ilk sayı bent imidir, aralık değil
  const bentOlabilir = j[i]!.satirBasi || i === 0 || j[i - 1]!.tur === "alinti" || [".", ";", ":", ")", ","].includes(j[i - 1]!.s);
  let k = i;
  let araligaBagli = false;
  let bitti = i;
  for (;;) {
    let onek = "";
    while (j[k]?.tur === "soz" && MADDE_ONEKLERI.has(j[k]!.s)) {
      onek = onek === "" ? j[k]!.s : `${onek} ${j[k]!.s}`;
      k++;
      if (TIRELER.has(j[k]?.s ?? "") && j[k + 1]?.tur === "sayi") k++; // `Ek-2`
    }
    const t = j[k];
    if (t?.tur !== "sayi" || t.s.length > 5) break;
    k++;
    let harf = "";
    if (j[k]?.s === "/" && j[k + 1]?.tur === "soz" && j[k + 1]!.s.length <= 2) {
      harf = trBuyuk(j[k + 1]!.s);
      k += 2;
    }
    let ekli = false;
    if (j[k]?.tur === "soz" && SIRA_EKI.test(j[k]!.s)) {
      ekli = true;
      k++;
    } else if (j[k]?.s === "." && j[k]!.bas === j[k - 1]!.son && (maddeCekimi(j[k + 1]) !== null || LISTE_AYRACI.has(j[k + 1]?.s ?? ""))) {
      ekli = true;
      k++;
    }
    if (MADDE_DEGIL.has(j[k]?.s ?? "")) break;
    // `…, 2 - 17/10/1983 tarihli`, `…, 3- 64 üncü maddesi`: tireli sayı bent imidir
    const tireli = TIRELER.has(j[k]?.s ?? "");
    const bentImi = tireli && (j[k + 1]?.tur !== "sayi" || j[k + 2]?.s === "sayılı" || (j[k]!.bas === j[k - 1]!.son) !== (j[k + 1]!.bas === j[k]!.son) || (kalemler.length > 0 && Number(t.s) <= Number(kalemler.at(-1)!.sayi)));
    if (bentImi) break;
    kalemler.push({ onek: onek.replace("geçıcı", "geçici"), sayi: t.s, harf, ekli, araligaBagli });
    bitti = k;
    const a = j[k];
    if (a === undefined) break;
    araligaBagli = a.s === "ila" || (TIRELER.has(a.s) && !(bentOlabilir && kalemler.length === 1));
    if (!araligaBagli && !LISTE_AYRACI.has(a.s)) break;
    k++;
    if (a.s === "," && (j[k]?.s === "ve" || j[k]?.s === "ile")) k++;
  }
  if (kalemler.length === 0) return null;
  const c = maddeCekimi(j[bitti]);
  if (c !== null) return { ...c, t: "madde", maddeler: listeyiAc(kalemler), ortuk: false, bas: i, son: bitti + 1 };
  okunan.son = bitti;
  const ayrac = j[bitti]?.s ?? "";
  const sonrasi = j[bitti + 1];
  if (!kalemler.at(-1)!.ekli || !/^(?:,|;|ve|ile)$/.test(ayrac) || sonrasi === undefined) return null;
  if (sonrasi.tur !== "tarih" && sonrasi.tur !== "sayi" && !(sonrasi.tur === "soz" && ((sonrasi.buyuk && !siraSozuMu(sonrasi.s)) || /^(?:aynı|anılan|mezkur)$/u.test(sonrasi.s)))) return null;
  return { t: "madde", hal: "gen", cogul: false, iyelik: false, maddeler: listeyiAc(kalemler), ortuk: true, bas: i, son: bitti };
}

/** `Geçici Madde 5’inin`, `MADDE 5/A`: numara sözden sonra. */
export function tersMadde(j: readonly Jeton[], i: number): MaddeAtfi | null {
  let k = i;
  let onek = "";
  while (j[k]?.tur === "soz" && MADDE_ONEKLERI.has(j[k]!.s)) onek = onek === "" ? j[k++]!.s : `${onek} ${j[k++]!.s}`;
  if (j[k]?.s !== "madde" || (onek === "" && !j[k]!.buyuk) || j[k + 1]?.tur !== "sayi") return null;
  const sayi = j[k + 1]!.s;
  k += 2;
  let harf = "";
  if (j[k]?.s === "/" && j[k + 1]?.tur === "soz" && j[k + 1]!.s.length <= 2) {
    harf = trBuyuk(j[k + 1]!.s);
    k += 2;
  }
  if (MADDE_DEGIL.has(j[k]?.s ?? "")) return null;
  const ek = j[k]?.tur === "soz" && j[k]!.bas - j[k - 1]!.son === 1 && j[k]!.s.length <= 5 && !j[k]!.buyuk && !BAGLAC.has(j[k]!.s) ? cekim(j[k]!.s) : null;
  const no = yaz(onek.replace("geçıcı", "geçici"), sayi, harf);
  return { ...(ek ?? { hal: "yalin", cogul: false, iyelik: false }), t: "madde", maddeler: no === null ? null : [no], ortuk: false, bas: i, son: ek === null ? k : k + 1 };
}

const BIRLER = ["birinci", "ikinci", "üçüncü", "dördüncü", "beşinci", "altıncı", "yedinci", "sekizinci", "dokuzuncu"];
const ONLAR = ["on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];
const ONUNCULAR = ["onuncu", "yirminci", "otuzuncu", "kırkıncı", "ellinci", "altmışıncı", "yetmişinci", "sekseninci", "doksanıncı"];
/** Fıkra ve bent sırası: `birinci`, `onbirinci`, `on` + `birinci`, `son`. */
export const siraSozuMu = (s: string): boolean => s === "son" || s === "ilk" || ONLAR.includes(s) || (s.length > 5 && /nc[ıiuü]$/u.test(s));

/** `on ikinci maddesi`, `ikinci ve üçüncü maddeleri`. */
export function yaziylaMadde(j: readonly Jeton[], i: number): MaddeAtfi | null {
  const sayilar: number[] = [];
  let k = i;
  while (sayilar.length < 20) {
    const on = ONLAR.indexOf(j[k]?.s ?? "") + 1;
    const bir = BIRLER.indexOf(j[on > 0 ? k + 1 : k]?.s ?? "") + 1;
    const yuvarlak = ONUNCULAR.indexOf(j[k]?.s ?? "") + 1;
    if (bir > 0) sayilar.push(on * 10 + bir);
    else if (yuvarlak > 0) sayilar.push(yuvarlak * 10);
    else return null;
    k += on > 0 ? 2 : 1;
    if (j[k]?.s !== "," && j[k]?.s !== "ve" && j[k]?.s !== "ile") break;
    k++;
  }
  const c = maddeCekimi(j[k]);
  return c === null ? null : { ...c, t: "madde", maddeler: sayilar.map(String), ortuk: false, bas: i, son: k + 1 };
}
