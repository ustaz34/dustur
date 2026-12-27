// Bildirim Worker'ının kapıdaki dar girişinin gövdesi (`gazete-kapisi.ts`; ilk çağrıda yüklenir).
//
// - `fihrist` ve `kalem` kaynağa yalnız `resmi_gazete`nin bekçisinden gider; her istekten önce bekçiden günlük pay alınır (`KovaBekcisi.gunlukPay`). Gece takibi ve kanarya bu payın dışındadır.
//   Kaynağa gitmeyeceği belli olan girdi (geçersiz gün, mükerrer, kalem) pay harcamaz.
// - `madde`, `ad` ve `islendiMi` yalnız arşivi okur: bekçiye ve kaynağa gitmez, D1'e yazmaz. Arşivde olmayan null'dır; arşiv OKUNAMADIYSA yanıt `tamam: false`tur, ikisi karışmaz.
// - Dışarı yalnız sabit sebep kodu çıkar; hata iletisi, başlık ve metin ne yanıta ne günlüğe yazılır.

import { gecmisModulu } from "./araclar/gecmis-modulu";
import { kanunSonDegisikligi, sonDegisiklik } from "./araclar/metin-tarihi";
import type { ArsivBaglami } from "./arsiv/baglam";
import { numaraninKanunlari, numaraninKayitlari } from "./arsiv/kanun-numarasi";
import { ESKI_SERI_KIMLIK_ONEKI } from "./arsiv/kanun-seri";
import { butceyle } from "./arsiv/karar-kolu";
import { arsivMevzuatGetir } from "./arsiv/mevzuat-kolu";
import { baslikAnahtari, islenmisNolar } from "./arsiv/takip";
import type { Env } from "./env";
import { arsivAl, tekCagri, yeniButce, type FederasyonBaglami, type TekSonuc } from "./federasyon";
import { BULUNAMADI, GUNLUK_TAVAN_DOLDU, type ArsivMaddesi, type Fihrist, type KalemMetni, type KapiYaniti } from "./gazete/kapi-yuzu";
import type { GazeteKalemi } from "./gazete/tipler";
import { govdeEksikMi, resimdenMi } from "./govde-resim";
import { gunMu, istanbulZamani } from "./gun";
import { ILK_GUN, MUKERRER_EN_COK, MUKERRER_UYARI_ONEKI, urlDenetle } from "./kaynak/adaptorler/resmi-gazete";
import { manifestler } from "./manifestler";
import { adiylaKanun } from "./mevzuat-adi";
import { hedefTuruMu } from "./mevzuat-turleri";
import { KAYNAKTA_ORTAK_NOLAR } from "./ortak-numarali-kanunlar";
import { ayristir, DIGER_MEVZUAT_TURLERI, type DigerMevzuatTuru } from "./tr-uri";

/** Bildirimin bekçideki payının adı ve bir İstanbul gününde Resmî Gazete'ye gönderebileceği en çok istek. */
export const PAY_ADI = "bildirim";
export const GUNLUK_TAVAN = 40;
/** Çağıranın girdisi kullanılamaz. */
export const GECERSIZ_GIRDI = "girdi";

const KAYNAK = "resmi_gazete";
/** Gün sayfası yalnız mükerrer sayıların fihristlerine bağlanıyorsa adaptörün hata ayrıntısı (`kaynak/adaptorler/resmi-gazete.ts`); ardından numaralar gelir. */
const YALNIZ_MUKERRER = "yalniz_mukerrer_fihristi:";
const ARSIV_SURESI_MS = 10_000;

/** Çağrının bağlamaları ve yanıttan sonra da sürecek işlerin yeri. */
export type KapiBaglami = { env: Env; arkaPlan: (is: Promise<unknown>) => void };

type Basarisiz = { tamam: false; sebep: string };
const basarisiz = (sebep: string): Basarisiz => ({ tamam: false, sebep: sebep === "http_404" ? BULUNAMADI : sebep });
const veri = <T>(v: T): KapiYaniti<T> => ({ tamam: true, veri: v });
const bugun = (): string => istanbulZamani().slice(0, 10);
const sayiListesi = (metin: string): number[] => metin.split(",").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
const BOS_MADDE: ArsivMaddesi = { metin: null, metin_gunu: null, son_degisiklik: null };

