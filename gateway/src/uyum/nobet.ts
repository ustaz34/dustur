// Kaynak nöbeti (uyum katmanı ikinci tur, tasarım 2026-12-23 §6): dönebilen kuralların dayandığı kanunlar haftada bir canlı kaynaktan (Bedesten) okunur, dayanılan madde değiştiyse kural işaretlenir.
// Sonuç D1'de tek satırda durur (`is_durumu`, `nobet:uyum`); `uyum_kontrol` ve `sema_tara` onu yanıt başına bir kez okur. Hiçbir dışa açık işlev fırlatmaz: nöbet düşse de iki araç tam yanıt verir.
//
// GECE TURU (`zamanlanmis.ts`, takipten sonra): son okunması `NOBET_ARALIK_GUN` günü bulan kanunlar, en eskisi önce. İlk okumada künye araması ve metin (2 istek), sonrakilerde yalnız metin; künye 28 günde
// bir yeniden aranır (kanun kaldırılınca metni aynı kimlikte kalabilir).
//   - Metin bekçiden doğrudan istenir: arşivdeki kopya ve yanıt önbelleği bu yolda yoktur. Maddeler tam metinden ayıklanır, madde ağacı kullanılmaz (eski baskı verebiliyor).
//   - Kanun, numarası aynı ve yeni seriden TEK Kanun künyesiyle okunur. 1960 öncesi serinin aynı numaralı kanunu elenir: `tr://kanun/<no>` yeni seridir (`arsiv/kanun-seri.ts`).
//   - Düşen kanunun `son_okuma`sı ilerlemez, ertesi gece yeniden denenir. Hep düşerse yanıt 14 gün sonra «güncel değil» der. Yürütme maddesi görülmeyen metin yarımdır, okunmuş sayılmaz.
//   - Kaynak bizi durdurursa (doğrulama sayfası, 403, 429 …) tur o gece biter.
//
// İŞARET, maddesi değişen kuralda durur ve üç yolla kalkar: kuralın sürümü artar; madde işaretten önceki metnine döner ve alıntılar yerindedir; satır elle silinir (`docs/uyum-bakim.md` §4).
//
// SÜRE SINIRI. Zamanlanmış iş en çok 15 dakika koşar. Takibin süre sınırı yoktur, istek sınırı vardır: 10 istek, istek başına en çok 45 sn işlem (`ISLEM_ZAMAN_ASIMI_MS`) + 3,5 sn aralık ≈ 8 dakika. Kalan
// 7 dakikanın 4'ü nöbetindir. Olağan ilk tur 20 istekle bir iki dakika sürer; sınır yalnız takılan kaynağa karşıdır. Süre ya da istek hakkı dolunca okunanlar yazılır, kalanı ertesi geceye kalır.
//
// DİPNOTLAR kanun boyunca numaralanır: başa bir dipnot eklenince arkadaki maddelerin metni aynı kalır, numaraları kayar. Bu yüzden numara ize girmez, dipnotun YERİ girer: eklenen ya da kalkan dipnot değişikliktir
// (iptal kararı önce dipnotla duyurulur).
//
// BİÇİM DEĞİŞİKLİĞİ: dayanılan maddelerin yarısından çoğu aynı gece değişmiş, alıntılar yerinde ve değişen maddelerin hiçbirine yeni değişiklik notu ya da dipnot gelmemişse kaynağın yazımı değişmiştir; uyarı
// çıkmaz, yeni metin temel alınır. Tek kanun da maddelerin yarısından çoğuna dokunabilir (6518 sayılı Kanun, 5651'in 7 maddesinin 6'sı), ama ardında not bırakır. Karar satıra günüyle yazılır (`bicim`), ayda bir bakılır.
//
// GÖRMEDİKLERİ: yönetmelik, tebliğ, Kurul kararı, içtihat, ileri tarihli değişiklik; yeri aynı kalan dipnotun açıklaması («iptal edilmiştir» diye değişse de); `normalMetin`in eşitlediği yazımlar (kesme işaretinden
// sonraki ek, şapka, noktalama: `%5` → `‰5`); kuralın doğrulanmasıyla sonraki okuma arasında yapılan ve alıntıya dokunmayan değişiklik (iki okumanın arası `NOBET_ESKI_GUN`ü aşarsa görülür).
//
// GÜNLÜK: gecede tek satır, yalnız sayılar. Kural kimliği, madde, metin ve hata ayrıntısı yazılmaz.

import { z } from "zod";

import { baslikliOfset, sonrakiBasliklariAt } from "../araclar/kenar-basligi";
import { adresMaddesi, maddeAyiklaDetay, maddeDizini, maddeNoCoz, maddeNoYaz, maddeSiniri, type MaddeDizini } from "../araclar/madde-ayikla";
import type { ArsivBaglami } from "../arsiv/baglam";
import { guncelKanunTertibiMi } from "../arsiv/kanun-seri";
import { kotaEkle } from "../arsiv/kota";
import { normalMetin } from "../arsiv/normal";
import { bekciReddi } from "../bekci-reddi";
import { cagriAnahtari } from "../cagri-anahtari";
import type { Env } from "../env";
import { bekciCagir, type FederasyonBaglami, type FederasyonManifestleri } from "../federasyon";
import { istanbulGunu } from "../kaynak/saat-tr";
import { manifestler as paketliManifestler } from "../manifestler";
import { HEDEF_TUR_KODLARI, hedefTuruMu } from "../mevzuat-turleri";
import { sha256Hex } from "../ozet";
import { GERCEK_SAAT, type Saat } from "../saat";
import { AramaSonucu, Belge, istanbulZamani, NOBET_NEDENLERI, Tarih, type KaynakNobeti, type NobetNedeni } from "../tipler";
import { ayristir } from "../tr-uri";
import { gomuluKurallar } from "./gomulu-kurallar";
import { DONEN_DURUMLAR, type Katalog, type Kural } from "./tipler";

