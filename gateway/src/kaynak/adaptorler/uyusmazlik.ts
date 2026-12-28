// Uyuşmazlık Mahkemesi kararları (`sources/uyusmazlik.yaml`, kararlar.uyusmazlik.gov.tr): sitenin tek sayfası hem liste hem arama formudur.
//
// - `ara({})` → listenin ilk sayfası, bir istek. `ara({metin} | {esas_no} | {karar_no})` → iki istek: form durumu taşır (ASP.NET), bu yüzden önce sayfa okunur, durumu aramayla geri gönderilir. Durum okunamazsa arama
//   atılmaz, aramanın yönlendirmesi izlenmez, liste aynen dönerse söylenir (`aramaUygulanmadiMi`): site aramayı işlemezse listeyi verir, son kararlar aranmış gibi dönerdi.
// - `getir({esas_no})` → kararın PDF'i, bir istek. Manifestte `metin: yok` iken buraya hiç gelinmez (`cagir.ts`, `federasyon.ts: tekCagri`). Adres esas numarasından kurulur; belgenin başındaki `ESAS NO` istenen numara değilse metin verilmez. Ham bayt dönmez.
//
// Sayfa 20 satırdır, sonraki sayfa istenmez: dolu sayfa `sonuc_tavani_kesildi` taşır, `toplam` o sayfanın satır sayısıdır. Numara aramasında sitenin numarayı tam mı, içinde geçiyor mu diye aradığı ölçülmedi; yalnız istenen
// numaranın satırı döner.
//
// Mahkeme tarafları baş harfle yazar, ama gövdede açık kalmış ad olabilir (okunan yirmi karardan birinde vardı); heyet açıktır. Bu yüzden verilen metin kararın bütünü değildir: özet, olay, gerekçe ve sonuç, yalnız
// bilinen sözcükleriyle (`../uyusmazlik-karari.ts`). Kişisel numaralar maskelenir, UYAP erişim kodu atılır (`erisimKodsuz`). Gövdeleri `cagir.ts` şemayla doğrular. Hız, yönlendirme ve ana makine denetimi istemcidedir; günlük yazılmaz, hata yutulmaz.

import { maskele } from "../../arsiv/normal";
import { govdeEksikMi, METIN_RESIMDE, NUMARA_RESIMDE } from "../../govde-resim";
import { belgeMetni } from "../belge-metni";
import { AdaptorHatasi } from "../hata";
import { htmlMetne } from "../html";
import type { KaynakIstemcisi } from "../istemci";
import type { Adaptor } from "../kayit";
import { AramaSonucu, belgeKur, ekle, Kunye, temizMetin, type Belge } from "../ortak";
import { gunGecerliMi, gunMetni } from "../saat-tr";
import { kopyaUyarisiniDenetle } from "../kopya-uyarisi";
import { uyusmazlikMetni } from "../uyusmazlik-karari";

const KAYNAK = "uyusmazlik";
const TABAN = "https://kararlar.uyusmazlik.gov.tr/";
const KABUL = { accept: "text/html,application/xhtml+xml;q=0.9" };
/** Listenin bir sayfasındaki satır (ölçüldü). */
const SAYFA_SATIRI = 20;
/**
 * Form aramasının (POST) süre sınırı: sitenin kelime araması yavaştır (26–27 Aralık 2026'da iki istek birlikte 12–26 sn; 28 Aralık'ta POST üç denemede de 20 sn'yi aştı). Form sayfası ve kova beklemesiyle (5 sn) işlem
 * sınırının (`cagir.ts`, 45 sn) altında kalır. Liste, belge ve form sayfası 20 sn'de kalır; `toplu_sorgu`da arama da (`toplu/pay.ts`).
 */
