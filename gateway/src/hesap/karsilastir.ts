// Süre dosyasındaki madde izlerinin arşivdeki metinle karşılaştırılması (tasarım §7). Yalnız kapının kendi arşivini (D1) okur, kaynak siteye gitmez; ASLA fırlatmaz.
// Arşiv metni bir günün görüntüsüdür, bugünün metni olmayabilir: yanıt günü yazar, sonrasına `izleme.ts` bakar.
//
//   - Hepsi aynı → `ayni`. Biri farklı ya da tam metinli kanunda bulunamıyor (madde satırı okunamayan dahil) → `degismis` (ulaşılamayan başka bir madde olsa da).
//   - Arşiv kapalı ya da hatalı, okuma kotası dolu, bütçe aşıldı ya da kanun arşivde yok → `karsilastirilamadi`. Metni kısmi (`tamlik: "kismi"`) kanunda bulunamayan madde de böyledir: eksik metin değişikliği kanıtlamaz
//     (tasarım §7'den bilinçli ayrılış). Kısmi kanunda bulunan ama farklı olan madde yine `degismis`tir: süre dosyalarının kısmi kanunlarında (2577, 2429; canlı arşiv, 24 Aralık 2026) eksik olan tohumun işleyemediği
//     hükümdür, madde metinleri kesik değildir. Metni gerçekten kesilen kanunda (4 milyon karakter ya da 2.000 parça) yalnız son madde yarım kalır; araç orada gereksiz yere susar, yanlış gün vermez.
//   - Yalnız dipnot numaraları kaymış madde aynıdır (`izTutuyor`).
//
// 1960 ÖNCESİ SERİ. Tertip 1–3 kanunun `tr://kanun/<no>` belgesi yoktur (`arsiv/kanun-seri.ts`): o adres yeni serinin aynı numaralı kanunundur. Belge, dayanağın `tertip`i 1–3 ise aşağıdaki eşlemedeki kimlikle okunur ve
// künyesi doğrulanır. Tertip yazılmamışsa yalnız yeni seriye bakılır; arşivde yalnız eskisi varsa sonuç `karsilastirilamadi`dır.
//
// MALİYET. Kanunlar birincil anahtarla, parçaları (`belge_kimlik`, `sira`) diziniyle tek deyimde okunur: okunan satır, dayanakların kanunlarındaki parça sayısı kadardır, arşivin boyuyla büyümez.
//
// `arsivMevzuatGetir` burada kullanılmaz: ayıkladığı metne kendi ve sonraki maddenin kenar başlığı girer, 34 izin yalnız 2'si tuttu.

import type { ArsivBaglami } from "../arsiv/baglam";
import { ESKI_SERI_KIMLIK_ONEKI, eskiSeriKanunuMu, guncelKanunTertibiMi, kanunKaydiSunulur } from "../arsiv/kanun-seri";
import { butceyle, zamanOku } from "../arsiv/karar-kolu";
import { okumaKotasiyla } from "../arsiv/okuma-kotasi";
import { gunluk } from "../arsiv/sicak-depo";
import { gorunmezsiz } from "../gorunmez";
import { ESKI_KANUN_TERTIPLERI } from "../kaynak/kanun-serisi";
import { MevzuatKunye } from "../tipler";
import { kunyedenUri } from "../tr-uri";
import { izTutuyor, maddeAdi, maddeAnahtari, maddeMetni } from "./madde-izi";

export const KARSILASTIRMA_BUTCESI_MS = 3_000;
/** Okuma kotasından kanun başına ön ayrılan satır; gerçek okumayla uzlaşır. Süre dosyalarının kanunları 8–492 parçadır. */
const KANUN_OKUMA_TAHMINI = 500;

/**
 * Dayanak olan 1960 öncesi kanunların arşivdeki kimliği (kanun no → belge). Elle doğrulandı; numaradan türetilemez. Künyeyi numara ve tertiple aramak her hesapta arşivin bütün Bedesten kimlikli belgelerini okuturdu.
 * Yeni bir 1960 öncesi kanun dayanak olursa buraya eklenir; eklenmezse o madde `karsilastirilamadi` kalır.
 */
