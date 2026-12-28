// Dayanak maddelerin arşiv metninden sonrası: kaynak nöbetinin gördüğü değişiklik ve son okuması (`uyum/nobet.ts`), gece takibinde bekleyen Resmî Gazete kalemleri (`arsiv/takip.ts`).
//
// Arşiv metni bir günün görüntüsüdür; madde ondan sonra değiştiyse `karsilastir.ts` farkı göremez. İki satır (`is_durumu`) tek D1 deyimiyle okunur, istek başına bir ek okumadır. ASLA fırlatmaz: okunamazsa hesap sürer,
// yanıt uyarır (`okunamadi`): satırda dayanak maddelerden birinin işareti duruyor olabilir.

import type { ArsivBaglami } from "../arsiv/baglam";
import { butceyle } from "../arsiv/karar-kolu";
import { gunluk } from "../arsiv/sicak-depo";
import { baslikAnahtari, TAKIP_BEKLEYEN_ADI } from "../arsiv/takip";
import { ayristir } from "../tr-uri";
import { trKucuk } from "../turkce";
import { dayanakNobeti, NOBET_ADI, NOBET_OKUMA_MS, type DegisenMadde } from "../uyum/nobet";
import type { Dayanak, Katalog } from "../uyum/tipler";
import type { Gun, SureKatalogu } from "./tipler";

/** Resmî Gazete'nin `gun` sayısında `kanun_no` sayılı Kanunu anan, arşive daha işlenmemiş düzenleme. */
export type BekleyenKalem = { kanun_no: string; gun: Gun };
/**
 * `degisen`: nöbetin kaynakta değişmiş gördüğü maddeler. `okumalar`: dayanakların sırasıyla, maddenin doğrulanmış metniyle kaynakta son görüldüğü gün; görülmediyse `null`. `okunamadi`: nöbet satırı
 * okunamadı (D1 hatası, süre aşımı, bozuk satır); satırın hiç olmaması (nöbetin koşmadığı kurulum) bu değildir.
 */
export type Izleme = { degisen: DegisenMadde[]; okumalar: (Gun | null)[]; okunamadi: boolean; bekleyen: BekleyenKalem[] };

/** Süre hesabının dayandığı kanunların adı, `baslikAnahtari` yazımıyla. Yeni kanun eklenirse sınama düşer. */
export const DAYANAK_KANUN_ADLARI: Readonly<Record<string, string>> = {
  "213": "vergi usul kanunu",
  "657": "devlet memurları kanunu",
  "2004": "icra ve iflas kanunu",
  "2429": "ulusal bayram ve genel tatiller hakkında kanun",
  "2577": "idari yargılama usulü kanunu",
  "4857": "iş kanunu",
  "5326": "kabahatler kanunu",
  "6100": "hukuk muhakemeleri kanunu",
  "6502": "tüketicinin korunması hakkında kanun",
  "6698": "kişisel verilerin korunması kanunu",
  "7036": "iş mahkemeleri kanunu",
  "7201": "tebligat kanunu",
};
/** Kanun adı başlığın başındadır ya da önünde bu sözlerden biri vardır. Başka söz adın parçasıdır: `Deniz İş Kanunu`, 4857 değildir. */
const AD_BASI = "(?:^|(?:^| )(?:[0-9]+|sayılı|ile|ve|kanun\\p{L}*|kararname\\p{L}*) )";

/** Başlık kanunu adıyla (`İş Kanununda Değişiklik …`) ya da numarasıyla (`4857 sayılı …`) anıyor mu? */
function aniyorMu(baslik: string, no: string): boolean {
  if (Array.from(trKucuk(baslik).matchAll(/(?<![0-9/])([0-9]{1,5}) sayılı/gu), (m) => m[1]).includes(no)) return true;
  const ad = DAYANAK_KANUN_ADLARI[no];
  return ad !== undefined && new RegExp(AD_BASI + ad, "u").test(baslikAnahtari(baslik));
}

const nesne = (x: unknown): Record<string, unknown> => Object(x) as Record<string, unknown>;
const dizi = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** Kalemin bekleyen hedefi kanunu gösteriyor mu? Kalemin kendi adı (`r` yok) değiştirdiği kanun değildir ve kanunlar yenilendikten sonra da beklemede kalabilir. */
function hedefiMi(hedef: unknown, no: string): boolean {
  const h = nesne(hedef);
  if (h["t"] === "no") return h["no"] === no && h["g"] === undefined;
  if (h["t"] === "ad") return h["r"] === "temel" && (h["no"] === undefined ? typeof h["ad"] === "string" && aniyorMu(h["ad"], no) : h["no"] === no);
  const baslik = h["t"] === "metin" ? nesne(h["kalem"])["baslik"] : null;
  return typeof baslik === "string" && aniyorMu(baslik, no);
}

/** Kanun değiştirebilen kalemler: yönetmelik ve tebliğin başlığındaki kanun adı dayanağıdır. */
const KANUN_DEGISTIREN: ReadonlySet<unknown> = new Set(["kanun", "khk", "cbk"]);

/** Kanun başına en yeni bekleyen kalem. Satırın okunamayan kısmı atlanır. */
function bekleyenler(deger_json: string | null, nolar: readonly string[]): BekleyenKalem[] {
  let liste: unknown[];
  try {
    liste = dizi(nesne(JSON.parse(deger_json ?? "null"))["liste"]);
  } catch {
    return [];
  }
  const kalemler = liste.map(nesne).filter((a) => KANUN_DEGISTIREN.has(a["grup"]) && /^\d{4}-\d{2}-\d{2}$/.test(String(a["gun"])));
  return nolar.flatMap((no) => {
    const gun = kalemler.filter((a) => [...dizi(a["hedefler"]), ...dizi(a["tekrar"])].some((h) => hedefiMi(h, no))).map((a) => String(a["gun"])).toSorted().at(-1);
    return gun === undefined ? [] : [{ kanun_no: no, gun }];
  });
}

const SQL = "SELECT ad, deger_json FROM is_durumu WHERE ad IN (?1, ?2)";

/** `ab: null`: arşiv kapalı. */
export async function izlemeOku(ab: ArsivBaglami | null, dayanaklar: readonly Pick<Dayanak, "tr_uri" | "metin_sha256">[], { kurallar, katalog }: { kurallar: Katalog; katalog: SureKatalogu }): Promise<Izleme> {
  const bos = (okunamadi: boolean): Izleme => ({ degisen: [], okumalar: dayanaklar.map(() => null), okunamadi, bekleyen: [] });
  if (ab === null) return bos(false);
  const dustu = (neden: string): Izleme => {
    gunluk(ab, "hesap_izleme_uyari", { neden });
    return bos(true);
  };
  const oku = async (): Promise<Izleme> => {
    const { results } = await ab.env.ARSIV_SICAK.prepare(SQL).bind(NOBET_ADI, TAKIP_BEKLEYEN_ADI).all<{ ad: string; deger_json: string }>();
    const satir = (ad: string): string | null => results.find((r) => r.ad === ad)?.deger_json ?? null;
    const nolar = [...new Set(dayanaklar.flatMap((d) => ayristir(d.tr_uri)?.parcalar["no"] ?? []))];
    return { ...dayanakNobeti(satir(NOBET_ADI), dayanaklar, kurallar, katalog), bekleyen: bekleyenler(satir(TAKIP_BEKLEYEN_ADI), nolar) };
  };
  return butceyle(ab, () => oku().catch(() => dustu("okunamadi")), NOBET_OKUMA_MS, () => dustu("zaman_asimi"));
}
