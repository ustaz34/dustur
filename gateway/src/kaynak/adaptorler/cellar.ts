// AB mevzuatının künyesi ve metni, ABAD kararlarının künyesi (`sources/cellar.yaml`), `resmi_veri` aracının kaynağı: AB Yayın Ofisi'nin SPARQL ucu ve belge deposu (CELLAR). EUR-Lex'e istek gitmez.
//
// - `ara({kimlik})` → CELEX'in künyesi, bir istek.
// - `getir({kimlik, ilk_metin?})` → işlemin İngilizce metni, olağan yolda iki istek: künye, sürümler ve metnin adresi tek sorguda; ardından metin. Tarihi gelmiş en yeni birleştirilmiş sürüm okunur, alınamaz ya da
//   maddesizse bir öncekisi, sonra ilk yayımlanan metin (en çok üç metin isteği). `ilk_metin`: giriş gerekçeleri yalnız ilk metindedir. Hangi metnin neden verildiği künyenin `metin_notu` alanındadır. Kişi listeleri verilmez (`ab-metni.ts: kisisiz`).
//   ABAD kararının, atama kararının ve İngilizce HTML'i olmayan işlemin künyesi tek ögeli liste olarak döner.
// - `ara({metin, sayfa?})` → CELEX ya da dava numarası yazıldıysa o kayıt; değilse İngilizce başlıklarda arama. Dava numarasında üç belge birden sorulur (karar, order, hukuk sözcüsü görüşü); hiçbiri yoksa ikinci istek numarayı
//   başlıklarda arar: birleştirilmiş davaların CELEX'i yalnız ilk numarayı taşır. İşlem numarasında (`2016/679`, `95/46/EC`) önce olası CELEX'ler sorulur, işlemin kendisi listenin başına konur; ikinci istek onu
//   başlığında ananları getirir. Arama en yeniden eskiye sıraladığı için işlemin kendisi yoksa ilk sayfada görünmezdi (25 Aralık 2026).
//
// SORGU METNİ. Sorguya giren iki şey vardır: kalıba uyan CELEX ve harf, rakam, aradaki `-` ile `/`tan oluşan sözler (`SOZ`). Kaçış yazılmaz, izin verilmeyen karakter hiç girmez: tırnak, ters bölü, ayraç ve satır sonu
// sözü böler.
//
// YARIM YANIT. Uç süresi dolunca bulduğu kadarını 200 ile verebilir ve bunu yalnız `X-SQL-State` ve `X-SQL-Message` başlıklarında söyler; ikisinden biri olan yanıt sonuç sayılmaz (olağan beş yanıtta `X-SQL-State` yoktu, 25 Aralık 2026).
//
// Bir CELEX birden çok satırda (dil, tür, ELI, kopya kayıt başına) gelir; satırlar tek ögede birleşir. Gövdeleri `cagir.ts` şemayla doğrular; hız ve ana makine denetimi istemcidedir.

import { manifestler } from "../../manifestler";
import { kirp, tekSatir } from "../../metin-kesimi";
import { abBolumleri, EKLER_VERILMEDI } from "../../resmi-veri/ab-bolumleri";
import { BIRLESTIRILMIS_SURUM, DAHA_YENI_SURUM, METIN_NOTU, veriAyari, veriKimligiMi, YURURLUKTE_DEGIL } from "../../resmi-veri/kaynaklar";
import { ResmiVeri, type Belge } from "../../tipler";
import { trKucuk } from "../../turkce";
import { abEksiz, abGovdeTamMi, abMetniOku, atamaMi, kisisiz } from "../ab-metni";
import { AdaptorHatasi } from "../hata";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu, belgeKur, nesneMi } from "../ortak";
import { bugun, gunGecerliMi, gunMetni } from "../saat-tr";

const KAYNAK = "cellar";
const VERI = veriAyari(KAYNAK, manifestler)!;
const UC = "https://publications.europa.eu/webapi/rdf/sparql";
const BICIM = "application/sparql-results+json";
const BELGE_ADRESI = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:";
const SAYFA_BOYU = 20;
/** Uç, sıralı sorguda 10.000. satırdan sonrasını okumaz. */
const SON_SAYFA = 499;
/** Tek kaydın satırları dil × tür × ELI kadardır (yüzlerce). */
const SATIR_AZAMI = 2_000;
const BASLIK_AZAMI = 600;
const BILGI_AZAMI = 4_000;

// --- sorgu -----------------------------------------------------------------------------------------------------------

const ONEKLER = "PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>\nPREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n";
const INGILIZCE = "<http://publications.europa.eu/resource/authority/language/ENG>";

/** Antlaşmanın bütünü numara yerine `/TXT` taşır (`12012E/TXT`). Kalıp manifesttekiyle aynıdır. */
const CELEX = /^(?:[0-9]{5}[A-Z]{1,2}[0-9]{4}(?:\([0-9]{2}\))?|1[0-9]{4}[A-Z]{1,2}\/TXT)$/;
/** Başlık aramasında kalan kayıtlar: antlaşma (bütünü `/TXT` ile), uluslararası anlaşma, mevzuat (1–3) ve kararlar ile görüşler. Tasarılar ve davaların Resmî Gazete ilanları (`CN`, `CA`) girmez. Ters bölü yoktur: değişmezin içinde kaçış gerekmez. */
const ARANAN_CELEX = "^(([123][0-9]{4}[A-Z]{1,2}|6[0-9]{4}[A-Z][CDJOPSTVX])[0-9]{4}([(][0-9]{2}[)])?|1[0-9]{4}[A-Z]{1,2}/TXT)$";
/** Aranabilen söz: NFKC'den sonra harf ve rakam, arada tire ya da bölü (`2016/679`, `C-311/18`). */
const SOZ = /[\p{Lu}\p{Ll}0-9]+(?:[-/][\p{Lu}\p{Ll}0-9]+)*/gu;
const BAGLACLAR: ReadonlySet<string> = new Set("a an and as at by for from in of on or the to with".split(" "));
const TIRELER = /[\u2010-\u2015\u2212]/g;

