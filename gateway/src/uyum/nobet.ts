// Kaynak nöbeti (uyum katmanı ikinci tur, tasarım 2026-12-23 §6): dönebilen kuralların ve süre dosyalarının (`sureler/`) dayandığı kanunlar haftada bir canlı kaynaktan (Bedesten) okunur, dayanılan madde
// değiştiyse kural ya da süre dosyası işaretlenir. Sonuç D1'de tek satırda durur (`is_durumu`, `nobet:uyum`); `uyum_kontrol`, `sema_tara` ve `hesapla` onu yanıt başına bir kez okur. Hiçbir dışa açık işlev
// fırlatmaz: nöbet düşse de üç araç yanıt verir. Uyum yanıtının «güncel mi» sorusu yalnız uyum kurallarının kanunlarına bakar; işaretli maddeye dayanan süre için `hesapla` tarih vermez.
//
// GECE TURU (`zamanlanmis.ts`, takipten sonra): son okunması `NOBET_ARALIK_GUN` günü bulan kanunlar, en eskisi önce. İlk okumada künye araması ve metin (2 istek), sonrakilerde yalnız metin; künye 28 günde
// bir yeniden aranır (kanun kaldırılınca metni aynı kimlikte kalabilir).
//   - Metin bekçiden doğrudan istenir: arşivdeki kopya ve yanıt önbelleği bu yolda yoktur. Maddeler tam metinden ayıklanır, madde ağacı kullanılmaz (eski baskı verebiliyor).
//   - Kanun, numarası aynı ve yeni seriden TEK Kanun künyesiyle okunur. 1960 öncesi serinin aynı numaralı kanunu elenir: `tr://kanun/<no>` yeni seridir (`arsiv/kanun-seri.ts`). Süre dosyalarının dayandığı iki eski
//     kanun (2004, 7201) yalnız bilinen belge kimliğiyle okunur (`ESKI_SERI_BELGELERI`).
//   - Dayanılan madde ya kuralın yazıldığı metindir ya işaretlidir. İkisi de değilse (dosyaya yeni girdi, yeniden doğrulandı, işareti bozuk satırda kayboldu) kanunu haftayı beklemez, ertesi gece okunur.
//   - Yeni işaret konan kanun kuşkuludur: madde değişmiş de olabilir, kaynak metni bozuk vermiş de. İkisi ayırt edilemediği için `hesapla` o maddeyle tarih vermez; duruş bir hafta sürmesin diye kanun sonraki gecelerde
//     yeniden okunur (en çok `TEYIT_GECE_AZAMI`) ve metin düzeldiği gece işaret kalkar. Sıra: hiç okunmamış kanun, kuşkulu kanun, haftası dolan kanun.
//   - Düşen kanunun `son_okuma`sı ilerlemez, ertesi gece yeniden denenir. Hep düşerse yanıt 14 gün sonra «güncel değil» der. Neden düştüğü ve o nedenle ilk düştüğü gece
//     saklanır (`dusme`); `kaynak_saglik` kanunu numarasıyla ve nedeniyle yazar.
//   - Yürütme maddesi görülmeyen metin yarımdır, okunmuş sayılmaz. Bazı kanunların sonu hiç tanınmaz (yerel 915 kanunun 17'si): üç gecedir yarım görünen metin, dayanılan maddelerin hepsi içindeyse ve ardlarında başka madde
//     varsa okunur (`sonsuz`).
//   - Kaynak bizi durdurursa (doğrulama sayfası, 403, 429 …) tur o gece biter; durdurulan kanun okunana kadar sona alınır, yoksa hep engellenen tek kanun öbürlerini aç bırakırdı.
//
// NEYLE KARŞILAŞTIRILIR. Her okumada madde, kuralın yazıldığı metinle (dayanağın `metin_sha256`sı; `hesap/madde-izi.ts` `izTutuyor`) karşılaştırılır. Yalnız önceki okumayla karşılaştırılsaydı ilk okumadan ya da yeniden
// doğrulamadan önce yapılmış değişiklik görülmezdi. O metni verdiği görülen maddenin kendi izi saklanır (`dogrulanan`) ve sonraki okumalar ona bakar, çünkü `metin_sha256` iki yerde yanılır: ondan çok kaymış dipnot
// numarasını değişiklik sayar, kaldırılan sayının yerine konan aynı numaralı dipnotu (`15 gün` → `(…)[15] gün`) sayının kendisi sanır.
//
// İŞARET, maddesi kuralın yazıldığı metinden farklı olan kuralda ya da süre dosyasında durur ve iki yolla kalkar: madde o metne döner ve alıntılar yerindedir; kural kaynakta son okunan metne göre yeniden doğrulanır
// (dayanağın `metin_sha256`sı o metnin izi olur). Sürüm ve doğrulama günü işareti kaldırmaz: sabit metin kaynaktan geri kaldıysa ikisi de eski metinle ilerler. Kuralı etkilemediği elle görülen değişikliğin işaretine
// `bakildi` yazılır (`docs/uyum-bakim.md` §4): madde yeniden değişene kadar yanıtlarda görünmez.
//
// SÜRE SINIRI. Zamanlanmış iş en çok 15 dakika koşar. Takip 10 isteği (istek başına en çok 45 sn işlem, `ISLEM_ZAMAN_ASIMI_MS`, + 3,5 sn aralık) ≈ 8 dakikada bitirir, 9. dakikada durur. Kalanın
// 4 dakikası nöbetindir. Yirmi isteklik olağan tur bir iki dakika sürer; sınır yalnız takılan kaynağa karşıdır. Süre ya da istek hakkı dolunca okunanlar yazılır, kalanı ertesi geceye kalır.
//
// DİPNOTLAR kanun boyunca numaralanır: başa bir dipnot eklenince arkadaki maddelerin metni aynı kalır, numaraları kayar. Bu yüzden numara ize girmez, dipnotun YERİ girer: eklenen ya da kalkan dipnot değişikliktir
// (iptal kararı önce dipnotla duyurulur).
//
// BİÇİM DEĞİŞİKLİĞİ: dayanılan maddelerin yarısından çoğu aynı gece değişmiş, alıntılar yerinde ve değişen maddelerin hiçbirine yeni değişiklik notu ya da dipnot gelmemişse kaynağın yazımı değişmiştir; uyarı
// çıkmaz, yeni yazım doğrulanmış metin sayılır. Tek kanun da maddelerin yarısından çoğuna dokunabilir (6518 sayılı Kanun, 5651'in 7 maddesinin 6'sı), ama ardında not bırakır. Karar satıra günüyle yazılır (`bicim`), ayda bir bakılır.
//
// GÖRMEDİKLERİ: yönetmelik, tebliğ, Kurul kararı, içtihat, ileri tarihli değişiklik; yeri aynı kalan dipnotun açıklaması («iptal edilmiştir» diye değişse de); `normalMetin`in eşitlediği yazımlar (kesme işaretinden
// sonraki ek, şapka, noktalama: `%5` → `‰5`); biçim değişikliğiyle aynı haftaya düşen, not bırakmamış değişiklik.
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
import { gomuluSureler } from "../hesap/gomulu-sureler";
import { ESKI_SERI_BELGELERI } from "../hesap/karsilastir";
import { izTutuyor, maddeIzi as dogrulamaIzi, maddeMetni } from "../hesap/madde-izi";
import type { SureKatalogu } from "../hesap/tipler";
import { bekciCagir, type FederasyonBaglami, type FederasyonManifestleri } from "../federasyon";
import { istanbulGunu } from "../kaynak/saat-tr";
import { manifestler as paketliManifestler } from "../manifestler";
import { HEDEF_TUR_KODLARI, hedefTuruMu } from "../mevzuat-turleri";
import { sha256Hex } from "../ozet";
import { GERCEK_SAAT, type Saat } from "../saat";
import { AramaSonucu, Belge, istanbulZamani, NOBET_NEDENLERI, Tarih, type KaynakNobeti, type NobetNedeni } from "../tipler";
import { ayristir } from "../tr-uri";
import { gomuluKurallar } from "./gomulu-kurallar";
import { DONEN_DURUMLAR, type Dayanak, type Katalog, type Kural } from "./tipler";

