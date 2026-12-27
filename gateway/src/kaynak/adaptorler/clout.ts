// Viyana Satım Sözleşmesi (CISG) kararlarının listesi (`sources/clout.yaml`), `resmi_veri` aracının kaynağı: UNCITRAL'ın CLOUT derlemesi. Bütün liste tek sayfada bir tablodur (numara, dava adı, maddeler, ülke).
//
// - `ara({metin?, sayfa?})` → maddesi, ülkesi, CLOUT numarası ya da yılı uyan kararlar, 20'şer. `ara({kimlik})` ve `getir({kimlik})` → tek karar. Hepsi bir istek. Metin yoktur, özetin yalnız bağlantısı verilir.
//
// DAVA ADI VERİLMEZ: ad sütunu taraf adı taşır. O hücreden yalnız açık yazılmış gün okunur (`12 July 2005`); numarasız kararlar da verilmez, bağlantıları BM dışındadır ve dava bilgisi taşır. Madde ve ülke
// hücresinden de yalnız tanınan sözler geçer: sütunu kayan satırda ad oradan sızmasın.
//
// YANLIŞ «YOK» bilgi vermemekten kötüdür. Maddeler `74-77`, `5(1) and (2)`, `35.1` diye yazılır, hepsi açılır; başka sözleşmenin maddesi sayılmaz. Yıl çoğu satırda yazmaz, konu ve mahkemenin dosya numarası hiç yazmaz: onlarla boş kalan arama `indeks_yok`tur.

import { manifestler } from "../../manifestler";
import { kirp } from "../../metin-kesimi";
import { veriAyari, veriKimligiMi } from "../../resmi-veri/kaynaklar";
import { ResmiVeri } from "../../tipler";
import { trKucuk } from "../../turkce";
import { AdaptorHatasi } from "../hata";
import { htmlBaglantilariSinirli } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu } from "../ortak";
import { tabloSatirlari } from "../tablo";

const KAYNAK = "clout";
const VERI = veriAyari(KAYNAK, manifestler)!;
const ADRES = "https://uncitral.un.org/en/clout-abstracts-cisg";
const SAYFA_BOYU = 20;
/** 25 Aralık 2026'da 1.087 satır vardı; bundan kısa liste yarım sayfadır. */
const ASGARI_SATIR = 900;
/** Bundan kısa liste verilir ama eksik olabileceği söylenir (kanaryayı bozmayan uyarılarla). */
const OLAGAN_SATIR = 1000;
/** CISG'nin son maddesi; sorguda bundan büyük sayı CLOUT numarasıdır. */
const SON_MADDE = 101;

// --- ülkeler ---------------------------------------------------------------------------------------------------------

/** Türkçe ad, sitenin yazımları, sorguda geçebilecek öbür adlar. */
const ULKELER = `Almanya=Germany,Alman|Çin=China,People's Republic of China|İspanya=Spain,İspanyol|İsviçre=Switzerland|Fransa=France,Fransız|ABD=United States of America,United States,USA,Amerika,Amerikan
Avusturya=Austria|Rusya=Russian Federation,Russia,Rus|Polonya=Poland|İtalya=Italy,İtalyan|Hollanda=Netherlands|Güney Kore=Republic of Korea,Korea,Kore|Belarus=Republic of Belarus,Beyaz Rusya|Slovenya=Slovenia
Avustralya=Australia|Macaristan=Hungary,Macar|Danimarka=Denmark|Hırvatistan=Croatia|Kanada=Canada|Yeni Zelanda=New Zealand|Meksika=Mexico|Arjantin=Argentina|Ukrayna=Ukraine|Belçika=Belgium|Brezilya=Brazil
Çekya=Czechia,Czech Republic,Çek Cumhuriyeti|Sırbistan=Serbia|İsveç=Sweden|Finlandiya=Finland|Yunanistan=Greece|Slovakya=Slovakia|Norveç=Norway|Mısır=Egypt|Şili=Chile|Lüksemburg=Luxembourg|Karadağ=Montenegro
Küba=Cuba|Kolombiya=Colombia|Gürcistan=Georgia|Singapur=Singapore|Arnavutluk=Albania|Avrupa Birliği=European Union|Paraguay|Uruguay|Bosna Hersek=Bosnia and Herzegovina,Bosna|Letonya=Latvia|Uganda
Türkiye=Turkey,Türk|Japonya=Japan|Romanya=Romania|Bulgaristan=Bulgaria|Estonya=Estonia|Litvanya=Lithuania|Portekiz=Portugal|İsrail=Israel|Birleşik Krallık=United Kingdom,İngiltere|Kuzey Makedonya=North Macedonia|Moldova=Republic of Moldova`;

