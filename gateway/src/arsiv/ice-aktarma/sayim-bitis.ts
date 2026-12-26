// Tam sayımın bitişi (tasarım 2026-12-23 §6.2; plan 2026-12-24, Görev 4): birleşmiş kovaların denetimi, sürümün özeti, yayın işareti ve silme. Adımları `karar-sayimi.ts` koşar, biçimler `../sayim/surum.ts`tedir.
//
// DENETİM sayımdan ayrı yoldan gider: örnek karar künyesinden tek başına okunur, kaydı yeniden çıkarılır ve satırı maddenin SON listesinde aranır. Paketin okunması, bölme ve birleştirme böylece birlikte sınanır.
//
// YAYIN yalnız `sayim/guncel.json`un çevrilmesidir. Sayım bitince hiçbir yanıt değişmez; geri dönüş aynı işin önceki sürümle koşmasıdır. İşaret üstüne yazıldığından r2_bayt sayacına girmez (≈ 100 bayt).
//
// SİLME: önce silinir, sonra o kadar bayt iade edilir; arada kesilirse sayaç yüksek kalır (güvenli yön). Sürüm silinirken ilk giden `ozet.json`dur: yarım silinmiş sürüm ne yayımlanabilir ne taban olabilir.

import { istanbulZamani } from "../../tipler";
import type { ArsivBaglami } from "../baglam";
import { kotaIade } from "../kota";
import { ArsivPaketHatasi } from "../paket";
import { kararKaydi, type KararKaydi } from "../sayim/karar-kaydi";
import { BICIM_SURUMU, GUNCEL_ANAHTARI, KOVA_SAYISI, kovaAdi, kovaNo, SAYIM_SURUMU, surumYolu, type DenetimOrnegi, type DenetimSayisi, type GuncelSurum, type ListeUyesi, type SurumOzeti, type SurumPlani } from "../sayim/surum";
import { bosSayim, sayimaEkle } from "../sayim/toplama";
import { gunluk } from "../sicak-depo";
import { sogukKarariGetir } from "../soguk";
import { jsonOku, jsonYaz, type DizinSonucu } from "./karar-sayimi";
import { ac, aralikOku, jsonCoz, kalici, KOVA_SURUMU, kovaDizini, type KovaSonucu } from "./sayim-kova";

// --- denetim --------------------------------------------------------------------------------------------------------------

/** `farkli`: satırları tutmayan kararların kimlikleri. `ek`: tabanlı sürümde, bakılanlardan sürümün kendi saydıkları. */
export type DenetimSonucu = DenetimSayisi & { farkli: string[]; ek?: DenetimSayisi };

/** Bir maddenin listesinde aranan karar; `satir: null`: listede hiç olmamalıdır (ilk derece). */
type Aranan = { corpus_id: string; tarih: string | null; satir: string | null };

/** Kararın bugünkü kaydı. `null`: künyesi yok, metni bozuk ya da kaydı çıkarılamıyor; sayıldığında çıkarılmıştı, öyleyse farktır. D1'in ve R2'nin geçici hatası yayılır, adım yeniden denenir. */
async function yenidenOku(ab: ArsivBaglami, corpus_id: string): Promise<KararKaydi | null> {
  let k: Awaited<ReturnType<typeof sogukKarariGetir>>;
  try {
    k = await sogukKarariGetir(ab, corpus_id);
  } catch (hata) {
    if (hata instanceof ArsivPaketHatasi && hata.sebep !== "baglanti_kesildi") return null;
    throw hata;
  }
  try {
    return k === null ? null : kararKaydi(k.kunye, k.metin);
  } catch {
    return null;
  }
}

/** Üyede o tarihli karar olabilir mi? Tarihsizler maddenin tek üyesinde ya da kendi üyelerindedir. */
const uyedeOlabilir = ([yeni, eski]: ListeUyesi, tek: boolean, tarih: string | null): boolean => tek || (tarih === null ? yeni === null : yeni !== null && eski !== null && eski <= tarih && tarih <= yeni);