export const ESKI_SERI_BELGELERI: Readonly<Record<string, string>> = {
  "2004": `${ESKI_SERI_KIMLIK_ONEKI}102993`, // İcra ve İflas Kanunu
  "7201": `${ESKI_SERI_KIMLIK_ONEKI}103234`, // Tebligat Kanunu
};

/**
 * `degisen`: değişen maddelerin adı (`6698 m.18`). `arsiv_metin_tarihi`: okunan kanun metinlerinin en eski günü (`YYYY-AA-GG`); birinin günü bilinmiyorsa `null`.
 * `gunler`: istenen maddelerin sırasıyla her birinin okunan metninin günü; arşiv okunamadıysa boştur.
 */
export type Karsilastirma = { durum: "ayni" | "degismis" | "karsilastirilamadi"; degisen: string[]; arsiv_metin_tarihi: string | null; gunler: (string | null)[] };
/** `tertip`: dayanağınki (`Dayanak.tertip`). 1960 öncesi kanunda zorunludur. */
export type BeklenenMadde = { tr_uri: string; metin_sha256: string; tertip?: string | undefined };

/** Dayanağın arşivdeki belgesinin kimliği. Madde göstermeyen adres, kanun dışı tür, eşlemede olmayan eski seri kanun ve tanınmayan tertip `null`dur. */
export function arsivBelgesi({ tr_uri, tertip }: Pick<BeklenenMadde, "tr_uri" | "tertip">): string | null {
  const belge = maddeAnahtari(tr_uri)?.belge ?? null;
  if (belge === null || tertip === undefined || guncelKanunTertibiMi(tertip)) return belge;
  return ESKI_KANUN_TERTIPLERI.includes(tertip) ? (ESKI_SERI_BELGELERI[belge.slice(belge.lastIndexOf("/") + 1)] ?? null) : null;
}

const karsilastirilamadi = (): Karsilastirma => ({ durum: "karsilastirilamadi", degisen: [], arsiv_metin_tarihi: null, gunler: [] });

/** Maddelerin izini arşivdekilerle karşılaştırır. `ab: null`: arşiv kapalı. */
export async function maddeleriKarsilastir(ab: ArsivBaglami | null, beklenen: readonly BeklenenMadde[], s: { butceMs?: number } = {}): Promise<Karsilastirma> {
  if (ab === null) return karsilastirilamadi();
  const dustu = (neden: string): Karsilastirma => {
    gunluk(ab, "hesap_karsilastirma_uyari", { neden });
    return karsilastirilamadi();
  };
  const is = (): Promise<Karsilastirma> => karsilastir(ab, beklenen).catch(() => dustu("okunamadi"));
  return butceyle(ab, is, s.butceMs ?? KARSILASTIRMA_BUTCESI_MS, () => dustu("zaman_asimi"));
}

type BelgeSatiri = { kimlik: string; kunye_json: string; tamlik: string; kaynak_kolu: string; alinma_zamani: string; goruntu_tarihi: string | null };
type ParcaSatiri = { belge_kimlik: string; madde_no: string; sira: number; ham: string };

/** Tohumdan yüklenen metnin günü yükleme günü değil veri setinin görüntü günüdür (`arsiv/mevzuat-kolu.ts` `GORUNTU_TARIHI_SQL` ile aynı kural). */
const BELGE_SQL = `SELECT kimlik, kunye_json, tamlik, kaynak_kolu, alinma_zamani,
  CASE WHEN json_valid(kaynak_veri) THEN coalesce(json_extract(kaynak_veri, '$.goruntu_tarihi'), json_extract(kaynak_veri, '$[#-1].goruntu_tarihi')) END AS goruntu_tarihi
  FROM belge WHERE kimlik IN (SELECT value FROM json_each(?1))`;