const ARAMA_ZAMAN_ASIMI_MS = 35_000;
/** Formun durumunu taşıyan gizli alanlar; biri eksikse sunucu aramayı çalıştırmaz. */
const GIZLI_ALANLAR = ["__VIEWSTATE", "__VIEWSTATEGENERATOR", "__EVENTVALIDATION"] as const;
/** Gövdenin arama alanı → sitenin arama kapsamı. */
const KAPSAMLAR = { metin: "All", esas_no: "EsasNo", karar_no: "KararNo" } as const;

// --- numara, tarih, bağlantı -------------------------------------------------------------------------------------------

const NUMARA = /^([0-9]{4}) ?\/ ?([0-9]{1,6})$/;
const TARIH = /^([0-9]{1,2})[/.]([0-9]{1,2})[/.]([0-9]{4})(?![0-9])/;

/** `2026/051` → `2026/51`: aynı karar iki numarayla dönmesin. Numara değilse `null`. */
function numaraOku(metin: string): string | null {
  const m = NUMARA.exec(metin);
  return m === null ? null : `${m[1]!}/${Number(m[2])}`;
}

/** `gg/aa/yyyy` → `YYYY-AA-GG`; okunamayan ya da takvimde olmayan gün `null`. */
function tarihOku(metin: string): string | null {
  const m = TARIH.exec(metin);
  if (m === null) return null;
  const [gun, ay, yil] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return yil >= 1000 && gunGecerliMi(yil, ay, gun) ? gunMetni(yil, ay, gun) : null;
}

const belgeAdresi = (esasNo: string): string => `${TABAN}Uploads/${esasNo.replace("/", "-")}.pdf`;

/** `uyusmazlik:2021-77:2022-12`: aynı esas numarasını iki karar taşıyabilir, kimlik karar numarasını da yazar. Karar numarası okunamadıysa yalnız esası taşır; o kimlik künye deposundan yanıtlanmaz (`federasyon.ts: uyusmazlikKunyesi`). */
const kimlikKur = (esasNo: string, kararNo: string | null): string => [KAYNAK, esasNo, ...(kararNo === null ? [] : [kararNo])].map((p) => p.replace("/", "-")).join(":");

function kunyeKur(esasNo: string, kararNo: string | null, tarih: string | null, adres: string): Kunye {
  return Kunye.parse({
    tip: "karar",
    kaynak: KAYNAK,
    kimlik: kimlikKur(esasNo, kararNo),
    tur: "UYUSMAZLIK_KARARI",
    mahkeme: "Uyuşmazlık Mahkemesi",
    esas_no: esasNo,
    karar_no: kararNo,
    karar_tarihi: tarih,
    resmi_link: adres,
  });
}

// --- sayfa ------------------------------------------------------------------------------------------------------------

/** Bağlantı sitenin belgesiyse adresi, değilse `null`. Adres yalnız yoldur: sorgu, parça ve kullanıcı bilgisi atılır, sitenin oraya ekleyeceği erişim kodu yanıta ve depoya girmesin. */
function belgeBaglantisi(href: string): string | null {
  if (!URL.canParse(href, TABAN)) return null;
  const url = new URL(href, TABAN);
  return url.origin === new URL(TABAN).origin && /^\/Uploads\/[^/]+\.pdf$/i.test(url.pathname) ? `${url.origin}${url.pathname}` : null;
}
/** Dosyanın adı bu esas numarasıyla mı başlıyor? (`2021-077.pdf` ve `2021-77-1.pdf` de 2021/77'nindir.) */
function esasinDosyasiMi(adres: string, esasNo: string): boolean {
  const m = /\/Uploads\/([0-9]{4})-([0-9]+)[^/]*$/i.exec(adres);
  return m !== null && `${m[1]!}/${Number(m[2])}` === esasNo;
}