/** Maddenin listesinde satırı bir kez bulunmayan (ilk derecede: bulunan) kararlar. */
async function listedeDenetle(ab: ArsivBaglami, bin: string, uyeler: readonly ListeUyesi[], arananlar: readonly Aranan[]): Promise<string[]> {
  const bulunan = new Map<string, string[]>(arananlar.map((x) => [x.corpus_id, []]));
  for (const uye of uyeler) {
    if (!arananlar.some((x) => uyedeOlabilir(uye, uyeler.length === 1, x.tarih))) continue;
    const metin = await ac(await aralikOku(ab, { anahtar: bin, ofset: uye[3], uzunluk: uye[4] }, "kova_tutmuyor", "kova_tutmuyor"), "kova_tutmuyor");
    for (const satir of metin.split("\n")) if (satir !== "") bulunan.get((jsonCoz(satir, "kova_tutmuyor") as [unknown, unknown, unknown, unknown, string])[4])?.push(satir);
  }
  return arananlar.filter(({ corpus_id, satir }) => JSON.stringify(bulunan.get(corpus_id)) !== JSON.stringify(satir === null ? [] : [satir])).map((x) => x.corpus_id);
}

/**
 * Kaynağın denetim örneklerini (`dizin` seçti) yeniden okur ve satırlarını birleşmiş listelerde arar.
 * @throws kalıcı `parca_eksik` (örnekler yok), `kova_tutmuyor` (kova yok ya da bozuk)
 */
export async function denetimAdimi(ab: ArsivBaglami, plan: SurumPlani, kaynak: string): Promise<DenetimSonucu> {
  const hepsi = (await jsonOku<DenetimOrnegi[]>(ab, plan.surum, "ornekler.json"))?.deger;
  if (hepsi === undefined) throw kalici("parca_eksik");
  const ornekler = hepsi.filter((x) => x.corpus_id.startsWith(`${kaynak}:`));
  const farkli = new Set<string>();
  const satirlari = new Map<string, number>(); // karar → listelerde aranan satırı
  const kovalar = new Map<number, Map<string, Aranan[]>>(); // kova → madde → kararlar
  for (const { corpus_id } of ornekler) {
    const kayit = await yenidenOku(ab, corpus_id);
    if (kayit === null) {
      farkli.add(corpus_id);
      continue;
    }
    const s = bosSayim();
    sayimaEkle(s, corpus_id, kayit);
    for (const madde of kayit.maddeler) {
      const kova = kovaNo(madde);
      const maddeler = kovalar.get(kova) ?? new Map<string, Aranan[]>();
      kovalar.set(kova, maddeler);
      const satir = s.liste.get(madde)?.[0] ?? null;
      if (satir !== null) satirlari.set(corpus_id, (satirlari.get(corpus_id) ?? 0) + 1);
      maddeler.set(madde, [...(maddeler.get(madde) ?? []), { corpus_id, tarih: kayit.tarih, satir }]);
    }
  }
  for (const [kova, maddeler] of kovalar) {
    const dizin = (await kovaDizini(ab, plan.surum, kova, "kova_tutmuyor"))?.maddeler;
    if (dizin === undefined) throw kalici("kova_tutmuyor");
    for (const [madde, arananlar] of maddeler) for (const x of await listedeDenetle(ab, surumYolu(plan.surum, kovaAdi(kova, "bin")), dizin[madde]?.l ?? [], arananlar)) farkli.add(x);
  }
  const say = (l: readonly DenetimOrnegi[]): DenetimSayisi => ({ bakilan: l.length, ayni: l.filter((x) => !farkli.has(x.corpus_id)).length, aranan: l.reduce((t, x) => t + (satirlari.get(x.corpus_id) ?? 0), 0) });
  return { ...say(ornekler), farkli: [...farkli], ...(plan.taban === null ? {} : { ek: say(ornekler.filter((x) => x.ek === true)) }) };
}

// --- özet -----------------------------------------------------------------------------------------------------------------

/**
 * Sayıların birbirini tuttuğuna bakar ve `ozet.json`u yazar: sürüm ancak bununla bitmiş olur. Sayım günü işin BAŞLADIĞI gündür; iş durup sonra sürse de sayılan satırlar o gün belirlenmiştir.
 * @throws kalıcı `toplam_tutmuyor`: karar, kova, liste satırı ya da denetlenen örnek eksik; `kova_eski`: iş sürerken kod dağıtılmış, biten kova adımlarının saklı sonucu eski kodundur
 */
