// Kanun maddelerinin arşivdeki metni ve dipnotları, topluca (tasarım 2026-12-23 §6.3). Değişiklik notlarını `degisiklik-notu.ts` okur.
//
// Kanun: numaranın güncel serideki kaydı, o yoksa 1960 öncesindeki (`kanun-numarasi.ts`). İki serinin de taşıdığı numarada (`KAYNAKTA_ORTAK_NOLAR`) eskisi güncelin yerine geçmez.
//
// Dipnot: madde metninde yalnız `[n]` imi durur, bir değişikliği yalnız dipnot söylüyor olabilir. Tanımlar madde ile AYNI belgeden alınır, numaralar belgeden belgeye kayar:
//   - Tohumdan gelen metnin tanımları `kaynak_veri.dipnotlar`dadır (belge başına tek metin, en büyüğü 397 bin karakter). Belge canlıdan yenilenince bu alan kalır ama artık metnin değildir, okunmaz.
//   - Canlıdan gelen tam metnin tanımları kendi sonundadır, `[1]`den başlayan tek bloktur. En çok anılan kanunlar böyledir (TCK, CMK, HMK, TMK, 5510 …: tohum, canlıdan okunmuş kaydın üstüne yazmaz). Blok çoğu
//     kanunda hiçbir maddeye yazılmamış parçalardadır; yürütme maddesi tanınmayan kanunda (653 kanunun 49'u) son maddenin parçalarındadır. O maddenin metni bloktan önce kesilir, yoksa bütün dipnotlar onun sanılırdı.
// Maddenin üstündeki kenar başlığının imi de maddenindir: tanımların çoğu gövdeyi anlatır (6102 m.814: «bu maddenin birinci ve ikinci fıkralarında … “altı ay” ibareleri “üç yıl”»). Orada yalnız bölüm, kısım ya da
// üst başlığın değiştiğini söyleyen tanım maddenin değişikliği değildir, alınmaz (tohumda ≈ 1.300 başlık notunun ≈ 35'i).
// Tanımlar kanun başına bir kez çözülür, her maddeye yalnız kendi imlerininki verilir. Tek madde olarak alınmış kaydın (`kismi`) kuyruğundaki tanımlar okunmaz.
//
// Metnin günü: canlıdan gelen metinde `alinma_zamani`, tohumda veri setinin görüntü günüdür (`kaynak_veri.goruntu_tarihi`); tohumun `alinma_zamani`sı yüklemenin günüdür.
//
// Maliyet: parça tablosunda madde numarasının dizini yoktur, kanunun bütün parçaları taranır. Bütün istekler tek sorguda ve tek kota çağrısındadır; kaydın tamlığı ve günü de o sorguyla gelir (belge başına bir satır). Kayıtlar ve
// dipnotlar anahtarla okunur, sayılmaz (`okuma-kotasi.ts`).

import { dipnotlariBul } from "../araclar/dipnot";
import { maddeDizini, maddeNoCoz, maddeNoYaz } from "../araclar/madde-ayikla";
import type { ArsivBaglami } from "../arsiv/baglam";
import { numaraninKanunlari } from "../arsiv/kanun-numarasi";
import { okumaKotasiyla } from "../arsiv/okuma-kotasi";
import { KAYNAKTA_ORTAK_NOLAR } from "../ortak-numarali-kanunlar";
import { kanunUri } from "../tr-uri";
import { trKucuk } from "../turkce";

export type MaddeKaydi = {
  kimlik: string;
  /** 1960 öncesi kanunda ve adresi başka maddeyi açan Türkçe harfli maddede (`53/Ç`) null. */
  tr_uri: string | null;
  metin: string;
  /** Maddenin imlerinin tanımları, `[n] …` satırları. */
  dipnotlar: string | null;
  /** Maddede imi olup tanımı arşivde bulunamayan dipnotlar; değişiklik onlarda yazıyor olabilir. */
  eksikDipnot: number[];
  /** Kaydın `tamlik`ı `kismi`: tek madde okunmuş, metin kesilmiş ya da maddeye işlenmemiş hüküm var. */
  kismi: boolean;
  /** Metnin günü (`YYYY-AA-GG`), bilinmiyorsa null: bu günden sonraki değişiklik metinde yoktur. */
  metinGunu: string | null;
  /** `metin`de birden çok madde başlığı var (çoğu iki ayrı `geçici madde 1`; ikincisi başka kanunun hükmü olabilir). `degisiklikNotlari` yalnız ilkini okur. */
  cokBaslikli: boolean;
};

/** Kanun başına okunan satır (parça) tahmini; gerçek okuma sorgudan sonra yazılır. */
const KANUN_SATIR_TAHMINI = 600;