/** Belge geldi ama okunacak yazısı yok (taranmış PDF, boş sayfa): yeniden denemek değiştirmez. Bozuk PDF bunlardan değildir. */
const govdesizMi = (s: { sebep: string; ayrinti?: string }): boolean =>
  (s.sebep === "pdf_donusturulemedi" && s.ayrinti === "metin_katmani_yok") || (s.sebep === "ayristirma" && s.ayrinti === "bos_metin") || resimdenMi(s);

/**
 * Bildirim Worker'ından geri gelen özgün kayıt, `kalem_getir`in girdisiyse. Ölçüt adaptörün kendi denetimidir (`urlDenetle`: girdi şemasının adres kalıbı, ek olarak takvim ve gün aralığı); fazladan alan da reddedilir.
 */
function kalemGirdisi(ham: unknown): { url: string } | null {
  if (typeof ham !== "object" || ham === null || Object.keys(ham).length !== 1) return null;
  const { url } = ham as { url?: unknown };
  if (typeof url !== "string") return null;
  try {
    urlDenetle(url);
    return { url };
  } catch {
    return null;
  }
}

type ArsivHedefi = { no: string; tur: "kanun" | DigerMevzuatTuru; kayit?: string };

/** `tr://` adresinin gösterdiği düzenleme; mevzuat adresi değilse null. */
function adresHedefi(adres: string): ArsivHedefi | null {
  const a = ayristir(adres);
  const tur = a === null ? undefined : (["kanun", ...DIGER_MEVZUAT_TURLERI] as const).find((t) => t === a.tur);
  return tur === undefined ? null : { no: a!.parcalar.no!, tur };
}

/** Adı verilen düzenlemenin arşivdeki tek kaydı. Kanun numarasıyla durur, öbür türler kaynağın kimliğiyle; ad, gece takibinin karşılaştırdığı gibi karşılaştırılır (`baslikAnahtari`). Aynı adı birden çok kayıt taşıyorsa null. */
async function adHedefi(ab: ArsivBaglami, ad: string): Promise<ArsivHedefi | null> {
  const kanun = adiylaKanun(ad);
  if (kanun !== undefined) return kanun.obur === undefined ? { no: kanun.no, tur: "kanun" } : null;
  const aranan = baslikAnahtari(ad);
  if (aranan === "") return null;
  // Aralığın üst sınırı `;`, `:`den sonraki karakterdir: yalnız dizinin o bölümü okunur.
  const { results } = await ab.env.ARSIV_SICAK.prepare(
    "SELECT kimlik, json_extract(kunye_json, '$.ad') AS ad, json_extract(kunye_json, '$.tur') AS tur, json_extract(kunye_json, '$.mevzuat_no') AS no FROM belge WHERE kimlik >= ?1 AND kimlik < ?2 AND tur = 'mevzuat'",
  )
    .bind(ESKI_SERI_KIMLIK_ONEKI, `${ESKI_SERI_KIMLIK_ONEKI.slice(0, -1)};`)
    .all<{ kimlik: string; ad: string; tur: string; no: string }>();
  const uyanlar = results.flatMap((r) => {
    const tur = DIGER_MEVZUAT_TURLERI.find((t) => hedefTuruMu(r.tur, t));
    return tur !== undefined && baslikAnahtari(r.ad) === aranan ? [{ no: r.no, tur, kayit: r.kimlik }] : [];
  });
  return uyanlar.length === 1 ? uyanlar[0]! : null;
}

const baglam = ({ env, arkaPlan }: KapiBaglami): FederasyonBaglami => ({ env, manifestler, arkaPlan });

/** Yalnız sabit olay adı, gün ve sayı yazılır. */
const gunluk = (satir: Record<string, string | number | boolean | null>): void => console.error(JSON.stringify(satir));

/** Günlük pay alınır, sonra bekçiye TEK istek gider. Pay geri verilmez: istek düşse de siteye gitmiş olabilir. */
async function kaynaktan(b: KapiBaglami, islem: "fihrist" | "kalem_getir", govde: Record<string, unknown>): Promise<Exclude<TekSonuc, { tamam: false }> | (Basarisiz & { ayrinti?: string })> {
  const bekci = b.env.BEKCI.get(b.env.BEKCI.idFromName(manifestler.kaynaklar[KAYNAK].kova));
  if (!(await bekci.gunlukPay(PAY_ADI, bugun(), GUNLUK_TAVAN))) return basarisiz(GUNLUK_TAVAN_DOLDU);
  const ctx = baglam(b);
  const butce = yeniButce(ctx);
  try {
    return await tekCagri(ctx, butce, KAYNAK, islem, govde);
  } finally {
    butce.birak();
  }
}

