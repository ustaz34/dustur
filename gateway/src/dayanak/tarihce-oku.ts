// Kanunun değişiklik günlüğü için arşiv okuması (`mevzuat_tarihce`, `mevzuat_takip`). Yalnız okur: D1'e ve R2'ye yazmaz, kaynağa istek göndermez.
//
// - Metin D1'deki parçalardır. Tohumdan gelen kanunun dipnotları ve yürürlük çizelgesi `kaynak_veri`dedir; canlıdan okununca o alan metnin değildir, ikisi metnin sonunda durur (`madde-oku.ts` ile aynı ayrım).
// - Değiştiren kanunun adı ve adresi: numara 1960'ta yeniden başladı. İİK'yi 1940'ta değiştiren 3890, bugünkü 3890 değildir: günü 1960'tan önceki kanuna adres verilmez, adı eski serinin kaydından okunur.
// - Önceki sürüm: ham belge içerik adresiyle saklanır (`ham-depo.ts`), kanun değişip yeniden okununca eskisi R2'de kalır. Nesnenin yazıldığı gün, o metnin kaynaktan ilk okunduğu gündür.

import { maddeAyiklaDetay } from "../araclar/madde-ayikla";
import type { ArsivBaglami } from "../arsiv/baglam";
import type { KanunKaydi } from "../arsiv/kanun-numarasi";
import { gorunmezsiz } from "../gorunmez";
import { istanbulZamani } from "../gun";
import type { TarihceKaydi } from "../tipler";
import { trKucuk } from "../turkce";
import { tarihceKur, type Tarihce, type TarihceDegisikligi, type TarihceKaydi as Kayit } from "./tarihce";
import { kapi } from "./tarihce-kopru";

/** Bakılan en çok eski sürüm ve bir ham belgenin en çok baytı (metne çevirmek işlemci ister). */
const SURUM_AZAMI = 2;
const HAM_AZAMI_BAYT = 3 * 1024 * 1024;
/** Yeni kanun serisi 1960 Haziran'ında başladı; 7478 sayılı son eski kanun Mayıs 1960 günlüdür. */
const YENI_SERI_GUNU = "1960-06-01";

type BelgeSatiri = { kimlik: string; tamlik: string; tohum: number; gun: string | null; sha: string | null; dipnotlar: string | null; cizelge: string | null; kunye_kimlik: string | null; kaynak: string | null };

const alan = (ad: string): string => `CASE WHEN json_valid(kaynak_veri) THEN coalesce(json_extract(kaynak_veri, '$.${ad}'), json_extract(kaynak_veri, '$[#-1].${ad}')) END`;
/** Metnin değişip değişmediği buradan anlaşılır: ham özeti, o yoksa okunma anı. */
const SHA_SQL = "coalesce(ham_sha256, alinma_zamani)";
const BELGE_SQL = `SELECT kimlik, tamlik, kaynak_kolu = 'arsiv_tohum' AS tohum, ${SHA_SQL} AS sha,
    CASE WHEN kaynak_kolu = 'arsiv_tohum' THEN ${alan("goruntu_tarihi")} ELSE alinma_zamani END AS gun,
    CASE WHEN kaynak_kolu = 'arsiv_tohum' THEN ${alan("dipnotlar")} END AS dipnotlar, CASE WHEN kaynak_kolu = 'arsiv_tohum' THEN ${alan("degisiklik_tablosu")} END AS cizelge,
    json_extract(kunye_json, '$.kimlik') AS kunye_kimlik, json_extract(kunye_json, '$.kaynak') AS kaynak
  FROM belge WHERE kimlik = ?1`;

export type OkunanKanun = {
  kimlik: string;
  ad: string;
  /** 1960 öncesi kanunda null: o seriye `tr://kanun/…` verilmez. */
  guncelSeri: boolean;
  metinGunu: string | null;
  /** Metnin okunduğu an; tohumda yalnız günü bilinir. */
  metinAni: string | null;
  kismi: boolean;
  /** Arşivdeki metnin sürüm damgası. */
  sha: string;
  parcalar: { madde_no: string | null; ham: string }[];
  tarihce: Tarihce;
  /** Ham belgenin R2 adresi için künyenin kaynağı ve kimliği. */
  ham: { kaynak: string; kimlik: string } | null;
};