// --- sabitler ----------------------------------------------------------------------------------------------------------------------

export const NOBET_ADI = "nobet:uyum";
/** Bir kanun bu kadar günde bir okunur (gün İstanbul takviminedir: cron'un birkaç saniye oynaması haftayı kaydırmaz). */
export const NOBET_ARALIK_GUN = 7;
/** Künye bu kadar günde bir yeniden aranır; ilk turda ve o gece kanun başına iki istek gider (`NOBET_ISTEK_AZAMI`). */
export const NOBET_KUNYE_ARALIK_GUN = 28;
/** En eski okuma bundan eskiyse yanıt «güncel değil» der; önceki okuması bundan eski kanunda yeni doğrulanan kural da işaretlenir. */
export const NOBET_ESKI_GUN = 14;
/**
 * Bir gecede kaynağa giden en çok istek. Takibin 10'undan ayrıdır. Bugünkü on kanun ilk turda bunu doldurur (20 istek): on birincisi ertesi geceye kalır ve okunana dek yanıtlar «güncel değil» der. Kataloğa
 * kanun eklenirken bu sınıra da bakılır.
 */
export const NOBET_ISTEK_AZAMI = 20;
/** Bütün turun süresi (bkz. dosya başı). */
export const NOBET_SURE_AZAMI_MS = 240_000;
/** Tek isteğin süresi: bekçi bir işlemi en geç 45 sn'de bitirir, önünde 3,5 sn hız aralığı olur. Bekçinin sırasında başka iş varsa yanıt daha geç de gelebilir; o zaman beklenmez, kanun ertesi gece okunur. */
export const NOBET_ISTEK_SURE_AZAMI_MS = 50_000;
/** Yanıt yolunda D1 okumasının süresi: takılan D1 `uyum_kontrol`ü tutmaz. */
export const NOBET_OKUMA_MS = 2_000;

const KAYNAK = "bedesten";
const KIMLIK_ONEKI = `${KAYNAK}_mevzuat:`;
/** `mevzuat_ara` sayfa boyutu (takipteki gibi): numara ve tür süzülmüştür, tek künye beklenir. */
const ARAMA_BOYUTU = 5;
/** Bu sebeplerde bekçinin devresi açılır (`bekci.ts` `devreSuresiSn`): sonraki istekler kaynağa gitmeden döner. */
const ENGEL_SEBEPLERI: ReadonlySet<string> = new Set(["hiz_siniri", "insan_dogrulamasi", "baglanti_kesildi", "http_403", "http_418", "http_428"]);
/** Biçim değişikliği en az bu kadar maddede aranır: iki maddenin ikisi de gerçekten değişmiş olabilir. */
const BICIM_EN_AZ_MADDE = 3;

// --- tipler ------------------------------------------------------------------------------------------------------------------------

/** Maddenin okunmuş hâli. `iz`: metnin izi (`maddeIzi`). `notlar`: metindeki tarih ve kanun numarası çiftleri; `dipnot`: dipnot sayısı. Son ikisi gerçek değişikliği biçim farkından ayırır. */
const MaddeKaydi = z.object({ iz: z.string(), notlar: z.array(z.string()), dipnot: z.number().int() });
const KanunKaydi = z.object({
  mevzuat_id: z.string().nullable(),
  /** Künyenin son arandığı gün. */
  kunye_gunu: Tarih.nullable().default(null),
  son_okuma: Tarih.nullable(),
  /** Son biçim değişikliği kararı: günü ve değişen madde sayısı. */
  bicim: z.object({ gun: Tarih, madde: z.number().int() }).nullable().default(null),
  /** Okunamayan kayıt (notları olmayan eski biçim) izi yok sayılır: madde ilk kez okunur gibi olur. */
  maddeler: z.record(z.string(), MaddeKaydi.nullable().catch(null)),
});
/** `maddeler`: maddenin adı → nedeni ve işaretten önceki izi (ilk okumada yoktur). */
const Isaret = z.object({
  kural_surumu: z.number().int().min(1),
  maddeler: z.record(z.string(), z.object({ neden: z.enum(NOBET_NEDENLERI), onceki_iz: z.string().nullable() })).refine((m) => Object.keys(m).length > 0),
  ilk_gorulme: Tarih,
});
const NobetDurumuSemasi = z.object({ surum: z.literal(1), kanunlar: z.record(z.string(), KanunKaydi), degisenler: z.record(z.string(), Isaret) });
type MaddeKaydi = z.infer<typeof MaddeKaydi>;
type KanunKaydi = z.infer<typeof KanunKaydi>;
/** D1 satırının içeriği. `degisenler`: kural kimliği → işaret; kuralın sürümü `kural_surumu`nu geçince düşer. */
export type NobetDurumu = z.infer<typeof NobetDurumuSemasi>;
/** `durum: null`: satır yok ya da okunamadı. */
export type NobetOkumasi = { durum: NobetDurumu | null; simdi: number };
/** Test dikişleri; üretimde varsayılanlar kullanılır. */
export type NobetDikisi = { bekci?: FederasyonBaglami["bekci"]; manifestler?: FederasyonManifestleri; saat?: Saat; katalog?: Katalog };