const duzelt = (girdi: string): string => girdi.normalize("NFKC").replace(TIRELER, "-");

/** `C-311/18` → `62018CJ0311` (mahkemenin kararı); dava numarası değilse `null`. Yıl iki hanelidir, mahkeme 1953'ten beri vardır. 1989'a kadar numara öneksizdi: `Case 26/62`; tek başına `26/62` direktif de olabilir. */
export function davaCelex(girdi: string): string | null {
  const yazim = duzelt(girdi).trim().replace(/^case ([1-9][0-9]{0,3}\/(?:5[3-9]|[67][0-9]|8[0-9]))$/i, "C-$1");
  const e = /^(?:case )?([CTF])-([1-9][0-9]{0,3})\/([0-9]{2})(?: ?P(?:PU)?)?$/i.exec(yazim);
  if (e === null) return null;
  const yil = Number(e[3]) + (Number(e[3]) >= 53 ? 1900 : 2000);
  return `6${yil}${e[1]!.toUpperCase()}J${e[2]!.padStart(4, "0")}`;
}
/** Dava numarası taşıyan belge türleri: karar, order, hukuk sözcüsü görüşü. Mahkemenin görüşünün (`CV`, «Opinion 2/13») sırası ayrıdır, dava numarası değildir. */
const DAVA_TURLERI = "JOC";
const davaBelgeleri = (celex: string): string[] => [...DAVA_TURLERI].map((tur) => celex.slice(0, 6) + tur + celex.slice(7));

/** Tartışmasız kısaltmalar; yenisi ancak tek bir işlemi anlatıyorsa eklenir. */
const KISALTMALAR: Readonly<Record<string, string>> = { gdpr: "32016R0679" };
const TUR_SOZLERI = [["R", /(?<!\p{L})(?:regulation|t[üu]z[üu][kğg]|regülasyon)/u], ["L", /(?<!\p{L})(?:directive|direktif|y[öo]nerge)/u], ["D", /(?<!\p{L})(?:decision|karar)/u]] as const;

/**
 * Numaranın olası CELEX'leri. Yıl 2015'ten beri başta yazılır ve sıra üç türde ortaktır. Öncesinde yönerge ve kararda yıl başta (`95/46`, `2000/31`), tüzükte ve ortak kararda sonda (`1408/71`, `1049/2001`); iki okuması da
 * olan numarada (`93/85`) ikisi de sorulur. `turler`: sorguda yazan tür sözleri; numaranın biçimine uymayan söz okumayı eler.
 */
function olasiCelexler(a: string, b: string, turler: ReadonlySet<string>): string[] {
  const [x, y] = [Number(a), Number(b)];
  if (x === 0 || y === 0) return [];
  const tur = (olagan: string, kabul = olagan): string[] => (turler.size === 0 ? [...olagan] : [...kabul].filter((t) => turler.has(t)));
  const celex = (yil: number, no: number, harfler: string[]): string[] => harfler.map((t) => `3${yil}${t}${String(no).padStart(4, "0")}`);
  const ikiHane = (s: string, n: number, enAz: number): boolean => s.length === 2 && n >= enAz;
  return [
    ...(x >= 2015 && x < 2100 ? celex(x, y, ["R", "L", "D"]) : []),
    ...(x >= 1952 && x < 2015 ? celex(x, y, tur("LD", "RLD")) : []),
    ...(y >= 1952 && y < 2015 ? celex(y, x, tur("RD")) : []),
    ...(ikiHane(a, x, 52) ? celex(1900 + x, y, tur("LD")) : []),
    ...(ikiHane(b, y, x >= 1952 ? 68 : 52) ? celex(1900 + y, x, tur(y >= 93 ? "RD" : "R")) : []), // ortak karar 1993'ten beri vardır; sıra numarası 1968'den önce binlere çıkmıyordu: `2002/58` 1958'in işlemi değildir
  ];
}

/** Sorgudaki işlem numaraları (`2016/679`, `95/46/EC`, `No 1049/2001`) ve kısaltmalar, olası CELEX'leriyle; en çok üçü. Dava numarası (`C-311/18`) ve gün (`25/12/2016`) işlem numarası değildir. */
export function islemNumaralari(metin: string): { numara: string; celexler: string[] }[] {
  const kucuk = trKucuk(duzelt(metin)).replaceAll("ı", "i");
  const turler = new Set<string>(TUR_SOZLERI.flatMap(([t, soz]) => (soz.test(kucuk) ? [t] : [])));
  const kisaltmalar = [...kucuk.matchAll(/[\p{L}\p{N}]+/gu)].flatMap(([soz]) => (Object.hasOwn(KISALTMALAR, soz) ? [{ numara: soz.toUpperCase(), celexler: [KISALTMALAR[soz]!] }] : []));
  const numaralar = [...kucuk.matchAll(/(?<![\p{L}\p{N}/-])([0-9]{1,4})\/([0-9]{1,4})(?:\/[a-z]{2,7})?(?![\p{L}\p{N}/-])/gu)].flatMap(([, a, b]) => {
    const turuyle = olasiCelexler(a!, b!, turler);
    const celexler = turuyle.length > 0 ? turuyle : olasiCelexler(a!, b!, new Set());
    return celexler.length === 0 ? [] : [{ numara: `${a}/${b}`, celexler }];
  });
  return [...kisaltmalar, ...numaralar].slice(0, 3);
}

/** Başlıklar İngilizcedir: işlem numarasının yanındaki Türkçe tür sözleri aranmaz (`Tüzük (AB) 2016/679` → `2016/679`). */
const TURKCE_SOZLER = /(?<![\p{L}\p{N}])(?:t[üu]z[üu][kğ]\p{L}*|direkt[iİ]f\p{L}*|y[öo]nerge\p{L}*|karar\p{L}*|say[ıI]l[ıI]|numaral[ıI]|AB|AT|AET)(?!\p{L})/giu;
const turkceTurSozsuz = (metin: string): string => duzelt(metin).replace(/([0-9]\/[0-9]+)\/(?:AB|AT|AET)(?!\p{L})/giu, "$1").replace(TURKCE_SOZLER, " ");