/** Numaranın arşivdeki kaydı; iki serinin de taşıdığı numarada güncel kanun yoksa `null` (`madde-oku.ts` ile aynı). */
export async function kanunKaydi(ab: ArsivBaglami, no: string): Promise<(KanunKaydi & { guncelSeri: boolean }) | null> {
  const { guncel, eski } = (await kapi.numaraninKanunlari(ab, [no])).get(no)!;
  if (guncel !== null) return { ...guncel, guncelSeri: true };
  return eski === null || kapi.KAYNAKTA_ORTAK_NOLAR.has(no) ? null : { ...eski, guncelSeri: false };
}

/** Kanun arşivde yoksa `null`; D1 hataları yayılır. Dizinle tek belge okunur (`sicakBelgeGetir` gibi), okuma sayacına yazılmaz: sayacın kendisi de D1 yazımıdır. */
export async function kanunuOku(ab: ArsivBaglami, no: string): Promise<OkunanKanun | null> {
  const kayit = await kanunKaydi(ab, no);
  if (kayit === null) return null;
  const db = ab.env.ARSIV_SICAK;
  const [satir, { results }] = await Promise.all([
    db.prepare(BELGE_SQL).bind(kayit.kimlik).first<BelgeSatiri>(),
    db.prepare("SELECT madde_no, ham FROM parca WHERE belge_kimlik = ?1 ORDER BY sira").bind(kayit.kimlik).all<{ madde_no: string | null; ham: string }>(),
  ]);
  if (satir === null || results.length === 0) return null;
  const parcalar = results.map((p) => ({ ...p, ham: gorunmezsiz(p.ham) }));
  const tarihce = tarihceKur({ parcalar, dipnotlar: satir.tohum === 1 ? gorunmezsiz(satir.dipnotlar ?? "") : null, cizelge: satir.cizelge === null ? null : gorunmezsiz(satir.cizelge) });
  return {
    ...kayit,
    metinGunu: satir.gun?.slice(0, 10) ?? null,
    metinAni: satir.gun,
    kismi: satir.tamlik === "kismi",
    sha: satir.sha ?? "",
    parcalar,
    tarihce,
    ham: satir.kaynak === null || satir.kunye_kimlik === null ? null : { kaynak: satir.kaynak, kimlik: satir.kunye_kimlik },
  };
}