type KuralAlintisi = { kimlik: string; surum: number; alinti: string; dogrulama: string | null };
/** Dayanılan madde (`8/A`, `ek 4`) ve onu gösteren kuralların alıntıları. */
export type DayanilanMadde = { madde: string; alintilar: KuralAlintisi[] };
export type NobetBulgusu = { kimlik: string; surum: number; madde: string; neden: NobetNedeni };
/** `degisen`: metni önceki okumadan farklı madde sayısı. */
type Karsilastirma = { yeni: KanunKaydi["maddeler"]; bulgular: NobetBulgusu[]; bicimDegisikligi: boolean; degisen: number };

// --- katalog -----------------------------------------------------------------------------------------------------------------------

const donenKurallar = (k: Katalog): Kural[] => k.kurallar.filter((r) => (DONEN_DURUMLAR as readonly string[]).includes(r.durum));
const dayanaklari = (r: Kural): Kural["dayanaklar"] => [...r.dayanaklar, ...(r.istisnalar ?? []).map((i) => i.dayanak)];

/** `tr://kanun/5651/m8-a/f1` → `5651`, `8/A`. Kanun maddesi göstermeyen adres `null`dur. */
function kanunMaddesi(tr_uri: string): { no: string; madde: string } | null {
  const u = ayristir(tr_uri);
  const no = u?.parcalar["no"];
  const madde = u?.tur === "kanun" ? maddeNoCoz(adresMaddesi(u.parcalar)) : null;
  return no === undefined || madde === null ? null : { no, madde: maddeNoYaz(madde) };
}

/** Dönebilen kuralların dayandığı kanunlar (numara sırasıyla) ve maddeleri; istisna dayanakları dâhil. Liste katalogdan çıkar, elle yazılmaz. */
export function dayanilanKanunlar(k: Katalog): Map<string, DayanilanMadde[]> {
  const kanunlar = new Map<string, Map<string, KuralAlintisi[]>>();
  for (const r of donenKurallar(k)) {
    for (const d of dayanaklari(r)) {
      const yer = kanunMaddesi(d.tr_uri);
      if (yer === null) continue;
      const maddeler = kanunlar.get(yer.no) ?? new Map<string, KuralAlintisi[]>();
      kanunlar.set(yer.no, maddeler.set(yer.madde, [...(maddeler.get(yer.madde) ?? []), { kimlik: r.kimlik, surum: r.surum, alinti: d.alinti, dogrulama: d.dogrulama_tarihi ?? null }]));
    }
  }
  const sira = new Intl.Collator("tr", { numeric: true }).compare;
  return new Map(
    [...kanunlar].sort(([a], [b]) => sira(a, b)).map(([no, m]) => [no, [...m].sort(([a], [b]) => sira(a, b)).map(([madde, alintilar]) => ({ madde, alintilar }))]),
  );
}

/** Dönebilen kuralların nöbetin okumadığı dayanakları: kanun dışı düzenleme ya da maddesi yazılmamış kanun. */
export const okunmayanDayanaklar = (k: Katalog): number => donenKurallar(k).flatMap(dayanaklari).filter((d) => kanunMaddesi(d.tr_uri) === null).length;

let gomuluKanunlar: readonly string[] | undefined;
const dayanilanNolar = (): readonly string[] => (gomuluKanunlar ??= [...dayanilanKanunlar(gomuluKurallar()).keys()]);

// --- karşılaştırma (saf) -------------------------------------------------------------------------------------------------------------

const IM = "\\[[0-9]{1,3}\\]";
/** Satırın kalanında yalnız dipnot imi var. */
const SATIR_BITER = `(?=(?: *${IM})* *(?:\\n|$))`;
/** Ardında süre birimi var: `(…)[18] gün`, `[2] ayda`. */
const BIRIM_GELIR = "(?=\\s*(?:iş\\s*)?(?:gün|hafta|ay|yıl|sene|saat|dakika))";
/**
 * Dipnot imi. Kuşkuda metin sayılır: yanlış uyarı bir insan bakışına, yutulan bir süre ise eski kurala güvenmeye yol açar. Üç yazım imdir:
 *   - cümle sonuna, kapanışa ya da başka ime bitişik: `başvurulamaz.[31]`, `(…)[42] kişiler`;
 *   - başka bir harfe ya da işarete bitişik, ardında söz yok: `olarak;[13]`, `birlikte,[14][15]`;
 *   - noktalamadan sonra boşluklu, satır orada biter: `Bakanlığını, [1]`.
 * Ardında süre birimi olan (`(…)[18] gün`), açılan ayraçtan ya da yüzdeden sonra gelen (`([15]) gün`) ve `Süre: [15] gün`, `(…),[8] 20 ve 21` gibi yazımlar metindir: böyle bir im yalnız kaymış olsa da madde değişmiş
 * sayılır. Yerel 915 kanundaki 7.184 ayraçlı sayının hepsi dipnottur; dayanılan 67 maddedeki 45'in hepsini kalıp tanır.
 */
const DIPNOT_IMI = new RegExp(`(?!${IM}${BIRIM_GELIR})(?:(?<=[.)”"’'»\\]])${IM}|(?<=[^\\s(%])${IM}(?=(?: *${IM})* *(?:\\n|$|[^\\s\\p{L}\\p{N}(%[]))|(?<=[.,;)”"’'»\\]] +)${IM}${SATIR_BITER})`, "gu");
/** Cümle sonuna bitişik, ayraçsız dipnot numarası; satır orada biter (6502 m.48: `… belirlenir.13`). */
const DUZ_IM = new RegExp(`(?<=\\p{Ll}{4}\\.)[1-9][0-9]{0,2}${SATIR_BITER}`, "gu");