/** Sözün kendisi CELEX ise büyük harfle; değilse `null`. */
const celexOku = (girdi: string): string | null => {
  const celex = duzelt(girdi).trim().toUpperCase().replace(/^CELEX[: ] ?/, "");
  return CELEX.test(celex) ? celex : null;
};

/** İki künye sorgusunun ortak satırları. */
const KUNYE_ALANLARI = `  OPTIONAL { ?eser cdm:work_has_resource-type ?tur }
  OPTIONAL { ?eser cdm:work_date_document ?tarih }
  OPTIONAL { ?eser cdm:resource_legal_eli ?eli }
`;
const BASLIK_ALANI = `  OPTIONAL { ?ingilizce cdm:expression_belongs_to_work ?eser ; cdm:expression_uses_language ${INGILIZCE} ; cdm:expression_title ?baslik }
`;

/** Verilen CELEX'lerin künyesi, dil başına satır. */
export function kimlikSorgusu(...celexler: string[]): string {
  if (celexler.length === 0 || !celexler.every((c) => CELEX.test(c))) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  return `${ONEKLER}SELECT DISTINCT ?celex ?tur ?tarih ?eli ?ecli ?dil ?baslik WHERE {
  VALUES ?celex { ${celexler.map((c) => `"${c}"^^xsd:string`).join(" ")} }
  ?eser cdm:resource_legal_id_celex ?celex .
${KUNYE_ALANLARI}  OPTIONAL { ?eser cdm:case-law_ecli ?ecli }
  OPTIONAL { ?ifade cdm:expression_belongs_to_work ?eser ; cdm:expression_uses_language ?dil }
${BASLIK_ALANI}} LIMIT ${SATIR_AZAMI}`;
}

/**
 * İşlemin künyesi ile İngilizce HTML metinlerinin adresleri: kendisi ve birleştirilmiş sürümleri; ikinci kolun satırları yalnız işlemin dillerini taşır. ÖLÇÜLDÜ (26 Aralık 2026): `act_consolidated_consolidates_resource_legal` işlemin DEĞİŞTİRDİĞİ işlemlerin sürümlerini de verir
 * (2016/679 → 95/46'nınki), `based_on` yalnız kendisininkini; numara ayrıca denetlenir. Birleştirilmiş sürümün CELEX'i `0` ile başlar, günüyle biter: `02002L0058-20091219`.
 */