// --- sabitler ----------------------------------------------------------------------------------------------------------------------

export const NOBET_ADI = "nobet:uyum";
/** Bir kanun bu kadar günde bir okunur (gün İstanbul takviminedir: cron'un birkaç saniye oynaması haftayı kaydırmaz). */
export const NOBET_ARALIK_GUN = 7;
/** Künye bu kadar günde bir yeniden aranır; ilk turda ve o gece kanun başına iki istek gider (`NOBET_ISTEK_AZAMI`). */
export const NOBET_KUNYE_ARALIK_GUN = 28;
/** En eski okuma bundan eskiyse yanıt «güncel değil» der. */
export const NOBET_ESKI_GUN = 14;
/**
 * Bir gecede kaynağa giden en çok istek. Takibin 10'undan ayrıdır. Bugünkü 19 kanunun ilk turu 38 istektir ve iki gecede biter; sığmayan kanun ertesi geceye kalır (`nobet.workers.test.ts` altmış geceyi sayar). Kataloğa
 * uyum kuralının dayandığı yeni bir kanun girerse o okunana dek uyum yanıtları «güncel değil» der.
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
/** Sonu görülmeyen metin, ilk düştüğü geceden bu kadar gün sonra da öyleyse kesilmiş değildir: kanunun sonu tanınmıyordur (`KanunKaydi.sonsuz`). */
const SONSUZ_GUN = 3;
/**
 * Yeni işaret konan kanun, düzelene kadar üst üste en çok bu kadar gece daha okunur; sonra haftalık sırasına döner. Takibin 404 veren güne tanıdığı süre kadardır: kaynağın geçici bozukluğu bunu aşmaz, gerçek değişiklik ise kaç
 * gece okunsa düzelmez. Kuşkulu kanunlar tavanı her gece doldursa bile haftası dolan kanun en geç 13. günde okunur (7 + 5 + 1), `NOBET_ESKI_GUN`ü aşmaz.
 */
const TEYIT_GECE_AZAMI = 5;
/** Biçim değişikliği en az bu kadar maddede aranır: iki maddenin ikisi de gerçekten değişmiş olabilir. */
const BICIM_EN_AZ_MADDE = 3;

// --- tipler ------------------------------------------------------------------------------------------------------------------------

/**
 * Maddenin okunmuş hâli. `iz`: metnin izi (`maddeIzi`). `notlar`: metindeki tarih ve kanun numarası çiftleri; `dipnot`: dipnot sayısı. İkisi gerçek değişikliği biçim farkından ayırır.
 * `metin`: aynı metnin `metin_sha256` yöntemiyle alınmış izi (`izAnahtari`). `dogrulanan`: kuralın yazıldığı metin (`izAnahtari`) → kaynağın o metni verdiği okumadaki `iz`; daha vermediyse `null`.
 * `gorulme`: kuralın yazıldığı metin → kaynağın onu en son verdiği gün. Yalnız son okumanın vermediği metin için yazılır (öbürlerinin günü kanunun `son_okuma`sıdır); `hesapla` neden tarih vermediğini bununla açıklar.
 */
const MaddeKaydi = z.object({
  iz: z.string(),
  notlar: z.array(z.string()),
  dipnot: z.number().int(),
  metin: z.string().nullable().default(null),
  dogrulanan: z.record(z.string(), z.string().nullable()).default({}),
  gorulme: z.record(z.string(), Tarih).optional().catch(undefined),
});
const KanunKaydi = z.object({
  mevzuat_id: z.string().nullable(),
  /** Künyenin son arandığı gün. */
  kunye_gunu: Tarih.nullable().default(null),
  son_okuma: Tarih.nullable(),
  /** Son biçim değişikliği kararı: günü ve değişen madde sayısı. */
  bicim: z.object({ gun: Tarih, madde: z.number().int() }).nullable().default(null),
  /** Kaynağın bizi bu kanunda durdurduğu son gece; kanun okununca silinir. */
  engel: Tarih.nullable().default(null),
  /** Son denemede neden okunamadı (`OkumaNedeni` ya da kaynağın hata adı) ve bu nedenle ilk düştüğü gece; kanun okununca silinir. */
  dusme: z.object({ neden: z.string(), ilk: Tarih }).optional().catch(undefined),
  /** Kanunun metni geldi ama dayanılan maddelerin hiçbiri içinde değildi: bunun ilk gecesi. Metin okunmuş sayılmaz, işaret konmaz; madde kalkmış olabileceği için `hesapla` yine de tarih vermez. Kanun okununca silinir. */
  maddesiz: Tarih.optional().catch(undefined),
  /** Son okumada kanunun sonu tanınmadı, dayanılan maddeler görüldüğü için okunmuş sayıldı; sonu görülünce silinir. */
  sonsuz: z.boolean().optional(),
  /** Kanun kuşkulu, ertesi gece yeniden okunur. İşaretin `ilk_gorulme`si bunu söylemez: kural başınadır, başka kanundaki eski işaretten kalmış olabilir. */
  teyit: z.boolean().optional(),
  /** Kuşkulu kanunun kaç gecedir yeniden okunduğu (düşen deneme de sayılır); eski satırda yoktur. */
  teyit_gece: z.number().int().optional().catch(undefined),
  /** Okunamayan kayıt (notları olmayan eski biçim) izi yok sayılır: madde ilk kez okunur gibi olur. */
  maddeler: z.record(z.string(), MaddeKaydi.nullable().catch(null)),
});
/**
 * İşaretteki madde. `metin`: kuralın o gün dayandığı metin (`izAnahtari`). Eski satırlarda yoktur: o işaret, madde yeniden okunana kadar durur.
 * `bakildi`: elle yazılır (dosya başı).
 */
