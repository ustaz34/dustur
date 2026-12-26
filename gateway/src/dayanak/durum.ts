// Kararın andığı maddelerin karardan sonraki değişikliği (`dayanak_durumu`, tasarım 2026-12-23 §6.3).
//
// Kararın metnindeki madde atıfları (`atif-ayikla.ts`) arşivdeki madde metniyle okunur, maddenin değişiklik notları (`degisiklik-notu.ts`) karar tarihiyle karşılaştırılır:
//   karardan_sonra_degisti  not karardan sonraki bir günü taşıyor
//   yururluk_belirsiz       not karar günü ya da önceki 12 ay içinde: nottaki gün kanunun kabul günüdür, yürürlük daha sonra olabilir
//   not_bulunamadi          öbür durum; maddenin aynı kaldığını göstermez
//   denetlenemedi           `neden` doludur
//
// Yanlış «değişti» işareti eksik işaretten kötüdür: kararın hangi kanunu andığı kesin değilse madde denetlenmez.
//   - Karar, aynı adlı eski kanunun yerine geçen kanunun yürürlük gününden eski (`yururluk-gunu.ts`): o günlerin «TTK»sı 6762'dir, ayıklayıcı adı 6102'ye bağlar.
//   - Karar, numaranın gösterdiği kanundan eski. Yıl önce tablodan okunur (`kanun-kabul-yili.ts`). Tabloda olmayan güncel kanunda alt sınır alınır: güncel seride (1960 sonrası) numara yılla artar, kanun kendinden küçük
//     numaralı bir kanundan eski olamaz. 1955 tarihli 6570 (kira) böylece 2014 tarihli 6570 sanılmaz. Karar o yıldan sonraysa ayırt edilemez.
//   - Numarayı iki kanun taşıyor (`ortak-numarali-kanunlar.ts`) ve tablo hangisinin anıldığını söylemiyor.
//   - Kanunun numarası atıfta yazmıyor, tanımdan çıkarılmış ve aynı adı bugün başka kanun taşıyor (`AtifAyiklamaSonucu.tanimdanGelen`).
//
// Sonucu eksik ya da kuşkulu kılan şey durumu değiştirmez, `neden`e yazılır: tanımı bulunamayan dipnot, kısmi kayıt, karardan önce alınmış metin, aynı numaralı ikinci madde, eski adaşı olan kanunun numarasız anılması.
//
// Günlüğe yalnız sabit neden adı yazılır.

import { atifAnahtari, atiflariAyiklaDetay } from "../atif-ayikla";
import type { ArsivBaglami } from "../arsiv/baglam";
import { KANUN_ADRES_ONEKI } from "../arsiv/kanun-seri";
import { butceyle } from "../arsiv/karar-kolu";
import { OkumaKotasiDolu } from "../arsiv/okuma-kotasi";
import { gunluk } from "../arsiv/sicak-depo";
import { KAYNAKTA_OLMAYAN_ADAS, KAYNAKTA_ORTAK_NOLAR } from "../ortak-numarali-kanunlar";
import type { DayanakDurumu, DayanakMaddesi, DegisiklikNotu } from "../tipler";
import { degisiklikNotlari } from "./degisiklik-notu";
import { KANUN_KABUL_YILI, kararKanundanEskiMi } from "./kanun-kabul-yili";
import { maddeleriOku, type MaddeKaydi } from "./madde-oku";
import { YURURLUK_GUNU } from "./yururluk-gunu";

export type DayanakEki = { dayanak_durumu: DayanakDurumu | null; uyarilar: string[]; notlar: string[] };

const BUTCE_MS = 2_000;
const MADDE_AZAMI = 20;
const NOT_AZAMI = 2;
/** Yürürlükten sonra bu kadar yıl, numarasız ad eski kanunu da anıyor olabilir: eski kanun döneminin davaları sürer (2015 tarihli bir kararın numarasız «TTK 336»sı büyük olasılıkla 6762'nindir). Süre ölçülmüş değil, seçilmiştir. */
const ESKI_AD_YILI = 5;