export function metinSorgusu(celex: string): string {
  if (!CELEX.test(celex)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  const islem = `VALUES ?celex { "${celex}"^^xsd:string }
    ?eser cdm:resource_legal_id_celex ?celex .`;
  return `${ONEKLER}SELECT DISTINCT ?celex ?tur ?tarih ?eli ?baslik ?yururluk ?bitis ?surum ?tip ?oge ?dil WHERE {
  {
    ${islem}
    { ?belge cdm:resource_legal_id_celex ?celex } UNION { ?belge cdm:act_consolidated_based_on_resource_legal ?eser }
    ?belge cdm:resource_legal_id_celex ?surum .
    ?ifade cdm:expression_belongs_to_work ?belge ; cdm:expression_uses_language ${INGILIZCE} .
    ?bicim cdm:manifestation_manifests_expression ?ifade ; cdm:manifestation_type ?tip .
    FILTER(REGEX(STR(?tip), "html"))
    ?oge cdm:item_belongs_to_manifestation ?bicim .
  } UNION {
    ${islem}
    ?ceviri cdm:expression_belongs_to_work ?eser ; cdm:expression_uses_language ?dil .
  }
${KUNYE_ALANLARI}  OPTIONAL { ?eser cdm:resource_legal_in-force ?yururluk }
  OPTIONAL { ?eser cdm:resource_legal_date_end-of-validity ?bitis }
${BASLIK_ALANI}} ORDER BY DESC(?surum) LIMIT ${SATIR_AZAMI}`;
}

/**
 * İngilizce başlığında bütün sözler geçen kayıtlar, en yenisi önce. `sayfa` 1 tabanlıdır; bir satır fazlası istenir: sonrası var mı oradan bilinir.
 *
 * Gün `SAMPLE` ile istenir. ÖLÇÜLDÜ (25 Aralık 2026): uç, gruplanan `xsd:date`in `MIN` ve `MAX`ını yanlış veriyor (21 kaydın hepsi 2026-12-09, sıra da ona göre); `SAMPLE`ın günü başlıktakiyle aynıydı.
 */
export function baslikSorgusu(metin: string, sayfa: number): string {
  const sozler = (duzelt(metin).match(SOZ) ?? []).filter((s) => !BAGLACLAR.has(s.toLowerCase()));
  if (sozler.length === 0) throw new AdaptorHatasi("ayristirma", "gecersiz_sorgu");
  return `${ONEKLER}SELECT ?celex (SAMPLE(?gun) AS ?tarih) (SAMPLE(?ad) AS ?baslik) (SAMPLE(?cins) AS ?tur) (SAMPLE(?e) AS ?eli) (SAMPLE(?k) AS ?ecli) WHERE {
  ?ifade cdm:expression_title ?ad ; cdm:expression_uses_language ${INGILIZCE} ; cdm:expression_belongs_to_work ?eser .
  ?ad bif:contains "${sozler.map((s) => `'${s}'`).join(" AND ")}" .
  ?eser cdm:resource_legal_id_celex ?celex ; cdm:work_date_document ?gun .
  FILTER(REGEX(STR(?celex), "${ARANAN_CELEX}"))
  OPTIONAL { ?eser cdm:work_has_resource-type ?cins }
  OPTIONAL { ?eser cdm:resource_legal_eli ?e }
  OPTIONAL { ?eser cdm:case-law_ecli ?k }
} GROUP BY ?celex ORDER BY DESC(?tarih) ?celex LIMIT ${SAYFA_BOYU + 1} OFFSET ${(sayfa - 1) * SAYFA_BOYU}`;
}

// --- yanıt -----------------------------------------------------------------------------------------------------------

type Satir = Record<string, string>;

/** Yanıtın satırları: değişken → değer. Sonuç kümesi olmayan yanıt boş sonuç sayılmaz. */
function satirlariOku(json: unknown): Satir[] {
  const satirlar = nesneMi(json) && nesneMi(json["results"]) ? json["results"]["bindings"] : undefined;
  if (!Array.isArray(satirlar)) throw new AdaptorHatasi("ayristirma_kaymasi", "bindings_yok");
  return satirlar.map((s: unknown) => (nesneMi(s) ? Object.fromEntries(Object.entries(s).flatMap(([ad, d]) => (nesneMi(d) && typeof d["value"] === "string" && d["value"].trim() !== "" ? [[ad, d["value"].trim()]] : []))) : {}));
}

async function sor(istemci: KaynakIstemcisi, sorgu: string, islem: string): Promise<Satir[]> {
  const adres = `${UC}?query=${encodeURIComponent(sorgu)}&format=${encodeURIComponent(BICIM)}`;
  const yanit = await istemci.istek("GET", adres, { islem, beklenen: "json", basliklar: { accept: BICIM } });
  if (["x-sql-state", "x-sql-message"].some((b) => yanit.basliklar.has(b))) throw new AdaptorHatasi("zaman_asimi", "yarim_yanit");
  return satirlariOku(yanit.json);
}

/** CELEX → satırları, geliş sırasıyla. `gecerli` olmayan CELEX'li (ya da CELEX'i gelmeyen) satır sayılır. */
function kayitlar(satirlar: readonly Satir[], gecerli: (celex: string) => boolean): { kayit: Map<string, Satir[]>; taninmayan: number } {
  const kayit = new Map<string, Satir[]>();
  let taninmayan = 0;
  for (const s of satirlar) {
    const celex = s["celex"] ?? "";
    if (gecerli(celex)) kayit.set(celex, [...(kayit.get(celex) ?? []), s]);
    else taninmayan += 1;
  }
  if (kayit.size === 0 && taninmayan > 0) throw new AdaptorHatasi("ayristirma_kaymasi", "celex_okunamadi");
  return { kayit, taninmayan };
}

const TUR_ADLARI: Readonly<Record<string, string>> = {
  REG: "Tüzük",
  REG_IMPL: "Uygulama tüzüğü",
  REG_DEL: "Yetki devrine dayanan tüzük",
  DIR: "Direktif",
  DIR_IMPL: "Uygulama direktifi",
  DIR_DEL: "Yetki devrine dayanan direktif",
  DEC: "Karar",
  DEC_IMPL: "Uygulama kararı",
  DEC_DEL: "Yetki devrine dayanan karar",
  DEC_ENTSCHEID: "Karar",
  JUDG: "Mahkeme kararı",
  JUDG_EXTRACT: "Mahkeme kararından bölüm",
  ORDER: "Mahkeme kararı (order)",
  RULING: "Mahkeme kararı",
  OPIN_JUR: "Mahkemenin görüşü",
  OPIN_AG: "Hukuk sözcüsü görüşü",
  VIEW_AG: "Hukuk sözcüsü görüşü",
};
const sonParca = (uri: string): string => uri.slice(uri.lastIndexOf("/") + 1);
const turYaz = (kod: string): string => (Object.hasOwn(TUR_ADLARI, kod) ? `${TUR_ADLARI[kod]!} (${kod})` : kod);

/** Takvimdeki gün; `1001-01-01` ucun «bilinmiyor» yer tutucusudur. */
function xsdGunu(deger: string): string | null {
  const e = /^([0-9]{4})-([0-9]{2})-([0-9]{2})(?![0-9])/.exec(deger);
  return e !== null && Number(e[1]) >= 1900 && gunGecerliMi(Number(e[1]), Number(e[2]), Number(e[3])) ? e[0] : null;
}

const AYLAR = "January February March April May June July August September October November December".split(" ");
const BASLIK_GUNU = new RegExp(`(?<![0-9])([0-9]{1,2}) (${AYLAR.join("|")}) ([0-9]{4})(?![0-9])`);
/** Başlıkta ilk yazan gün belgenin kendisinindir (`… of 27 April 2016 on …`); anılan işlemlerin günü sonradır. */
function basliktakiGun(baslik: string): string | null {
  const e = BASLIK_GUNU.exec(baslik);
  if (e === null) return null;
  const [gun, ay, yil] = [Number(e[1]), AYLAR.indexOf(e[2]!) + 1, Number(e[3])];
  return gunGecerliMi(yil, ay, gun) ? gunMetni(yil, ay, gun) : null;
}

/** ABAD başlığının bölümleri (`Judgment…#taraflar#konu#Case C-…`) cümle olur. */
const baslikYaz = (ham: string): string =>
  tekSatir(
    ham
      .split("#")
      .map((b) => b.trim())
      .filter((b) => b !== "")
      .map((b, i, hepsi) => (hepsi.length > 1 && !/[.:;!?]$/.test(b) ? `${b}.` : b))
      .join(" "),
  );

/** `62018CJ0311` → `C-311/18`; dava belgesi değilse `null`. */
function davaNo(celex: string): string | null {
  const e = new RegExp(`^6[0-9]{2}([0-9]{2})([CTF])[${DAVA_TURLERI}]([0-9]{4})`).exec(celex);
  return e === null ? null : `${e[2]}-${Number(e[3])}/${e[1]}`;
}

/** ABAD belgesinde `dava_no` neden yazılmadı; yazıldıysa ya da belge mevzuatsa `null`. */
function davaNotu(celex: string): string | null {
  if (!celex.startsWith("6") || davaNo(celex) !== null) return null;
  return /^6[0-9]{4}CV/.test(celex)
    ? "yok: Mahkemenin görüşünün (Opinion) numarası dava numarası değildir"
    : "yazılmadı: bu türde CELEX'teki numaranın dava numarası olduğu doğrulanmadı, başlığa bakın";
}

/** `tarihler` alanında başlıktan okunan günün işareti: ucun verdiği günle çelişiyor. */
const BASLIKTA = " (başlıkta)";

/** Metni istenebilir: antlaşma, anlaşma ve mevzuat (1–3), atama kararı değilse. Yargı belgesinin metni dava taraflarının adını taşır. */
const metniVar = (celex: string, baslik: string): boolean => /^[123]/.test(celex) && !atamaMi(baslik);

/** `tekKayit`: bütün dilleri sorulmuş kayıt; listede dil sorulmaz, uzun başlığın bütünü verilmez. */
function ogeKur(celex: string, satirlar: readonly Satir[], tekKayit: boolean): ResmiVeri {
  const degerler = (alan: string): string[] => [...new Set(satirlar.flatMap((s) => s[alan] ?? []))].sort();
  const enKisa = (alan: string): string | undefined => degerler(alan).sort((a, b) => a.length - b.length)[0];
  const gunler = [...new Set(degerler("tarih").flatMap((t) => xsdGunu(t) ?? []))];
  const diller = degerler("dil").map(sonParca);
  const baslik = baslikYaz(degerler("baslik").sort((a, b) => b.length - a.length)[0] ?? "") || `CELEX ${celex}`;
  const baslikGunu = basliktakiGun(baslik);
  if (gunler.length > 0 && baslikGunu !== null && !gunler.includes(baslikGunu)) gunler.push(`${baslikGunu}${BASLIKTA}`);
  const bilgi: Record<string, string | null | undefined> = {
    celex,
    dava_no: davaNo(celex),
    dava_no_notu: davaNotu(celex),
    belge_turu: degerler("tur").map(sonParca).map(turYaz).join(", "),
    eli: enKisa("eli"),
    ecli: enKisa("ecli"),
    tarihler: gunler.length > 1 ? gunler.join(", ") : null, // kopya kayıtlar ya da başlık başka gün yazıyor: hangisinin doğru olduğu bilinmez
    tarih_notu: gunler.length === 1 && baslikGunu === null ? "başlıkta gün yazmıyor: tarih başlıkla doğrulanamadı" : null,
    metin_dilleri: diller.join(", "),
    turkce_metin: diller.length > 0 && !diller.includes("TUR") ? "resmî Türkçe metin yok" : null,
    tam_baslik: tekKayit && baslik.length > BASLIK_AZAMI ? baslik : null,
  };
  return ResmiVeri.parse({
    tip: "resmi_veri",
    kaynak: KAYNAK,
    kimlik: `${KAYNAK}:${celex}`,
    kurum: "Avrupa Birliği Yayın Ofisi",
    veri_turu: VERI.tur,
    tarih: gunler.length === 1 ? gunler[0]! : null,
    baslik: kirp(baslik, baslik.length > BASLIK_AZAMI ? BASLIK_AZAMI - 1 : BASLIK_AZAMI),
    metin_durumu: metniVar(celex, baslik) ? "acilabilir" : "verilmiyor",
    resmi_link: BELGE_ADRESI + celex,
    bilgi: Object.fromEntries(Object.entries(bilgi).flatMap(([ad, d]) => (d ? [[ad, kirp(d, BILGI_AZAMI - 1)]] : []))),
  });
}

// --- işlemler --------------------------------------------------------------------------------------------------------

/** Verilen CELEX'lerin kayıtları, sorulan sırayla. */
async function celexle(istemci: KaynakIstemcisi, celexler: readonly string[], islem: string): Promise<AramaSonucu> {
  const satirlar = await sor(istemci, kimlikSorgusu(...celexler), islem);
  const { kayit, taninmayan } = kayitlar(satirlar, (c) => celexler.includes(c));
  const ogeler = celexler.flatMap((c) => (kayit.has(c) ? [ogeKur(c, kayit.get(c)!, true)] : []));
  // Kesilen satırlarda dil ya da kayıt eksik kalmış olabilir.
  return AramaSonucu.parse({ ogeler, toplam: ogeler.length, uyarilar: taninmayan > 0 || satirlar.length >= SATIR_AZAMI ? ["ayristirma_kaymasi_olasi"] : [] });
}

async function baslikta(istemci: KaynakIstemcisi, metin: string, sayfa: number): Promise<AramaSonucu> {
  if (sayfa > SON_SAYFA) throw new AdaptorHatasi("http_400", "sayfa_siniri");
  const satirlar = await sor(istemci, baslikSorgusu(metin, sayfa), "ara");
  if (satirlar.length === 0 && sayfa > 1) throw new AdaptorHatasi("http_400", "sayfa_toplamin_otesinde");
  const { kayit, taninmayan } = kayitlar(satirlar.slice(0, SAYFA_BOYU), (c) => CELEX.test(c));
  const okunan = [...kayit].map(([c, s]) => ogeKur(c, s, false));
  // Bir gün bile başlığıyla çelişiyorsa ucun bu yanıttaki günlerine güvenilmez (25 Aralık 2026, 23.02): başlıkla doğrulanamayan gün de verilmez.
  const celisen = okunan.some((o) => o.bilgi["tarihler"]?.endsWith(BASLIKTA) === true);
  const ogeler = !celisen ? okunan : okunan.map((o) => (o.bilgi["tarih_notu"] === undefined ? o : { ...o, tarih: null, bilgi: { ...o.bilgi, tarih_notu: `verilmedi (${o.tarih}): başlıkta gün yazmıyor, sayfadaki başka günler başlıklarıyla çelişiyor` } }));
  const dahaVar = satirlar.length > SAYFA_BOYU;
  return AramaSonucu.parse({
    ogeler,
    toplam: (sayfa - 1) * SAYFA_BOYU + ogeler.length + (dahaVar ? 1 : 0), // sonrası varsa alt sınır
    uyarilar: [...(dahaVar ? ["sonuc_tavani_kesildi"] : []), ...(taninmayan > 0 || celisen ? ["ayristirma_kaymasi_olasi"] : []), ...(/[çğıöşüÇĞİÖŞÜ]/.test(metin.normalize("NFC")) ? ["sorgu_dar_olabilir"] : [])],
  });
}

/** İşlemlerin kendisi, ardından başlığında ananlar. Bulunamayan numara `numara_bulunamadi:<numara>` uyarısıdır. */
async function islemle(istemci: KaynakIstemcisi, islemler: readonly { numara: string; celexler: string[] }[], aranan: string): Promise<AramaSonucu> {
  const kendisi = await celexle(istemci, [...new Set(islemler.flatMap((n) => n.celexler))], "ara");
  const ananlar = await baslikta(istemci, aranan, 1);
  const bulunan = new Set(kendisi.ogeler.flatMap((o) => (o.tip === "resmi_veri" ? [o.kimlik] : [])));
  const etiketli = (ogeler: AramaSonucu["ogeler"], eslesme: string): AramaSonucu["ogeler"] => ogeler.map((o) => (o.tip === "resmi_veri" ? { ...o, bilgi: { ...o.bilgi, eslesme } } : o));
  const yeni = ananlar.ogeler.filter((o) => o.tip !== "resmi_veri" || !bulunan.has(o.kimlik));
  const eksikOkundu = kendisi.uyarilar.length > 0; // eksik okunan yanıttan «yok» çıkmaz
  const yok = eksikOkundu ? [] : islemler.filter((n) => !n.celexler.some((c) => bulunan.has(`${KAYNAK}:${c}`))).map((n) => `numara_bulunamadi:${n.numara}`);
  return AramaSonucu.parse({
    ogeler: [...etiketli(kendisi.ogeler, "numarası aranan işlem"), ...etiketli(yeni, "başlığında geçiyor, aranan işlemin kendisi değil")],
    toplam: kendisi.ogeler.length + ananlar.toplam - (ananlar.ogeler.length - yeni.length),
    uyarilar: [...new Set([...yok, ...kendisi.uyarilar, ...ananlar.uyarilar])],
  });
}

function kimlikCelex(kimlik: unknown): string {
  if (typeof kimlik !== "string" || !veriKimligiMi(VERI, kimlik)) throw new AdaptorHatasi("ayristirma", "gecersiz_kimlik");
  return kimlik.slice(KAYNAK.length + 1);
}

async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  if (govde["kimlik"] !== undefined) return celexle(istemci, [kimlikCelex(govde["kimlik"])], "ara");
  const metin = govde["metin"];
  if (typeof metin !== "string") throw new AdaptorHatasi("ayristirma", "aramasiz_kaynak");
  const sayfa = typeof govde["sayfa"] === "number" ? govde["sayfa"] : 1;
  const [celex, dava] = [celexOku(metin), davaCelex(metin)];
  if (sayfa === 1 && celex !== null) return celexle(istemci, [celex], "ara");
  if (sayfa === 1 && dava !== null) {
    const s = await celexle(istemci, davaBelgeleri(dava), "ara");
    const kararVar = s.ogeler.some((o) => o.tip === "resmi_veri" && o.kimlik === `${KAYNAK}:${dava}`);
    if (kararVar || s.uyarilar.length > 0) return s; // eksik okunan yanıttan «karar yok» çıkmaz
    const karar = `${davaNo(dava)} numarasıyla karar (judgment) bulunmadı: dava sürüyor, order ile kapanmış ya da başka davayla birleştirilip onun numarasıyla yayımlanmış olabilir`;
    if (s.ogeler.length > 0) return { ...s, ogeler: s.ogeler.map((o) => (o.tip === "resmi_veri" ? { ...o, bilgi: { ...o.bilgi, karar } } : o)) };
  }
  const islemler = dava === null ? islemNumaralari(metin) : [];
  if (islemler.length === 0) return baslikta(istemci, metin, sayfa);
  const aranan = turkceTurSozsuz(metin);
  return sayfa === 1 ? islemle(istemci, islemler, aranan) : baslikta(istemci, aranan, sayfa);
}