/** Tohumun dipnotları `kaynak_veri`dedir. Canlı metninkiler parçalardadır: satır başında `[` taşıyanlar ve bölünmüş uzun tanımın devamı olabilecek maddesiz parçalar da alınır. */
const MADDE_SQL = `WITH b AS MATERIALIZED (SELECT kimlik, tamlik = 'kismi' AS kismi, kaynak_kolu = 'arsiv_tohum' AS tohum,
    CASE WHEN kaynak_kolu <> 'arsiv_tohum' THEN alinma_zamani WHEN json_valid(kaynak_veri) THEN coalesce(json_extract(kaynak_veri, '$.goruntu_tarihi'), json_extract(kaynak_veri, '$[#-1].goruntu_tarihi')) END AS gun
    FROM belge WHERE kimlik IN (SELECT value FROM json_each(?1)))
  SELECT p.belge_kimlik, p.madde_no, p.ham, b.kismi, b.tohum, b.gun FROM parca p JOIN b ON b.kimlik = p.belge_kimlik
  WHERE p.belge_kimlik IN (SELECT value FROM json_each(?1))
  AND (p.belge_kimlik || '/' || p.madde_no IN (SELECT value FROM json_each(?2)) OR (b.tohum = 0 AND (p.madde_no IS NULL OR instr(char(10) || p.ham, char(10) || '[') > 0)))
  ORDER BY p.belge_kimlik, p.sira`;
type ParcaSatiri = { belge_kimlik: string; madde_no: string | null; ham: string; kismi: number; tohum: number; gun: string | null };
/** Yalnız tohum belgeleri için sorulur. Yeniden yüklenen belgede kayıtlar dizide birikir, sonuncusu metnindir (`mevzuat-kolu.ts` `GORUNTU_TARIHI_SQL` ile aynı). */
const DIPNOT_SQL = `SELECT kimlik, CASE WHEN json_valid(kaynak_veri) THEN coalesce(json_extract(kaynak_veri, '$.dipnotlar'), json_extract(kaynak_veri, '$[#-1].dipnotlar')) END AS dipnotlar
  FROM belge WHERE kimlik IN (SELECT value FROM json_each(?1))`;

/** Tanım maddeyi değil, üstündeki başlığı anlatıyor: `bu bölüm başlığı … iken`, `Onikinci Babın başlığı`, `Bu üst başlık`. Türkçe küçültülmüş metinde aranır. */
const UST_BASLIK = /(?<!\p{L})(?:bölüm|kısım|kısm|kitap|kitab|ayırım|fasıl|fasl|bap|bab|üst)\p{L}*\s[^]{0,120}?başlı/u;
const BU_MADDE = /bu madde|maddenin/u;

const IM = /\[([1-9][0-9]{0,2})\]/g;

/** Kanonik madde yazımının (`maddeNoYaz`) arşivdeki parça numarası: `5/A` → `5_a`, `geçici 3` → `gecici_3`. */
export const parcaNo = (madde: string): string => trKucuk(madde).replace("geçici", "gecici").replace("mükerrer", "mukerrer").replace(/[ /]/g, "_");

/** Dipnot numarası → `[n] tanım`. İki ayrı tanımı olan numara alınmaz (`dipnotlariBul`). */
function tanimlariCoz(kaynak: string): Map<number, string> {
  // `dipnotlariBul` tanımı, imi metinde önce geçen satırda tanır: numaralar başa im olarak yazılır.
  const nolar = new Set([...kaynak.matchAll(/^\[([1-9][0-9]{0,2})\]/gm)].map((m) => m[1]));
  if (nolar.size === 0) return new Map();
  const imler = `im ${[...nolar].map((no) => `[${no}]`).join(" ")}`;
  return new Map(dipnotlariBul(imler, `${imler}\n${kaynak}`).dipnotlar.map((d) => [d.no, `[${d.no}] ${d.metin}`]));
}

function ustBaslikMi(tanim: string): boolean {
  const t = trKucuk(tanim);
  return UST_BASLIK.test(t) && !BU_MADDE.test(t);
}

/** Canlı metnin dipnot bloğunun başı. */
const BLOK_BASI = /(?:^|\n)(?=\[1\] )/;

const biriktir = (m: Map<string, string[]>, anahtar: string, deger: string): void => {
  const l = m.get(anahtar);
  if (l === undefined) m.set(anahtar, [deger]);
  else l.push(deger);
};

/**
 * Anahtar `${kanun_no}/${madde}` (istekteki yazımla); kanun ya da madde arşivde yoksa null (olmadığını göstermez). Alt parçalar `sira` ile birleşir.
 * @throws OkumaKotasiDolu aylık okuma sayacı dolu; D1 hataları olduğu gibi yayılır.
 */