/** `DayanakDurumu.aciklama`nın cümleleri; yanıtta karşılığı olanlar bu sırayla yazılır. */
export const ACIKLAMALAR = {
  atifYok: "Karar metninde numarasıyla okunabilen kanun maddesi bulunamadı.",
  karardan_sonra_degisti: "Karardan sonraki tarihi taşıyan değişiklik notu olan madde var: kapsam «parca» ise maddenin yalnız bir bölümü değişmiştir; bu bölümün kararda uygulanan bölüm olup olmadığına bakılmadı.",
  yururluk_belirsiz: "Nottaki gün kanunun kabul günüdür, yürürlük daha sonra olabilir: kararın günündeki ya da önceki 12 ayındaki değişikliğin kararda uygulanıp uygulanmadığı belirsizdir.",
  not_bulunamadi: "Karardan sonraki tarihi taşıyan not bulunamadı; bu, maddenin aynı kaldığını göstermez.",
  denetlenemedi: "Denetlenemeyen maddede neden yazılıdır.",
  iptal: "İptal notundaki tarih Anayasa Mahkemesi kararının günüdür.",
  kesildi: `Yalnız metinde ilk geçen ${MADDE_AZAMI} madde denetlendi.`,
  atifKesildi: "Metin uzun olduğu için atıfların hepsi okunmadı, anılan madde daha çok olabilir.",
  baglanamayan: "Kanunu anlaşılmayan madde anışları listede yoktur.",
} as const;

/** `DayanakMaddesi.neden`: ilk altısı `denetlenemedi`nin nedenidir; ötekiler öbür durumlarda sonucun neden eksik ya da kuşkulu olduğunu söyler. */
export const NEDENLER = {
  tarihYok: "kararın tarihi bilinmiyor",
  kanundanEski: "karar bu kanundan eski, aynı numaralı ya da aynı adlı başka bir kanunu anıyor olabilir",
  ikiKanun: "bu numarayı iki ayrı kanun taşıyor, kararın hangisini andığı bilinmiyor",
  tanimdan: "kanunun numarası atıfta yazmıyor, maddenin hangi kanunun olduğu kesin değil",
  arsivdeYok: "madde arşivde bulunamadı",
  bentOlabilir: "bu harfle bir madde arşivde bulunamadı, harf maddenin bir bendini gösteriyor olabilir",
  dipnotEksik: "maddenin dipnotunun metni arşivde yok, bir değişiklik orada yazıyor olabilir",
  kismi: "arşivdeki kanun metni kısmi, bir değişiklik eksik olabilir",
  eskiMetin: "arşivdeki metin karardan önce alınmış, karardan sonraki değişikliği gösteremez",
  ikiMadde: "arşivde bu numarayla birden çok madde metni var, notlar yalnız ilkinden okundu",
  numarasiz: "kararda kanunun numarası yazmıyor, aynı adlı eski kanunu anıyor olabilir",
} as const;

/** Denetim yapılamayınca `sorgu_yorumu.notlar`a düşen not. */
export const NOTLAR = {
  hata: "dayanak denetimi yapılamadı: arşiv okunamadı",
  zamanAsimi: "dayanak denetimi yapılamadı: arşiv süresinde yanıt vermedi",
  kota: "dayanak denetimi yapılamadı: arşivin aylık okuma kotası doldu",
  pay: "dayanak denetimi yapılamadı: bu toplu çağrının arşiv okuma payı bitti",
  atif: "dayanak denetimi yapılamadı: kararın atıfları çıkarılamadı",
} as const;
type Aksama = keyof typeof NOTLAR;

type Karar = { metin: string; karar_tarihi: string | null };
/** `neden` doluysa madde arşivden istenmez. `numarasiz`: bkz. `NEDENLER.numarasiz`. */
type Anilan = { kanun_no: string; madde: string; neden: string | null; numarasiz: boolean };
type Anilanlar = { maddeler: Anilan[]; toplam: number; ekler: (keyof typeof ACIKLAMALAR)[] };

const yilOku = (tarih: string): number => Number(tarih.slice(0, 4));

/** Güncel serinin yılı bilinen kanunları (numara, yıl). */
const GUNCEL_YILLAR = [...KANUN_KABUL_YILI].map(([no, yil]) => [Number(no), yil] as const).filter(([, yil]) => yil >= 1960);
/** Güncel serideki kanun en erken hangi yılın kanunu olabilir? */
const enErkenYil = (no: string): number => Math.max(1960, ...GUNCEL_YILLAR.filter(([n]) => n <= Number(no)).map(([, yil]) => yil));

/** Kanunun numarası metinde geçiyor mu? Esas ve karar numarasının parçası (`2012/6102`) sayılmaz. */
const numarasiGeciyor = (metin: string, no: string): boolean => new RegExp(`(?<![\\d/])${no}(?!\\d)`).test(metin);

function numarasizMi(metin: string, no: string, tarih: string | null): boolean {
  const gun = YURURLUK_GUNU.get(no);
  return gun !== undefined && tarih !== null && tarih < `${yilOku(gun) + ESKI_AD_YILI}${gun.slice(4)}` && !numarasiGeciyor(metin, no);
}