/** `[^<>]`: kapanmayan etiket sonraki etikette biter, tarama sayfa boyuyla doğru orantılı kalır. */
const belgeBaglantilari = (html: string): string[] =>
  [...html.matchAll(/<a\b[^<>]*?\shref=(?:'([^'<>]*)'|"([^"<>]*)")/gi)].map((m) => belgeBaglantisi(m[1] ?? m[2]!)).filter((adres) => adres !== null);

/** Sayfanın formu; `tam`: kapanış etiketi görüldü. Form yoksa `null`: sayfa bu sitenin arama sayfası değildir. */
function formOku(html: string): { ic: string; tam: boolean } | null {
  const bas = html.search(/<form\b/i);
  if (bas < 0) return null;
  const son = html.slice(bas).search(/<\/form\s*>/i);
  return { ic: son < 0 ? html.slice(bas) : html.slice(bas, bas + son), tam: son >= 0 };
}

type Sayfa = { ogeler: Kunye[]; uyarilar: string[]; dolu: boolean };

/** Satır: en az üç hücreli tablo satırı (esas no, karar no, tarih, bağlantılar). Sayfalama satırının hücreleri sayfa numaralarıdır. Formu kapanmayan sayfa yarıda kesilmiştir: okunan satırlar kalır, kayma söylenir. */
function sayfaOku(html: string): Sayfa {
  const form = formOku(html);
  if (form === null) throw new AdaptorHatasi("ayristirma_kaymasi", "arama_formu_yok");
  const ogeler: Kunye[] = [];
  const uyarilar: string[] = form.tam ? [] : ["ayristirma_kaymasi_olasi"];
  const okunan = new Set<string>();
  const esaslar = new Set<string>();
  let satirSayisi = 0;
  let sayfalama = false;
  for (const parca of html.split(/<tr\b/i).slice(1)) {
    const satir = parca.split(/<\/tr\s*>/i, 1)[0]!; // son satır, tablodan sonrasını kendine almasın
    if (satir.includes("Page$")) {
      sayfalama = true;
      continue;
    }
    const hucreler = satir.split(/<td\b/i).slice(1).map((h) => h.slice(h.indexOf(">") + 1));
    if (hucreler.length < 3) continue;
    satirSayisi += 1;
    const [esas, karar, tarih] = hucreler.slice(0, 3).map((h) => temizMetin(htmlMetne(h))) as [string, string, string];
    const esasNo = numaraOku(esas);
    if (esasNo === null) {
      ekle(uyarilar, "ayristirma_kaymasi_olasi");
      continue;
    }
    const [kararNo, gun] = [numaraOku(karar), tarihOku(tarih)];
    if ((karar !== "" && kararNo === null) || (tarih !== "" && gun === null)) ekle(uyarilar, "ayristirma_kaymasi_olasi");
    if (esaslar.has(esasNo)) ekle(uyarilar, "eslesme_belirsiz"); // iki karar, tek adres kuralı: ikisi de kalır
    esaslar.add(esasNo);
    const baglantilar = belgeBaglantilari(satir);
    for (const adres of baglantilar) okunan.add(adres);
    const adres = baglantilar[0] ?? belgeAdresi(esasNo);
    if (!esasinDosyasiMi(adres, esasNo)) ekle(uyarilar, "ayristirma_kaymasi_olasi"); // satırın bağlantısı başka kararın olabilir
    ogeler.push(kunyeKur(esasNo, kararNo, gun, adres));
  }
  const kayipBelge = belgeBaglantilari(html).some((adres) => !okunan.has(adres)); // tablonun dışında kalan belge de kayıp satırdır
  if (ogeler.length === 0 && (satirSayisi > 0 || kayipBelge)) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_ogeleri_okunamadi");
  if (kayipBelge) ekle(uyarilar, "ayristirma_kaymasi_olasi");
  return { ogeler, uyarilar, dolu: sayfalama || satirSayisi >= SAYFA_SATIRI };
}

function formDurumu(html: string): Record<string, string> {
  const alanlar = new Map<string, string>();
  for (const [etiket] of html.matchAll(/<input\b[^<>]*>/gi)) {
    const ad = /\sname="([^"]*)"/i.exec(etiket)?.[1];
    if (ad !== undefined) alanlar.set(ad, /\svalue="([^"]*)"/i.exec(etiket)?.[1] ?? "");
  }
  const durum = GIZLI_ALANLAR.map((ad) => [ad, alanlar.get(ad) ?? ""] as const);
  if (durum.some(([, deger]) => deger === "")) throw new AdaptorHatasi("ayristirma_kaymasi", "form_durumu_yok");
  return Object.fromEntries(durum);
}