/** Dipnot imleri `yerine` konmuş madde. Ayraçsız numara ancak kanunda ayraçlısı da varsa (`nolar`) imdir. */
const dipnotlariDegistir = (madde: string, nolar: ReadonlySet<string>, yerine: string): string =>
  madde.replace(DUZ_IM, (no) => (nolar.has(no) ? `[${no}]` : no)).replace(DIPNOT_IMI, yerine);

/** Gün/ay/yıl: `06/02/2014` ile `6/2/2014` aynı yazılır. */
const tarihleriDuzle = (madde: string): string => madde.replace(/(?<![\d./])0?(\d{1,2})([/.])0?(\d{1,2})\2(\d{4})(?!\d)/g, "$1$2$3$2$4");

/** `6/2/2014-6518/85 md.`, `2/7/2018-KHK-698/3 md.`, `2/10/2014 tarihli ve E.: 2014/149`, `14/1/1970 tarihli ve 1211 sayılı`. */
const TARIH_VE_NO = /(?<![\d./])(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[ \u00a0/–—-]+(?:KHK[. \u00a0/–—-]*)?(\d{1,5})(?!\d)|\s+tarih(?:li)?\s+(?:ve\s+)?(?:E(?:sas)?[\s.:]*(\d{4}\/\d{1,5})|(\d{1,5})(?!\d)))/giu;
/**
 * Maddedeki tarih ve kanun numarası çiftleri: değişiklik notları, iptal kararları ve metindeki göndermeler. Yazım farkı çift eklemez; eklenen çift maddeye dokunulduğunu gösterir. Yerel 915 kanunda değişiklik
 * notlarındaki tarihlerin hepsine yakınını tanır (24.450'de 17 kaçan).
 */
const notCiftleri = (madde: string): string[] =>
  [...new Set(Array.from(madde.matchAll(TARIH_VE_NO), ([, g, a, y, kanun, esas, sayili]) => `${Number(g)}/${Number(a)}/${y}-${kanun ?? sayili ?? `E${esas}`}`))].sort();

/** Değişen maddeye not ya da dipnot eklenmiş mi? İbare değişikliği maddede çoğu kez yalnız dipnotla görünür (`Kurum[31]`); açıklaması kanunun sonundadır. */
const notEklendi = (eski: MaddeKaydi, yeni: MaddeKaydi): boolean => yeni.dipnot > eski.dipnot || yeni.notlar.some((n) => !eski.notlar.includes(n));

/**
 * Madde metninin izi: `normalMetin`in SHA-256'sının ilk 32 hanesi (satır 32 KiB'ı aşmasın). Dipnotun numarası değil, yeri girer; numara başka bir sayıyla değil sabit bir sözle değiştirildiği için, kaldırılan sayının yerine konan dipnot
 * (`15 gün` → `(…)[18] gün`) o sayı sanılmaz. İm sayılmayan ayraçlı sayının ayracı da girer (`15 gün` ile `[15] gün` ayrıdır). Arşiv ve kural dosyalarındaki izlerle karşılaştırılamaz: onlar numarayı da taşır.
 */
const maddeIzi = async (madde: string, nolar: ReadonlySet<string>): Promise<string> =>
  (await sha256Hex(normalMetin(dipnotlariDegistir(madde, nolar, " dipnotimi ").replace(/\[(?=[0-9]{1,3}\])/g, " ayraclisayi ")))).slice(0, 32);

/** Belirteç sınırında arama: `5 gün`, `15 gün`ün içinde bulunmaz. */
const alintiVar = (normalMadde: string, alinti: string): boolean => ` ${normalMadde} `.includes(` ${normalMetin(tarihleriDuzle(alinti.replace(DIPNOT_IMI, "")))} `);

/** Maddenin metni, kendi satırından (`MADDE 5-`) sonraki maddenin başlığına kadar. Sonraki maddenin kenar ve bölüm başlıkları kaynakta bu maddenin sonunda durur; onların değişmesi bu maddeyi değiştirmez. */
function maddeGovdesi(metin: string, dizin: MaddeDizini, ofset: number): string {
  const i = dizin.basliklar.findIndex((b) => b.ofset === ofset);
  const { bas, son, bitis } = maddeSiniri(metin, dizin, i);
  if (son < bitis || dizin.basliklar[i + 1] === undefined) return metin.slice(bas, son);
  return sonrakiBasliklariAt(metin.slice(bas, baslikliOfset(metin, dizin.basliklar, i + 1)));
}

/**
 * Kanunun tam metnini dayanılan maddelerle karşılaştırır. `onceki` ve `yeni`: madde → kaydı; bulunamayan maddenin eski kaydı `yeni`de durur. Kaydı olmayan maddede (ilk okuma) yalnız alıntıya bakılır.
 * `sonOkuma`: `onceki`nin okunduğu gün. O günden sonra doğrulanan dayanağın alıntısı yerindeyse kural yeni metne göre yazılmıştır, «metin değişti» denmez; `null` ise her kurala denir.
 * `bicimDegisikligi` (dosya başı): bulgu yazılmaz, yeni metin temel alınır.
 * `null`: metin yarım (yürütme maddesi görülmedi), taranamadı ya da dayanılan maddelerin hiçbiri yok; bu, kanunun metni değildir.
 */