// --- metin -----------------------------------------------------------------------------------------------------------

const METIN_ADRESI = /^https?:\/\/publications\.europa\.eu(\/resource\/cellar\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[0-9]{4}\.[0-9]{2}\/DOC_[0-9]{1,3})$/;
/** Bundan uzun HTML'in yalnız ilk ekten öncesi ayrıştırılır, o da uzunsa hiç. Ölçülenler (26 Aralık 2026): 1215/2012 2,39 MB (gömülü resimli), 2024/1689 1,26 MB; yalnız 269/2014'ün birleştirilmiş sürümü aşıyor (12,4 MB, maddeleri ilk 360 bin karakterde). */
const HTML_AZAMI = 6_000_000;
/** Bir sürümün metni: adresi ve kaç dosyada yayımlandığı. `gun`: birleştirilmiş sürümün günü, ilk metinde `null`. */
type Surum = { celex: string; gun: string | null; adres: string; dosya: number };

/** Yanıttaki sürümler, en yeni birleştirilmişten eskiye, ilk metin sonda. Adresi tanınmayan satır sayılmaz; XHTML varsa o, sürümün dosyalarından numarası en küçük olanı okunur. */
function surumler(celex: string, satirlar: readonly Satir[]): Surum[] {
  const adlari = [...new Set(satirlar.flatMap((s) => s["surum"] ?? []))];
  return adlari.flatMap((surum): Surum[] => {
    const e = surum.startsWith(`0${celex.slice(1)}-`) ? /-([0-9]{4})([0-9]{2})([0-9]{2})$/.exec(surum) : null;
    const gun = e === null ? null : xsdGunu(e.slice(1).join("-"));
    if (surum !== celex && gun === null) return [];
    const dosyalar = (tip: string): string[] => [...new Set(satirlar.flatMap((s) => (s["surum"] === surum && s["tip"]?.startsWith(tip) === true ? (METIN_ADRESI.exec(s["oge"] ?? "")?.[1] ?? []) : [])))].sort((a, b) => a.length - b.length || a.localeCompare(b));
    const [xhtml, hepsi] = [dosyalar("xhtml"), dosyalar("")];
    const [yol] = xhtml.length > 0 ? xhtml : hepsi;
    return yol === undefined ? [] : [{ celex: surum, gun, adres: `https://publications.europa.eu${yol}`, dosya: xhtml.length || hepsi.length }];
  }).sort((a, b) => (b.gun ?? "").localeCompare(a.gun ?? ""));
}