/** Belgelerin sürüm damgaları (anahtar okuması; metin okunmaz). */
export async function damgalar(ab: ArsivBaglami, kimlikler: readonly string[]): Promise<Map<string, { sha: string; gun: string | null }>> {
  const { results } = await ab.env.ARSIV_SICAK.prepare(`SELECT kimlik, ${SHA_SQL} AS sha, CASE WHEN kaynak_kolu = 'arsiv_tohum' THEN ${alan("goruntu_tarihi")} ELSE alinma_zamani END AS gun FROM belge WHERE kimlik IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify([...new Set(kimlikler)]))
    .all<{ kimlik: string; sha: string | null; gun: string | null }>();
  return new Map(results.map((r) => [r.kimlik, { sha: r.sha ?? "", gun: r.gun?.slice(0, 10) ?? null }]));
}

/** Kaydın günü: kabul günü, bilinmiyorsa ilk yürürlük günü. */
export const kayitGunu = (k: Pick<Kayit, "tarih" | "yururluk">): string | null => k.tarih ?? k.yururluk.map((y) => y.gun).find((g) => g !== null) ?? null;

/** Aynı madde, tür ve yer bir kez; tek maddede notun metni ve eski ile yeni söz de yazılır. */
function degisiklikleriYaz(liste: readonly TarihceDegisikligi[], ayrintili: boolean): TarihceKaydi["degisiklikler"] {
  const gorulen = new Set<string>();
  return liste.flatMap((d) => {
    const oz = { madde: d.madde, tur: d.tur, yer: d.yer };
    const satir = ayrintili ? { ...oz, not_metni: d.not, eski_metin: d.eski, yeni_metin: d.yeni } : oz;
    const anahtar = JSON.stringify(satir);
    if (gorulen.has(anahtar)) return [];
    gorulen.add(anahtar);
    return [satir];
  });
}

/** Kayıtları yanıt biçimine çevirir; değiştiren kanunların adları tek sorguda okunur. Ad bulunamazsa null'dır. */
export async function kayitlariYaz(ab: ArsivBaglami, kayitlar: readonly Kayit[], ayrintili: boolean): Promise<TarihceKaydi[]> {
  const nolar = [...new Set(kayitlar.flatMap((k) => (k.degistiren.tur === "kanun" && k.degistiren.no !== null ? [k.degistiren.no] : [])))];
  const adlar = nolar.length === 0 ? new Map() : await kapi.numaraninKanunlari(ab, nolar);
  return kayitlar.map((k) => {
    const { tur, no } = k.degistiren;
    const gun = kayitGunu(k);
    let ad: string | null = null;
    let tr_uri: string | null = null;
    if (tur === "kanun" && no !== null && gun !== null) {
      const guncel = gun >= YENI_SERI_GUNU;
      ad = (guncel ? adlar.get(no)?.guncel : adlar.get(no)?.eski)?.ad ?? null;
      tr_uri = guncel ? kapi.kanunUri(no) : null;
    } else if (tur === "khk" && no !== null) tr_uri = kapi.mevzuatUri("khk", no);
    else if (tur === "aym") tr_uri = kapi.aymUri("norm", /\d{4}\/\d+/.exec(no ?? "")?.[0]);
    return { tarih: k.tarih, tarih_turu: k.gunTuru, degistiren: { tur, no, ad, tr_uri }, degisiklikler: degisiklikleriYaz(k.degisiklikler, ayrintili), yururluk: k.yururluk.map(({ gun, metin, maddeler }) => ({ gun, metin, maddeler })), ...(k.resmiGazete === null ? {} : { resmi_gazete: k.resmiGazete }) };
  });
}

/** Dipnot imi, boşluk ve noktalama farkı metin farkı sayılmaz: araya dipnot girince bütün numaralar kayar, tohumla canlı metnin tireleri ayrıdır. */
export const sadeMetin = (metin: string): string => trKucuk(metin.replace(/\[\d{1,3}\]/g, "")).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Maddenin, arşivde duran eski ham sürümlerdeki metni (bugünkünden farklıysa), yeni önce. `simdiki`: maddenin bugünkü metni. Ham kopya yoksa ya da okunamıyorsa liste boştur ve `okunamayan` sayılır.
 * Arşivdeki metinden SONRA yazılmış ham önceki sürüm değildir (ham yazılıp metin kuyrukta ya da kotada beklerken olur): verilmez, günü `yeni`dedir.
 */
export async function oncekiSurumler(kova: Pick<R2Bucket, "list" | "get">, kanun: OkunanKanun, madde: string, simdiki: string): Promise<{ surumler: { okunma_gunu: string; metin: string }[]; okunamayan: number; yeni: string | null }> {
  if (kanun.ham === null) return { surumler: [], okunamayan: 0, yeni: null };
  const { objects } = await kova.list({ prefix: `ham/${encodeURIComponent(kanun.ham.kaynak)}/${encodeURIComponent(kanun.ham.kimlik)}/`, limit: 100 });
  const digerleri = objects.filter((o) => !o.key.endsWith(`/${kanun.sha}`)).sort((a, b) => b.uploaded.getTime() - a.uploaded.getTime());
  const an = Date.parse(kanun.metinAni ?? "");
  const eskiler = digerleri.filter((o) => o.uploaded.getTime() <= an);
  const yeni = digerleri[0] !== undefined && digerleri[0].uploaded.getTime() > an ? istanbulZamani(digerleri[0].uploaded).slice(0, 10) : null;
  const surumler: { okunma_gunu: string; metin: string }[] = [];
  const gorulen = new Set([sadeMetin(simdiki)]);
  let okunamayan = Math.max(0, eskiler.length - SURUM_AZAMI);
  for (const o of eskiler.slice(0, SURUM_AZAMI)) {
    try {
      const nesne = o.size > HAM_AZAMI_BAYT ? null : await kova.get(o.key);
      const tam = nesne === null ? null : await kapi.hamdanMetin(kanun.ham.kaynak, new Uint8Array(await nesne.arrayBuffer()), nesne.httpMetadata?.contentType ?? "", []);
      const s = tam === null ? null : maddeAyiklaDetay(tam, madde);
      if (s === null || s.tur !== "bulundu") {
        okunamayan++;
        continue;
      }
      const sade = sadeMetin(s.metin);
      if (gorulen.has(sade)) continue;
      gorulen.add(sade);
      surumler.push({ okunma_gunu: istanbulZamani(o.uploaded).slice(0, 10), metin: s.metin });
    } catch {
      okunamayan++; // bozuk ya da çevrilemeyen ham: metin uydurulmaz
    }
  }
  return { surumler, okunamayan, yeni };
}