function onNeden(kanun_no: string, tarih: string | null, tanimdan: boolean): string | null {
  if (tarih === null) return NEDENLER.tarihYok;
  if (tanimdan) return NEDENLER.tanimdan;
  if (kararKanundanEskiMi(kanun_no, tarih) === true || tarih < (YURURLUK_GUNU.get(kanun_no) ?? "")) return NEDENLER.kanundanEski;
  if (KANUN_KABUL_YILI.has(kanun_no)) return null;
  const adas = KAYNAKTA_OLMAYAN_ADAS.get(kanun_no); // "9/2/2017"
  return KAYNAKTA_ORTAK_NOLAR.has(kanun_no) || (adas !== undefined && Number(adas.slice(-4)) <= yilOku(tarih)) ? NEDENLER.ikiKanun : null;
}

/** Kararın andığı maddeler, metindeki ilk geçiş sırasıyla. */
function anilanlar({ metin, karar_tarihi }: Karar): Anilanlar {
  const a = atiflariAyiklaDetay(metin);
  const maddeler = new Map<string, Anilan>();
  const numarasizlar = new Map<string, boolean>(); // metin kanun başına bir kez taranır
  for (const atif of a.atiflar) {
    if (atif.tur !== "kanun") continue;
    const anahtar = `${atif.no}/${atif.madde}`;
    if (maddeler.has(anahtar)) continue;
    let numarasiz = numarasizlar.get(atif.no);
    if (numarasiz === undefined) numarasizlar.set(atif.no, (numarasiz = numarasizMi(metin, atif.no, karar_tarihi)));
    maddeler.set(anahtar, { kanun_no: atif.no, madde: atif.madde, neden: onNeden(atif.no, karar_tarihi, a.tanimdanGelen.has(atifAnahtari(atif))), numarasiz });
  }
  const ekler: Anilanlar["ekler"] = [];
  if (maddeler.size === 0) ekler.push("atifYok");
  if (maddeler.size > MADDE_AZAMI) ekler.push("kesildi");
  if (a.metinKesildi || a.atifTavaniAsildi) ekler.push("atifKesildi");
  if (a.cozulemeyenKanunMaddesi > 0) ekler.push("baglanamayan");
  return { maddeler: [...maddeler.values()].slice(0, MADDE_AZAMI), toplam: maddeler.size, ekler };
}

function maddeDurumu({ kanun_no, madde, neden, numarasiz }: Anilan, tarih: string | null, kayit: MaddeKaydi | null, notlariOku: (k: MaddeKaydi) => DegisiklikNotu[]): DayanakMaddesi {
  const denetlenemedi = (n: string): DayanakMaddesi => ({ kanun_no, madde, tr_uri: null, durum: "denetlenemedi", degisiklikler: [], neden: n });
  if (neden !== null || tarih === null) return denetlenemedi(neden ?? NEDENLER.tarihYok);
  const adas = numarasiz ? [NEDENLER.numarasiz] : [];
  if (kayit === null) return denetlenemedi([madde.includes("/") ? NEDENLER.bentOlabilir : NEDENLER.arsivdeYok, ...adas].join("; "));
  if (kayit.kimlik.startsWith(KANUN_ADRES_ONEKI)) {
    if (yilOku(tarih) < enErkenYil(kanun_no)) return denetlenemedi(NEDENLER.kanundanEski);
  } else if ((KANUN_KABUL_YILI.get(kanun_no) ?? 0) >= 1960) return denetlenemedi(NEDENLER.ikiKanun); // anılan güncel kanun arşivde yok, bulunan 1960 öncesindeki adaşı

  const notlar = notlariOku(kayit); // yeni önce
  const sonra = notlar.filter((n) => n.tarih > tarih);
  const birYilOnce = `${yilOku(tarih) - 1}${tarih.slice(4)}`;
  const yakin = notlar.filter((n) => n.tarih <= tarih && n.tarih >= birYilOnce);
  const [durum, uyan] = sonra.length > 0 ? (["karardan_sonra_degisti", sonra] as const) : yakin.length > 0 ? (["yururluk_belirsiz", yakin] as const) : (["not_bulunamadi", []] as const);
  const fazla = uyan.length <= NOT_AZAMI ? [] : [`${durum === "yururluk_belirsiz" ? "kararın günündeki ya da önceki 12 ayındaki tarihi" : "karardan sonraki tarihi"} taşıyan ${uyan.length} not var, en yeni ${NOT_AZAMI} not yazıldı`];
  const eksik = sonra.length > 0 || kayit.eksikDipnot.length === 0 ? [] : [`${NEDENLER.dipnotEksik}: ${kayit.eksikDipnot.map((n) => `[${n}]`).join(", ")}`];
  const kayitSozu = [
    ...(kayit.kismi ? [NEDENLER.kismi] : []),
    ...(kayit.metinGunu !== null && kayit.metinGunu < tarih ? [NEDENLER.eskiMetin] : []),
    ...(kayit.cokBaslikli ? [NEDENLER.ikiMadde] : []),
  ];
  return { kanun_no, madde, tr_uri: kayit.tr_uri, durum, degisiklikler: uyan.slice(0, NOT_AZAMI), neden: [...fazla, ...eksik, ...kayitSozu, ...adas].join("; ") || null };
}

