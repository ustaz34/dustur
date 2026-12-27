// Gazete kalemi ve metninden olay (tasarım 2026-12-27 proje aboneliği §6.3).
//
// null yalnız «olay değil» demektir: atama, ilan, yargı kararı, üniversite yönetmeliği; Anayasa Mahkemesi'nin ret ve bireysel başvuru kararı. Okunamayan hiçbir şey olayı düşürmez, `bilinmeyenler`e yazılır:
//   - `metin`: metin yok, boş ya da kesik. Numara, tür ve başlıkta adı geçen düzenleme yine doldurulur.
//   - `duzenleme`: değiştirme cümlesinin düzenlemesi okunamadı, ya da başlık değişiklik diyor ama hepsi bulunamadı (`… ile Bazı Kanunlarda Değişiklik …`, metin yok);
//     mahkemenin bir iptali okunamadı; yönetmeliğin dayanağı eksik okunmuş olabilir. Okunanlar her durumda yazılır.
//     Dayanağından hiç söz etmeyen değişiklik yönetmeliği ve tebliği olağandır, bilinmeyen sayılmaz: böyle bir değişiklikte dayanak eşleşmesi kurulamaz, düzenleme adıyla izlenmelidir.
//   - `madde`: değişen düzenleme belli, maddesi değil. Bütünüyle kalkan ve yalnız dayanak olan düzenlemede aranmaz.
//   - `yururluk`: ne gün ne alıntı var; ya da erteleme alıntısı iptallerin yalnız bir bölümü için.

import { numaraliDuzen, numarasizDuzen, type Duzen } from "./atif";
import { iptalleriBul } from "./aym";
import type { KalemTuru } from "./baslik";
import { dayanakOku, duzle, kucult } from "./dayanak";
import { degisiklikleriBul } from "./degisiklik";
import { duzlestir, jetonla, sade } from "./jeton";
import { BILINMEYENLER, type Etkilenen, type GazeteKalemi, type Olay, type OlayTuru } from "./tipler";
import { yururluguOku } from "./yururluk";

export type { KalemTuru };
type OlayOlan = Exclude<KalemTuru, "universite" | "atama" | "ilan" | "yargi" | "diger">;
const OLAY_OLMAYAN: ReadonlySet<KalemTuru> = new Set(["universite", "atama", "ilan", "yargi", "diger"]);

const DEGISIKLIK = /değişiklik\s+yapılma|değiştirilmesi|yürürlükten\s+kaldırılma|eklenmesi/iu;
/** Başlığın değiştirilenleri sayan bölümünün sonu. */
const DEGISTIRILENLER_SONU = /\s(?:değişiklik\s+yapılma|yürürlükten\s+kaldırılma)/iu;
/** Başlık değiştirilenlerin hepsini saymıyor: `… ile Bazı Kanunlarda`. */
const SAYILMAYAN = /(?:^|\s)(?:bazı|diğer|çeşitli)\s/iu;
const ESAS_KARAR = /\bE\s?[.:]{1,2}\s?(\d{4}\/\d{1,4})\s?,?\s?K\s?[.:]{1,2}\s?(\d{4}\/\d{1,4})/u;
/** Dayanaktan söz ediyor olabilecek her şey. Bilerek geniştir: fazla eşleşme yalnız bilinmeyen yazdırır, eksiği dayanağı sessizce düşürürdü. Sonuncusu, dayanak sözü bozuk yazılmış olsa da düzenlemenin kendini bir kanunla andığı cümledir. */
const DAYANAK_SOZU =
  /(?<!\p{L})(?:dayan(?!ıklı|ışma)|dayal|istina[dt]|binaen|mucibince|doğrultusunda|uyarınca|gereğince|gereği|göre(?!\p{L})|kapsamında|çerçevesinde)|verdiği\syetki|yetki\p{L}{0,4}\skullanılarak|(?<!\p{L})bu\s(?:yönetmeli|tebliğ)[^.;\n]{0,200}?\d\ssayılı/u;
