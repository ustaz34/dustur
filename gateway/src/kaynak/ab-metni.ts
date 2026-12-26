// AB işleminin HTML'i → bölümleri işaretli düz metin (Tur 22; düzeni `resmi-veri/ab-bolumleri.ts` okur). ÖLÇÜLDÜ (26 Aralık 2026, CELLAR'ın yedi metni): üç düzen var.
// - Resmî Gazete metni: `oj-ti-art`, `oj-sti-art` sınıfları; bölümün yeri kimliktedir (`art_17`, `anx_III`, `pbl_1`, `fnp_1`).
// - Birleştirilmiş metin: `title-article-norm`, `stitle-article-norm`; aynı kimlikler, giriş gerekçesi yok. Değişiklik işaretleri (`►M2`, `▼B`) atılır.
// - Eski HTML (95/46): sınıf ve kimlik yok; başlık, satırın kendisinden tanınır.
//
// Tek geçiştir, geriye bakan düzenli ifade yoktur: 1,26 MB'lık 2024/1689 da makul sürede okunmalıdır. Numara hücresi (`(a)`, `47`) ardından gelen satırla birleşir; hücreleri birer satır olan tablo satırı ` | ` ile yazılır.

import { tekSatir } from "../metin-kesimi";
import { abBolumleri, EK_VERILMEDI, type AbBolumu } from "../resmi-veri/ab-bolumleri";
import { htmlMetne } from "./html";

const SATIR_ICI: ReadonlySet<string> = new Set("a abbr b cite em font i small span strong sub sup u".split(" "));
const ATLANAN: ReadonlySet<string> = new Set(["head", "script", "style"]);
/** Tek başına duran numara ya da çizgi: `(a)`, `1.`, `(47)`, `8.1`, `—`. */
const ISARET = /^(?:\(?[0-9]{1,3}[a-z]{0,2}[.)]|\([0-9a-zA-Z]{1,5}\)|[ivxlc]{1,5}[.)]|[a-zA-Z][.)]|[0-9]{1,2}(?:\.[0-9]{1,2})+\.?|[—–•-])$/;
const DEGISIKLIK_IMI = /[►▼]\s?(?:[ABCM][0-9]{0,3}(?![0-9\p{L}]))?|◄/gu;
const ESKI_MADDE = /^(?:Article [0-9]{1,4}[a-z]{0,2}|Sole Article)$/i;
const ESKI_BOLUM = /^(?:TITLE|CHAPTER|SECTION|PART) [IVXLC0-9A-Z]{1,7}$/i;
/** Adı aynı satırda olan bölüm: `CHAPTER II GENERAL RULES ON …` (95/46). Küçük harf taşıyan satır cümledir. */
const ADLI_BOLUM = /^((?:TITLE|CHAPTER|SECTION|PART) (?:[IVXLC]{1,7}|[0-9]{1,2}[A-Z]?|[A-Z])) (?:[–—-] )?(\P{Ll}{3,150})$/u;
/** Ekin başlık satırı: `ANNEX`, `Annex III`, `ANNEX I LIST OF …`; cümle (`ANNEX I is amended as follows:`) değil. */
const EK_SATIRI = /^(?:ANNEX(?![\p{L}\p{N}])[^.:;,]{0,90}|Annex(?: [IVXLC]{1,7}[a-z]?| [0-9]{1,3}| [A-Z])?)$/u;
/** Birleştirilmiş metinde silinen bendin yeri (`▼M2 —————`). */
const SILINMIS = /^[—–]{3,}$/;
/** Eski düzende başlığın ardındaki satır ad mıdır: kısa, büyük harfle başlar, cümle gibi bitmez. */
const adGibi = (s: string): boolean => s.length <= 120 && /^\p{Lu}/u.test(s) && !/[.:;,]$/.test(s) && !ESKI_MADDE.test(s) && !ESKI_BOLUM.test(s);

const varlik = new Map<string, string>([["&nbsp;", " "], ["&#160;", " "], ["&amp;", "&"], ["&lt;", "<"], ["&gt;", ">"], ["&quot;", '"']]);
/** Karakter başvuruları; tanınmayanı ortak HTML çözücü okur. */
const coz = (s: string): string =>
  !s.includes("&") ? s : s.replace(/&#?[0-9a-zA-Z]{1,31};/g, (b) => {
    if (!varlik.has(b)) varlik.set(b, htmlMetne(b) || " ");
    return varlik.get(b)!;
  });

