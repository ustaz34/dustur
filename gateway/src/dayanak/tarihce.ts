// Bir kanunun değişiklik günlüğü: metnindeki notlar, dipnotları, iptal kararları ve sonundaki yürürlük çizelgesi tek listede, aynı gün aynı kanun tek kayıt.
//
// - HİÇBİR ŞEY UYDURULMAZ. Gün notta yazan gündür (kanunda KABUL günü, iptalde kararın günü); yürürlük günü ayrı alandır ve yalnız çizelgeden okunur. Eski metin yalnız dipnotun tırnak içinde verdiği sözdür: `“altı ay”
//   ibaresi “üç yıl” şeklinde değiştirilmiştir`. Hangi sözün hangi kanunla değiştiği cümleden kesin okunamıyorsa (iki kanun, eşit olmayan listeler) verilmez.
// - EKSİK OLAN SAYILIR: tarihi okunamayan not, tanımı elde olmayan dipnot, notlarda bulunmayıp yalnız çizelgede duran kanun. Çizelgeden gelen kaydın günü (kabul) bilinmez, null'dır; düzenlemesi okunamayan çizelge satırı kayıt olmaz.
// - Kanunun İLK metni kayıt değildir; bütünüyle yeniden yazılan maddenin önceki notları metinden silinmiş olabilir: liste, kaynağın bugün taşıdığı notlardır.
// - Madde dışındaki parçaların (künye, cetvel, tarife, kanuna işlenemeyen hüküm) notları `madde: null` ile girer.

import { kapsar, maddeDizini, maddeNoAyni, maddeNoYaz, type MaddeAraligi, type MaddeNo } from "../araclar/madde-ayikla";
import type { DegisiklikTuru } from "../tipler";
import { ISLENEMEYEN, NUMARALI_CETVEL } from "../mevzuat-derinlik";
import { trBuyuk, trKucuk } from "../turkce";
import { cizelgeOku, cizelgeyiBul, type CizelgeSatiri } from "./cizelge";
import { BLOK_BASI, maddeTanimlari, tanimlariCoz } from "./dipnot-tanimi";
import { kisalt } from "./degisiklik-notu";
import { ayrintiliNotlar, type AyrintiliNot } from "./not-eki";

export type TarihceDegisikligi = Yer & {
  tur: DegisiklikTuru;
  /** Değişen parça: `ikinci fıkra`, `(3)`; maddenin bütünüyse `maddenin bütünü`, okunamadıysa null. */
  yer: string | null;
  not: string;
  eski: string | null;
  yeni: string | null;
};
export type Degistiren = { tur: "kanun" | "khk" | "aym" | "diger"; no: string | null };
export type TarihceKaydi = {
  tarih: string | null;
  gunTuru: "kabul" | "karar" | "resmi_gazete" | null;
  degistiren: Degistiren;
  degisiklikler: TarihceDegisikligi[];
  yururluk: Pick<CizelgeSatiri, "gun" | "metin" | "maddeler">[];
};
type Yer = { madde: string | null; araliklar: readonly MaddeAraligi[] };
export type Tarihce = {
  /** Eski önce; aynı günün kayıtları metindeki sırayla. Kabul günü bilinmeyen kayıt sondadır (`yeniOnce`da da). */
  kayitlar: TarihceKaydi[];
  /** Tarihi okunamayan notlar: maddesi ve metni. */
  okunamayan: (Yer & { not: string })[];
  /** Metinde imi olup tanımı elde olmayan dipnotlar, maddesiyle. */
  eksikDipnot: (Yer & { no: number })[];
  cizelge: "okundu" | "yok" | "okunamadi";
  /** Aynı numarayla ikinci metni olan maddeler: yalnız ilkinin notları okundu. */
  ikiMetinli: string[];
  /** Metindeki maddeler. */
  maddeler: { araliklar: readonly MaddeAraligi[]; metin: string }[];
};
export type TarihceGirdisi = {
  /** Kanunun arşivdeki parçaları, sırayla. */
  parcalar: readonly { madde_no: string | null; ham: string }[];
  /** Dipnot tanımları ayrı verildiyse; null ise tanımlar metnin sonundaki bloktan okunur. */
  dipnotlar: string | null;
  /** Çizelge ayrı verildiyse; null ise metinde aranır. */
  cizelge: string | null;
};

