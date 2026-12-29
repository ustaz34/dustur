// AİHM kararları (`sources/hudoc.yaml`, hudoc.echr.coe.int): sitenin kendi JSON araması ve belge gövdesi.
//
// - `ara({metin?, tarih_bas?, tarih_bit?})` → Türkçe metinler; sonuç sıfırsa aynı arama İngilizce ve Fransızcada bir kez daha (en çok iki istek).
// - `ara({basvuru})` → bütün diller tek istekte; Türkçe olan öne, aynı kararın öbür dilleri `es_kimlikler`e.
// - `ara({davali})` → o devletin Türkçe listesi (kanarya).
// - `getir({itemid})` → künye ve gövde, iki istek.
//
// Kullanıcının sözü sorguya yalnız tırnak içinde ve harf, rakam, boşluk, `' - / .` dışındaki her imi atılarak girer: `AND`, `:`, ayraç ve tırnak süzgeci değiştiremez.

import { aihmBaglantisi } from "../../aihm";
import { TIRNAK } from "../../arama-ifadesi";
import { AdaptorHatasi } from "../hata";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu, belgeKur, Kunye, nesneMi, temizMetin, type Belge } from "../ortak";
import { htmlMetne } from "../html";

const KAYNAK = "hudoc";
const TABAN = "https://hudoc.echr.coe.int/app/";
const SUTUNLAR = "itemid,docname,appno,kpdate,doctype,doctypebranch,article,conclusion,importance,languageisocode,ecli";
const SIRALAMA_MODELI = "11111111-0000-0000-0000-000000000000";
const BOYUT_AZAMI = 50;
const TURKCE = 'languageisocode="TUR"';
const YEDEK_DILLER = '(languageisocode="ENG" OR languageisocode="FRE")';
/** `docname`in çeviri eki: « - [Turkish Translation] by X», «… summary by X», «legal summary by X»; çizgi uzun olabilir, köşeli ek yinelenebilir. */
const CEVIRI = /\s+[-–—]\s*(?:\[[^\]]*translation\]\s*){1,3}((?:legal )?summary\s*)?(?:by (.+))?$/i;

const tirnakli = (soz: string): string => `"${soz}"`;