function ekKur(a: Anilanlar, tarih: string | null, kayitlar: ReadonlyMap<string, MaddeKaydi | null>, notlariOku: (k: MaddeKaydi) => DegisiklikNotu[]): DayanakEki {
  const maddeler = a.maddeler.map((m) => maddeDurumu(m, tarih, kayitlar.get(`${m.kanun_no}/${m.madde}`) ?? null, notlariOku));
  const gecen = new Set<string>([...a.ekler, ...maddeler.map((m) => m.durum), ...(maddeler.some((m) => m.degisiklikler.some((n) => n.tur === "iptal")) ? ["iptal"] : [])]);
  const aciklama = Object.entries(ACIKLAMALAR).flatMap(([ad, cumle]) => (gecen.has(ad) ? [cumle] : [])).join(" ");
  return {
    dayanak_durumu: { maddeler, toplam_madde: a.toplam, kesildi: a.toplam > maddeler.length, aciklama },
    uyarilar: gecen.has("karardan_sonra_degisti") ? ["underlying_norm_amended"] : [],
    notlar: [],
  };
}

const aksayan = (neden: Aksama): DayanakEki => ({ dayanak_durumu: null, uyarilar: [], notlar: [NOTLAR[neden]] });

function gunluge(ab: ArsivBaglami, neden: Aksama): void {
  try {
    gunluk(ab, "dayanak_denetimi_hata", { neden });
  } catch {
    // günlük yazılamıyor: denetim yine değer olarak düşer
  }
}

/** Her karar için bir ek döner (girdinin sırasıyla). Asla fırlatmaz: bakılamayan karar `null` alan ve not alır. Bütün kararların maddeleri arşivden bir kez okunur. */
export async function dayanakEkleri(ab: ArsivBaglami, kararlar: readonly Karar[], butceMs: number = BUTCE_MS): Promise<DayanakEki[]> {
  const okunan = kararlar.map((k) => {
    try {
      return anilanlar(k);
    } catch {
      gunluge(ab, "atif");
      return null;
    }
  });
  const istekler = new Map(okunan.flatMap((a) => a?.maddeler ?? []).flatMap((m) => (m.neden === null ? [[`${m.kanun_no}/${m.madde}`, m] as const] : [])));
  const oku = async (): Promise<Map<string, MaddeKaydi | null> | Aksama> => {
    try {
      return await maddeleriOku(ab, [...istekler.values()]);
    } catch (e) {
      return !(e instanceof OkumaKotasiDolu) ? "hata" : e.dolan === "cagri_payi" ? "pay" : "kota";
    }
  };
  const kayitlar = istekler.size === 0 ? new Map<string, MaddeKaydi | null>() : await butceyle(ab, oku, butceMs, (): Aksama => "zamanAsimi");
  if (typeof kayitlar === "string") gunluge(ab, kayitlar);

  const cozulen = new Map<MaddeKaydi, DegisiklikNotu[]>();
  const notlariOku = (k: MaddeKaydi): DegisiklikNotu[] => {
    const notlar = cozulen.get(k) ?? degisiklikNotlari(k.metin, k.dipnotlar);
    cozulen.set(k, notlar);
    return notlar;
  };
  return okunan.map((a, i) => {
    if (a === null) return aksayan("atif");
    if (typeof kayitlar === "string" && a.maddeler.some((m) => m.neden === null)) return aksayan(kayitlar);
    try {
      return ekKur(a, kararlar[i]!.karar_tarihi, typeof kayitlar === "string" ? new Map() : kayitlar, notlariOku);
    } catch {
      gunluge(ab, "hata");
      return aksayan("hata");
    }
  });
}