const BUTUN = "maddenin bütünü";
/** Dipnotun yanıta giren en çok karakteri: yürürlük sözü çoğu kez sonundadır. */
const DIPNOT_AZAMI = 600;

// --- dipnotun tırnak içindeki eski ve yeni sözü ---------------------------------------------------------------------------------

const TIRNAKLI = /[“„"]([^“”„"]{1,1500})[”“"]/gu;
const CINS = "(?:ibare(?:si|leri)|ifade(?:si|leri)|sözcü(?:ğü|kleri)|kelime(?:si|leri)|rakam(?:ı|ları)|oran(?:ı|ları)|cümle(?:si|leri)|bölüm(?:ü|leri)|miktar(?:ı|ları)|bend[ii]|fıkra(?:sı|ları))(?!\\p{L})";
const CINSLI = new RegExp(`^\\s{0,3}(?:${CINS}|iken(?!\\p{L}))`, "u");
const SEKLINDE = new RegExp(`^\\s{0,3}(?:${CINS}\\s{1,2})?(?:(?:şeklinde|biçiminde)(?:,|\\sve(?!\\p{L}))|(?:şeklinde|olarak|biçiminde)(?!\\p{L})[^“”„"]{0,120}?değiştiril)`, "u");
const SONRAKI_CIFT = /^\s{0,3}(?:,|ve(?!\p{L})|;)/u;
const EYLEM = /ekle|çıkar|değiştir|kaldır|iptal|düzenle|gelmek üzere/u;
const CIKARMA = /çıkart?ıl|yürürlükten kaldırıl|iptal edil/u;

type Ibare = { eski: string | null; yeni: string | null; yer: number };
/** Tanımdaki kesin okunan söz değişiklikleri; `yer`: değişikliği bildiren fiilin yaklaşık yeri. */
export function ibareler(tanim: string): Ibare[] {
  const t = trKucuk(tanim);
  const ham = t.length === tanim.length ? tanim : t; // uzunluk değiştiyse yerler tutmaz: küçük harflisi verilir
  const sozler = [...t.matchAll(TIRNAKLI)].map((m) => ({ metin: ham.slice(m.index + 1, m.index + m[0].length - 1).trim(), bas: m.index, son: m.index + m[0].length }));
  const ardi = (i: number): string => t.slice(sozler[i]!.son, sozler[i + 1]?.bas ?? t.length);
  const cikti: Ibare[] = [];
  let liste = 0; // `“a”, “b” ve “c” ibareleri`: cinsi yazılmadan sıralanan önceki sözler
  for (let i = 0; i < sozler.length; i++) {
    const a = ardi(i);
    const cins = CINSLI.exec(a);
    if (cins === null) {
      liste = /^\s{0,3}(?:,|ve|ile|veya)\s{0,3}(?:ve\s)?$/u.test(a) ? liste + 1 : 0;
      continue;
    }
    const oncekiler = liste;
    liste = 0;
    const kalan = a.slice(cins[0].length);
    const eylem = EYLEM.exec(kalan);
    if (eylem === null) {
      // `“A” ibaresi “B”, … “C” ibaresi “D” şeklinde değiştirilmiştir`: çiftler «şeklinde»ye dek sürer.
      if (oncekiler > 0) continue;
      const ciftler: Ibare[] = [];
      let j = i;
      let tamam = false;
      while (j + 1 < sozler.length) {
        const oncesi = ardi(j);
        const c = CINSLI.exec(oncesi);
        if (c === null || EYLEM.test(oncesi.slice(c[0].length))) break;
        ciftler.push({ eski: sozler[j]!.metin, yeni: sozler[j + 1]!.metin, yer: sozler[j + 1]!.son });
        const sonrasi = ardi(j + 1);
        if (SEKLINDE.test(sonrasi)) {
          tamam = true;
          break;
        }
        if (!SONRAKI_CIFT.test(sonrasi) || EYLEM.test(sonrasi)) break;
        j += 2;
      }
      if (tamam) {
        cikti.push(...ciftler);
        i = j + 1;
      }
      continue;
    }
    const yer = sozler[i]!.son + cins[0].length + eylem.index;
    const ilkEylem = kalan.slice(eylem.index);
    if (/^ekle/u.test(ilkEylem)) cikti.push({ eski: null, yeni: sozler[i]!.metin, yer });
    else if (CIKARMA.test(ilkEylem.slice(0, 30)) || (/iken/u.test(cins[0]) && /^değiştir/u.test(ilkEylem))) for (let n = i - oncekiler; n <= i; n++) cikti.push({ eski: sozler[n]!.metin, yeni: null, yer });
  }
  return cikti;
}

// --- değişen parçanın yeri ------------------------------------------------------------------------------------------------------

const SIRA = "(?:(?:on\\s?)?(?:birinci|ikinci|üçüncü|dördüncü|beşinci|altıncı|yedinci|sekizinci|dokuzuncu)|onuncu|son|ilk|\\(\\p{L}{1,2}\\)|\\(\\d{1,2}\\))";
const PARCA = "(?:fıkra|ben[dt]|cümle|alt ben[dt]|paragraf)";
const SIRALAR = `${SIRA}(?:(?:,|,?\\sve)\\s${SIRA}){0,6}`;
/** `birinci fıkrasının (a) bendi`, `birinci ve üçüncü fıkraları`. */
const PARCALAR = `((?:${SIRALAR}\\s(?:numaralı\\s)?${PARCA}\\p{L}{0,8}(?:,?\\s(?:ile|ve)?\\s?)?){1,4})`;
const MADDENIN_PARCASI = new RegExp(`(?:bu |^)maddenin\\s${PARCALAR}`, "u");
/** Cümlede anılan bütün yerler; değiştiren kanunun kendi fıkrası (`… maddesinin ikinci fıkrasıyla`) değil. */
const YERLER = new RegExp(`(?<!\\p{L})${PARCALAR}`, "gu");
const ARACLA = /(?:yla|yle|ile)[,\s]*$/u;
/** `birinci fıkrasından sonra gelmek üzere fıkra eklenmiştir`: eklenen fıkra birinci fıkra değildir. */
const SONRASINA = /^\s{0,3}(?:sonra|önce)\sgelmek/u;
const BU_FIKRA = /(?<!\p{L})bu (?:fıkra|bent|bend|cümle|alt ben[td])/u;

const yerYaz = (yer: string): string => yer.replace(/(?:l[ae]r)?(?:[ıiuü]?n[dt][ae]n?|s[ıi]nd[ae]n?|n[ae]|d[ae]n?|n[ıiuü]n)?[,\s]*$/u, "").trim().replace(/(fıkra|cümle)(?:l[ae]r)?s?[ıi]$/u, "$1");
/** `tumce`: dipnotun bu işlemi anlatan bölümü; `tek`: dipnotta başka işlem yok. Birden çok yer anılıyorsa hangisi olduğu yazılmaz. */
function dipnotunYeri(tumce: string, tek: boolean, maddeMetni: string, imYeri: number): string | null {
  const t = trKucuk(tumce).replace(/[“„"][^“”„"]*[”“"]/gu, " … ");
  const yerler = [...t.matchAll(YERLER)].filter((m) => !ARACLA.test(m[1]!) && !SONRASINA.test(t.slice(m.index + m[0].length))).map((m) => m[1]!);
  if (new Set(yerler.map(yerYaz)).size > 1) return null;
  if (!tek && yerler.length === 1) return yerYaz(yerler[0]!);
  if (/(?<!\p{L})bu maddenin başlığı|madde başlığı/u.test(t)) return "madde başlığı";
  const m = MADDENIN_PARCASI.exec(t);
  if (m !== null) return yerler.length === 0 ? null : yerYaz(m[1]!);
  if (!tek || !BU_FIKRA.test(t) || imYeri < 0 || /(?<!\p{L})bu \p{L}{4,12} (?:sonra|önce) gelmek/u.test(t)) return null;
  const imler = [...maddeMetni.slice(0, imYeri).matchAll(/(?:^|\n|[–-]\s?)\s{0,3}(\(\d{1,2}\))\s/gu)];
  return imler.at(-1)?.[1] ?? null;
}

// --- kurma -----------------------------------------------------------------------------------------------------------------------

function maddeAdi(araliklar: readonly MaddeAraligi[]): string | null {
  if (araliklar.length === 0) return null;
  return araliklar.map(({ ilk, son }) => (ilk.sayi === son.sayi && ilk.harf === son.harf ? maddeNoYaz(ilk) : `${maddeNoYaz(ilk)}–${maddeNoYaz({ ...son, onek: "" })}`)).join(", ");
}

function degistireni(n: AyrintiliNot): Degistiren {
  if (n.tur === "iptal" && n.kanun_no === null && (n.ek.mahkeme || n.ek.aym !== null)) return { tur: "aym", no: n.ek.aym === null ? null : `E. ${n.ek.aym.esas}, K. ${n.ek.aym.karar}` };
  if (n.kanun_no === null) return { tur: "diger", no: null };
  return n.kanun_no.startsWith("KHK-") ? { tur: "khk", no: n.kanun_no.slice(4) } : { tur: "kanun", no: n.kanun_no };
}

/** `ek`: madde dışındaki bölümün adı (`(1) SAYILI TARİFE`, `kanuna işlenemeyen hüküm`); maddede ve künyede null. */
type Bolum = Yer & { metin: string; govde: number; maddeDisi: boolean; ek: string | null };

const ISLENEMEYEN_ADI = "kanuna işlenemeyen hüküm";
/** Metni ek başlıklarından böler: son maddenin ardındaki tarife ve işlenemeyen hüküm maddenin değildir. İlk parçanın adı null. */
function ekleriAyir(metin: string): { ek: string | null; metin: string }[] {
  const cikti = [{ ek: null as string | null, satirlar: [] as string[] }];
  for (const satir of metin.split("\n")) {
    const sade = satir.replace(/\[\d{1,3}\]/g, "").trim();
    const ad = sade.length > 400 ? null : ISLENEMEYEN.test(sade) || sade.startsWith("İŞLENEMEYEN HÜKÜM") ? ISLENEMEYEN_ADI : sade.length <= 120 && NUMARALI_CETVEL.test(trBuyuk(sade.replace(/ ?\(.{0,3}(?:Ek|Değişik|Mülga).*$/u, ""))) ? sade.slice(0, 60) : null;
    if (ad !== null) cikti.push({ ek: ad, satirlar: [satir] });
    else cikti.at(-1)!.satirlar.push(satir);
  }
  return cikti.map(({ ek, satirlar }) => ({ ek, metin: satirlar.join("\n") }));
}

/** Parçalar madde madde; dipnot bloğu ayrılır. */
function bolumle(parcalar: TarihceGirdisi["parcalar"], blokAranir: boolean): { bolumler: Bolum[]; blok: string | null; ikiMetinli: string[] } {
  const ham: { no: string | null; metin: string }[] = [];
  let blok: string[] | null = null;
  for (const p of parcalar) {
    if (blok !== null) {
      blok.push(p.ham);
      continue;
    }
    const yer = blokAranir ? p.ham.search(BLOK_BASI) : -1;
    const metin = yer < 0 ? p.ham : p.ham.slice(0, yer);
    if (yer >= 0) blok = [p.ham.slice(yer)];
    if (metin.trim() === "") continue;
    const son = ham.at(-1);
    if (son !== undefined && son.no === p.madde_no && p.madde_no !== null) son.metin += `\n${metin}`;
    else ham.push({ no: p.madde_no, metin });
  }
  const ikiMetinli = new Set<string>();
  const gorulen = new Set<string>();
  let acikEk: string | null = null;
  const bolumler = ham.flatMap(({ no, metin: butun }): Bolum[] => {
    // Maddeyle gelen parça tarifeyi kapatır; işlenemeyen hükümlerin altındaki maddeler ise başka kanunlarındır.
    if (no !== null && acikEk !== ISLENEMEYEN_ADI) acikEk = null;
    const [ilk, ...ekler] = ekleriAyir(butun);
    const cikti: Bolum[] = [];
    const disi = (metin: string): Bolum => ({ madde: null, araliklar: [], metin, govde: 0, maddeDisi: true, ek: acikEk });
    if (ilk!.metin.trim() !== "") {
      if (no === null || acikEk !== null) cikti.push(disi(ilk!.metin));
      else {
        const { basliklar } = maddeDizini(ilk!.metin, true);
        const araliklar = basliklar[0]?.araliklar ?? [];
        const madde = maddeAdi(araliklar) ?? no.replace("gecici", "geçici").replace("mukerrer", "mükerrer").replace(/_/g, " ");
        if (gorulen.has(no) || basliklar.length > 1) ikiMetinli.add(madde);
        gorulen.add(no);
        cikti.push({ madde, araliklar, metin: ilk!.metin, govde: basliklar[0]?.ofset ?? 0, maddeDisi: false, ek: null });
      }
    }
    for (const e of ekler) {
      if (acikEk !== ISLENEMEYEN_ADI) acikEk = e.ek;
      cikti.push(disi(e.metin));
    }
    return cikti;
  });
  return { bolumler, blok: blok === null ? null : blok.join("\n"), ikiMetinli: [...ikiMetinli] };
}

const yururlukGunu = (k: Pick<TarihceKaydi, "yururluk">): string => k.yururluk.map((y) => y.gun).find((g) => g !== null) ?? "9999";
/** Eski önce. Günü bilinmeyen kayıt sondadır: yürürlük gününe göre araya konsa o gün kabul günü sanılırdı. */
const eskiOnce = (a: TarihceKaydi, b: TarihceKaydi): number => {
  const [x, y] = [a.tarih ?? `9999${yururlukGunu(a)}`, b.tarih ?? `9999${yururlukGunu(b)}`];
  return x < y ? -1 : x > y ? 1 : 0;
};
/** `kayitlar` eski önce gelir; yeni önce döner, günü bilinmeyenler yine sondadır (onların içinde de yürürlüğü yeni olan önce, yürürlüğü de bilinmeyen sonda). */
export function yeniOnce(kayitlar: readonly TarihceKaydi[]): TarihceKaydi[] {
  const gunsuz = kayitlar.filter((k) => k.tarih === null);
  return [...kayitlar.filter((k) => k.tarih !== null).toReversed(), ...gunsuz.filter((k) => yururlukGunu(k) !== "9999").toReversed(), ...gunsuz.filter((k) => yururlukGunu(k) === "9999")];
}

export function tarihceKur(g: TarihceGirdisi): Tarihce {
  const { bolumler, blok, ikiMetinli } = bolumle(g.parcalar, g.dipnotlar === null);
  const tanimlar = tanimlariCoz((g.dipnotlar ?? blok ?? "").trimStart());
  const kayitlar = new Map<string, TarihceKaydi>();
  const okunamayan: Tarihce["okunamayan"] = [];
  const eksikDipnot: Tarihce["eksikDipnot"] = [];

  for (const b of bolumler) {
    const { satirlar, eksik } = maddeTanimlari(b.metin, b.govde, tanimlar);
    for (const no of eksik) eksikDipnot.push({ madde: b.madde, araliklar: b.araliklar, no });
    const sade = satirlar.map((s) => s.replace(/^\[\d{1,3}\]\s*/, ""));
    const { notlar, okunamayan: bos } = ayrintiliNotlar(b.metin, sade, b.maddeDisi);
    for (const not of bos) okunamayan.push({ madde: b.madde, araliklar: b.araliklar, not });
    for (const n of notlar) {
      const degistiren = degistireni(n);
      const anahtar = `${n.tarih}|${degistiren.tur}|${degistiren.no}`;
      let kayit = kayitlar.get(anahtar);
      if (kayit === undefined) {
        kayit = { tarih: n.tarih, gunTuru: n.tur === "iptal" && n.kanun_no === null ? "karar" : n.ek.rg ? "resmi_gazete" : "kabul", degistiren, degisiklikler: [], yururluk: [] };
        kayitlar.set(anahtar, kayit);
      } else if (kayit.gunTuru === "resmi_gazete" && !n.ek.rg) kayit.gunTuru = "kabul"; // Resmî Gazete ile kabul aynı gün: günü kabul diye veren not kesindir
      const { tanim } = n.ek;
      let yer = n.kapsam === "butun" ? BUTUN : n.ek.yer;
      let sozler: Ibare[] = [];
      if (tanim !== null) {
        const i = sade.findIndex((s) => s.normalize("NFC") === tanim.metin || s === tanim.metin);
        const no = i < 0 ? null : /^\[\d{1,3}\]/.exec(satirlar[i]!)?.[0];
        const tek = notlar.filter((x) => x.ek.tanim?.metin === tanim.metin).length === 1;
        yer = n.kapsam === "butun" ? BUTUN : dipnotunYeri(tek ? tanim.metin : tanim.metin.slice(tanim.bas, tanim.son), tek, b.metin, no == null ? -1 : b.metin.indexOf(no));
        sozler = ibareler(tanim.metin).filter((s) => tek || (s.yer >= tanim.bas && s.yer < tanim.son));
      }
      if (b.ek !== null) yer = b.ek === ISLENEMEYEN_ADI || yer === null || yer === BUTUN ? b.ek : `${b.ek}, ${yer}`;
      const ortak = { madde: b.madde, araliklar: b.araliklar, tur: n.tur, yer, not: tanim === null ? n.metin : kisalt(tanim.metin, DIPNOT_AZAMI) };
      if (sozler.length === 0) kayit.degisiklikler.push({ ...ortak, eski: null, yeni: null });
      // Eskisi ve yenisi yazılı söz değişikliği eklemedir ya da kaldırmadır denemez; iptalde tür mahkemenindir.
      else for (const s of sozler) kayit.degisiklikler.push({ ...ortak, tur: s.eski !== null && s.yeni !== null && n.tur !== "iptal" ? "degisik" : n.tur, eski: s.eski, yeni: s.yeni });
    }
  }

  // Dipnot bir kanunu Resmî Gazete'nin gününle anabilir; aynı kanunun kabul günlü kaydı varsa ikisi tek kayıttır.
  for (const [anahtar, k] of kayitlar) {
    if (k.gunTuru !== "resmi_gazete" || k.degistiren.no === null) continue;
    const kabul = [...kayitlar.values()].find((x) => x.gunTuru === "kabul" && x.degistiren.tur === k.degistiren.tur && x.degistiren.no === k.degistiren.no && x.tarih! <= k.tarih!);
    if (kabul === undefined) continue;
    kabul.degisiklikler.push(...k.degisiklikler);
    kayitlar.delete(anahtar);
  }

  // Çizelge: ayrı alandaki, o yoksa metnin içindeki.
  const metindeki = g.cizelge ?? cizelgeyiBul(bolumler.map((b) => b.metin).join("\n"));
  let cizelge: Tarihce["cizelge"] = "yok";
  if (metindeki !== null && metindeki.trim() !== "") {
    const bilinen = new Set([...kayitlar.values()].flatMap((k) => (k.degistiren.no === null ? [] : [k.degistiren.no])));
    const sonMadde = Math.max(0, ...bolumler.flatMap((b) => b.araliklar.filter((a) => a.ilk.onek === "").map((a) => Number(a.son.sayi))));
    const satirlar = cizelgeOku(metindeki, bilinen, sonMadde);
    cizelge = satirlar.some((s) => s.kanun_no !== null || s.diger !== null || s.aym !== null) ? "okundu" : "okunamadi";
    for (const s of satirlar) {
      const degistiren: Degistiren =
        s.diger !== null ? { tur: "diger", no: s.diger } : s.kanun_no === null ? { tur: "aym", no: s.aym === null ? null : `E. ${s.aym.esas}, K. ${s.aym.karar}` } : s.kanun_no.startsWith("KHK-") ? { tur: "khk", no: s.kanun_no.slice(4) } : { tur: "kanun", no: s.kanun_no };
      const uyan = degistiren.no === null ? [] : [...kayitlar.values()].filter((k) => k.degistiren.tur === degistiren.tur && k.degistiren.no === degistiren.no);
      const satir = { gun: s.gun, metin: s.metin, maddeler: s.maddeler };
      if (uyan.length > 0) for (const k of uyan) k.yururluk.push(satir);
      else if (degistiren.no !== null) kayitlar.set(`cizelge|${degistiren.tur}|${degistiren.no}`, { tarih: null, gunTuru: null, degistiren, degisiklikler: [], yururluk: [satir] });
      else okunamayan.push({ madde: null, araliklar: [], not: kisalt(["çizelge", s.maddeler, s.metin].filter((x) => x !== null).join(": ")) }); // numarası da değişikliği de yok: kayıt değil, sayılır
    }
  }
  return { kayitlar: [...kayitlar.values()].sort(eskiOnce), okunamayan, eksikDipnot, cizelge, ikiMetinli, maddeler: bolumler.filter((b) => !b.maddeDisi).map(({ araliklar, metin }) => ({ araliklar, metin })) };
}

/** Değişiklik `hedef` maddeye mi dokunuyor (`Madde 6 ilâ 11` başlığı 8'i de kapsar)? */
export const maddeyeDokunur = (d: { araliklar: readonly MaddeAraligi[] }, hedef: MaddeNo): boolean => d.araliklar.some((a) => kapsar(a, hedef, maddeNoAyni));