/** Sözler: tırnaklı öbek tek söz olur, öbürleri boşlukta bölünür. */
function sozler(metin: string): string[] {
  return [...metin.normalize("NFC").replace(TIRNAK, '"').matchAll(/"([^"]*)"|[^\s"]+/g)]
    .map((m) => (m[1] ?? m[0]).replace(/[^\p{L}\p{M}\p{N}'’\-/. ]+/gu, " ").replace(/\s+/g, " ").trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** Basın bülteni (`PR`) ve eski bildirim kayıtları karar değildir; aramada kaynakta elenir, yoksa sayfayı ve `resultcount`u doldururlar. Kimlikle getirmede eklenmez. */
const KARAR_DISI = "(NOT (doctype=PR OR doctype=HFCOMOLD OR doctype=HECOMOLD))";
function sorguKur(kosullar: readonly string[], disla = true): string {
  return ["contentsitename:ECHR", ...(disla ? [KARAR_DISI] : []), ...kosullar].join(" AND ");
}

type Sutunlar = Record<string, unknown>;
type Liste = { toplam: number; satirlar: Sutunlar[]; atlanan: string[] };

async function sorgula(istemci: KaynakIstemcisi, sorgu: string, bas: number, boyut: number, islem: string): Promise<Liste> {
  const adres = `${TABAN}query/results?${new URLSearchParams({ query: sorgu, select: SUTUNLAR, sort: "kpdate Descending", start: String(bas), length: String(boyut), rankingModelId: SIRALAMA_MODELI }).toString().replaceAll("+", "%20")}`;
  const { json } = await istemci.jsonAl("GET", adres, { islem, basliklar: { accept: "application/json" } });
  const bozuk = (): never => {
    throw new AdaptorHatasi("ayristirma", "json_bicimi");
  };
  if (!nesneMi(json) || !Number.isSafeInteger(json["resultcount"]) || !Array.isArray(json["results"])) return bozuk();
  const toplam = json["resultcount"] as number;
  // Karar biçiminde olmayan kayıt (başka kimlikli yayın, adsız satır) aramayı düşürmez: atlanır, sayılır. Hiçbiri tanınmıyorsa biçim değişmiştir.
  const satirlar: Sutunlar[] = [];
  const atlanan: string[] = [];
  for (const r of json["results"] as unknown[]) {
    const s = nesneMi(r) ? r["columns"] : null;
    if (nesneMi(s) && typeof s["itemid"] === "string" && /^00[0-9]-[0-9]{3,9}$/.test(s["itemid"]) && typeof s["docname"] === "string") satirlar.push(s);
    else atlanan.push(nesneMi(s) && typeof s["itemid"] === "string" ? s["itemid"].slice(0, 20) : "");
  }
  if (satirlar.length === 0 && toplam > bas) return bozuk();
  return { toplam, satirlar, atlanan };
}

const metinAlani = (deger: unknown): string | null => (typeof deger === "string" ? temizMetin(deger) || null : null);
const listeAlani = (deger: unknown): string[] | null => {
  const liste = metinAlani(deger)?.split(";").map((s) => s.trim()).filter((s) => s !== "");
  return liste === undefined || liste.length === 0 ? null : liste;
};

const VERENLER: Readonly<Record<string, string>> = { GRANDCHAMBER: "Büyük Daire", CHAMBER: "Daire", COMMITTEE: "Komite" };
/** `doctypebranch`in karar veren oluşum OLMAYAN değerleri. */
const VEREN_DEGIL = new Set(["ADMISSIBILITY", "CLIN", "EXECUTION", "COMMUNICATEDCASES"]);
/** `conclusion` `;` ile ayrılır ama parantez içinde de `;` geçer: yalnız parantez dışındaki ayraçtır. */
function sonucListesi(deger: unknown): string[] | null {
  const liste: string[] = [""];
  let derinlik = 0;
  for (const h of metinAlani(deger) ?? "") {
    if (h === "(") derinlik += 1;
    else if (h === ")" && derinlik > 0) derinlik -= 1;
    if (h === ";" && derinlik === 0) liste.push("");
    else liste[liste.length - 1] += h;
  }
  const dolu = liste.map((x) => x.trim()).filter((x) => x !== "");
  return dolu.length === 0 ? null : dolu;
}
/** Kaynağın belge kodu (`HEJUD`, `HFDEC`, `CLIN` …). Tanınmayan kod olduğu gibi yazılır. */
const belgeTuru = (kod: string): string => (kod.startsWith("CLIN") ? "hukuki özet" : /^H[A-Z]?DEC/.test(kod) ? "kabul edilebilirlik kararı" : /^H[A-Z]?JUD/.test(kod) ? "karar" : /^H[A-Z]?RES/.test(kod) ? "infaz kararı" : /^H[A-Z]?COM/.test(kod) ? "bildirim (karar değil)" : kod);

function kunyeKur(s: Sutunlar): Kunye {
  const itemid = s["itemid"] as string;
  const ad = temizMetin(s["docname"] as string);
  const ceviri = CEVIRI.exec(ad);
  const dil = metinAlani(s["languageisocode"]);
  const tur = metinAlani(s["doctype"]);
  const dal = metinAlani(s["doctypebranch"]);
  const veren = dal === null || VEREN_DEGIL.has(dal) ? null : (VERENLER[dal] ?? dal);
  const nolar = listeAlani(s["appno"]) ?? [];
  const belge = ceviri?.[1] !== undefined ? "hukuki özet" : tur === null ? null : belgeTuru(tur);
  const gun = /^([0-9]{4}-[0-9]{2}-[0-9]{2})(?:T|$)/.exec(metinAlani(s["kpdate"]) ?? "")?.[1] ?? null;
  const onem = Number(metinAlani(s["importance"]) ?? NaN);
  return Kunye.parse({
    tip: "karar",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${itemid}`,
    tur: "AIHM",
    mahkeme: belge === "infaz kararı" ? "Avrupa Konseyi Bakanlar Komitesi" : "Avrupa İnsan Hakları Mahkemesi",
    daire: veren,
    esas_no: nolar.join(", "),
    karar_tarihi: gun,
    resmi_link: aihmBaglantisi(itemid, dil),
    aihm: {
      dava_adi: ceviri === null ? ad : ad.slice(0, ceviri.index),
      basvuru_nolari: nolar,
      belge_turu: belge,
      karar_veren: veren,
      maddeler: listeAlani(s["article"]),
      sonuc: sonucListesi(s["conclusion"]),
      onem: Number.isInteger(onem) && onem > 0 ? onem : null,
      dil,
      ceviren: ceviri?.[2] ?? null,
      ecli: metinAlani(s["ecli"]),
    },
  });
}

/** Aynı kararın çevirileri ECLI'yi paylaşır (bir dilde iki çeviri de olabilir); ECLI'siz kayıtta tür, tarih ve numaralar eşleşir. Temsilci: tam metin özetten, sonra Türkçe, İngilizce/Fransızca, öbürlerinden önce. */
function dilleriTopla(kunyeler: readonly Kunye[]): Kunye[] {
  const gruplar = new Map<string, Kunye[]>();
  for (const k of kunyeler) {
    const a = k.aihm!;
    const anahtar = a.ecli ?? (k.esas_no === "" || k.karar_tarihi === null ? k.kimlik : JSON.stringify([a.belge_turu, k.karar_tarihi, [...a.basvuru_nolari].sort()]));
    const grup = gruplar.get(anahtar);
    if (grup === undefined) gruplar.set(anahtar, [k]);
    else grup.push(k);
  }
  const sira = (k: Kunye): number => (k.aihm!.dil === "TUR" ? 0 : k.aihm!.dil === "ENG" ? 1 : k.aihm!.dil === "FRE" ? 2 : 3);
  return [...gruplar.values()]
    .map((g) => {
      const ozet = (k: Kunye): number => (k.aihm!.belge_turu === "hukuki özet" ? 1 : 0);
      const temsil = [...g].sort((x, y) => ozet(x) - ozet(y) || sira(x) - sira(y))[0]!;
      return { ...temsil, es_kimlikler: g.filter((k) => k !== temsil).map((k) => k.kimlik) };
    })
    .sort((x, y) => Math.min(sira(x), 3) - Math.min(sira(y), 3));
}

async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const { metin, basvuru, davali, tarih_bas, tarih_bit, sayfa = 1, boyut: istenen = 10 } = govde as { metin?: string; basvuru?: string[]; davali?: string; tarih_bas?: string; tarih_bit?: string; sayfa?: number; boyut?: number };
  const boyut = Math.min(istenen, BOYUT_AZAMI);
  const uyarilar = istenen > BOYUT_AZAMI ? ["boyut_kirpildi"] : [];
  const bas = (sayfa - 1) * boyut;

  const kosullar = [
    ...(davali === undefined ? [] : [`respondent=${tirnakli(davali)}`]),
    ...sozler(metin ?? "").map(tirnakli),
    ...(basvuru === undefined ? [] : [`${basvuru.length > 1 ? "(" : ""}${basvuru.map((n) => `appno=${tirnakli(n)}`).join(" OR ")}${basvuru.length > 1 ? ")" : ""}`]),
    ...(tarih_bas === undefined || tarih_bit === undefined ? [] : [`(kpdate>="${tarih_bas}T00:00:00.0Z" AND kpdate<="${tarih_bit}T23:59:59.0Z")`]),
  ];
  if (kosullar.length === 0) throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu");

  if (basvuru !== undefined) {
    const l = await sorgula(istemci, sorguKur(kosullar), 0, BOYUT_AZAMI, "ara");
    const hepsi = dilleriTopla(l.satirlar.map(kunyeKur));
    const ogeler = hepsi.slice(bas, bas + boyut);
    // Grupların ötesindeki sayfa dürüst boştur: tavan uyarısıyla boş sayfa hata sayılır.
    if (l.toplam > l.satirlar.length + l.atlanan.length && ogeler.length > 0) uyarilar.push("sonuc_tavani_kesildi");
    return AramaSonucu.parse({ ogeler, toplam: hepsi.length, uyarilar, ...atlananlar(l) });
  }
  let l = await sorgula(istemci, sorguKur([...kosullar, TURKCE]), bas, boyut, "ara");
  if (davali !== undefined && l.satirlar.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_bos");
  if (davali === undefined && l.toplam === 0) l = await sorgula(istemci, sorguKur([...kosullar, YEDEK_DILLER]), bas, boyut, "ara");
  return AramaSonucu.parse({ ogeler: dilleriTopla(l.satirlar.map(kunyeKur)), toplam: l.toplam, uyarilar, ...atlananlar(l) });
}

const LISTE_ETIKETI = /<(\/?)(ol|ul|li|table|tr|td|th|p|div|br)(?=[\s/>])[^<>]*>/gi;
const ROMA: ReadonlyArray<[number, string]> = [[100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];

/** `<ol type>` sırasındaki `n`. maddenin etiketi. */
function maddeEtiketi(n: number, tur: string): string {
  let yazi = String(n);
  if (tur === "a" || tur === "A") yazi = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
  if (tur === "i" || tur === "I") {
    yazi = "";
    let kalan = Math.min(n, 399);
    for (const [deger, harf] of ROMA) for (; kalan >= deger; kalan -= deger) yazi += harf;
  }
  return tur === "A" || tur === "I" ? yazi.toUpperCase() : yazi;
}

/** Gövdede paragraf numarası metin değil `<ol>` yapısıdır: numaralar yazıya döker, tablo satırını tek satırda toplar. */
function yapiyiYaziyaDok(html: string): string {
  const listeler: ({ sira: number; tur: string } | null)[] = [];
  let satirda = false;
  let hucre = 0;
  return html.replace(LISTE_ETIKETI, (etiket: string, kapanis: string, ham: string) => {
    const ad = ham.toLowerCase();
    if (ad === "ol" || ad === "ul") {
      if (kapanis !== "") listeler.pop();
      else listeler.push(ad === "ul" ? null : { sira: Number(/\sstart="([0-9]{1,6})"/i.exec(etiket)?.[1] ?? 1), tur: /\stype="([1aAiI])"/.exec(etiket)?.[1] ?? "1" });
    }
    if (ad === "tr") {
      satirda = kapanis === "";
      hucre = 0;
      return etiket;
    }
    if (satirda && (ad === "td" || ad === "th")) return kapanis === "" && hucre++ > 0 ? `${etiket}| ` : etiket; // hücre etiketi kalır: yoksa yazı tablonun önüne taşınır
    const madde = ad === "li" && kapanis === "" ? listeler[listeler.length - 1] : undefined;
    const no = madde ? `${maddeEtiketi(madde.sira++, madde.tur)}. ` : "";
    if (satirda) return ` ${no}`;
    return etiket + no;
  });
}

/** Atlanan kayıtların sayısı ve (biçimi düzgün olan) ilk beş kimliği; yoksa alan yazılmaz. */
function atlananlar({ atlanan }: Liste): { okunamayan_satir?: number; okunamayan_adlar?: string[] } {
  const adlar = atlanan.filter((a) => /^[0-9-]+$/.test(a)).slice(0, 5);
  return atlanan.length === 0 ? {} : { okunamayan_satir: atlanan.length, ...(adlar.length === 0 ? {} : { okunamayan_adlar: adlar }) };
}

/** Belge gövdesinin metni. Boş ya da beklenmedik biçim (paragrafsız parça, bütün bir sayfa) metin sayılmaz. */
export function hudocGovdesi(bayt: Uint8Array): string {
  const html = new TextDecoder().decode(bayt);
  const metin = /^\s*<(?:!doctype|html)\b/i.test(html) || !/<p[\s>]/i.test(html) ? "" : htmlMetne(yapiyiYaziyaDok(html));
  if (metin.trim() === "") throw new AdaptorHatasi("pdf_donusturulemedi", "govde_okunamadi");
  return metin;
}

async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const itemid = govde["itemid"] as string; // biçimi şema denetledi
  const l = await sorgula(istemci, sorguKur([`itemid=${tirnakli(itemid)}`], false), 0, 1, "getir");
  const satir = l.satirlar.find((s) => s["itemid"] === itemid);
  if (satir === undefined) throw new AdaptorHatasi("http_404", "belge_yok");
  // Künye bulunduktan sonraki 404 «belge yok» değil, metnin okunamamasıdır.
  const { bayt } = await istemci.istek("GET", `${TABAN}conversion/docx/html/body?library=ECHR&id=${itemid}`, { islem: "getir" }).catch((e: unknown) => {
    throw e instanceof AdaptorHatasi && e.sebep === "http_404" ? new AdaptorHatasi("pdf_donusturulemedi", "govde_yok") : e;
  });
  const belge = await belgeKur(bayt, "text/html", hudocGovdesi(bayt));
  return { ...belge, kunye: kunyeKur(satir), ham_b64: null };
}

export const hudocAdaptoru: Adaptor = {
  kimlik: KAYNAK,
  islemler: { ara, getir },
  tarihAlanlari: { ara: ["tarih_bas", "tarih_bit"] },
  kanaryaAlanlari: () => ["mahkeme", "esas_no", "karar_tarihi"],
};