/** Kanunu, KHK'yi ve Cumhurbaşkanlığı kararnamesini değiştiremeyen türler. */
const KANUNU_DEGISTIREMEZ: ReadonlySet<KalemTuru> = new Set(["yonetmelik", "teblig", "kurul_karari"]);
const KANUN_ADRESI = /^tr:\/\/(?:kanun|khk|cbk)\//;
const KANUN_ADI = /(?:Kanunu?|Yasası?|Kararname(?:si)?|KHK|CBK)$/u;
/** Kurul kararı dayanağını yazmak zorunda değildir; yazdığı bu sözlerden anlaşılır. */
const DAYANAK_YAZIYOR = /(?<!\p{L})(?:dayanak|dayanılarak|dayanarak|istinaden)(?!\p{L})/u;
/** Norm denetimi olmayan Anayasa Mahkemesi kararı, başlıktan: `E: 2024/12 (Siyasi Parti Mali Denetimi)`. */
const PARTI_KARARI = /\(siyas[iî]\sparti\s(?:[-–]\s)?(?:mal[iî]\sdenetim|kapatma)/u;
const BASLIK_AZAMI = 2_000;

/** Kalemin kendi numarası: başlığın başında (`7599 Yenilenebilir …`), ayraçta (`(Kararname Numarası: 192)`) ya da metnin başında (`Kanun No. 7599`). `5346 Sayılı Kanunda …` değiştirilenin numarasıdır, `2027 Yılı … Bütçe Kanunu` numara değildir. */
function kendiNumarasi(baslik: string, metin: string): string | null {
  const basta = /^\s?(?:KHK\s?\/\s?)?(\d{1,5})\s(?!(?:sayılı|yılı|mali yılı|malî yılı)\s)/iu.exec(baslik);
  if (basta !== null) return basta[1]!;
  return /(?:kanun|kararname)\s?(?:no|numarası|sayısı)\s?[.:]{0,2}\s?(?:KHK\s?\/\s?)?(\d{1,5})(?!\d)/iu.exec(`${baslik}\n${metin.slice(0, 2_000)}`)?.[1] ?? null;
}

/** Başlıkta adıyla ya da numarasıyla geçen değiştirilen düzenlemeler. */
function basliktakiler(baslik: string): Duzen[] {
  const son = DEGISTIRILENLER_SONU.exec(baslik);
  if (son === null) return [];
  const j = jetonla(baslik, 0, son.index);
  const sonuc: Duzen[] = [];
  for (let i = 0; i < j.length; ) {
    const a = j[i]!.tur === "sayi" ? numaraliDuzen(baslik, j, i) : numarasizDuzen(baslik, j, i);
    if (a?.kaynak === "belli") sonuc.push(...a.duzenler);
    i = a?.son ?? i + 1;
  }
  return sonuc;
}

type Kimlik = { adres: string | null; ad: string | null };
const kimlik = (e: Kimlik): string | null => e.adres ?? e.ad;
const kanunMu = (e: Kimlik): boolean => (e.adres === null ? e.ad !== null && KANUN_ADI.test(e.ad) : KANUN_ADRESI.test(e.adres));
const duzAd = (e: Kimlik): string => sade(e.ad ?? "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Aynı düzenleme mi. Yönetmelik ve tebliğin adresi yoktur, adı başlıkla gövdede ayrı yazılabilir: `X Tebliği`, `X TEBLİĞİ (Sıra No: 5)`; `Millî`, `Milli`. */
const ayniMi = (a: Kimlik, b: Kimlik): boolean => kimlik(a) === kimlik(b) || (a.adres === null && b.adres === null && (duzAd(a).includes(duzAd(b)) || duzAd(b).includes(duzAd(a))));

/**
 * Yönetmelik, tebliğ ve kurul kararı kanunu, KHK'yi ve Cumhurbaşkanlığı kararnamesini değiştiremez: gövdesinde böyle görünen, kanunu anlatan cümledir (`213 sayılı Kanunun … maddesinde … hükme bağlanmıştır`), değişen yazılmaz.
 * Cumhurbaşkanı kararı kanuna ekli listeyi ve oranı değiştirebilir: kanun yazılır, ama anlatan yüklem değişiklik sayılmaz. Oranı kanunun yetkisiyle belirliyorsa o kanun dayanaktır; başlık değişiklik diyorsa
 * değişen aranır, bulunamazsa zaten bilinmeyen yazılır. `… maddesi gereğince karar verilmiştir` başlığa bakılmadan dayanaktır.
 * `eksik`: dayanak kanunlarının hepsi okunamamış olabilir. Kurul kararının dayanağını yazması beklenmez: ondan hiç söz etmiyorsa eksik sayılmaz.
 * Bilinen eksik: `6331 sayılı Kanunun 30 uncu maddesi ile yeniden düzenlenen yetkiye ve 4857 sayılı …` yazımında ilk kanun dayanakta görünmez, eksik de sayılmaz.
 */
function etkilenenleriBul(tur: OlayOlan, baslik: string, metin: string | null): { etkilenenler: Etkilenen[]; eksik: boolean } {
  const altDuzenleme = KANUNU_DEGISTIREMEZ.has(tur);
  const kararVerme = tur === "cb_karari" || tur === "kurul_karari";
  const secenek = { genisAnlatim: kararVerme || tur === "cbk", belirleme: tur === "cb_karari" && !DEGISIKLIK.test(baslik), kararVerme };
  const hepsi = metin === null ? [] : degisiklikleriBul(metin, secenek);
  const bulunan = hepsi.filter((e) => e.iliski === "degisen" && (!altDuzenleme || !kanunMu(e)));
  const okunan = bulunan.filter((e) => kimlik(e) !== null);
  // başlıkta yazıp metinde okunamayan: numarasız kanun adı ancak metinde hiçbir düzenleme okunamadıysa (metin onu numarasıyla da anmış olabilir)
  const eksik = basliktakiler(baslik).filter((d) => (altDuzenleme ? !kanunMu(d) : okunan.length === 0 || d.adres !== null) && !okunan.some((e) => ayniMi(e, d)));
  const basliktan = eksik.map((d): Etkilenen => ({ adres: d.adres, ad: d.ad, maddeler: null, islem: "degisti", butunuyle: false, iliski: "degisen", simdi: null }));
  const dayanak = metin === null || !altDuzenleme ? { kanunlar: [], anlasildi: true } : dayanakOku(metin);
  const dayanaklar = dayanak.kanunlar.map((no): Etkilenen => ({ adres: `tr://kanun/${no}`, ad: null, maddeler: null, islem: "eklendi", butunuyle: false, iliski: "dayanak", simdi: null }));
  const degisenler = [...bulunan, ...basliktan];
  const kararinki = hepsi.filter((e) => e.iliski === "dayanak" && ![...degisenler, ...dayanaklar].some((x) => kimlik(x) === kimlik(e)));
  return { etkilenenler: [...degisenler, ...dayanaklar, ...kararinki], eksik: !dayanak.anlasildi && (tur !== "kurul_karari" || DAYANAK_YAZIYOR.test(kucult(duzle(metin ?? "")))) };
}

/**
 * @param tur kalemin türü (`kalemTuru(kalem.baslik)`, Görev 1). Varsayılanı yoktur: türü bilinmeyen ilan kanun sayılmamalı.
 * @param secenek `tam: false`: kapı metnin kesik olduğunu söyledi. Okunan yazılır, `metin` bilinmeyen olur; ret görünen Anayasa Mahkemesi kararı da düşmez.
 */
export function olayKur(kalem: GazeteKalemi, metin: string | null, tur: KalemTuru, { tam = true }: { tam?: boolean } = {}): Olay | null {
  if (OLAY_OLMAYAN.has(tur)) return null;
  const t = tur as OlayOlan;
  const baslik = duzlestir(kalem.baslik.slice(0, BASLIK_AZAMI)).replace(/\n/g, " ");
  const govde = metin === null || metin.trim() === "" ? null : metin;
  const degistirir = DEGISIKLIK.test(baslik);
  const bilinmeyen = new Set<(typeof BILINMEYENLER)[number]>();
  if (govde === null || !tam) bilinmeyen.add("metin");

  let olayTuru: OlayTuru;
  let degistiren: Olay["degistiren"] = null;
  let etkilenenler: Etkilenen[];
  let yururluk: Olay["yururluk"];
  if (t === "aym") {
    if (/başvuru\s+numaralı/iu.test(baslik)) return null; // bireysel başvuru kanun iptal etmez; kesik metni de olay değildir
    if (govde === null && PARTI_KARARI.test(kucult(baslik))) return null; // metni varsa okuyucu karar verir: künyesi öyle olsa da «İPTALİNE» diyen karar okunur
    const karar = govde === null ? null : iptalleriBul(govde, { tam });
    if (karar !== null && karar.iptaller.length === 0) return null; // baştan sona okundu, iptal yok; okunamayan karar kimliksiz kayıt verir
    const sayi = ESAS_KARAR.exec(baslik);
    const no = karar?.esasKarar ?? (sayi === null ? null : `E: ${sayi[1]}, K: ${sayi[2]}`);
    olayTuru = "aym_iptal";
    if (no !== null) degistiren = { tur: "aym", no };
    etkilenenler = karar?.iptaller ?? [];
    yururluk = { gun: null, alinti: karar?.erteleme ?? null };
    if (karar === null) bilinmeyen.add("duzenleme"); // iptal mi, ret mi bilinmiyor
    if (karar?.ertelemeKismi === true) bilinmeyen.add("yururluk"); // öbür iptaller yayım günü yürürlüğe girer
  } else {
    olayTuru = t === "kanun" ? (degistirir ? "kanun_degisikligi" : "yeni_kanun") : t;
    const no = t === "kanun" || t === "khk" || t === "cbk" ? kendiNumarasi(baslik, govde ?? "") : null;
    if (no !== null) degistiren = { tur: t as "kanun" | "khk" | "cbk", no };
    const okunan = etkilenenleriBul(t, baslik, govde);
    etkilenenler = okunan.etkilenenler.filter((e) => no === null || e.adres !== `tr://${t}/${no}`);
    yururluk = govde === null ? { gun: null, alinti: null } : yururluguOku(govde, kalem.gun);
    const degisen = etkilenenler.some((e) => e.iliski === "degisen");
    const dayanaksizDegisiklik = (): boolean => degistirir && tam && etkilenenler.some((e) => e.iliski === "degisen" && kimlik(e) !== null) && !DAYANAK_SOZU.test(kucult(duzle(govde ?? "")));
    if (okunan.eksik && !dayanaksizDegisiklik()) bilinmeyen.add("duzenleme");
    if (degistirir && (!degisen || (govde === null && SAYILMAYAN.test(baslik)))) bilinmeyen.add("duzenleme");
  }
  if (etkilenenler.some((e) => kimlik(e) === null)) bilinmeyen.add("duzenleme");
  etkilenenler = etkilenenler.filter((e) => kimlik(e) !== null);
  if (etkilenenler.some((e) => e.iliski === "degisen" && e.maddeler === null && !e.butunuyle)) bilinmeyen.add("madde");
  if (yururluk.gun === null && yururluk.alinti === null) bilinmeyen.add("yururluk");

  const { gun, mukerrer, sira, resmi_link } = kalem;
  return {
    id: `rg:${gun}/${mukerrer ?? 0}/${sira}`,
    tur: olayTuru,
    rg: { gun, mukerrer, sira, baslik: kalem.baslik, resmi_link },
    degistiren,
    etkilenenler,
    yururluk,
    bilinmeyenler: BILINMEYENLER.filter((b) => bilinmeyen.has(b)),
  };
}