/** `Türkiye’nin` → `turkiyenin`. */
const katla = (s: string): string => trKucuk(s).normalize("NFD").replace(/[\p{M}'’`]/gu, "").replaceAll("ı", "i");
const ULKE_ADI = new Map(
  ULKELER.split(/[|\n]/).flatMap((satir) => {
    const [ad, oburleri = ""] = satir.split("=");
    return [ad!, ...oburleri.split(",").filter(Boolean)].map((yazim) => [katla(yazim), ad!] as const);
  }),
);
/** Uzun ad önce: `Bosna Hersek`ten artan söz konu sanılmaz. Ardında Türkçe ek olabilir. */
const ULKE_SOZU = new RegExp(`(?<![a-z])(${[...ULKE_ADI.keys()].sort((a, b) => b.length - a.length).join("|")})(?:n?[iu]n|[dt][ae](?:n|ki)?|y?[aeiu]|l[iu])?(?![a-z])`, "g");

// --- maddeler --------------------------------------------------------------------------------------------------------

/** Madde hücresinde geçebilen sözler ve işaretler; kalanı varsa hücre okunamamıştır. */
const MADDE_YAZISI = /\((?:[a-z]|i{1,3}|iv)\)|\b(?:cisg|art|limitation|brussels|convention|and|to|ff)\b|[\d\s;:,.()[\]/–-]/gi;
/** Alt bölümün türü: `(1)` fıkra, `(i)` alt bent, `(a)` bent. */
const bolumTuru = (b: string): number => (/^\d/.test(b) ? 0 : /^[iv]+$/.test(b) ? 2 : 1);

/** Yazıdaki maddeler, üst bölümleriyle: `5(1) and (2); 35.1; 74-76` → 5, 5(1), 5(2), 35, 35(1), 74, 75, 76. Yalnız CISG'ninkiler: başka sözleşmenin adından `CISG` sözüne kadarki sayılar alınmaz.
 * `dar`: üst bölüm yazılmaz (`35.1` → 35(1)); ayrıca yazılmışsa kalır (`39, 39(1)` → 39, 39(1)). */
export function maddeleriOku(hucre: string, dar = false): Set<string> {
  const cikan: string[] = [];
  let [yol, bitisik, aralik, cisg]: [string[], boolean, boolean, boolean] = [[], false, false, true];
  const yaz = (...y: string[]): unknown => cikan.push(y[0]! + y.slice(1).map((b) => `(${b})`).join(""));
  const araligiAc = (son: string, bas: string | undefined, ust: readonly string[]): void => {
    if (aralik) for (let k = Number(bas) + 1; k < Number(son) && k <= SON_MADDE; k++) yaz(...ust, String(k));
  };
  for (const [, soz, sayi, ayrac, nokta, isaret] of hucre.toLowerCase().matchAll(/([a-z]+)|(?<!\d[./])(\d+)|\((\w+)\)|(?<=\d)[./](\d+)|([;:,–-])/g)) {
    const bolum = ayrac ?? nokta;
    if (/^(?:cisg|limitation|brussels)$/.test(soz ?? "")) [cisg, yol] = [soz === "cisg", []];
    if (sayi !== undefined && cisg && Number(sayi) <= SON_MADDE) {
      araligiAc(sayi, yol[0], []);
      yaz(...(yol = [sayi]));
    } else if (sayi !== undefined) yol = [];
    if (bolum !== undefined && yol.length > 0 && yol.length < 5) { // `35(1)(a)(i)` dört bölümdür; sınır uydurma hücre içindir
      if (dar && bitisik) cikan.pop();
      const esi = bitisik ? -1 : yol.findIndex((b, i) => i > 0 && bolumTuru(b) === bolumTuru(bolum));
      if (esi > 0) {
        araligiAc(bolum, yol[esi], yol.slice(0, esi));
        yol = yol.slice(0, esi);
      }
      yaz(...(yol = [...yol, bolum]));
    }
    bitisik = sayi !== undefined || bolum !== undefined;
    aralik = soz === "to" || isaret === "-" || isaret === "–";
  }
  return new Set(cikan);
}

// --- liste -----------------------------------------------------------------------------------------------------------

/** Listenin bir satırı; `ulke` ve `yazi` gösterilecek yazıdır. */
type Kayit = { ulke: string; yazi: string; maddeler: Set<string>; gun: string | null };
type Karar = { no: number; kayitlar: Kayit[]; belgeler: Set<string> };

const BELGE = /^(?:https?:)?\/\/(?:docs\.un|undocs)\.org\/(?:en\/)?(A\/CN\.9\/SER\.C\/ABSTRACTS\/(?:[A-Z]{2,5}\/)?\d{1,4}(?:\/Rev\.\d)?)$/;
const GUN = /(?<![\d./])(\d{1,2}) (?:(?:jan|febr)uary|march|april|may|june|july|august|(?:septem|octo|novem|decem)ber) (?:19|20)\d\d(?![\d/])/gi;

/** Dava adında açık yazılmış tek gün. `No. 45/2005` dosya numarasıdır; Sözleşme 1988'de yürürlüğe girdi. */
function adGunu(ad: string): string | null {
  const [ilk, ...oburleri] = ad.matchAll(GUN);
  if (ilk === undefined || oburleri.length > 0) return null;
  const gun = new Date(`${ilk[0]} UTC`);
  return gun.getUTCFullYear() >= 1988 && gun.getUTCDate() === Number(ilk[1]) ? gun.toISOString().slice(0, 10) : null; // 31 June, 1 Temmuz'a kayar
}

async function listeOku(istemci: KaynakIstemcisi, islem: string): Promise<{ kararlar: Karar[]; uyarilar: string[] }> {
  const { metin: html } = await istemci.metinAl("GET", ADRES, { islem, basliklar: { accept: "text/html,application/xhtml+xml;q=0.9" } });
  const tablo = tabloSatirlari(html, ["CLOUT number", "Case title", "Articles", "Jurisdiction"]);
  if (tablo === null) throw new AdaptorHatasi("ayristirma_kaymasi", "tablo_yok");
  if (tablo.satirlar.length < ASGARI_SATIR) throw new AdaptorHatasi("ayristirma_kaymasi", "kisa_liste");

  let eksik = false;
  const kararlar = new Map<number, Karar>();
  for (const satir of tablo.satirlar) {
    const [no, ad, madde, ulke] = tablo.sutunlar.map((i) => satir[i]!) as [string, string, string, string];
    if (!/^\d{1,5}$/.test(no)) eksik = true;
    if (!(Number(no) > 0)) continue; // numarasız karar
    const yazi = madde.replaceAll("а", "a").replace(/^(?:CISG|Art\.)\s+/, ""); // Kiril «а» bir satırda var
    const taninan = yazi.length < 1000 && yazi.replace(MADDE_YAZISI, "") === "";
    const ulkesi = /^(?:other)?$/i.test(ulke) ? "ülkesi yazmıyor" : ULKE_ADI.get(katla(ulke));
    eksik ||= !taninan || ulkesi === undefined;
    const karar = kararlar.get(Number(no)) ?? { no: Number(no), kayitlar: [], belgeler: new Set() };
    karar.kayitlar.push({ ulke: ulkesi ?? "ülkesi okunamadı", yazi: !taninan ? "okunamadı" : /\d/.test(yazi) ? yazi : "yazmıyor", maddeler: maddeleriOku(taninan ? yazi : ""), gun: adGunu(ad) });
    kararlar.set(karar.no, karar);
  }
  for (const [href, no] of htmlBaglantilariSinirli(html, null, (h) => BELGE.test(h))) kararlar.get(Number(no))?.belgeler.add(BELGE.exec(href)![1]!);
  const uyarilar = tablo.satirlar.length < OLAGAN_SATIR ? ["satir_sayaci_uyusmuyor", "sorgu_dar_olabilir"] : [];
  if (eksik) uyarilar.push("ayristirma_kaymasi_olasi");
  return { kararlar: [...kararlar.values()].sort((a, b) => b.no - a.no), uyarilar };
}

function ogeKur({ no, kayitlar, belgeler }: Karar): ResmiVeri {
  const birlestir = (alan: "ulke" | "yazi"): string => [...new Set(kayitlar.map((k) => k[alan]))].join(" / ");
  return ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${no}`,
    kurum: "BM Uluslararası Ticaret Hukuku Komisyonu (UNCITRAL)",
    veri_turu: VERI.tur,
    tarih: kayitlar.length === 1 ? kayitlar[0]!.gun : null,
    baslik: kirp(`CLOUT ${no} (${birlestir("ulke")}), CISG maddeleri: ${birlestir("yazi")}`, 599),
    metin_durumu: "verilmiyor",
    resmi_link: belgeler.size === 1 ? `https://docs.un.org/${[...belgeler][0]!}` : ADRES,
    bilgi: kayitlar.length === 1 ? {} : { tekrar: `bu numara listede ${kayitlar.length} kez yazıyor, ayrı kararlar olabilir; resmî belgeden doğrulayın` },
  });
}