export async function ozetAdimi(ab: ArsivBaglami, plan: SurumPlani, d: DizinSonucu, kovalar: readonly KovaSonucu[], denetimler: readonly DenetimSonucu[]): Promise<SurumOzeti> {
  const topla = <T>(l: readonly T[], al: (x: T) => number): number => l.reduce((t, x) => t + al(x), 0);
  const ornek = (await jsonOku<DenetimOrnegi[]>(ab, plan.surum, "ornekler.json"))?.deger.length;
  const denetim = (al: (x: DenetimSonucu) => DenetimSayisi | undefined): DenetimSayisi => ({ bakilan: topla(denetimler, (x) => al(x)?.bakilan ?? 0), ayni: topla(denetimler, (x) => al(x)?.ayni ?? 0), aranan: topla(denetimler, (x) => al(x)?.aranan ?? 0) });
  const hepsi = denetim((x) => x);
  const tutuyor =
    d.islenen + d.acilamayan === d.kunye_satiri &&
    kovalar.length === KOVA_SAYISI &&
    new Set(kovalar.map((x) => x.kova)).size === KOVA_SAYISI &&
    topla(kovalar, (x) => x.cift) === d.liste_cifti &&
    hepsi.bakilan === ornek;
  if (!tutuyor) throw kalici("toplam_tutmuyor");
  if (kovalar.some((x) => x.kova_surumu !== KOVA_SURUMU)) throw kalici("kova_eski");

  const ek = denetim((x) => x.ek);
  const taban: DenetimSayisi = { bakilan: hepsi.bakilan - ek.bakilan, ayni: hepsi.ayni - ek.ayni, aranan: hepsi.aranan - ek.aranan };
  const { baslangic, ...planin } = plan;
  const { okunan_bayt, parca_bayt, ...sayilar } = d;
  const ozet: SurumOzeti = {
    ...planin,
    ...sayilar,
    kova_surumu: KOVA_SURUMU,
    durum: hepsi.ayni === hepsi.bakilan ? "tamam" : "denetim_farkli",
    sayim_tarihi: baslangic.slice(0, 10),
    madde: topla(kovalar, (x) => x.madde),
    bayt: { okunan: okunan_bayt, parca: parca_bayt, kova: topla(kovalar, (x) => x.bayt), dizin: topla(kovalar, (x) => x.dizin_bayt) },
    denetim: { ...hepsi, farkli: denetimler.flatMap((x) => x.farkli), ...(plan.taban === null ? {} : { taban, ek }) },
  };
  await jsonYaz(ab, surumYolu(plan.surum, "ozet.json"), ozet);
  return ozet;
}

// --- yayın ----------------------------------------------------------------------------------------------------------------

/** Hiç yayın yapılmamışsa `null`. `"bozuk"`: işaret duruyor ama JSON nesnesi değil. */
async function isaretOku(ab: ArsivBaglami): Promise<GuncelSurum | null | "bozuk"> {
  const metin = await (await ab.env.ARSIV_PAKET.get(GUNCEL_ANAHTARI))?.text();
  if (metin === undefined) return null;
  try {
    const isaret = JSON.parse(metin) as GuncelSurum | null;
    return typeof isaret === "object" && isaret !== null ? isaret : "bozuk";
  } catch {
    return "bozuk";
  }
}
const isaretBozuk = (): Error => kalici("nesne_bozuk: guncel.json");

/**
 * İşareti sürüme çevirir; `null` yayından kaldırır. Zaten oradaysa hiçbir şey değişmez: yeniden koşan adım `onceki`yi unutmaz.
 * Kapı yalnız kendi `BICIM_SURUMU` ve `SAYIM_SURUMU`ndaki özeti okur; başkası yayımlanmaz. Bozuk işaret yalnız `null` ile düzelir (önceki sürüm bilinmez): acil geri çekme ona takılmaz.
 * @throws kalıcı `ozet_yok`, `ozet_taninmiyor`, `denetim_farkli`, `surum_kismi`, `nesne_bozuk`
 */