export async function maddeleriOku(ab: ArsivBaglami, istekler: readonly { kanun_no: string; madde: string }[]): Promise<Map<string, MaddeKaydi | null>> {
  const cikti = new Map<string, MaddeKaydi | null>(istekler.map((i) => [`${i.kanun_no}/${i.madde}`, null]));
  const sade = (no: string): string => no.replace(/^0+(?=[0-9])/, "");
  const nolar = [...new Set(istekler.map((i) => sade(i.kanun_no)))];
  if (nolar.length === 0) return cikti;

  const kayitlar = await numaraninKanunlari(ab, nolar);
  const hedefler = istekler.flatMap(({ kanun_no, madde }) => {
    const no = sade(kanun_no);
    const { guncel, eski } = kayitlar.get(no)!;
    const kimlik = guncel?.kimlik ?? (KAYNAKTA_ORTAK_NOLAR.has(no) ? undefined : eski?.kimlik);
    const cozulen = maddeNoCoz(madde);
    if (kimlik === undefined || cozulen === null) return [];
    const yazim = maddeNoYaz(cozulen);
    const parca = parcaNo(yazim);
    return [{ anahtar: `${kanun_no}/${madde}`, kimlik, parca: `${kimlik}/${parca}`, tr_uri: guncel === null || /[çğıöşü]$/.test(parca) ? null : kanunUri(no, yazim) }];
  });
  const kimlikler = [...new Set(hedefler.map((h) => h.kimlik))];
  if (kimlikler.length === 0) return cikti;

  const db = ab.env.ARSIV_SICAK;
  const { results } = await okumaKotasiyla(ab, KANUN_SATIR_TAHMINI * kimlikler.length, () =>
    db
      .prepare(MADDE_SQL)
      .bind(JSON.stringify(kimlikler), JSON.stringify([...new Set(hedefler.map((h) => h.parca))]))
      .all<ParcaSatiri>(),
  );
  const metinler = new Map<string, string[]>();
  const belgeler = new Map<string, { kayit: ParcaSatiri; kuyruk: string[]; tanimlar: Map<number, string> }>();
  for (const r of results) {
    if (!belgeler.has(r.belge_kimlik)) belgeler.set(r.belge_kimlik, { kayit: r, kuyruk: [], tanimlar: new Map() });
    if (r.madde_no !== null) biriktir(metinler, `${r.belge_kimlik}/${r.madde_no}`, r.ham);
    if (r.madde_no === null || /^\[/m.test(r.ham)) belgeler.get(r.belge_kimlik)!.kuyruk.push(r.ham);
  }

  const bulunan = hedefler.flatMap((h) => {
    const metin = metinler.get(h.parca)?.join("\n");
    return metin === undefined ? [] : [{ ...h, metin, belge: belgeler.get(h.kimlik)! }];
  });
  const imliler = new Set(bulunan.filter((b) => b.metin.search(IM) >= 0).map((b) => b.kimlik));
  const tohumlar: string[] = [];
  for (const kimlik of imliler) {
    const { kayit, kuyruk, tanimlar } = belgeler.get(kimlik)!;
    if (kayit.tohum === 1) tohumlar.push(kimlik);
    else {
      const metin = kuyruk.join("\n");
      const blok = metin.search(BLOK_BASI);
      if (blok >= 0) for (const [no, tanim] of tanimlariCoz(metin.slice(blok))) tanimlar.set(no, tanim);
    }
  }
  if (tohumlar.length > 0) {
    const { results: satirlar } = await db.prepare(DIPNOT_SQL).bind(JSON.stringify(tohumlar)).all<{ kimlik: string; dipnotlar: string | null }>();
    for (const { kimlik, dipnotlar } of satirlar) for (const [no, tanim] of tanimlariCoz(dipnotlar ?? "")) belgeler.get(kimlik)!.tanimlar.set(no, tanim);
  }
  for (const { anahtar, kimlik, tr_uri, metin: ham, belge: { kayit, tanimlar } } of bulunan) {
    const metin = kayit.tohum === 1 ? ham : ham.split(BLOK_BASI)[0]!;
    const { basliklar } = maddeDizini(metin, true);
    const yerler = [...metin.matchAll(IM)].map((m) => [Number(m[1]), m.index] as const);
    const govde = basliklar[0]?.ofset ?? 0;
    const satirlar: string[] = [];
    const eksikDipnot: number[] = [];
    // Artan sırada: `dipnotlariBul` tanımları öyle bekler.
    for (const no of [...new Set(yerler.map(([n]) => n))].sort((a, b) => a - b)) {
      const tanim = tanimlar.get(no);
      if (tanim === undefined) eksikDipnot.push(no);
      else if (yerler.some(([n, yer]) => n === no && yer >= govde) || !ustBaslikMi(tanim)) satirlar.push(tanim);
    }
    const dipnotlar = satirlar.length === 0 ? null : satirlar.join("\n");
    cikti.set(anahtar, { kimlik, tr_uri, metin, dipnotlar, eksikDipnot, kismi: kayit.kismi === 1, metinGunu: kayit.gun?.slice(0, 10) ?? null, cokBaslikli: basliklar.length > 1 });
  }
  return cikti;
}