const IsaretliMadde = z.object({ neden: z.enum(NOBET_NEDENLERI), metin: z.string().optional(), bakildi: z.boolean().optional() });
/** `maddeler`: maddenin adı → işareti. `ilk_gorulme`: işaretin konduğu gün. */
const Isaret = z.object({
  maddeler: z.record(z.string(), IsaretliMadde).refine((m) => Object.keys(m).length > 0),
  ilk_gorulme: Tarih,
});
const NobetDurumuSemasi = z.object({ surum: z.literal(1), kanunlar: z.record(z.string(), KanunKaydi), degisenler: z.record(z.string(), Isaret) });
type MaddeKaydi = z.infer<typeof MaddeKaydi>;
type KanunKaydi = z.infer<typeof KanunKaydi>;
/** D1 satırının içeriği. `degisenler`: kural kimliği → işaret (dosya başı). */
export type NobetDurumu = z.infer<typeof NobetDurumuSemasi>;
/** `durum: null`: satır yok ya da okunamadı. */
export type NobetOkumasi = { durum: NobetDurumu | null; simdi: number };
/** Test dikişleri; üretimde varsayılanlar kullanılır. `katalog` verilip `sureler` verilmezse süre dosyaları okunmaz. */
export type NobetDikisi = { bekci?: FederasyonBaglami["bekci"]; manifestler?: FederasyonManifestleri; saat?: Saat; katalog?: Katalog; sureler?: SureKatalogu };

type KuralAlintisi = { kimlik: string; alinti: string; metin_sha256: string | null };
/** Dayanılan madde (`8/A`, `ek 4`) ve onu gösteren kuralların alıntıları. */
export type DayanilanMadde = { madde: string; alintilar: KuralAlintisi[] };
/** `metin`: `IsaretliMadde`deki gibi. */
export type NobetBulgusu = { kimlik: string; madde: string; neden: NobetNedeni; metin: string };
/** `degisen`: metni önceki okumadan farklı maddeler. */
type Karsilastirma = { yeni: KanunKaydi["maddeler"]; bulgular: NobetBulgusu[]; bicimDegisikligi: boolean; degisen: string[] };
/** Kaynak yanıt verdiği hâlde kanunun okunamama nedenleri (`KanunKaydi.dusme`). `arsiv/saglik-uyarilari.ts` `DUSME_SOZU` bunları yazıya çevirir. */
export const OKUMA_NEDENLERI = ["kunye_yok", "kunye_belirsiz", "bicimsiz", "metin_yarim", "madde_yok"] as const;
type OkumaNedeni = (typeof OKUMA_NEDENLERI)[number];

// --- katalog -----------------------------------------------------------------------------------------------------------------------

const donenKurallar = (k: Katalog): Kural[] => k.kurallar.filter((r) => (DONEN_DURUMLAR as readonly string[]).includes(r.durum));
const dayanaklari = (r: Kural): Kural["dayanaklar"] => [...r.dayanaklar, ...(r.istisnalar ?? []).map((i) => i.dayanak)];

/** İşaretlenebilen kayıt: uyum kuralı ya da süre dosyası. Doğrulama kaydı bütünüyle yeniler: aynı maddeyi gösteren dayanaklarının `metin_sha256`sı aynıdır. */
type Dayanan = { kimlik: string; dayanaklar: readonly Dayanak[] };
/** İlk yedi sürenin sayısı uyum kuralındadır; o madde kuralın kendi işaretiyle izlenir. */
const sureDosyalari = ({ sureler, sayim, takvim }: SureKatalogu): Dayanan[] => [
  ...sureler.map((s) => ({ kimlik: `sure:${s.sure}`, dayanaklar: s.dayanaklar })),
  { kimlik: "sure:sayim", dayanaklar: [...sayim.rejimler.flatMap((r) => r.dayanaklar), ...sayim.elektronik_teblig.genel, ...sayim.elektronik_teblig.vergi] },
  { kimlik: "sure:tatil-gunleri", dayanaklar: takvim.dayanaklar },
];
const dayananlar = (k: Katalog, s: SureKatalogu | null): Dayanan[] => [...donenKurallar(k).map((r) => ({ kimlik: r.kimlik, dayanaklar: dayanaklari(r) })), ...(s === null ? [] : sureDosyalari(s))];

/** Kuralın yazıldığı metnin satırdaki adı. */
const izAnahtari = ({ metin_sha256 }: { metin_sha256: string | null }): string => (metin_sha256 ?? "").slice(0, 16);
/** Maddenin kaynakta son okunan metni, kuralın yazıldığı metin mi? Yeniden doğrulanan madde daha okunmadıysa izlerin kendisi karşılaştırılır. */
const kuralinMetni = (kayit: MaddeKaydi | null | undefined, anahtar: string): boolean =>
  kayit != null && (Object.hasOwn(kayit.dogrulanan, anahtar) ? kayit.dogrulanan[anahtar] === kayit.iz : kayit.metin === anahtar);