const gunYaz = (gun: string): string => gun.split("-").reverse().join(".");

/** Künyenin yürürlük alanları; yazmıyorsa ya da kopya kayıtlar çelişiyorsa `null`. */
function yururlukOku(satirlar: readonly Satir[]): string | null {
  const degerler = new Set(satirlar.flatMap((s) => s["yururluk"] ?? []).map((d) => /^(?:1|true)$/i.test(d)));
  const bitis = [...new Set(satirlar.flatMap((s) => xsdGunu(s["bitis"] ?? "") ?? []))].sort().at(-1);
  if (degerler.size > 1) return null;
  const bitti = bitis !== undefined && bitis < bugun();
  if (bitti || degerler.has(false)) return `${YURURLUKTE_DEGIL}${bitti ? ` (geçerliliği ${gunYaz(bitis)} tarihinde bitti)` : ""}`;
  return degerler.has(true) ? "künyeye göre yürürlükte" : null;
}

const KALICI_AYRINTI: Readonly<Record<string, string>> = { govde_cok_buyuk: "çok büyük", izinsiz_yonlendirme: "adresi izin verilmeyen bir yere yönlendiriyor", cok_fazla_yonlendirme: "adresi yanıt vermedi" };
/** Bir daha istense de sonucu değişmeyecek ret; başkası (hız, süre, 5xx, çözülemeyen gövde) çağırana hata olarak döner: künye yanıtı 12 saat saklanır. */
function kaliciRet(hata: unknown): string {
  const ret = !(hata instanceof AdaptorHatasi) ? undefined : /^http_4(?:04|06|10)$/.test(hata.sebep) ? "adresi yanıt vermedi" : KALICI_AYRINTI[hata.ayrinti ?? ""];
  if (ret === undefined) throw hata;
  return ret;
}