/** Site «bulunamadı» diyor mu? Yalnız formun içine bakılır: yardım metni aramanın sonucunu söylemez. Kutulara bakılmaz: site aranan sözü orada geri yazar. */
const bulunamadiMi = (html: string): boolean => /bulunamad/i.test(formOku(html)?.ic.replace(/<input\b[^<>]*>/gi, "") ?? "");

/**
 * Arama, az önce okunan listeyi aynen mi verdi? Çok geçen bir sözde bu doğru sonuç da olabilir, bu yüzden hata değil uyarıdır. Satırların hepsi aranan sözlerin hepsini kendisi taşıyorsa (`2026`) sonuç her iki hâlde de
 * doğrudur. Sözlerden birinin görünmesi yetmez: `görev, 2026` aramasında yıl, süzülmemiş listenin de her satırındadır.
 */
function aramaUygulanmadiMi(liste: Sayfa, sonuc: Sayfa, aranan: string): boolean {
  const ayni = liste.ogeler.length > 0 && liste.ogeler.every((o, i) => JSON.stringify(o) === JSON.stringify(sonuc.ogeler[i]));
  return ayni && !aranan.split(",").every((soz) => sonuc.ogeler.every((o) => `${o.esas_no} ${o.karar_no ?? ""}`.includes(soz.trim())));
}

// --- işlemler ----------------------------------------------------------------------------------------------------------