/** `tr://kanun/5651/m8-a/f1` → `5651`, `8/A`. Kanun maddesi göstermeyen adres `null`dur. */
function kanunMaddesi(tr_uri: string): { no: string; madde: string } | null {
  const u = ayristir(tr_uri);
  const no = u?.parcalar["no"];
  const madde = u?.tur === "kanun" ? maddeNoCoz(adresMaddesi(u.parcalar)) : null;
  return no === undefined || madde === null ? null : { no, madde: maddeNoYaz(madde) };
}

/** `6563 m.11`, `5651 ek m.4`: işaretin anahtarı. `hesap/madde-izi.ts` `maddeAdi` ile aynı yazılır. */
const maddeAdi = (no: string, madde: string): string => madde.replace(/^(\D*)/, `${no} $1m.`);

/** Dönebilen kuralların ve (verilirse) süre dosyalarının dayandığı kanunlar, numara sırasıyla, ve maddeleri; istisna dayanakları dâhil. Liste katalogdan çıkar, elle yazılmaz. */
export function dayanilanKanunlar(k: Katalog, s: SureKatalogu | null = null): Map<string, DayanilanMadde[]> {
  const kanunlar = new Map<string, Map<string, KuralAlintisi[]>>();
  for (const r of dayananlar(k, s)) {
    for (const d of r.dayanaklar) {
      const yer = kanunMaddesi(d.tr_uri);
      if (yer === null) continue;
      const maddeler = kanunlar.get(yer.no) ?? new Map<string, KuralAlintisi[]>();
      kanunlar.set(yer.no, maddeler.set(yer.madde, [...(maddeler.get(yer.madde) ?? []), { kimlik: r.kimlik, alinti: d.alinti, metin_sha256: d.metin_sha256 }]));
    }
  }
  const sira = new Intl.Collator("tr", { numeric: true }).compare;
  return new Map(
    [...kanunlar].sort(([a], [b]) => sira(a, b)).map(([no, m]) => [no, [...m].sort(([a], [b]) => sira(a, b)).map(([madde, alintilar]) => ({ madde, alintilar }))]),
  );
}

/** Dönebilen kuralların nöbetin okumadığı dayanakları: kanun dışı düzenleme ya da maddesi yazılmamış kanun. */
export const okunmayanDayanaklar = (k: Katalog): number => donenKurallar(k).flatMap(dayanaklari).filter((d) => kanunMaddesi(d.tr_uri) === null).length;

let uyumKanunlari: ReturnType<typeof dayanilanKanunlar> | undefined;
const gomuluUyumKanunlari = () => (uyumKanunlari ??= dayanilanKanunlar(gomuluKurallar()));
let gomuluNolar: readonly string[] | undefined;
/** Kuralların ya da süre dosyalarının dayandığı kanunların numaraları. */
export const dayanilanNolar = (): readonly string[] => (gomuluNolar ??= [...dayanilanKanunlar(gomuluKurallar(), gomuluSureler()).keys()]);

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

/** Ayraçsız dipnot numarası ayraca alınır. Numara ancak kanunda ayraçlısı da varsa (`nolar`) imdir. */
const duzImleriAyracla = (madde: string, nolar: ReadonlySet<string>): string => madde.replace(DUZ_IM, (no) => (nolar.has(no) ? `[${no}]` : no));
/** Dipnot imleri `yerine` konmuş madde. */
const dipnotlariDegistir = (madde: string, nolar: ReadonlySet<string>, yerine: string): string => duzImleriAyracla(madde, nolar).replace(DIPNOT_IMI, yerine);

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
 * Madde metninin izi: `normalMetin`in SHA-256'sının ilk 32 hanesi (satır küçük kalsın). Dipnotun numarası değil, yeri girer; numara başka bir sayıyla değil sabit bir sözle değiştirildiği için, kaldırılan sayının yerine konan dipnot
 * (`15 gün` → `(…)[18] gün`) o sayı sanılmaz. İm sayılmayan ayraçlı sayının ayracı da girer (`15 gün` ile `[15] gün` ayrıdır). `metin_sha256` ile karşılaştırılamaz: o, numarayı da taşır.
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
  return sonrakiBasliklariAt(metin.slice(bas, baslikliOfset(metin, dizin.basliklar, i + 1)), false);
}

/** Bu okumada bulunan madde. `ham`: `metin_sha256`nın hesaplandığı yazımıyla (ayraç izi değiştirmez, `izTutuyor` yalnız ayraçlı numaranın kaymasını tanır); `normal`: içinde alıntı aranan hâli. */
type OkunanMadde = { ham: string; normal: string; kayit: MaddeKaydi; eski: MaddeKaydi | null };

/**
 * `MaddeKaydi.dogrulanan`ın değeri. Bir kez görülen doğrulanmış metin yerinde kalır; `bicim` ise yeni yazım onun yerini alır. İzi yazılmamış dayanakta (derleyici kabul etmez) ilk okunan metin doğrulanmış sayılır.
 */
async function dogrulananIz({ ham, kayit, eski }: OkunanMadde, metin_sha256: string | null, bicim: boolean): Promise<string | null> {
  const gorulen = eski?.dogrulanan[izAnahtari({ metin_sha256 })] ?? null;
  if (gorulen !== null) return bicim && gorulen === eski!.iz ? kayit.iz : gorulen;
  return metin_sha256 === null || (await izTutuyor(ham, metin_sha256)) ? kayit.iz : null;
}

/** `MaddeKaydi.gorulme`nin değeri. `yeni`: bu okumadaki kayıt; madde bulunamadıysa `null`. `sonOkuma`: `eski`nin okunduğu gün. */
function sonGorulme(eski: MaddeKaydi | null, yeni: MaddeKaydi | null, sonOkuma: string | null, anahtarlar: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    anahtarlar.flatMap((anahtar) => {
      if (yeni !== null && kuralinMetni(yeni, anahtar)) return [];
      const gun = eski?.gorulme?.[anahtar] ?? (kuralinMetni(eski, anahtar) ? sonOkuma : null);
      return gun === null ? [] : [[anahtar, gun]];
    }),
  );
}