const oznitelik = (etiket: string, ad: string): string => {
  const bas = etiket.indexOf(` ${ad}=`) + ad.length + 2;
  const tirnak = etiket[bas]!;
  return bas < ad.length + 2 || (tirnak !== '"' && tirnak !== "'") ? "" : etiket.slice(bas + 1, etiket.indexOf(tirnak, bas + 1));
};

export const abGovdeTamMi = (html: string): boolean => /<\/html>\s*$/i.test(html.slice(-200));
/** İlk ek kabından öncesi; kap yoksa `null`. Ek kabı kimliğiyle açık kalır: ekler kimlikli düzende sözünden tanınmaz. Düzenli ifade koşulmaz (gövde 12 MB olabilir). */
export function abEksiz(html: string): string | null {
  const bas = html.lastIndexOf("<", html.indexOf(' id="anx_'));
  return html.includes(' id="anx_') && bas > 0 ? `${html.slice(0, bas)}<div id="anx_0"></div></html>` : null;
}

/** Metin; gövde yarımsa (kapanış etiketi yok) `null`. */
export function abMetniOku(html: string): string | null {
  if (!abGovdeTamMi(html)) return null;
  const sinifli = /class="(?:oj-)?(?:ti-art|title-article-norm|doc-ti|title-doc-first)"/.test(html);
  const kimlikli = / id=["']art_/.test(html);
  const ekKimlikli = / id=["']anx_/.test(html);
  const satirlar: string[] = [];
  let [satir, bekleyen, sinif, atla] = ["", "", "", ""];
  /** Açılan kimliğin ilk satırı başlıktır. */
  let acilan: "" | "art" | "anx" = "";
  /** Son satır adı beklenen bir başlık. */
  let adBekler: "" | "madde" | "bolum" | "ek" = "";
  let [ekte, notlarda, giriste, sonda, basladi] = [false, false, false, false, false];
  const tablolar: { bas: number; hucreler: number[] }[] = [];

  const birak = (): void => {
    if (bekleyen !== "") satirlar.push(bekleyen);
    bekleyen = "";
  };
  const baslikYaz = (duzey: "#" | "##", metin: string, bekle: typeof adBekler): void => {
    birak();
    satirlar.push("", `${duzey} ${metin}`);
    adBekler = bekle;
    [ekte, notlarda, giriste, basladi] = [bekle === "ek", false, metin === "Preamble", true];
  };
  /** Ekin içindeki `PART A` eki bölmez. */
  const bolumYaz = (metin: string): void => {
    if (!ekte) return baslikYaz("#", metin, "bolum");
    birak();
    satirlar.push(`### ${metin}`);
  };
  const adYaz = (metin: string): void => {
    satirlar[satirlar.length - 1] += `${satirlar.at(-1)!.includes(" — ") ? " " : " — "}${metin}`;
  };

  const bitir = (): void => {
    if (satir === "") return;
    let t = tekSatir(coz(satir).replace(DEGISIKLIK_IMI, " ")).replace(/\( ([0-9*]{1,3}) \)/g, "($1)");
    if (SILINMIS.test(t) && /[►▼]/.test(satir)) t = "[bu bent bu sürümde silinmiş]";
    satir = "";
    if (t === "") return;
    const s = sinif;
    const beklenen = adBekler;
    adBekler = "";
    if (acilan === "anx") {
      acilan = "";
      return baslikYaz("##", /^ANNEX(?![\p{L}\p{N}])/iu.test(t) ? t : `ANNEX — ${t}`, "ek"); // `List of persons` da ektir: yeri kimliktedir
    }
    if (sinifli) {
      if (EK_SATIRI.test(t) && (!ekKimlikli || s === "doc-ti" || s.includes("annex"))) return baslikYaz("##", t, "ek");
      if ((s === "ti-art" || s === "title-article-norm") && (acilan === "art" || (!kimlikli && !/^[‘“"']/.test(t)))) {
        acilan = "";
        return baslikYaz("##", t, "madde");
      }
      if (s === "ti-section-1" || s === "title-division-1") return bolumYaz(t);
      if ((beklenen === "madde" && (s === "sti-art" || s === "stitle-article-norm")) || (beklenen === "bolum" && (s === "ti-section-2" || s === "title-division-2")) || (beklenen === "ek" && (s === "doc-ti" || /^(?:title-annex|ti-annex)/.test(s)))) {
        adYaz(t);
        adBekler = beklenen === "ek" ? "ek" : "";
        return;
      }
      // Maddenin ortasında da dipnot olabilir (değişiklik maddesi): yalnız son bölümden sonrakiler ayrılır.
      if (((s === "note" && sonda) || s === "footnote") && !ekte && !notlarda) {
        baslikYaz("##", "Notes", "");
        notlarda = true;
      }
      if (s === "ti-grseq-1" || /^title-gr-seq/.test(s)) {
        birak();
        satirlar.push(`### ${t}`);
        return;
      }
    } else {
      if (ESKI_MADDE.test(t)) return baslikYaz("##", t, "madde");
      if (ESKI_BOLUM.test(t)) return bolumYaz(t);
      const adli = ADLI_BOLUM.exec(t);
      if (adli !== null) return bolumYaz(`${adli[1]} — ${adli[2]}`);
      if (EK_SATIRI.test(t)) return baslikYaz("##", t, "ek");
      if (beklenen !== "" && adGibi(t)) return adYaz(t);
    }
    // Yerini kimlikle bildirmeyen düzende giriş ve son bölüm sözünden tanınır.
    if (!basladi && satirlar.length > 0 && /^(?:THE [A-Z ,]*(?:COMMISSION|COUNCIL|PARLIAMENT|COMMUNIT)|Having regard)/.test(t)) baslikYaz("##", "Preamble", "");
    if (!sonda && !giriste && !ekte && /^Done at /.test(t)) {
      sonda = true;
      baslikYaz("##", "Final part", "");
    }
    if (ISARET.test(t)) {
      bekleyen = bekleyen === "" ? t : `${bekleyen} ${t}`;
      return;
    }
    satirlar.push(bekleyen === "" ? t.replace(/^#/, "\\#") : `${bekleyen} ${t}`);
    bekleyen = "";
  };

  for (let i = 0; i < html.length; ) {
    const ac = html.indexOf("<", i);
    if (ac < 0) break;
    if (ac > i && atla === "") satir += html.slice(i, ac);
    if (html.startsWith("<!--", ac)) {
      const son = html.indexOf("-->", ac + 4);
      if (son < 0) break;
      i = son + 3;
      continue;
    }
    const kapat = html.indexOf(">", ac + 1);
    if (kapat < 0) break;
    i = kapat + 1;
    const etiket = html.slice(ac + 1, kapat);
    const kapanis = etiket.startsWith("/");
    const ad = /^\/?([a-zA-Z][a-zA-Z0-9]*)/.exec(etiket)?.[1]?.toLowerCase() ?? "";
    if (atla !== "") {
      if (kapanis && ad === atla) atla = "";
      continue;
    }
    if (ad === "" || SATIR_ICI.has(ad)) continue;
    bitir();
    const kimlik = kapanis ? "" : oznitelik(etiket, "id");
    if (/^art_[^.]*$/.test(kimlik)) acilan = "art";
    else if (/^anx_[^.]*$/.test(kimlik)) acilan = "anx";
    else if (kimlik === "pbl_1") baslikYaz("##", "Preamble", "");
    else if (kimlik === "fnp_1") {
      baslikYaz("##", "Final part", "");
      sonda = true;
    }
    if (ATLANAN.has(ad)) {
      if (!kapanis && !etiket.endsWith("/")) atla = ad;
    } else if (ad === "p" || ad === "div") {
      sinif = kapanis ? "" : (oznitelik(etiket, "class").split(" ")[0] ?? "").replace(/^oj-/, "");
    } else if (ad === "tr") {
      if (!kapanis) tablolar.push({ bas: satirlar.length, hucreler: [] });
      else {
        const t = tablolar.pop();
        birak();
        if (t !== undefined && t.hucreler.length > 1) {
          const sayilar = t.hucreler.map((n, k) => n - (t.hucreler[k - 1] ?? t.bas));
          const satir1 = satirlar.slice(t.bas);
          if (sayilar.every((n) => n <= 1) && satir1.length > 1 && !satir1.some((x) => x.startsWith("#") || x === "")) satirlar.splice(t.bas, satir1.length, satir1.join(" | "));
        }
      }
    } else if ((ad === "td" || ad === "th") && kapanis) tablolar.at(-1)?.hucreler.push(satirlar.length);
  }
  bitir();
  birak();
  return satirlar.join("\n").trim();
}

// --- kişi listesi ----------------------------------------------------------------------------------------------------

const YAPTIRIM = /restrictive measures|certain persons|persons and entities|al[- ]qaida|taliban|\bISIL\b|\bfreez\w* (?:of )?(?:\w+ )?funds|\bfunds? freez|measures to combat terrorism|\b(?:restrict|interrupt|reduc)[^\n]{0,60}\beconomic (?:and financial )?relations/i;
const ATAMA = /\bappointing\b|\b(?:on|concerning|regarding) the (?:appointment|nomination)(?: and replacement)? of\b|\breplacement of (?:[\w-]+ ){0,3}(?:members?(?! states?\b)|president|judges?)\b|\blist of (?:the )?members of (?:[\w-]+ ){0,5}(?:committee|board|panel|group|tribunal)\b|\b(?:extending|terminating|renewing) the (?:mandate|term of office) of\b|\b(?:renewal|extension) of the (?:mandate|terms? of office)\b|\b(?:replacing|nominating|electing|designating) (?:[\w-]+ ){0,3}(?:members?(?! states?\b)|president|judges?)\b|\bwaiver of (?:the )?(?:parliamentary )?immunity\b/gi;
/** Atama sözünün hemen önünde durup onu yöneten kural sözü: `rules on the appointment of`, `procedures for appointing`. Başlığın başka yerindeki `laying down` ya da `rules` muaf tutmaz. */
const KURALI = /\b(?:rules|procedures?)(?: (?:on|for|concerning|regarding|governing))?\s*$/i;
const KUNYE = /date of birth|\bDOB\b|\bborn\b|passport|national identification/i;
const KUNYE_DEGERI = /(?:date of birth|\bDOB\b|\bborn\b(?! (?:(?:on or )?(?:before|after)|between|prior)\b))[^\n]{0,40}?(?:19[2-9][0-9]|200[0-9])|(?:passport|identification) (?:no|number)[^\n]{0,20}[0-9]{5}/i;
const TABLODA_GUN = /[0-9]{1,2}[./][0-9]{1,2}[./]19[2-9][0-9]/g;
/** Yaptırım işleminin maddesinde kişi sayan cümle; adın kendisi aranmaz, büyük harfli her söz kapalı listeden geçer (`sozKapali`). */
const KISI_IZI = /(?:entry|entries) (?:for|concerning|relating to)|following (?:natural |legal )?(?:persons?|names?|entr(?:y|ies))(?!\p{L})/iu;
/** Yaptırım maddesinde büyük harfle yazılabilen sözlerin tamamı: kurum, belge, ülke, tanımlı terim. Kişi adı olabilecek söz buraya yazılmaz; yalnız belirli bir öbekte geçiyorsa `OBEK`e girer. */
const ADSIZ: ReadonlySet<string> = new Set(
  ("European Union Commission Parliament Council Member Members State States Representative Foreign Affairs Security Policy United Nations Regulation Regulations Directive Directives Decision Decisions Implementing Delegated Joint " +
    "Position Treaty Treaties Article Articles Annex Annexes Chapter Section Title Community Communities Economic Committee Sanctions Resolution Resolutions Convention Protocol Agreement Memorandum Association Fundamental Rights Customs Nomenclature Secretariat Assembly Internet " +
    "Republic Democratic People's Islamic Federation Kingdom Government Russia Russian Ukraine Crimea Sevastopol Donetsk Luhansk Kherson Zaporizhzhia Belarus Moldova Türkiye Turkey Syria Syrian Iraq Iran Libya Lebanon Yemen Somalia Sudan Eritrea Ethiopia Congo Burundi " +
    "Zimbabwe Guinea Guinea-Bissau Haiti Nicaragua Venezuela Afghanistan Myanmar Burma Korea Tunisia Egypt Bosnia Herzegovina Serbia Kosovo Switzerland Norway Iceland Liechtenstein Taliban Al-Qaida Da'esh ISIL EU EC EEC UN CFSP CN ID Euratom").split(" "),
);
/** Cümle başında büyük harfle yazılan olağan sözler. */
const OLAGAN: ReadonlySet<string> = new Set(
  ("a an the this these those that it they there in on at by for from with within without where when whereas while if no not any all each every such as to or and unless until once only following upon after before under pursuant notwithstanding however provided " +
    "including paragraph paragraphs point points subparagraph subject its their natural legal person persons entities funds assets economic resources actions nothing information payment payments claims claim authorisation authorisations definitions definition scope freezing " +
    "prohibition prohibitions exemption exemptions derogation derogations reporting penalties application entry implementation amendment amendments liability notification notifications jurisdiction final general exchange cooperation competent designation listing publication review repeal " +
    "financial technical trade measures obligations circumvention failure transfer transfers services goods processing personal addressees").split(" "),
);
const AY = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
/** Tek başına ad olabilecek, yalnız bu öbekte ad sayılmayan sözler: tarih, Resmî Gazete ve sayı kısaltması, kurum ve belge adı. */
const OBEK = new RegExp(`(?<!\\p{L})(?:[0-9]{1,2} ${AY}(?: [0-9]{4})?|${AY} [0-9]{4}|OJ [LC](?=,? [0-9])|No(?= ?[0-9])|Court of Justice|Central (?:Bank|Securities Depositor(?:y|ies))|Economic Area|Official Journal|High Representative|Common(?= (?:Foreign|Position|Military))|Military List|Combined Nomenclature|Customs Code|Joint Action|Charter of|Black Sea|South Sudan|Central African)(?!\\p{L})`, "gu");
const CUMLE_BASI = /(?:^|\n|[.;:?!)—|] ?|[‘“"'«(])$/;
/** Büyük harf taşıyan söz kapalı listede mi (tümü büyükse ilk harfi büyük hâli)? */
const sozKapali = (ham: string, basta: boolean): boolean => {
  const soz = ham.replaceAll("’", "'").replace(/'s$|['-]+$/i, "");
  return /^X{0,3}(?:IX|IV|V?I{0,3})$/.test(soz) || ADSIZ.has(soz) || (soz === soz.toUpperCase() && ADSIZ.has(soz.charAt(0) + soz.slice(1).toLowerCase())) || (basta && OLAGAN.has(soz.toLowerCase()));
};
/** Yaptırım maddesi kişi adı taşıyor olabilir mi? Ad aranmaz: Latin dışı harf ya da kapalı listede olmayan büyük harfli tek söz yeter. */
const adGecerMi = (govde: string): boolean => {
  if (KISI_IZI.test(govde) || KUNYE_DEGERI.test(govde) || /(?!\p{Script=Latin})\p{L}/u.test(govde)) return true;
  const metin = govde.replace(OBEK, "0");
  return [...metin.matchAll(/\p{L}[\p{L}\p{M}'’-]*/gu)].some((e) => /\p{Lu}|\p{Lt}/u.test(e[0]) && !sozKapali(e[0], CUMLE_BASI.test(metin.slice(Math.max(0, e.index - 2), e.index))));
};
/** Eki tanınmamış belgede ekin başladığı satır: son maddeye yapışmış olabilir. */
const EK_IZI = /^(?:(?:annex|appendix|attachment|enclosure|schedule)(?!\p{L})(?:[^\n]{0,160}[^\n.;:,])?|list of [^\n]{0,160}[^\n.;,])$/imu;
const ANNEX_SATIRI = /^ANNEX(?!\p{L})/mu;
/** Kişi listesi diye adlanan satır (`List of arbitrators`): künye yazmasa da ek kapanır. */
const LISTE_ADI = /^[^\n]{0,60}\blist of (?:[\p{L}-]+ ){0,3}(?:persons|individuals|members|arbitrators|candidates)\b[^\n.;:]{0,120}:?$/imu;

/** Verilmeyen bölümün yeri; girişte gerekçelerin sayısı da yazar (`ab-bolumleri.ts` okur). */
const kapali = (b: AbBolumu, govde: string): string => {
  const sayi = b.tur === "giris" ? (govde.match(/^\([0-9]{1,3}\) /gm)?.length ?? 0) : 0;
  return `## ${b.ad}\n${EK_VERILMEDI}${sayi === 0 ? "" : `\n[${sayi} giriş gerekçesi var]`}`;
};

/** Atama, görev süresi uzatma ve dokunulmazlık kararı: maddeleri de kişi adı taşır, metni hiç istenmez. Atama usulünü düzenleyen işlem değildir. */
export const atamaMi = (baslik: string): boolean => [...baslik.matchAll(ATAMA)].some((e) => !KURALI.test(baslik.slice(0, e.index)));

/** Bölüm kişilerin künyesini mi listeliyor? Yalnız sözün geçmesi yetmez: form da «date of birth» yazar. */
const kisiListesiMi = (bolum: string): boolean => KUNYE_DEGERI.test(bolum) || (KUNYE.test(bolum) && (bolum.match(TABLODA_GUN)?.length ?? 0) >= 3);

export type Kisisiz = { metin: string; /** Verilmeyen bölümlerin adı; belgenin kendi sözü (kişi adı olabilir) yazılmaz. */ cikan: string[] };

/** Kişi listeleyen bölümler çıkarılmış metin; atama kararında ve verilebilir maddesi olmayan yaptırım işleminde `null` (hiç verilmez). `baslik`: künyedeki başlık. */
export function kisisiz(metin: string, baslik: string): Kisisiz | null {
  const bolumler = abBolumleri(metin).filter((b) => b.tur !== "hukum");
  const onu = metin.slice(0, bolumler[0]?.bas).trim();
  const ad = `${baslik}\n${onu.slice(0, 3_000)}`;
  if (atamaMi(ad)) return null;
  const ilkEk = bolumler.findIndex((b) => b.tur === "ek");
  const ekler = ilkEk < 0 ? bolumler.length : ilkEk; // ilk ekten sonraki her bölüm (ekteki anlaşmanın maddeleri de) ekin parçasıdır
  if (!YAPTIRIM.test(ad)) return olaganMetin(metin, baslik, onu, bolumler, ekler);
  return ilkEk < 0 && ANNEX_SATIRI.test(metin) ? null : yaptirimMetni(metin, baslik, onu, bolumler, ekler);
}
const duz = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Bölümün başlık satırından sonrası. */
const ici = (govde: string): string => govde.slice(govde.indexOf("\n") + 1 || govde.length);

/** Yaptırım işleminde izin listesi: belgenin başlığı ve eklerden önceki, kişi izi taşımayan maddeler. Tanınmayan her şey dışarıda kalır. */
function yaptirimMetni(metin: string, baslik: string, onu: string, bolumler: readonly AbBolumu[], ekBasi: number): Kisisiz | null {
  let ekler = ekBasi;
  const verilen = [baslik];
  const maddeler: string[] = [];
  const oburleri = new Set<string>();
  let kalan = 0;
  if (duz(onu).replace(duz(baslik), "").trim() !== "") oburleri.add("belgenin başı");
  for (const [i, b] of bolumler.entries()) {
    const govde = metin.slice(b.bas, b.son).trim();
    if (b.tur === "madde" && i < ekler) {
      const ekli = EK_IZI.test(ici(govde));
      if (ekli) ekler = i + 1; // tanınmayan ek burada başlıyor: sonrası onundur
      const temiz = !ekli && !adGecerMi(govde);
      verilen.push(temiz ? govde : kapali(b, govde));
      if (temiz) kalan += 1;
      else maddeler.push(b.ad);
    } else {
      if (b.tur === "ek" || b.tur === "giris") verilen.push(kapali(b, govde));
      oburleri.add(i >= ekler ? "ekler" : b.tur === "giris" ? "giriş gerekçeleri" : "öbür bölümler");
    }
  }
  return kalan === 0 ? null : { metin: verilen.join("\n\n"), cikan: [...maddeler, ...["belgenin başı", "giriş gerekçeleri", "ekler", "öbür bölümler"].filter((x) => oburleri.has(x))] };
}

/** Başka işlemde yalnız kişi künyesi listeleyen bölüm ile adı kişi listesi olan ek çıkar; ek, bir sonraki eke kadar bütündür. Eklerden önceki maddeye bakılmaz (tanınmayan ek yapışmadıysa): «national identification number» geçmesi (GDPR m. 87) bir şeyi kapatmaz. */
function olaganMetin(metin: string, baslik: string, onu: string, bolumler: readonly AbBolumu[], ekler: number): Kisisiz {
  const cikan: string[] = [];
  const verilen = [onu];
  if (kisiListesiMi(onu)) {
    cikan.push("belgenin başı");
    verilen[0] = baslik;
  }
  for (let i = 0; i < bolumler.length; ) {
    const b = bolumler[i]!;
    let son = i + 1;
    if (i >= ekler) while (son < bolumler.length && bolumler[son]!.tur !== "ek") son += 1;
    const govde = metin.slice(b.bas, bolumler[son - 1]!.son).trim();
    const ekte = i >= ekler || EK_IZI.test(ici(govde));
    i = son;
    if ((b.tur === "madde" && !ekte) || !(kisiListesiMi(govde) || (ekte && LISTE_ADI.test(govde.replace(/^#+ (?:ANNEX[^—\n]*— )?/gm, ""))))) verilen.push(govde);
    else {
      if (b.ad !== "") verilen.push(kapali(b, govde));
      cikan.push(b.tur === "giris" ? "giriş gerekçeleri" : b.ad || "öbür bölümler");
    }
  }
  return cikan.length === 0 ? { metin, cikan } : { metin: verilen.join("\n\n").trim(), cikan: [...new Set(cikan)] };
}