/** Sürüm okundu, içinde madde yok: yürürlükten kalkan işlemin son birleştirilmiş sürümü yalnız kapaktır (95/46, 25.05.2018). Kaynağın kalıcı durumu, sonraki istekte değişmez. */
const MADDESIZ = "maddeleri tanınmadı (yalnız kapak olabilir)";
const BIRLESIK_AZAMI = 2;

/** Sürümün metni ya da neden okunamadığı. `eksiz`: belge çok büyüktü, ekleri okunmadı. */
async function surumOku(istemci: KaynakIstemcisi, { adres, celex, gun }: Surum): Promise<{ metin: string; bayt: Uint8Array; eksiz: boolean } | string> {
  let y: Awaited<ReturnType<KaynakIstemcisi["metinAl"]>>;
  try {
    y = await istemci.metinAl("GET", adres, { islem: "getir", basliklar: { accept: "*/*", "accept-language": "eng" }, yonlendirmeAzami: 2, httpsYap: true });
  } catch (hata) {
    return kaliciRet(hata);
  }
  if (!abGovdeTamMi(y.metin)) throw new AdaptorHatasi("ayristirma", "yarim_govde");
  const eksiz = y.metin.length > HTML_AZAMI;
  const govde = eksiz ? abEksiz(y.metin) : y.metin;
  const metin = govde === null || govde.length > HTML_AZAMI ? null : abMetniOku(govde);
  if (metin === null) return "çok büyük";
  // Maddesi de eki de tanınmayan birleştirilmiş sürüm yerine ilk metin okunur; ilk metnin kendisi maddesiz olabilir (tavsiye, bildirim).
  if (abBolumleri(metin).some((b) => b.tur === "madde" || b.tur === "ek")) return { metin, bayt: y.bayt, eksiz };
  // Bakım ya da hata sayfası da 200 ile gelebilir: kapak kendi numarasını (`01995L0046 — EN —`), ilk metin Resmî Gazete başlığını taşır (eldeki beş ve altı gerçek metnin hepsi). Taşımayan, saklanmayan hatadır.
  if (gun === null ? !metin.slice(0, 2_000).includes("Official Journal") : !metin.includes(celex.split("-")[0]!)) throw new AdaptorHatasi("ayristirma", "taninmayan_govde");
  return gun === null && metin.length > 200 ? { metin, bayt: y.bayt, eksiz } : MADDESIZ;
}

type Atlanan = { celex: string; neden: string };
const retYaz = (atlanan: readonly Atlanan[]): string[] => atlanan.map((x) => `${x.celex}: ${x.neden}`);

/** Verilen metnin ne olduğu: her yanıtta yazar. */
function metinNotu(okunan: Surum, hepsi: readonly Surum[], ilkIstendi: boolean, atlanan: readonly Atlanan[], cikan: readonly string[], eksiz: boolean, yururluk: string | null): string {
  const retler = retYaz(atlanan);
  // Yalnız kapak olduğu görülen sürüm «var» diye anılmaz.
  const bugunku = hepsi.find((s) => s.gun !== null && s.gun <= bugun() && !atlanan.some((x) => x.celex === s.celex && x.neden === MADDESIZ));
  const ileri = hepsi.filter((s) => s.gun !== null && s.gun > bugun()).at(-1);
  const neden = ilkIstendi ? "giriş gerekçesi istendiği için" : retler.length > 0 ? `birleştirilmiş sürüm okunamadığı için (${retler.join("; ")})` : "birleştirilmiş sürümü bulunamadığı için";
  return [
    okunan.gun === null
      ? `verilen metin işlemin İLK YAYIMLANAN hâlidir (${neden}): sonradan değişmiş olabilir${bugunku === undefined ? "" : `; ${gunYaz(bugunku.gun!)} tarihli birleştirilmiş sürümü var${ilkIstendi ? ", maddeler için sorguyu recital yazmadan yineleyin" : ""}`}`
      : `verilen metin ${gunYaz(okunan.gun)} tarihli birleştirilmiş sürümdür (${okunan.celex}): bilgi amaçlıdır, bağlayıcı olan AB Resmî Gazetesi'nde yayımlanan metindir; sonraki değişiklikler görünmeyebilir. Giriş gerekçelerini taşımaz: gerekçe için sorguya recital 1 gibi numarasını yazın`,
    ...(okunan.gun === null || retler.length === 0 ? [] : [`daha yeni birleştirilmiş sürüm verilmedi (${retler.join("; ")}): verilen metin sonradan değişmiş olabilir`]),
    ...(ileri === undefined ? [] : [`ileri tarihli bir birleştirilmiş sürümü de var (${gunYaz(ileri.gun!)}): henüz uygulanmadığı için verilmedi`]),
    ...(okunan.dosya > 1 ? [`bu sürüm ${okunan.dosya} dosyada yayımlanmış, yalnız ilki okundu: ekler eksik olabilir`] : []),
    ...(eksiz ? ["ekler çok büyük olduğu için verilmedi, resmî bağlantıdan okuyun"] : []),
    ...(cikan.length === 0 ? [] : [`kişi listesi taşıyabildiği için verilmeyen bölümler: ${cikan.join(", ")}`]),
    `yürürlük: ${yururluk ?? "bilinmiyor, künyede yazmıyor"}; EUR-Lex'ten doğrulayın`,
    "metin İngilizcedir, kapı çeviri yapmaz",
  ].join(". ");
}