export async function kanunuKarsilastir(
  metin: string,
  maddeler: readonly DayanilanMadde[],
  onceki: Readonly<KanunKaydi["maddeler"]>,
  sonOkuma: string | null = null,
): Promise<Karsilastirma | null> {
  const dizin = maddeDizini(metin);
  if (dizin.kanunSonu === null || dizin.taramaSonu !== null) return null; // görülmeyen kısımdaki madde «kaldırılmış» sanılırdı
  const nolar = new Set(Array.from(metin.matchAll(/\[([0-9]{1,3})\]/g), (m) => m[1]!));
  const yeni: KanunKaydi["maddeler"] = {};
  const bulgular: NobetBulgusu[] = [];
  let bulunan = 0;
  let degisen = 0;
  let yeniNot = false;
  for (const { madde, alintilar } of maddeler) {
    const s = maddeAyiklaDetay(metin, madde);
    const eski = onceki[madde] ?? null;
    let nedeni: (a: KuralAlintisi) => NobetNedeni | null = () => "madde_yok";
    if (s.tur === "bulundu") {
      bulunan++;
      const govde = tarihleriDuzle(maddeGovdesi(metin, dizin, s.baslik.ofset));
      const kayit: MaddeKaydi = { iz: await maddeIzi(govde, nolar), notlar: notCiftleri(govde), dipnot: govde.match(/\[[0-9]{1,3}\]/g)?.length ?? 0 };
      const farkli = eski !== null && eski.iz !== kayit.iz;
      if (farkli) {
        degisen++;
        yeniNot ||= notEklendi(eski, kayit);
      }
      yeni[madde] = kayit;
      const normal = normalMetin(dipnotlariDegistir(govde, nolar, ""));
      const yeniDogrulandi = (a: KuralAlintisi): boolean => sonOkuma !== null && a.dogrulama !== null && a.dogrulama > sonOkuma;
      nedeni = (a) => (!alintiVar(normal, a.alinti) ? "alinti_yok" : farkli && !yeniDogrulandi(a) ? "metin_degisti" : null);
    } else if (eski !== null) {
      yeni[madde] = eski;
    }
    const kurallar = new Map<string, NobetBulgusu>();
    for (const a of alintilar) {
      const neden = nedeni(a);
      if (neden !== null) kurallar.set(a.kimlik, { kimlik: a.kimlik, surum: a.surum, madde, neden: agirNeden(kurallar.get(a.kimlik)?.neden, neden) });
    }
    bulgular.push(...kurallar.values());
  }
  if (bulunan === 0) return null;
  const bicimDegisikligi = degisen >= BICIM_EN_AZ_MADDE && degisen * 2 > bulunan && !yeniNot && bulgular.every((b) => b.neden === "metin_degisti");
  return { yeni, bulgular: bicimDegisikligi ? [] : bulgular, bicimDegisikligi, degisen };
}

/** İkisinden ağır olanı: `NOBET_NEDENLERI` sırasıyla (alıntının kaybolması en ağırıdır). */
const agirNeden = (a: NobetNedeni | undefined, b: NobetNedeni): NobetNedeni => (a !== undefined && NOBET_NEDENLERI.indexOf(a) < NOBET_NEDENLERI.indexOf(b) ? a : b);

// --- D1 satırı -----------------------------------------------------------------------------------------------------------------------

/** `kayitlar`daki kayıtlardan şemaya uyanlar. */
function okunabilenler<T>(kayitlar: unknown, sema: z.ZodType<T>): Record<string, T> {
  const hepsi = z.record(z.string(), z.unknown()).safeParse(kayitlar).data ?? {};
  return Object.fromEntries(
    Object.entries(hepsi).flatMap(([ad, k]) => {
      const kayit = sema.safeParse(k);
      return kayit.success ? [[ad, kayit.data]] : [];
    }),
  );
}

/** Satır yoksa `durum: null`; D1 hatası fırlar. `bozuk`: satır bu biçimde değil. Okunabilen kanunları ve işaretleri durur; okunamayan kanun hiç okunmamış sayılır, okunamayan işaret düşer. */
async function satirOku(db: D1Database): Promise<{ durum: NobetDurumu | null; bozuk: boolean }> {
  const satir = await db.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(NOBET_ADI).first<{ deger_json: string }>();
  if (satir === null) return { durum: null, bozuk: false };
  let ham: unknown = null;
  try {
    ham = JSON.parse(satir.deger_json);
  } catch {
    // aşağıda bozuk sayılır
  }
  const tam = NobetDurumuSemasi.safeParse(ham);
  if (tam.success) return { durum: tam.data, bozuk: false };
  const { kanunlar, degisenler } = okunabilenler(ham, z.unknown());
  return { durum: { surum: 1, kanunlar: okunabilenler(kanunlar, KanunKaydi), degisenler: okunabilenler(degisenler, Isaret) }, bozuk: true };
}

async function satirYaz(db: D1Database, durum: NobetDurumu, an: number): Promise<void> {
  await db
    .prepare("INSERT INTO is_durumu (ad, deger_json, guncelleme) VALUES (?1, ?2, ?3) ON CONFLICT (ad) DO UPDATE SET deger_json = excluded.deger_json, guncelleme = excluded.guncelleme")
    .bind(NOBET_ADI, JSON.stringify(durum), istanbulZamani(an))
    .run();
}