export async function yayimlaAdimi(ab: ArsivBaglami, surum: string | null): Promise<GuncelSurum> {
  if (surum !== null) {
    const ozet = (await jsonOku<SurumOzeti | null>(ab, surum, "ozet.json"))?.deger;
    if (ozet === undefined) throw kalici("ozet_yok");
    if (ozet?.surum !== surum || ozet.bicim !== BICIM_SURUMU || ozet.sayim_surumu !== SAYIM_SURUMU) throw kalici("ozet_taninmiyor");
    if (ozet.durum !== "tamam") throw kalici("denetim_farkli");
    if (ozet.kismi !== false) throw kalici("surum_kismi");
  }
  const okunan = await isaretOku(ab);
  if (okunan === "bozuk" && surum !== null) throw isaretBozuk();
  const duran = okunan === "bozuk" ? null : okunan;
  if (duran?.surum === surum) return duran;
  const yeni: GuncelSurum = { surum, onceki: duran?.surum ?? null, yayin: istanbulZamani(ab.saat()) };
  await ab.env.ARSIV_PAKET.put(GUNCEL_ANAHTARI, JSON.stringify(yeni), { httpMetadata: { contentType: "application/json" } });
  return yeni;
}

// --- temizlik -------------------------------------------------------------------------------------------------------------

const SILME_AZAMI = 500;
/** Kapı işareti on dakika bellekte tutar: yayından yeni kalkan sürüm bu süre boyunca okunuyor olabilir. */
const BEKLEME_MS = 60 * 60_000;

/** Siler, sonra yerini geri verir. Silme düşerse iade yoktur; iade düşerse sayaç yüksek kalır ve bayt günlüğe yazılır. */
async function silVeIadeEt(ab: ArsivBaglami, surum: string, nesneler: readonly R2Object[]): Promise<number> {
  if (nesneler.length === 0) return 0;
  await ab.env.ARSIV_PAKET.delete(nesneler.map((x) => x.key));
  const bayt = nesneler.reduce((t, x) => t + x.size, 0);
  try {
    await kotaIade(ab.env.ARSIV_SICAK, "r2_bayt", bayt);
  } catch {
    gunluk(ab, "karar_sayimi_iade_hatasi", { surum, bayt });
  }
  return bayt;
}

/**
 * Sürümün en çok 500 nesnesini siler. `ara`: yalnız birleştirme bitince gerekmeyenler (`parca/` ve `parcalar.json`). Yayın işaretine her çağrıda yeniden bakılır.
 * @throws kalıcı `ozet_yok` (`ara`: bitmemiş sayımı sürdürmek için parçalar gerekir), `surum_yayinda`, `erken` (işaret bir saatten yeni), `nesne_bozuk` (işaret okunamıyor, sürüm yayında olabilir)
 */
export async function silAdimi(ab: ArsivBaglami, surum: string, kapsam: "ara" | "surum"): Promise<{ silinen: number; bayt: number; bitti: boolean }> {
  const kova = ab.env.ARSIV_PAKET;
  const ozet = await kova.head(surumYolu(surum, "ozet.json"));
  if (kapsam === "ara") {
    if (ozet === null) throw kalici("ozet_yok");
  } else {
    const isaret = await isaretOku(ab);
    if (isaret === "bozuk") throw isaretBozuk();
    if (isaret?.surum === surum) throw kalici("surum_yayinda");
    if (isaret !== null && !(ab.saat().getTime() - Date.parse(isaret.yayin) >= BEKLEME_MS)) throw kalici("erken");
  }
  const once = kapsam === "surum" && ozet !== null ? [ozet] : [];
  const ozetBayti = await silVeIadeEt(ab, surum, once);
  // "parca" öneki iki adı da tutar: `parca/…` ve `parcalar.json`.
  const l = await kova.list({ prefix: surumYolu(surum, kapsam === "ara" ? "parca" : ""), limit: SILME_AZAMI - once.length });
  const bayt = ozetBayti + (await silVeIadeEt(ab, surum, l.objects));
  return { silinen: once.length + l.objects.length, bayt, bitti: !l.truncated };
}