/** Metni verilmeyen kaydın künyesi, tek ögeli liste olarak; nedeni `metin_notu`ndadır. */
const kunyeyle = (oge: ResmiVeri, not: string, uyarilar: readonly string[] = []): AramaSonucu => AramaSonucu.parse({ ogeler: [{ ...oge, metin_durumu: "verilmiyor", bilgi: { ...oge.bilgi, [METIN_NOTU]: not } }], toplam: 1, uyarilar });
const RESMISI = "resmî bağlantıdan açın";
const ATAMA_NOTU = `metni verilmiyor: atama kararı kişi adı taşır; ${RESMISI}`;

async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu | Belge> {
  const celex = kimlikCelex(govde["kimlik"]);
  const mevzuat = /^[123]/.test(celex);
  const satirlar = mevzuat ? kayitlar(await sor(istemci, metinSorgusu(celex), "getir"), (c) => c === celex).kayit.get(celex) : undefined;
  const hepsi = surumler(celex, satirlar ?? []);
  const { ogeler: [oge], uyarilar } = satirlar === undefined ? await celexle(istemci, [celex], "getir") : { ogeler: [ogeKur(celex, satirlar, true)], uyarilar: [] };
  if (oge?.tip !== "resmi_veri") throw new AdaptorHatasi("http_404", "kayit_yok");
  if (!mevzuat) return kunyeyle(oge, `metni verilmiyor: mahkeme kararı ve görüşü dava taraflarının adını taşıyabilir; ${RESMISI}`, uyarilar);
  const yururluk = yururlukOku(satirlar ?? []);
  if (yururluk !== null) oge.bilgi["yururluk"] = yururluk;
  const baslik = oge.bilgi["tam_baslik"] ?? oge.baslik;
  if (atamaMi(baslik)) return kunyeyle(oge, ATAMA_NOTU, uyarilar);
  if (satirlar === undefined || hepsi.length === 0) return kunyeyle(oge, `metni verilemedi: AB Yayın Ofisi'nin deposunda İngilizce HTML metni bulunamadı (yalnız PDF olabilir); ${RESMISI}`, uyarilar);
  const ilk = hepsi.find((s) => s.gun === null);
  const birlesikler = hepsi.filter((s) => s.gun !== null && s.gun <= bugun()).slice(0, BIRLESIK_AZAMI);
  const ilkIstendi = govde["ilk_metin"] === true && ilk !== undefined;
  const atlanan: Atlanan[] = [];
  for (const surum of ilkIstendi ? [ilk] : [...birlesikler, ilk]) {
    if (surum === undefined) continue;
    const okunan = await surumOku(istemci, surum);
    if (typeof okunan === "string") {
      atlanan.push({ celex: surum.celex, neden: okunan });
      continue;
    }
    const suzulen = kisisiz(okunan.metin, baslik);
    if (suzulen === null) return kunyeyle(oge, `metni verilmiyor: kişi listesi taşıyabilir, maddeleri güvenle ayrılamadı; ${RESMISI}`);
    const kunye: ResmiVeri = {
      ...oge,
      metin_durumu: suzulen.cikan.length > 0 || okunan.eksiz ? "izinli_bolumler" : "acilabilir",
      bilgi: { ...oge.bilgi, dil: "İngilizce", ...(surum.gun === null ? {} : { [BIRLESTIRILMIS_SURUM]: surum.celex }), ...(atlanan.length === 0 ? {} : { [DAHA_YENI_SURUM]: atlanan[0]!.celex }), [METIN_NOTU]: metinNotu(surum, hepsi, ilkIstendi, atlanan, suzulen.cikan, okunan.eksiz, yururluk) },
    };
    // Kaynak düzelince daha yeni sürüm okunsun diye yedeğe düşen yanıt uyarı taşır, saklanmaz. Atlanan yalnız kapaksa saklanır; uyarıyı araç künyeden yazar (`abUyarilari`).
    const metin = okunan.eksiz ? `${suzulen.metin}\n\n## ANNEX\n${EKLER_VERILMEDI}` : suzulen.metin;
    return { ...(await belgeKur(okunan.bayt, "text/html", metin)), kunye, ham_b64: null, uyarilar: atlanan.some((x) => x.neden !== MADDESIZ) ? ["metin_eski_olabilir"] : [] };
  }
  return kunyeyle(oge, `metni verilemedi (${retYaz(atlanan).join("; ")}); ${RESMISI}`, ["ayristirma_kaymasi_olasi"]);
}

export const cellarAdaptoru: Adaptor = { kimlik: KAYNAK, islemler: { ara, getir }, kanaryaAlanlari: () => ["tarih", "baslik"] };