/**
 * Kanunun tam metnini dayanılan maddelerle karşılaştırır (neyle: dosya başı). `sonOkuma`: `onceki`nin okunduğu gün. `onceki` ve `yeni`: madde → kaydı; bulunamayan maddenin eski kaydı `yeni`de durur.
 * `null`: metin yarım (yürütme maddesi görülmedi), taranamadı ya da dayanılan maddelerin hiçbiri yok; bu, kanunun metni değildir. `sonsuz`: sonu görülmeyen metin de okunur, yeter ki dayanılan her madde ve ondan sonraki
 * madde başlığı içinde olsun: görülmeyen kısım bu maddelerin değildir.
 */
export async function kanunuKarsilastir(metin: string, maddeler: readonly DayanilanMadde[], onceki: Readonly<KanunKaydi["maddeler"]>, sonOkuma: string | null = null, sonsuz = false): Promise<Karsilastirma | null> {
  const dizin = maddeDizini(metin);
  if (dizin.taramaSonu !== null) return null; // görülmeyen kısımdaki madde «kaldırılmış» sanılırdı
  const sonuGoruldu = (madde: string): boolean => {
    const s = maddeAyiklaDetay(metin, madde);
    return s.tur === "bulundu" && dizin.basliklar.some((b) => b.ofset > s.baslik.ofset);
  };
  if (dizin.kanunSonu === null && !(sonsuz && maddeler.every((m) => sonuGoruldu(m.madde)))) return null;
  const nolar = new Set(Array.from(metin.matchAll(/\[([0-9]{1,3})\]/g), (m) => m[1]!));
  const okunanlar = new Map<string, OkunanMadde>();
  for (const { madde } of maddeler) {
    const s = maddeAyiklaDetay(metin, madde);
    if (s.tur !== "bulundu") continue;
    const kaynakta = maddeGovdesi(metin, dizin, s.baslik.ofset);
    const ham = duzImleriAyracla(maddeMetni([{ sira: 0, ham: kaynakta }]) ?? kaynakta, nolar);
    const govde = tarihleriDuzle(kaynakta);
    const kayit: MaddeKaydi = {
      iz: await maddeIzi(govde, nolar),
      notlar: notCiftleri(govde),
      dipnot: govde.match(/\[[0-9]{1,3}\]/g)?.length ?? 0,
      metin: izAnahtari({ metin_sha256: await dogrulamaIzi(ham) }),
      dogrulanan: {},
    };
    okunanlar.set(madde, { ham, normal: normalMetin(dipnotlariDegistir(govde, nolar, "")), kayit, eski: onceki[madde] ?? null });
  }
  if (okunanlar.size === 0) return null;

  const degisenler = [...okunanlar].filter(([, { kayit, eski }]) => eski !== null && eski.iz !== kayit.iz);
  const alintilarYerinde = maddeler.every(({ madde, alintilar }) => alintilar.every((a) => alintiVar(okunanlar.get(madde)?.normal ?? "", a.alinti)));
  const bicimDegisikligi = degisenler.length >= BICIM_EN_AZ_MADDE && degisenler.length * 2 > okunanlar.size && !degisenler.some(([, { kayit, eski }]) => notEklendi(eski!, kayit)) && alintilarYerinde;

  const yeni: KanunKaydi["maddeler"] = {};
  const bulgular: NobetBulgusu[] = [];
  for (const { madde, alintilar } of maddeler) {
    const okunan = okunanlar.get(madde);
    const kurallar = new Map<string, NobetBulgusu>();
    for (const a of alintilar) {
      const anahtar = izAnahtari(a);
      let neden: NobetNedeni | null = "madde_yok";
      if (okunan !== undefined) {
        const { kayit, normal } = okunan;
        if (!Object.hasOwn(kayit.dogrulanan, anahtar)) kayit.dogrulanan[anahtar] = await dogrulananIz(okunan, a.metin_sha256, bicimDegisikligi);
        neden = !alintiVar(normal, a.alinti) ? "alinti_yok" : kuralinMetni(kayit, anahtar) ? null : "metin_degisti";
      }
      if (neden !== null) kurallar.set(a.kimlik, { kimlik: a.kimlik, madde, metin: anahtar, neden: agirNeden(kurallar.get(a.kimlik)?.neden, neden) });
    }
    bulgular.push(...kurallar.values());
    const eski = onceki[madde] ?? null;
    const kayit = okunan?.kayit ?? eski;
    if (kayit === null) continue;
    const { gorulme: _, ...kalan } = kayit;
    const gorulme = sonGorulme(eski, okunan?.kayit ?? null, sonOkuma, alintilar.map(izAnahtari));
    yeni[madde] = { ...kalan, ...(Object.keys(gorulme).length === 0 ? {} : { gorulme }) };
  }
  return { yeni, bulgular, bicimDegisikligi, degisen: degisenler.map(([madde]) => madde) };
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

/** Satır yoksa `durum: null`; D1 hatası fırlar. */
async function satirOku(db: D1Database): Promise<{ durum: NobetDurumu | null; bozuk: boolean }> {
  const satir = await db.prepare("SELECT deger_json FROM is_durumu WHERE ad = ?1").bind(NOBET_ADI).first<{ deger_json: string }>();
  return satir === null ? { durum: null, bozuk: false } : satirCoz(satir.deger_json);
}

/** `bozuk`: satır bu biçimde değil. Okunabilen kanunları ve işaretleri durur; okunamayan kanun hiç okunmamış sayılır, okunamayan işaret düşer. */
function satirCoz(deger_json: string): { durum: NobetDurumu; bozuk: boolean } {
  let ham: unknown = null;
  try {
    ham = JSON.parse(deger_json);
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

/**
 * Kanunun, dayanılan bütün maddeleriyle okunduğu gün. Bir maddenin ne izi ne işareti saklıysa `null`: kanun o madde listeye girmeden önce okunmuştur. Kanunda bulunamayan maddenin izi olmaz, işareti olur.
 * Gelecekteki gün (saat ya da veri bozulmuş) de `null`dur.
 */
function okumaGunu(no: string, maddeler: readonly { madde: string }[], kayit: KanunKaydi | undefined, degisenler: NobetDurumu["degisenler"], bugun: string): string | null {
  const bakildi = (madde: string): boolean => (kayit?.maddeler[madde] ?? null) !== null || Object.values(degisenler).some((i) => Object.hasOwn(i.maddeler, maddeAdi(no, madde)));
  const son = kayit?.son_okuma ?? null;
  return son !== null && son <= bugun && maddeler.every((m) => bakildi(m.madde)) ? son : null;
}
/** En eski gün; biri bilinmiyorsa `null`. */
export const enEski = (gunler: readonly (string | null)[]): string | null => gunler.reduce((a, b) => (a === null || b === null ? null : a < b ? a : b), gunler[0] ?? null);

// Yanıtta yer dardır (`kabul.test.ts`: en dar yanıtın payı 191 bayt): notlar kısa kalmalıdır.
const guncelNotu = (kanun: number, tarih: string): string => `kaynak nöbeti: ${kanun} kanunda en eski okuma ${tarih}; yönetmelik, tebliğ, karar, ileri tarihli hüküm okunmaz.`;
const ESKI_NOTU = "kaynak nöbeti güncel değil: maddeyi kaynaktan okuyun; yönetmelik, tebliğ, karar okunmaz.";
const DEGISTI_NOTU = "kaynagi_degisti: dayanılan maddenin metni kuralın yazıldığı hâlinden farklı, kural henüz düzeltilmedi; maddeyi kaynağından okuyun.";

/**
 * Yanıtın nöbet bölümü; `kurallar` yanıtta dönen kurallardır (tam, özet ya da grup). `son_denetim` kuralların dayandığı kanunların EN ESKİ okumasıdır; biri hiç okunmadıysa `null`. Kanun listesi gömülü
 * katalogdan gelir: kataloğa yeni giren kanun ya da madde, okunana kadar yanıtı «güncel değil» yapar.
 */
export function nobetYaniti({ durum, simdi }: NobetOkumasi, kurallar: readonly { kimlik: string }[]): { kaynak_nobeti: KaynakNobeti; uyarilar: string[]; notlar: string[] } {
  const [kanunlar, degisenler, bugun] = [durum?.kanunlar ?? {}, durum?.degisenler ?? {}, gun(simdi)];
  const okumalar = [...gomuluUyumKanunlari()].map(([no, maddeler]) => okumaGunu(no, maddeler, kanunlar[no], degisenler, bugun));
  const son_denetim = enEski(okumalar);
  const guncel = son_denetim !== null && gunFarki(son_denetim, bugun) <= NOBET_ESKI_GUN;
  const isaretler = gecerliIsaretler({ kanunlar, degisenler }, gomuluKurallar(), null, true);
  const degisen: KaynakNobeti["degisen"] = [];
  for (const { kimlik } of [...kurallar].sort((a, b) => (a.kimlik < b.kimlik ? -1 : 1))) {
    const isaret = isaretler[kimlik];
    if (isaret !== undefined) degisen.push({ kimlik, maddeler: Object.keys(isaret.maddeler), neden: Object.values(isaret.maddeler).map((m) => m.neden).reduce(agirNeden), ilk_gorulme: isaret.ilk_gorulme });
  }
  return {
    kaynak_nobeti: { durum: guncel ? "guncel" : "guncel_degil", son_denetim, degisen },
    uyarilar: [...degisen.map((d) => `kaynagi_degisti:${d.kimlik}`), ...(guncel ? [] : ["nobet_guncel_degil"])],
    notlar: [...(degisen.length === 0 ? [] : [DEGISTI_NOTU]), guncel ? guncelNotu(okumalar.length, son_denetim) : ESKI_NOTU],
  };
}

/**
 * Dönebilen kuralların ve süre dosyalarının duran işaretleri. Dayanağı işaretten sonra başka metinle doğrulanmış madde, kaynakta son okunan metin o değilse işaretli kalır: iki değişikliğin arasında yapılmış doğrulama
 * ikincisini görmemiştir. `yanitta`: elle bakılmış olanlar dışında.
 */
function gecerliIsaretler({ kanunlar, degisenler }: Pick<NobetDurumu, "kanunlar" | "degisenler">, katalog: Katalog, sureler: SureKatalogu | null, yanitta: boolean): NobetDurumu["degisenler"] {
  const bugunku = new Map(dayananlar(katalog, sureler).map((d) => [d.kimlik, d.dayanaklar]));
  return Object.fromEntries(
    Object.entries(degisenler).flatMap(([kimlik, isaret]) => {
      const dayaniyor = (ad: string, metin: string | undefined): boolean =>
        (bugunku.get(kimlik) ?? []).some((d) => {
          const yer = kanunMaddesi(d.tr_uri);
          if (yer === null || maddeAdi(yer.no, yer.madde) !== ad) return false;
          return metin === undefined || metin === izAnahtari(d) || !kuralinMetni(kanunlar[yer.no]?.maddeler[yer.madde], izAnahtari(d));
        });
      const maddeler = Object.fromEntries(Object.entries(isaret.maddeler).filter(([ad, m]) => dayaniyor(ad, m.metin) && !(yanitta && m.bakildi === true)));
      return Object.keys(maddeler).length === 0 ? [] : [[kimlik, { ...isaret, maddeler }]];
    }),
  );
}

/** Nöbetin değişmiş gördüğü dayanak (`7201 m.7/A`). `okuma`: kanunun son okunduğu gün, madde o okumada da farklıydı; metninde maddelerin hiçbiri yoksa bunun ilk gecesi (`maddesiz`). `gorulme`: kaynağın kuralın metnini en son verdiği gün, biliniyorsa. */
export type DegisenMadde = { ad: string; okuma: string | null; gorulme: string | null };

/**
 * `hesapla`nın sorusu. `degisen`: verilen dayanaklardan nöbetin değişmiş gördükleri; işaret hangi kuralın ya da süre dosyasının olursa olsun. `okumalar`: dayanakların sırasıyla, maddenin doğrulanmış metniyle
 * kaynakta son görüldüğü gün; hiç görülmediyse, satır yoksa ya da bozuksa `null`. `okunamadi`: satır bozuk, okunamayan bir işaret taşıyor olabilir. `satir`: `nobet:uyum` satırının `deger_json`ı.
 */
export function dayanakNobeti(satir: string | null, dayanaklar: readonly Pick<Dayanak, "tr_uri" | "metin_sha256">[], katalog: Katalog, sureler: SureKatalogu): { degisen: DegisenMadde[]; okumalar: (string | null)[]; okunamadi: boolean } {
  const { durum, bozuk } = satir === null ? { durum: { surum: 1 as const, kanunlar: {}, degisenler: {} }, bozuk: false } : satirCoz(satir);
  const isaretli = new Set(Object.values(gecerliIsaretler(durum, katalog, sureler, true)).flatMap((i) => Object.keys(i.maddeler)));
  const degisen = new Map<string, DegisenMadde>();
  const okumalar = dayanaklar.map((d): string | null => {
    const yer = kanunMaddesi(d.tr_uri);
    if (yer === null) return null;
    const [ad, anahtar, kanun] = [maddeAdi(yer.no, yer.madde), izAnahtari(d), durum.kanunlar[yer.no]];
    const kayit = kanun?.maddeler[yer.madde];
    const okuma = kanun?.son_okuma ?? null;
    if ((isaretli.has(ad) || kanun?.maddesiz !== undefined) && !degisen.has(ad)) {
      const gorulme = kayit?.gorulme?.[anahtar] ?? (kanun?.maddesiz !== undefined && kuralinMetni(kayit, anahtar) ? okuma : null);
      degisen.set(ad, { ad, okuma: kanun?.maddesiz ?? okuma, gorulme });
    }
    return !bozuk && kuralinMetni(kayit, anahtar) ? okuma : null;
  });
  return { degisen: [...degisen.values()], okumalar, okunamadi: bozuk };
}

// --- gece turu ----------------------------------------------------------------------------------------------------------------------

/** Kaynak yanıtı. `yarida`: süre ya da istek hakkı doldu, kanun ertesi geceye kalır. */
type Cevap = { tur: "veri"; veri: unknown } | { tur: "hata"; sebep: string } | { tur: "yarida" };

class Tur {
  /** Kaynağa giden istek. Bekçinin sırada yer olmadığı için geri çevirdiği sayılmaz; devre nöbetten önce açılmışsa ilk ret ayırt edilemez, sayılır. */
  istek = 0;
  /** Kaynak bu gece bizi durdurdu. */
  engel = false;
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
  bitti = (): boolean => this.engel || this.istek >= NOBET_ISTEK_AZAMI || this.saat.simdi() >= this.#bitis;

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
    else if (ENGEL_SEBEPLERI.has(s.sebep)) this.engel = true;
    return { tur: "hata", sebep: s.sebep };
  }
}

/** Okunamayan metnin nedeni (`kanunuKarsilastir` `null` döndü). */
function metinNedeni(metin: string): OkumaNedeni {
  const { kanunSonu, taramaSonu } = maddeDizini(metin);
  return kanunSonu === null || taramaSonu !== null ? "metin_yarim" : "madde_yok";
}

/** Arama yanıtındaki tek yeni seri Kanun künyesinin belge kimliği; yoksa ya da birden çoksa nedeni (hangisinin doğru olduğu bilinemez). 1960 öncesi kanunda yalnız bilinen belge kabul edilir. */
function belgeKimligi(veri: unknown, no: string): { kimlik: string } | { neden: OkumaNedeni } {
  const arama = AramaSonucu.safeParse(veri);
  if (!arama.success) return { neden: "bicimsiz" };
  const eskiBelge = ESKI_SERI_BELGELERI[no];
  const arananMi = (k: { kimlik: string; tertip?: string | null | undefined }): boolean => (eskiBelge === undefined ? guncelKanunTertibiMi(k.tertip) && k.kimlik.startsWith(KIMLIK_ONEKI) : k.kimlik === eskiBelge);
  const kimlikler = new Set(arama.data.ogeler.flatMap((k) => (k.tip === "mevzuat" && k.mevzuat_no === no && hedefTuruMu(k.tur, "kanun") && arananMi(k) ? [k.kimlik] : [])));
  return kimlikler.size === 1 ? { kimlik: [...kimlikler][0]!.slice(KIMLIK_ONEKI.length) } : { neden: kimlikler.size === 0 ? "kunye_yok" : "kunye_belirsiz" };
}

/** Bir kanunu okur ve kaydını günceller. */
async function kanunuOku(tur: Tur, no: string, maddeler: readonly DayanilanMadde[], kayit: KanunKaydi, bugun: string): Promise<Karsilastirma | "dustu" | "yarida"> {
  const dustu = (neden: string): "dustu" => {
    if (kayit.dusme?.neden !== neden) kayit.dusme = { neden, ilk: bugun };
    if (neden === "madde_yok") kayit.maddesiz ??= bugun;
    return "dustu";
  };
  if (kayit.mevzuat_id === null || kayit.kunye_gunu === null || gunFarki(kayit.kunye_gunu, bugun) >= NOBET_KUNYE_ARALIK_GUN) {
    const arama = await tur.sor("mevzuat_ara", { mevzuat_no: no, turler: [...HEDEF_TUR_KODLARI.kanun], boyut: ARAMA_BOYUTU });
    if (arama.tur !== "veri") return arama.tur === "yarida" ? "yarida" : dustu(arama.sebep); // kimlik durur, künye ertesi gece yeniden aranır
    const bulunan = belgeKimligi(arama.veri, no);
    kayit.mevzuat_id = "kimlik" in bulunan ? bulunan.kimlik : null; // yeni kimlik gelirse metni aynı izlerle karşılaştırılır
    kayit.kunye_gunu = kayit.mevzuat_id === null ? null : bugun;
    if ("neden" in bulunan) return dustu(bulunan.neden); // kaldırılmış, bulunamamış ya da künyesi birden çok
  }
  const cevap = await tur.sor("mevzuat_metni", { mevzuat_id: kayit.mevzuat_id });
  if (cevap.tur === "yarida") return "yarida";
  if (cevap.tur === "hata") {
    if (cevap.sebep === "http_404") kayit.mevzuat_id = null; // belge bu kimlikle artık yok: ertesi gece künye yeniden aranır
    return dustu(cevap.sebep);
  }
  const belge = Belge.safeParse(cevap.veri);
  if (!belge.success) return dustu("bicimsiz");
  const { metin } = belge.data;
  const sonsuz = kayit.sonsuz === true || (kayit.dusme?.neden === "metin_yarim" && gunFarki(kayit.dusme.ilk, bugun) >= SONSUZ_GUN);
  const sonuc = await kanunuKarsilastir(metin, maddeler, kayit.maddeler, kayit.son_okuma, sonsuz);
  if (sonuc === null) return dustu(metinNedeni(metin));
  kayit.maddeler = sonuc.yeni;
  kayit.son_okuma = bugun;
  kayit.engel = null;
  delete kayit.dusme;
  delete kayit.maddesiz;
  if (sonsuz && maddeDizini(metin).kanunSonu === null) kayit.sonsuz = true;
  else delete kayit.sonsuz;
  if (sonuc.bicimDegisikligi) kayit.bicim = { gun: bugun, madde: sonuc.degisen.length };
  return sonuc;
}

/**
 * Kanunun okumasını işaretlere işler: bulgusu kalmayan maddenin işareti kalkar, kalanın konduğu gün ve ağır nedeni durur. Elle bakılmışlık, metin değişince ya da alıntı kaybolunca düşer. Yeni işaretlenen kuralları
 * döndürür.
 */
function isaretleriIsle(degisenler: NobetDurumu["degisenler"], no: string, { bulgular, degisen }: Karsilastirma, bugun: string): string[] {
  const yeniler: string[] = [];
  for (const { kimlik, madde, neden, metin } of bulgular) {
    const { maddeler } = (degisenler[kimlik] ??= { maddeler: {}, ilk_gorulme: bugun });
    const ad = maddeAdi(no, madde);
    const ilk = maddeler[ad];
    if (ilk === undefined) yeniler.push(kimlik);
    const bakildi = ilk?.bakildi === true && neden === "metin_degisti" && !degisen.includes(madde);
    maddeler[ad] = { neden: agirNeden(ilk?.neden, neden), metin, ...(bakildi ? { bakildi } : {}) };
  }
  const duran = new Set(bulgular.map((b) => `${b.kimlik} ${maddeAdi(no, b.madde)}`));
  for (const [kimlik, { maddeler }] of Object.entries(degisenler)) {
    for (const ad of Object.keys(maddeler)) if (ad.startsWith(`${no} `) && !duran.has(`${kimlik} ${ad}`)) delete maddeler[ad];
    if (Object.keys(maddeler).length === 0) delete degisenler[kimlik];
  }
  return yeniler;
}

/**
 * Bu gece okunan ya da denenen kanunun yeniden okuma sırası (`KanunKaydi.teyit`). Yeni işaret diziyi başlatır; duran işaret başlatmaz, süren dizide konan yenisi uzatmaz. Dizi, bakılmamış işaret kalmayınca ya da
 * `TEYIT_GECE_AZAMI` dolunca biter.
 */
function teyitIsle(kayit: KanunKaydi, no: string, degisenler: NobetDurumu["degisenler"], yeniIsaret: boolean): void {
  const { teyit = false, teyit_gece = 0 } = kayit;
  delete kayit.teyit;
  delete kayit.teyit_gece;
  const gece = teyit ? teyit_gece + 1 : 0;
  const kuskulu = Object.values(degisenler).some((i) => Object.entries(i.maddeler).some(([ad, m]) => ad.startsWith(`${no} `) && m.bakildi !== true));
  if (!(teyit || yeniIsaret) || !kuskulu || gece >= TEYIT_GECE_AZAMI) return;
  kayit.teyit = true;
  if (gece > 0) kayit.teyit_gece = gece;
}

/** Madde, ona dayanan her kural için ya kuralın yazıldığı metin ya da işaretli (dosya başı). */
const bilinir = (no: string, { madde, alintilar }: DayanilanMadde, kayit: KanunKaydi, degisenler: NobetDurumu["degisenler"]): boolean =>
  alintilar.every((a) => kuralinMetni(kayit.maddeler[madde], izAnahtari(a)) || degisenler[a.kimlik]?.maddeler[maddeAdi(no, madde)]?.metin === izAnahtari(a));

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
    const sureler = dikis.sureler ?? (dikis.katalog === undefined ? gomuluSureler() : null);
    const hedefler = dayanilanKanunlar(katalog, sureler);
    const { durum: eski, bozuk } = await satirOku(db);
    if (bozuk) gunluk(saat, "kaynak_nobeti_satir_bozuk", { korunan: Object.keys(eski?.degisenler ?? {}).length });
    const eskiJson = JSON.stringify(eski);
    const bugun = gun(saat.simdi());

    const kanunlar = Object.fromEntries([...hedefler.keys()].map((no): [string, KanunKaydi] => [no, { ...(eski?.kanunlar[no] ?? { mevzuat_id: null, kunye_gunu: null, son_okuma: null, bicim: null, engel: null, maddeler: {} }) }]));
    const degisenler = gecerliIsaretler({ kanunlar, degisenler: eski?.degisenler ?? {} }, katalog, sureler, false);
    const sirada = [...hedefler]
      .map(([no, maddeler]) => {
        const [son, teyit] = [okumaGunu(no, maddeler, kanunlar[no], degisenler, bugun), kanunlar[no]!.teyit === true];
        return { no, maddeler, teyit, engel: kanunlar[no]!.engel ?? "", oncelik: son === null ? 0 : teyit ? 1 : 2, son: son ?? "1970-01-01" };
      })
      .filter(({ no, maddeler, teyit, son }) => gunFarki(son, bugun) >= NOBET_ARALIK_GUN || teyit || !maddeler.every((m) => bilinir(no, m, kanunlar[no]!, degisenler)))
      .sort((a, b) => a.engel.localeCompare(b.engel) || a.oncelik - b.oncelik || a.son.localeCompare(b.son)); // engele takılanlar sonda; hiç okunmayan, kuşkulu, sonra en eski okunan
    if (sirada.length === 0) return "guncel";

    const tur = new Tur({ env, manifestler, ...(dikis.bekci === undefined ? {} : { bekci: dikis.bekci }) }, saat);
    const isaretlenen = new Set<string>();
    let [okunan, dusen, bicim] = [0, 0, 0];
    for (const { no, maddeler } of sirada) {
      const s = await kanunuOku(tur, no, maddeler, kanunlar[no]!, bugun);
      if (s === "yarida") break;
      if (s === "dustu") {
        dusen++;
        if (tur.engel) kanunlar[no]!.engel = bugun;
        teyitIsle(kanunlar[no]!, no, degisenler, false);
        continue;
      }
      okunan++;
      if (s.bicimDegisikligi) bicim++;
      const yeniler = isaretleriIsle(degisenler, no, s, bugun);
      teyitIsle(kanunlar[no]!, no, degisenler, yeniler.length > 0);
      for (const kimlik of yeniler) isaretlenen.add(kimlik);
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