/** Arşiv bu kurulumda yoksa ya da süresinde yanıt vermediyse «arşivde yok» denmez, sebebi döner. */
async function arsivden<T>(b: KapiBaglami, is: (ab: ArsivBaglami) => Promise<KapiYaniti<T>>): Promise<KapiYaniti<T>> {
  const ab = arsivAl(baglam(b));
  if (ab === null) return basarisiz("kaynak_aktif_degil");
  return butceyle<KapiYaniti<T>>(ab, () => is(ab), ARSIV_SURESI_MS, () => basarisiz("zaman_asimi"));
}

/** Günün (ya da `mukerrer`. mükerrer sayısının) kalemleri. `sayi` hep null'dır: adaptör gazetenin sayı numarasını vermiyor. */
export async function fihrist(b: KapiBaglami, g: { gun: string; mukerrer?: number }): Promise<KapiYaniti<Fihrist>> {
  const { gun, mukerrer } = g;
  if (!gunMu(gun) || gun < ILK_GUN || gun > bugun() || (mukerrer !== undefined && !(Number.isInteger(mukerrer) && mukerrer >= 1 && mukerrer <= MUKERRER_EN_COK))) return basarisiz(GECERSIZ_GIRDI);

  const s = await kaynaktan(b, "fihrist", mukerrer === undefined ? { gun } : { gun, mukerrer });
  if (!s.tamam) {
    if (mukerrer === undefined && s.sebep === "ayristirma" && s.ayrinti?.startsWith(YALNIZ_MUKERRER) === true) return veri({ kalemler: [], mukerrerler: sayiListesi(s.ayrinti.slice(YALNIZ_MUKERRER.length)), sayi: null });
    return basarisiz(s.sebep);
  }
  if (s.islem !== "ara") return basarisiz("ayristirma");

  const ogeler = s.veri.ogeler.flatMap((o) => (o.tip === "rg" ? [o] : []));
  // `sira = 0` günün bütün PDF'idir, kalem değildir (`arsiv/takip.ts` `kalemMi`).
  const kalemler = ogeler.filter((o) => o.sira > 0).map((o): GazeteKalemi => ({ gun: o.tarih, mukerrer: o.mukerrer, sira: o.sira, baslik: o.baslik, resmi_link: o.resmi_link, kaynak_kalemi: { url: o.url } }));
  const mukerrerler = s.veri.uyarilar.flatMap((u) => (u.startsWith(MUKERRER_UYARI_ONEKI) ? sayiListesi(u.slice(MUKERRER_UYARI_ONEKI.length)) : []));
  // Sayfada yalnız günün PDF'i varsa gazete çıkmış ama kalemleri okunamamıştır: «kalem yok» denmez.
  if (kalemler.length === 0 && mukerrerler.length === 0) return basarisiz("ayristirma_kaymasi");
  const okunamayan = (s.veri.okunamayan_satir ?? 0) + (kalemler.length === 0 && ogeler.length > 0 ? 1 : 0);
  const kesildi = s.veri.uyarilar.includes("sonuc_tavani_kesildi");
  if (okunamayan > 0 || kesildi) gunluk({ olay: "gazete_kapisi_eksik_liste", gun, mukerrer: mukerrer ?? null, okunamayan, kesildi });
  return veri({ kalemler, mukerrerler, sayi: null, ...(okunamayan > 0 ? { okunamayan_satir: okunamayan } : {}) });
}

/** Kalemin metni; arşive yazılmaz. Gövdesinin resim olduğundan kuşkulanılan belgenin okunabilen satırları da verilmez: eksik metinden olay kurulmasın. */
export async function kalem(b: KapiBaglami, k: GazeteKalemi): Promise<KapiYaniti<KalemMetni>> {
  const girdi = kalemGirdisi(k?.kaynak_kalemi);
  if (girdi === null) return basarisiz(GECERSIZ_GIRDI);
  const s = await kaynaktan(b, "kalem_getir", girdi);
  if (!s.tamam) return govdesizMi(s) ? veri({ metin: null, tam: false }) : basarisiz(s.sebep);
  if (s.islem !== "getir") return basarisiz("ayristirma");
  if (govdeEksikMi(s.veri) || s.veri.metin.trim() === "") return veri({ metin: null, tam: false });
  return veri({ metin: s.veri.metin, tam: !s.veri.uyarilar.includes("boyut_kirpildi") });
}