/** `is` ile süreyi yarıştırır; süre önce dolarsa `null`. Terk edilen iş arkada biter. */
async function sureli<T>(saat: Saat, ms: number, is: Promise<T>): Promise<T | null> {
  const iptal = new AbortController();
  try {
    return await Promise.race([is, saat.bekle(ms, iptal.signal).then(() => null)]);
  } finally {
    iptal.abort();
  }
}

/**
 * Nöbet satırını bir kez okur. Arşiv kapalıysa, satır yoksa ya da okunamadıysa `durum: null`. Bozuk satırda okunamayan bir işaret düşmüş olabilir: kanunlar verilmez, satır yeniden yazılana kadar yanıt
 * «güncel değil» der.
 */
export async function nobetOku(ab: ArsivBaglami | null, simdi: number): Promise<NobetOkumasi> {
  if (ab === null) return { durum: null, simdi };
  try {
    const { durum = null, bozuk = false } = (await sureli(GERCEK_SAAT, NOBET_OKUMA_MS, satirOku(ab.env.ARSIV_SICAK))) ?? {};
    return { durum: durum !== null && bozuk ? { ...durum, kanunlar: {} } : durum, simdi };
  } catch {
    return { durum: null, simdi };
  }
}

// --- yanıt --------------------------------------------------------------------------------------------------------------------------

/** İki `YYYY-AA-GG` arasındaki gün sayısı (`b` − `a`). */
const gunFarki = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const gun = (an: number): string => istanbulGunu(new Date(an));

// Yanıtta yer dardır (`kabul.test.ts`: en dar yanıtın payı 191 bayt): notlar kısa kalmalıdır.
const guncelNotu = (kanun: number, tarih: string): string => `kaynak nöbeti: ${kanun} kanunda en eski okuma ${tarih}; yönetmelik, tebliğ, karar, ileri tarihli hüküm okunmaz.`;
const ESKI_NOTU = "kaynak nöbeti güncel değil: maddeyi kaynaktan okuyun; yönetmelik, tebliğ, karar okunmaz.";
const DEGISTI_NOTU = "kaynagi_degisti: dayanılan maddenin metni kuralın yazıldığı hâlinden farklı, kural henüz düzeltilmedi; maddeyi kaynağından okuyun.";

/**
 * Yanıtın nöbet bölümü; `kurallar` yanıtta dönen kurallardır (tam, özet ya da grup). `son_denetim` dayanılan kanunların EN ESKİ okumasıdır; biri hiç okunmadıysa `null`. Kanun listesi gömülü
 * katalogdan gelir: kataloğa yeni giren kanun, okunana kadar yanıtı «güncel değil» yapar.
 */
export function nobetYaniti({ durum, simdi }: NobetOkumasi, kurallar: readonly { kimlik: string; surum: number }[]): { kaynak_nobeti: KaynakNobeti; uyarilar: string[]; notlar: string[] } {
  const okumalar = dayanilanNolar().map((no) => durum?.kanunlar[no]?.son_okuma ?? null);
  const son_denetim = okumalar.reduce((a, b) => (a === null || b === null ? null : a < b ? a : b), okumalar[0] ?? null);
  const guncel = son_denetim !== null && gunFarki(son_denetim, gun(simdi)) <= NOBET_ESKI_GUN;
  const degisen: KaynakNobeti["degisen"] = [];
  for (const { kimlik, surum } of [...kurallar].sort((a, b) => (a.kimlik < b.kimlik ? -1 : 1))) {
    const isaret = durum?.degisenler[kimlik];
    if (isaret !== undefined && isaret.kural_surumu >= surum) degisen.push({ kimlik, maddeler: Object.keys(isaret.maddeler), neden: Object.values(isaret.maddeler).map((m) => m.neden).reduce(agirNeden), ilk_gorulme: isaret.ilk_gorulme });
  }
  return {
    kaynak_nobeti: { durum: guncel ? "guncel" : "guncel_degil", son_denetim, degisen },
    uyarilar: [...degisen.map((d) => `kaynagi_degisti:${d.kimlik}`), ...(guncel ? [] : ["nobet_guncel_degil"])],
    notlar: [...(degisen.length === 0 ? [] : [DEGISTI_NOTU]), guncel ? guncelNotu(okumalar.length, son_denetim) : ESKI_NOTU],
  };
}

/** Bugünkü sürümü hâlâ işaretli olan, dönebilen kurallar. */
const gecerliIsaretler = (degisenler: NobetDurumu["degisenler"], katalog: Katalog): NobetDurumu["degisenler"] => {
  const surumler = new Map(donenKurallar(katalog).map((r) => [r.kimlik, r.surum]));
  return Object.fromEntries(Object.entries(degisenler).filter(([kimlik, i]) => i.kural_surumu >= (surumler.get(kimlik) ?? Infinity)));
};

// --- gece turu ----------------------------------------------------------------------------------------------------------------------

/** Kaynak yanıtı. `yarida`: süre ya da istek hakkı doldu, kanun ertesi geceye kalır. */
type Cevap = { tur: "veri"; veri: unknown } | { tur: "hata"; sebep: string } | { tur: "yarida" };

class Tur {
  /** Kaynağa giden istek. Bekçinin sırada yer olmadığı için geri çevirdiği sayılmaz; devre nöbetten önce açılmışsa ilk ret ayırt edilemez, sayılır. */
  istek = 0;
  #engel = false;
  readonly #ctx: FederasyonBaglami;
  readonly #bitis: number;
  constructor(
    ctx: FederasyonBaglami,
    readonly saat: Saat,
  ) {
    this.#ctx = ctx;
    this.#bitis = saat.simdi() + NOBET_SURE_AZAMI_MS;
  }