async function ara(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<AramaSonucu> {
  const liste = await istemci.metinAl("GET", TABAN, { islem: "ara", basliklar: KABUL });
  const alan = (Object.keys(KAPSAMLAR) as (keyof typeof KAPSAMLAR)[]).find((a) => typeof govde[a] === "string");
  if (alan === undefined) {
    const s = sayfaOku(liste.metin);
    if (s.ogeler.length === 0) throw new AdaptorHatasi("ayristirma_kaymasi", "liste_bos");
    return sonucKur(s);
  }

  const aranan = govde[alan] as string;
  const durum = formDurumu(liste.metin);
  const once = sayfaOku(liste.metin);
  const form = new URLSearchParams({ ...durum, txtSearch: aranan, btnSearch: "Ara", rblSearchScope: KAPSAMLAR[alan] });
  const yanit = await istemci.metinAl("POST", TABAN, { islem: "ara", govde: form.toString(), basliklar: { ...KABUL, "content-type": "application/x-www-form-urlencoded" }, yonlendirmeAzami: 0, zamanAsimiMs: ARAMA_ZAMAN_ASIMI_MS });
  const s = sayfaOku(yanit.metin);
  if (s.ogeler.length === 0) {
    if (!bulunamadiMi(yanit.metin)) ekle(s.uyarilar, "ayristirma_kaymasi_olasi"); // «sonuç yok» ile kayma ayırt edilemez
    return sonucKur(s);
  }
  const uygulanmadi = aramaUygulanmadiMi(once, s, aranan);
  if (alan === "metin") {
    // `filtre_yok_sayildi`: kaynak aramayı uygulamamış olabilir (`mevzuat-gov.ts` ile aynı anlam); notunu `federasyon.ts` yazar.
    if (uygulanmadi) for (const u of ["ayristirma_kaymasi_olasi", "filtre_yok_sayildi"]) ekle(s.uyarilar, u);
    return sonucKur(s);
  }

  const numara = numaraOku(aranan);
  const ogeler = s.ogeler.filter((o) => o[alan] === numara);
  const uyarilar = [...s.uyarilar];
  if (s.dolu || uygulanmadi) ekle(uyarilar, "istemci_tarafi_suzme"); // numara, bulunmuş olsa da, görülmeyen sayfada bir daha geçebilir
  return AramaSonucu.parse({ ogeler, toplam: ogeler.length, uyarilar });
}

const sonucKur = ({ ogeler, uyarilar, dolu }: Sayfa): AramaSonucu =>
  AramaSonucu.parse({ ogeler, toplam: ogeler.length, uyarilar: dolu ? [...uyarilar, "sonuc_tavani_kesildi"] : uyarilar });

/** Künyenin okunduğu, belgenin başındaki satırlar: gövde başka kararların numaralarını da anar. */
const BASLIK_SATIRI = 20;

/** Başlıktaki `<etiket> : …` satırının değeri; satır yoksa `null`. Etiketler tek satırda yan yana da olabilir. */
function baslikDegeri(baslik: string, etiket: "ESAS NO" | "KARAR NO" | "KARAR TR"): string | null {
  const m = new RegExp(`(?:^|\\s)${etiket.replace(" ", "\\s+")}\\s*:([^\\n]*)`, "i").exec(baslik);
  return m === null ? null : m[1]!.split(/\s(?:ESAS|KARAR)\s+(?:NO|TR)\s*:/i)[0]!.trim();
}

/** Sözün harfleri arasına boşluk ya da satır sonu girmiş, Türkçe harfi düşmüş ya da ayrı kodlanmış yazımını da tutar. */
const gevsek = (soz: string): string => [...soz.replaceAll(" ", "")].map((h) => ({ ".": "\\.", ü: "u\\u0308?|ü", ş: "s\\u0327?|ş" })[h] ?? h).map((h) => `(?:${h})`).join("\\s*");
const UYAP = gevsek("UYAP");
/** Belgeye özgü kod: tireyle ayrılmış 7, 7, 7 ve 6 harf, sonunda `=` (on kararın 73 sayfasında da böyle). */
const KOD = `${[7, 7, 7, 6].map((n) => `(?:[A-Za-z0-9+/]\\s*){${n}}`).join("[-\\u2010-\\u2015]\\s*")}=`;
const CUMLE_BASI = `${UYAP}(?:(?!${UYAP})[^]){0,60}?${gevsek("bu doküman")}`;
const CUMLE_SONU = `${gevsek("erişebilirsiniz")}(?:[^\\S\\n]*\\.)?`;
/** Cümlenin ortası: başka bir cümlenin sonunu ve başını içermez, kararın kendi UYAP cümlesi ile kod satırı tek cümle sanılmasın. */
const ARA = `(?:(?!${UYAP}|${CUMLE_SONU})[^])`;
const ERISIM_KODU = new RegExp(
  `(?:^[^\\S\\n]*)?(?:${CUMLE_BASI}(?:${ARA}{0,60}?${gevsek("adresinden")}\\s*${KOD}(?:\\s*${gevsek("ile")}\\s*${CUMLE_SONU})?|${ARA}{0,120}?${CUMLE_SONU})|${KOD})[^\\S\\n]*(\\n)?`,
  "gmu",
);
/** Temizlikten sonra kalan adres: cümle de kod da tanınmayan bir yazımdadır (büyük harf, `=`siz ya da bölünmüş kod). Kararların kendi metni bu adresi yazmıyor (okunan on karar). */
const KOD_KALINTISI = new RegExp(gevsek("uyap.gov.tr"), "iu");

/**
 * Kararın her sayfasında yazan «UYAP Bilişim Sistemindeki bu dokümana … adresinden <kod> ile erişebilirsiniz.» cümlesini atar: kod, adları kapatılmamış asıl belgeyi açıyor olabilir. Satıra sığmamış, araya boşluk girmiş
 * cümle ve tek başına kalmış kod da gider; kararın kendi UYAP cümleleri durur.
 *
 * @throws {AdaptorHatasi} `ayristirma_kaymasi` / `erisim_kodu_ayrilamadi`: kodun verildiği adres metinde kaldı, kodun nerede bittiği anlaşılamadı; metin kodla verilmez.
 */
export function erisimKodsuz(metin: string): string {
  // Kendi satırındaki cümle satırıyla gider; satırın ortasındakinin yerine boşluk kalır, yanındaki sözler yapışmasın.
  const kalan = metin.replace(ERISIM_KODU, (_, satirSonu: string | undefined, yer: number) => (yer === 0 || metin[yer - 1] === "\n" ? "" : (satirSonu ?? " "))).trim();
  if (KOD_KALINTISI.test(kalan)) throw new AdaptorHatasi("ayristirma_kaymasi", "erisim_kodu_ayrilamadi");
  return kalan;
}

const numaralar = (metin: string): string[] => [...metin.matchAll(/(?<![0-9])([0-9]{4}) ?\/ ?([0-9]{1,6})(?![0-9/])/g)].map((m) => `${m[1]!}/${Number(m[2])}`);

/** Bölümler, kapalı sözlükten geçmiş hâliyle. Bir sayfası resim olan belgede bölüm resimde kalmış olabilir. */
function verilen(metin: string, uyarilar: string[]): string {
  try {
    return uyusmazlikMetni(metin);
  } catch (e) {
    throw e instanceof AdaptorHatasi && govdeEksikMi({ uyarilar }) ? new AdaptorHatasi("pdf_donusturulemedi", METIN_RESIMDE) : e;
  }
}

async function getir(istemci: KaynakIstemcisi, govde: Record<string, unknown>): Promise<Belge> {
  const esasNo = numaraOku(govde["esas_no"] as string)!; // biçimi şema denetledi
  const adres = belgeAdresi(esasNo);
  const { bayt } = await istemci.istek("GET", adres, { islem: "getir" });
  const uyarilar: string[] = [];
  const { metin: okunan, mime } = await belgeMetni(bayt, uyarilar).catch((e: unknown) => {
    // Taranmış belge: metin katmanı yok, sayfası resim. Bozuk ya da şifreli belgede uyarı yoktur.
    throw e instanceof AdaptorHatasi && e.sebep === "pdf_donusturulemedi" && govdeEksikMi({ uyarilar }) ? new AdaptorHatasi("pdf_donusturulemedi", METIN_RESIMDE) : e;
  });

  const metin = erisimKodsuz(okunan);
  const baslik = metin.split("\n").filter((s) => s.trim() !== "").slice(0, BASLIK_SATIRI).join("\n");
  const esas = baslikDegeri(baslik, "ESAS NO");
  const yazan = numaralar(esas ?? metin);
  if (!yazan.includes(esasNo)) {
    // Başlığı okunan belge başka bir kararsa metni verilmez. Başlığı okunamayan belge ancak istenen numarayı taşıyorsa verilir (aşağıda).
    if (esas !== null && yazan.length > 0) throw new AdaptorHatasi("ayristirma", "kimlik_uyusmazligi");
    throw govdeEksikMi({ uyarilar }) ? new AdaptorHatasi("pdf_donusturulemedi", NUMARA_RESIMDE) : new AdaptorHatasi("ayristirma_kaymasi", "kimlik_dogrulanamadi");
  }
  if (esas === null) ekle(uyarilar, "eslesme_belirsiz"); // numarayı yalnız anan başka bir karar da olabilir
  kopyaUyarisiniDenetle(okunan);
  const belge = await belgeKur(bayt, mime, maskele(verilen(metin, uyarilar)).metin);
  const kunye = kunyeKur(esasNo, numaraOku(baslikDegeri(baslik, "KARAR NO") ?? ""), tarihOku(baslikDegeri(baslik, "KARAR TR") ?? ""), adres);
  return { ...belge, kunye, ham_b64: null, uyarilar: [...belge.uyarilar, ...uyarilar] };
}

export const uyusmazlikAdaptoru: Adaptor = {
  kimlik: KAYNAK,
  islemler: { ara, getir },
  kanaryaAlanlari: () => ["mahkeme", "esas_no", "karar_no", "karar_tarihi"],
};