/** Arşivdeki maddenin metni. `son_degisiklik` maddenin değil metnin bütünündedir: metne işlenmiş en yeni değişikliğin günü, metin söylemiyorsa null. */
export async function madde(b: KapiBaglami, g: { adres?: string; ad?: string; madde: string }): Promise<KapiYaniti<ArsivMaddesi>> {
  const { adres, ad, madde } = g;
  if (typeof madde !== "string" || (typeof adres !== "string" && typeof ad !== "string")) return basarisiz(GECERSIZ_GIRDI);
  return arsivden(b, async (ab) => {
    const hedef = typeof adres === "string" ? adresHedefi(adres) : await adHedefi(ab, ad!);
    if (hedef === null) return veri(BOS_MADDE);
    const s = await arsivMevzuatGetir(ab, { ...hedef, madde });
    if (s.tur === "hata") return basarisiz(s.sebep);
    // Aynı numarayı iki madde taşıyorsa (çoğu iki ayrı «geçici madde 1») hangisinin sorulduğu bilinmez: yanlış maddenin metni «eskiden» diye gösterilmesin.
    if (s.tur !== "bulundu" || s.ayiklama === null || s.ayiklama.sonuc.belirsiz) return veri(BOS_MADDE);
    const { tam } = s.ayiklama;
    const son_degisiklik = hedef.tur === "yonetmelik" || hedef.tur === "teblig" ? (sonDegisiklik(tam, bugun())?.tarih ?? null) : hedef.tur === "mulga" ? null : kanunSonDegisikligi(tam, bugun());
    return veri({ metin: s.metin, metin_gunu: s.kunye.alinma_zamani?.slice(0, 10) ?? null, son_degisiklik });
  });
}

/** Düzenlemenin arşivdeki adı. Numarayı ayrı adlı birden çok kayıt taşıyorsa hangisi olduğu bilinmez: null. */
export async function ad(b: KapiBaglami, adres: string): Promise<KapiYaniti<{ ad: string | null }>> {
  if (typeof adres !== "string") return basarisiz(GECERSIZ_GIRDI);
  return arsivden(b, async (ab) => {
    const hedef = adresHedefi(adres);
    if (hedef === null) return veri({ ad: null });
    if (hedef.tur !== "kanun") {
      const adlar = new Set((await numaraninKayitlari(ab, hedef.no, hedef.tur)).map((k) => k.ad));
      return veri({ ad: adlar.size === 1 ? [...adlar][0]! : null });
    }
    const { guncel, eski } = (await numaraninKanunlari(ab, [hedef.no])).get(hedef.no)!;
    return veri({ ad: guncel?.ad ?? (KAYNAKTA_ORTAK_NOLAR.has(hedef.no) ? null : (eski?.ad ?? null)) });
  });
}

/**
 * Arşivdeki kanun metni `degistiren`in değişikliğini taşıyor mu? Önce değişiklik günlüğüne (`tarihceKur`: notlar, dipnotlar, çizelge), orada yoksa gece takibinin ölçütüne (`islenmisNolar`) bakılır: günlüğün
 * okuyamadığı not değişikliği «işlenmedi» göstermesin, iki iş aynı metin için ayrı söz söylemesin. Değiştirenin türü bilinmez, yalnız numarası karşılaştırılır.
 * `metin_gunu: null` ile `islendi: false`: arşivde kanunun tam metni yok, işlenip işlenmediği söylenemez.
 */
export async function islendiMi(b: KapiBaglami, g: { kanun: string; degistiren: string }): Promise<KapiYaniti<{ islendi: boolean; metin_gunu: string | null }>> {
  const kanun = /^(?:tr:\/\/kanun\/)?([1-9]\d{0,5})$/.exec(g.kanun)?.[1];
  const degistiren = /^[1-9]\d{0,5}$/.exec(g.degistiren)?.[0];
  if (kanun === undefined || degistiren === undefined) return basarisiz(GECERSIZ_GIRDI);
  return arsivden(b, async (ab) => {
    const okunan = await (await gecmisModulu()).kanunuOku(ab, kanun);
    if (okunan === null) return veri({ islendi: false, metin_gunu: null });
    const islendi = okunan.tarihce.kayitlar.some((k) => k.degistiren.tur !== "aym" && k.degistiren.no === degistiren) || islenmisNolar(okunan.parcalar.map((p) => p.ham).join("\n")).has(degistiren);
    return veri({ islendi, metin_gunu: islendi || !okunan.kismi ? okunan.metinGunu : null });
  });
}