  /** Bu gece bir istek daha atılabilir mi? */
  bitti = (): boolean => this.#engel || this.istek >= NOBET_ISTEK_AZAMI || this.saat.simdi() >= this.#bitis;

  /** Kaynağa sorar. Bekçiye yalnız `bekciCagir` ile gidilir (ucu `bekciUcu`dan alır). */
  async sor(islem: string, govde: Record<string, unknown>): Promise<Cevap> {
    if (this.bitti()) return { tur: "yarida" };
    this.istek++;
    const istek = { kaynak: KAYNAK, islem, govde, anahtar: await cagriAnahtari(KAYNAK, islem, govde) };
    const sure = Math.min(NOBET_ISTEK_SURE_AZAMI_MS, this.#bitis - this.saat.simdi());
    const s = await sureli(this.saat, sure, bekciCagir(this.#ctx, this.#ctx.manifestler.kaynaklar[KAYNAK]!.kova, istek));
    if (s === null) return this.saat.simdi() >= this.#bitis ? { tur: "yarida" } : { tur: "hata", sebep: "zaman_asimi" };
    if (s.tamam) return { tur: "veri", veri: s.veri };
    if (bekciReddi(s) !== null) this.istek--;
    else if (ENGEL_SEBEPLERI.has(s.sebep)) this.#engel = true;
    return { tur: "hata", sebep: s.sebep };
  }
}

/** Arama yanıtındaki tek yeni seri Kanun künyesinin belge kimliği; yoksa ya da birden çoksa `null` (hangisinin doğru olduğu bilinemez). */
function belgeKimligi(veri: unknown, no: string): string | null {
  const arama = AramaSonucu.safeParse(veri);
  if (!arama.success) return null;
  const kimlikler = new Set(
    arama.data.ogeler.flatMap((k) => (k.tip === "mevzuat" && k.mevzuat_no === no && hedefTuruMu(k.tur, "kanun") && guncelKanunTertibiMi(k.tertip) && k.kimlik.startsWith(KIMLIK_ONEKI) ? [k.kimlik] : [])),
  );
  return kimlikler.size === 1 ? [...kimlikler][0]!.slice(KIMLIK_ONEKI.length) : null;
}

/** Bir kanunu okur ve kaydını günceller. */
async function kanunuOku(tur: Tur, no: string, maddeler: readonly DayanilanMadde[], kayit: KanunKaydi, bugun: string): Promise<Karsilastirma | "dustu" | "yarida"> {
  if (kayit.mevzuat_id === null || kayit.kunye_gunu === null || gunFarki(kayit.kunye_gunu, bugun) >= NOBET_KUNYE_ARALIK_GUN) {
    const arama = await tur.sor("mevzuat_ara", { mevzuat_no: no, turler: [...HEDEF_TUR_KODLARI.kanun], boyut: ARAMA_BOYUTU });
    if (arama.tur !== "veri") return arama.tur === "yarida" ? "yarida" : "dustu"; // kimlik durur, künye ertesi gece yeniden aranır
    kayit.mevzuat_id = belgeKimligi(arama.veri, no); // yeni kimlik gelirse metni aynı izlerle karşılaştırılır
    kayit.kunye_gunu = kayit.mevzuat_id === null ? null : bugun;
    if (kayit.mevzuat_id === null) return "dustu"; // kaldırılmış, bulunamamış ya da künyesi birden çok
  }
  const cevap = await tur.sor("mevzuat_metni", { mevzuat_id: kayit.mevzuat_id });
  if (cevap.tur === "yarida") return "yarida";
  if (cevap.tur === "hata") {
    if (cevap.sebep === "http_404") kayit.mevzuat_id = null; // belge bu kimlikle artık yok: ertesi gece künye yeniden aranır
    return "dustu";
  }
  const belge = Belge.safeParse(cevap.veri);
  // önceki okuma eskiyse kanun, kuralın doğrulanmasından sonra da değişmiş olabilir: yeni doğrulanan kural da işaretlenir
  const sonOkuma = kayit.son_okuma !== null && gunFarki(kayit.son_okuma, bugun) <= NOBET_ESKI_GUN ? kayit.son_okuma : null;
  const sonuc = belge.success ? await kanunuKarsilastir(belge.data.metin, maddeler, kayit.maddeler, sonOkuma) : null;
  if (sonuc === null) return "dustu";
  kayit.maddeler = sonuc.yeni;
  kayit.son_okuma = bugun;
  if (sonuc.bicimDegisikligi) kayit.bicim = { gun: bugun, madde: sonuc.degisen };
  return sonuc;
}

/** `6563 m.11`, `5651 ek m.4`. */
const maddeAdi = (no: string, madde: string): string => madde.replace(/^(\D*)/, `${no} $1m.`);

/**
 * Kanunun okumasını işaretlere işler, bulgusu yazılan kuralları döndürür. Madde işaretten önceki izine dönmüş ve kuralın alıntısı yerindeyse işaret o madde için kalkar; aynı okumanın «metin değişti» bulgusu bu
 * dönüşün kendisidir, yazılmaz. `onceki`: maddelerin bu okumadan önceki kayıtları.
 */
function isaretleriIsle(degisenler: NobetDurumu["degisenler"], no: string, onceki: KanunKaydi["maddeler"], s: Karsilastirma, bugun: string): string[] {
  const kayip = new Set(s.bulgular.flatMap((b) => (b.neden === "metin_degisti" ? [] : [`${b.kimlik} ${b.madde}`])));
  const donen = new Set<string>();
  for (const [kimlik, isaret] of Object.entries(degisenler)) {
    for (const [madde, kayit] of Object.entries(s.yeni)) {
      const ad = maddeAdi(no, madde);
      if (kayit === null || isaret.maddeler[ad]?.onceki_iz !== kayit.iz || kayip.has(`${kimlik} ${madde}`)) continue;
      delete isaret.maddeler[ad];
      donen.add(`${kimlik} ${madde}`);
    }
    if (Object.keys(isaret.maddeler).length === 0) delete degisenler[kimlik];
  }
  const yazilan = s.bulgular.filter((b) => !donen.has(`${b.kimlik} ${b.madde}`));
  for (const { kimlik, surum, madde, neden } of yazilan) {
    const isaret = (degisenler[kimlik] ??= { kural_surumu: surum, maddeler: {}, ilk_gorulme: bugun });
    const ad = maddeAdi(no, madde);
    const ilk = isaret.maddeler[ad];
    isaret.maddeler[ad] = { neden: agirNeden(ilk?.neden, neden), onceki_iz: ilk === undefined ? (onceki[madde]?.iz ?? null) : ilk.onceki_iz };
  }
  return yazilan.map((b) => b.kimlik);
}

/** Günlük satırı; yazılamasa da tur bozulmaz. */
function gunluk(saat: Saat, olay: string, sayilar: Record<string, number> = {}): void {
  try {
    console.log(JSON.stringify({ zaman: istanbulZamani(saat.simdi()), olay, ...sayilar }));
  } catch {
    // günlük yazılamadı: yapılacak bir şey yok
  }
}

/**
 * Gece adımı (`zamanlanmis.ts`; akış dosya başında). `okundu`: en az bir kanun okundu ve yazıldı; `guncel`: sırası gelen kanun yok; `atlandi`: hiçbir kanun okunamadı (kaynak ya da arşiv kapalı, D1
 * hatası, hepsi düştü). D1 hatasında satırın üzerine YAZILMAZ: içindeki işaretler silinirdi.
 */
export async function kaynakNobeti(env: Env, dikis: NobetDikisi = {}): Promise<"okundu" | "guncel" | "atlandi"> {
  const saat = dikis.saat ?? GERCEK_SAAT;
  try {
    const manifestler: FederasyonManifestleri = dikis.manifestler ?? paketliManifestler;
    const db = env.ARSIV_SICAK as D1Database | undefined;
    if (db === undefined || manifestler.kaynaklar[KAYNAK]?.durum !== "aktif") {
      gunluk(saat, "kaynak_nobeti_kapali");
      return "atlandi";
    }
    const katalog = dikis.katalog ?? gomuluKurallar();
    const hedefler = dayanilanKanunlar(katalog);
    const { durum: eski, bozuk } = await satirOku(db);
    if (bozuk) gunluk(saat, "kaynak_nobeti_satir_bozuk", { korunan: Object.keys(eski?.degisenler ?? {}).length });
    const eskiJson = JSON.stringify(eski);
    const bugun = gun(saat.simdi());

    const kanunlar = Object.fromEntries([...hedefler.keys()].map((no): [string, KanunKaydi] => [no, { ...(eski?.kanunlar[no] ?? { mevzuat_id: null, kunye_gunu: null, son_okuma: null, bicim: null, maddeler: {} }) }]));
    const sirada = [...hedefler.keys()]
      .filter((no) => gunFarki(kanunlar[no]!.son_okuma ?? "1970-01-01", bugun) >= NOBET_ARALIK_GUN)
      .sort((a, b) => (kanunlar[a]!.son_okuma ?? "").localeCompare(kanunlar[b]!.son_okuma ?? "")); // hiç okunmayan, sonra en eski okunan
    if (sirada.length === 0) return "guncel";

    const degisenler = gecerliIsaretler(eski?.degisenler ?? {}, katalog);
    const tur = new Tur({ env, manifestler, ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }) }, saat);
    const isaretlenen = new Set<string>();
    let [okunan, dusen, bicim] = [0, 0, 0];
    for (const no of sirada) {
      const onceki = kanunlar[no]!.maddeler;
      const s = await kanunuOku(tur, no, hedefler.get(no)!, kanunlar[no]!, bugun);
      if (s === "yarida") break;
      if (s === "dustu") {
        dusen++;
        continue;
      }
      okunan++;
      if (s.bicimDegisikligi) bicim++;
      for (const kimlik of isaretleriIsle(degisenler, no, onceki, s, bugun)) isaretlenen.add(kimlik);
    }

    const yeni: NobetDurumu = { surum: 1, kanunlar, degisenler };
    let yazildi = true;
    if (JSON.stringify(yeni) !== eskiJson) {
      try {
        await satirYaz(db, yeni, saat.simdi());
        await kotaEkle(db, "d1_yazilan_satir", 2, new Date(saat.simdi())); // tablo ve dizin satırı
      } catch {
        yazildi = false;
        gunluk(saat, "kaynak_nobeti_yazilamadi");
      }
    }
    gunluk(saat, "kaynak_nobeti", { okunan, dusen, kalan: sirada.length - okunan - dusen, istek: tur.istek, isaretlenen: isaretlenen.size, bicim, kanun_disi: okunmayanDayanaklar(katalog) });
    return okunan > 0 && yazildi ? "okundu" : "atlandi";
  } catch {
    gunluk(saat, "kaynak_nobeti_dustu");
    return "atlandi";
  }
}