// --- sorgu -----------------------------------------------------------------------------------------------------------

/** Süzgeç olmayan, listenin kendisini anlatan sözler. */
const GENEL_SOZ = /^(?:cisg|clout|uncitral|viyana|vienna|convention|md|n[or]|ve|(?:ve)?ya(?:hut)?|or|il[ae]|d[ae]|sayili|icin|hakkinda|ilgili|gore|olan|the|of|on|and|(?:sozlesme|satim|satis|mal|uluslararasi|yabanci|karar|mahkeme|case|dava|madde|art|fikra|numara|tarih|yil|ulke).*)$/;

/** Açıkça madde diye yazılmış sayı: `madde 39`, `CISG m. 39`, `39. madde`. */
const ACIK_MADDE = /\b(?:cisg|md?|madde[a-z]*|art[a-z]*)[\s.:]*(\d+)|(?<![\d./(])(\d+)[\s.]*(?:[iu]?nc[iu]\s*)?m(?:adde[a-z]*|d)?\b(?!\.?\s*\d)/g;

/** `35 numaralı karar`, `1 ve 35 sayılı kararlar`, `35 no mahkeme kararı`: 101'in altındaki sayı da karar numarasıdır. */
const NUMARALI_KARAR = /(?<![\d./(])((?:(?<!\b(?:cisg|md?|madde[a-z]*|art[a-z]*)[\s.:]*)(?:\d\d?|10[01])\s*(?:,|ve(?:ya)?|ya da)\s*)*(?:\d\d?|10[01]))\s*(?:numarali|sayili|no\.?lu|no(?![a-z])\.?)\s*(?:(?!madde)[a-z]+\s+)?(?:karar|dava|case)/g;
/** `karar 45 ve 120`: söz başta, numaralar ardında sıralı. `120 U 7` dosya numarasıdır. */
const KARAR_LISTESI = /\b(?:case|karar(?:lar)?|dava(?:lar)?)(?![a-z])[\s.:#]*(?:(?:n[or]|numara[a-z]*)(?![a-z])[\s.:#]*)?((?:\d{1,5}\s*(?:,|ve(?:ya)?|ya da|and|or)\s*)+\d{1,5})(?![\d(/]|\.\d|\s*[a-z]{1,2}\s*\.?\s*\d|\s*\.?\s*m(?:adde[a-z]*|d)?\b)/g;
const VEYA = /\b(?:(?:ve)?ya(?:hut)?|or)\b/;

/** `maddeler`: her gruptan biri geçmelidir. `ayri`: ülke ile madde «veya»yla ayrılmış, biri yeter. `kuskulu`: sorguda mahkemenin dosya numarası olabilecek sayı var. */
type Sorgu = { nolar: Set<number>; yillar: Set<string>; ulkeler: Set<string>; maddeler: string[][]; ayri: boolean; konu: boolean; kuskulu: boolean; belirsiz: boolean };

function sorguOku(metin: string): Sorgu {
  const [nolar, yillar, ulkeler] = [new Set<number>(), new Set<string>(), new Set<string>()];
  const al = (s: string, kalip: RegExp, isle: (e: string) => unknown): string => s.replace(kalip, (_, e: string) => (isle(e), " "));
  let s = al(katla(metin), ULKE_SOZU, (ad) => ulkeler.add(ULKE_ADI.get(ad)!));
  s = al(s, /\bclout[\s.:#]*(?:(?:case|karar|dava|n[or]|numara[a-z]*)(?![a-z])[\s.:#]*)*(\d{1,5})(?![\d(/]|\s*\.?\s*m(?:adde[a-z]*|d)?\b(?!\.?\s*\d))/g, (no) => nolar.add(Number(no)));
  s = al(s, /(?<![\d./(])((?:19[89]|20\d)\d)(?![\d/])/g, (yil) => yil !== "1980" && yillar.add(yil)); // 1980: Sözleşme'nin kendi yılı
  // `karar 45`: 101'in altındaki sayı da karar numarasıdır, ama mahkemeninki olabilir. Büyüğü aşağıda okunur.
  const kucukler: number[] = [];
  const siralanan: number[] = [];
  s = s.replace(KARAR_LISTESI, (yazi, liste: string) => {
    const sirali = liste.match(/\d+/g)!.map(Number);
    if (sirali.every((no) => no <= SON_MADDE)) return yazi; // `karar 45, 74`: 74 madde de olabilir
    siralanan.push(...sirali);
    return " ";
  });
  s = al(s, /\b(?:case|karar|dava)(?![a-z])[\s.:#]*(?:(?:n[or]|numara[a-z]*)(?![a-z])[\s.:#]*)?(\d\d?|10[01])(?![\d(/]|\.\d|\s*\.?\s*m(?:adde[a-z]*|d)?\b(?!\.?\s*\d))/g, (no) => kucukler.push(Number(no)));
  const ilk = kucukler.length;
  kucukler.push(...siralanan);
  s = al(s, NUMARALI_KARAR, (nolari) => kucukler.push(...nolari.match(/\d+/g)!.map(Number)));
  const acik = [...s.matchAll(ACIK_MADDE)].map((e) => Number(e[1] ?? e[2]));
  if (acik.some((no) => no > SON_MADDE)) throw new AdaptorHatasi("indeks_yok", "madde_yok_son_madde_101");
  const sayilar: number[] = []; // `159/94` ve `12.07.2005` tam sayı değildir
  s = al(s, /(?<!\d[./]?|\()(\d[\d./]*[./]\d\d[\d./]*|(?!10[01](?!\d))\d{3,})/g, (n) => sayilar.push(Number(n)));
  const veya = s.split(VEYA).filter((yan) => /[\d(]/.test(yan)).length > 1; // «ya da» da; `Almanya veya CISG 39, 74`te maddeleri ayırmaz
  // `Almanya veya CISG 39`. «Veya» konu sözlerini bağlıyorsa (`Almanya, satıcı veya alıcı, CISG 74`) ya da bir yanda ülke de madde de varsa (`Almanya 39 veya 43`) ülke süzgeçtir.
  const ayri = katla(metin).replace(ULKE_SOZU, "\0").split(VEYA).every((yan) => !/\0.*\d|\d.*\0/s.test(yan));
  s = s
    .replace(/(\d{1,3})\s*\.?\s*(?:m[a-z]*\s*)?f(?:ikra[a-z]*)?\.?\s*(\d{1,2})(?!\d)/g, "$1($2)") // m. 35 f. 2
    .replace(/(\d{1,3})\s*\.?\s*m[a-z]*\s*(\d{1,2})\s*\.?\s*f(?:ikra[a-z]*)?(?![a-z])/g, "$1($2)"); // 35. maddenin 2. fıkrası
  const konu = (s.match(/[a-z]{2,}/g) ?? []).some((soz) => !GENEL_SOZ.test(soz));
  const gruplar: string[][] = [];
  const kalan = s.replace(/(?<![\d./(])(\d+)\s*(?:[-–]|to|ila)\s*(\d+)(?!\d|[./]\d|\()/g, (aralik, bas, son) => (son - bas > 0 ? (gruplar.push([...maddeleriOku(`${bas}-${son}`)]), ";") : aralik));
  gruplar.push(...[...maddeleriOku(kalan, true)].map((m) => [m]));
  let maddeler = veya && gruplar.length > 0 ? [gruplar.flat()] : gruplar;
  let kuskulu = kucukler.length > 0;
  if (sayilar.length > 0) {
    // Yalnız `clout` sözüyle ya da yalın yazılan sayı kesin CLOUT numarasıdır; konu ya da madde yanındaki sayı hiç sayılmaz.
    const numara = !konu && maddeler.length === 0 && sayilar.every(Number.isInteger);
    if (numara) for (const no of [...sayilar, ...kucukler.slice(ilk)]) nolar.add(no); // `120 ve 45 sayılı karar`
    else if (acik.length === 0) maddeler = []; // `7 U 4418`: 7 de madde değildir
    kuskulu ||= !numara || /[a-z]/.test(s);
  } else for (const no of kucukler) nolar.add(no); // `dava 7 U 4418`: 7 karar numarası değildir
  return { nolar, yillar, ulkeler, maddeler, ayri: ayri && !konu && ulkeler.size > 0 && maddeler.length > 0, konu, kuskulu, belirsiz: konu || kuskulu || (veya && /\d\)? *(?:ve|and) [^\d;]{0,9}\d/.test(s)) };
}

async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (govde["kimlik"] !== undefined) return getir(istemci, govde, "ara");
  const { nolar, yillar, ulkeler, maddeler, ayri, konu, kuskulu, belirsiz } = sorguOku(typeof govde["metin"] === "string" ? govde["metin"] : "");
  const { kararlar, uyarilar } = await listeOku(istemci, "ara");

  const uyar = (k: Kayit): boolean =>
    Number(ulkeler.size === 0 || ulkeler.has(k.ulke)) + Number(maddeler.every((grup) => grup.some((m) => k.maddeler.has(m)))) >= (ayri ? 1 : 2) && (yillar.size === 0 || yillar.has(k.gun?.slice(0, 4) ?? ""));
  const uyan = kararlar.filter(({ no, kayitlar }) => (nolar.size === 0 || nolar.has(no)) && kayitlar.some(uyar));
  const [bos, suzulmedi] = [uyan.length === 0, uyan.length === kararlar.length];
  const yokDenemez =
    bos && uyarilar.length > 0 ? "liste_eksik_okundu"
    : kuskulu && (bos || suzulmedi) ? "sayi_clout_numarasi_olmayabilir"
    : konu && suzulmedi ? "konu_listede_yazmiyor"
    : bos && yillar.size > 0 ? "yil_cogu_kararda_yazmiyor"
    : null;
  if (yokDenemez !== null) throw new AdaptorHatasi("indeks_yok", yokDenemez);

  const bas = ((typeof govde["sayfa"] === "number" ? govde["sayfa"] : 1) - 1) * SAYFA_BOYU;
  if (bas > 0 && bas >= uyan.length) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
  return AramaSonucu.parse({
    ogeler: uyan.slice(bas, bas + SAYFA_BOYU).map(ogeKur),
    toplam: uyan.length,
    uyarilar: [...uyarilar, ...(yillar.size > 0 || (!bos && [...nolar].some((no) => !kararlar.some((k) => k.no === no))) ? ["sorgu_dar_olabilir"] : []), ...(belirsiz ? ["eslesme_belirsiz"] : [])],
  });
}

/** Metin yoktur: kararın künyesi, tek ögeli liste olarak. */
async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>, islem = "getir"): Promise<AramaSonucu> {
  const kimlik = govde["kimlik"];
  if (typeof kimlik !== "string" || !veriKimligiMi(VERI, kimlik)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  const { kararlar, uyarilar } = await listeOku(istemci, islem);
  const karar = kararlar.find(({ no }) => kimlik === `${KAYNAK}:${no}`);
  if (karar === undefined) throw uyarilar.length > 0 ? new AdaptorHatasi("indeks_yok", "liste_eksik_okundu") : new AdaptorHatasi("http_404", "kayit_yok");
  return AramaSonucu.parse({ ogeler: [ogeKur(karar)], toplam: 1, uyarilar });
}

// `tarih` beklenmez: listede tarih sütunu yoktur.
export const cloutAdaptoru: Adaptor = { kimlik: KAYNAK, islemler: { ara, getir: (istemci, govde) => getir(istemci, govde) }, kanaryaAlanlari: () => ["baslik"] };