/** İstenen kanunların istenen numaralı maddeleri; bir kanunun maddesi öbüründe de istenmiş gibi gelebilir, fazlasına bakılmaz. */
const PARCA_SQL = `SELECT belge_kimlik, madde_no, sira, ham FROM parca
  WHERE belge_kimlik IN (SELECT value FROM json_each(?1)) AND madde_no IN (SELECT value FROM json_each(?2))`;

const metinGunu = (b: BelgeSatiri): string | null => zamanOku(b.kaynak_kolu === "arsiv_tohum" ? `${b.goruntu_tarihi}T00:00:00+03:00` : b.alinma_zamani)?.slice(0, 10) ?? null;

/** Belge gerçekten aranan kanun mu: numarası ve türü adresinkiyle, serisi kimliğininkiyle aynıdır. Künyesi bozuk belge yok sayılır, öbür kanunların sonucu kaybolmaz. */
function arananKanunMu(b: BelgeSatiri, adres: string): boolean {
  let ham: unknown;
  try {
    ham = JSON.parse(b.kunye_json);
  } catch {
    return false;
  }
  const k = MevzuatKunye.safeParse(ham);
  return k.success && kunyedenUri(k.data) === adres && kanunKaydiSunulur(b.kimlik, k.data) && eskiSeriKanunuMu(k.data) === b.kimlik.startsWith(ESKI_SERI_KIMLIK_ONEKI);
}

async function karsilastir(ab: ArsivBaglami, beklenen: readonly BeklenenMadde[]): Promise<Karsilastirma> {
  const db = ab.env.ARSIV_SICAK;
  const istenen = beklenen.map((b) => ({ ...b, kimlik: arsivBelgesi(b), anahtar: maddeAnahtari(b.tr_uri) }));
  const adresler = new Map(istenen.flatMap((b) => (b.kimlik === null || b.anahtar === null ? [] : [[b.kimlik, b.anahtar.belge]])));
  const { results } = await db.prepare(BELGE_SQL).bind(JSON.stringify([...adresler.keys()])).all<BelgeSatiri>();
  const belgeler = results.filter((b) => arananKanunMu(b, adresler.get(b.kimlik)!));
  if (belgeler.length === 0) return karsilastirilamadi();

  const kimlikler = belgeler.map((b) => b.kimlik);
  const tamMetinliler = new Set(belgeler.filter((b) => b.tamlik === "tam").map((b) => b.kimlik));
  const maddeler = [...new Set(istenen.flatMap((b) => b.anahtar?.madde ?? []))];
  const parcalar = await okumaKotasiyla(ab, KANUN_OKUMA_TAHMINI * kimlikler.length, () => db.prepare(PARCA_SQL).bind(JSON.stringify(kimlikler), JSON.stringify(maddeler)).all<ParcaSatiri>());

  const degisen = new Set<string>();
  let ulasilamayan = false;
  for (const { kimlik, anahtar, tr_uri, metin_sha256 } of istenen) {
    const metin = maddeMetni(parcalar.results.filter((p) => p.belge_kimlik === kimlik && p.madde_no === anahtar?.madde).map((p) => ({ ...p, ham: gorunmezsiz(p.ham) })));
    if (metin === null && (kimlik === null || !tamMetinliler.has(kimlik))) ulasilamayan = true; // kanun arşivde yok ya da metni kısmi
    else if (metin === null || !(await izTutuyor(metin, metin_sha256))) degisen.add(maddeAdi(tr_uri));
  }
  const gunler = new Map(belgeler.map((b) => [b.kimlik, metinGunu(b)]));
  const hepsi = [...gunler.values()];
  return {
    durum: degisen.size > 0 ? "degismis" : ulasilamayan ? "karsilastirilamadi" : "ayni",
    degisen: [...degisen],
    arsiv_metin_tarihi: hepsi.includes(null) ? null : (hepsi.toSorted()[0] ?? null),
    gunler: istenen.map(({ kimlik }) => gunler.get(kimlik ?? "") ?? null),
  };
}
