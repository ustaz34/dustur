// Sahte Bedesten mevzuat araması ve `mevzuat_ara` deneme düzeni — düz Node, ağ yok.
//
// Üç arama alanı ÖLÇÜLEN kurallarla çalışır (docs/olcum/2026-12-22-mevzuat-ada-gore-arama.md §2-3, 2026-12-22-kaynak-sorgu-dili.md §2a); sınamalar bu yüzden «ne yanıt verdim» değil «belge geliyor mu, kaç istekle»
// diye sorar:
//   - `phrase`: ad ve belge metni; her sözcük zorunlu, `-` dışlar, `"…"` yan yana, işleç dışındaki noktalama açık hata.
//   - `ad` (`mevzuatAdi`): yalnız ad; sözcükler yan yana ve sırayla, işleç dili yok, noktalama sorun değil. Adı tam eşit olan başta gelir.
//   - `mevzuat_no`: o numaralı bütün türler. Alanlar ve tür süzgeci birleşir (VE).
//   - `â î û` ayrı harftir; büyük/küçük harf ve tek ek fark etmez (`kişisel veri` ~ `KİŞİSEL VERİLERİN`, ama `Türk Borçlar Kanunu` ≠ `… KANUNUNUN`).
//   - Toplamın ötesindeki sayfa boş gelir, `toplam` değişmez.
// Mevzuat adları gerçektir, metinler sentetiktir.

import { expect } from "vitest";

import { mevzuatAraZarfi } from "../src/araclar/mevzuat";
import type { ArsivBaglami } from "../src/arsiv/baglam";
import { TAKIP_SON_GUN_ADI } from "../src/arsiv/takip";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../src/federasyon";
import { manifestler as gercekManifestler } from "../src/manifestler";
import type { Saat } from "../src/saat";
import type { CagriSonucu, MevzuatKunye } from "../src/tipler";
import { trKucuk } from "../src/turkce";
import { Zarf } from "../src/zarf";

export type Belge = MevzuatKunye & { metin?: string };

export const belge = (no: string, ad: string, metin = "", tur = "KANUN", kaynak = "bedesten"): Belge => ({
  tip: "mevzuat",
  kaynak,
  kimlik: kaynak === "bedesten" ? `bedesten_mevzuat:${tur === "KANUN" ? "" : `${tur}-`}${no}` : `mevzuat_gov:1.5.${no}`,
  mevzuat_no: no,
  ad,
  tur,
  tertip: tur === "KANUN" ? "5" : null,
  rg_tarihi: null,
  rg_sayisi: null,
  gerekce_id: null,
  resmi_link: `https://mevzuat.adalet.gov.tr/mevzuat/${no}`,
  tr_uri: tur === "KANUN" ? `tr://kanun/${no}` : null,
  validity_signal: null,
  bayatlik: null,
  consensus_signal: null,
  metin,
});
export const kunyeler = (belgeler: readonly Belge[]): MevzuatKunye[] => belgeler.map(({ metin: _, ...k }) => k);

// --- kaynağın kuralları ----------------------------------------------------------------------------------------------------

/** Tek ek atılır, en az dört harf kalır: `kanunu` → `kanun`, `kanununun` ve `kanununa` → `kanunu`, `verilerin` → `veri`. */
const kok = (s: string): string => s.replace(/^(.{4,}?)(?:l[ae]r(?:[ıi]n?)?|n[ıiuü]n|n[ae]|[ıiuü])$/u, "$1");
const sozcukleri = (s: string): string[] => (trKucuk(s).replace(/(?<=\p{L})['’]\p{L}+/gu, "").match(/[\p{L}\p{Nd}]+/gu) ?? []).map(kok);
const yanYana = (icinde: readonly string[], aranan: readonly string[]): boolean => aranan.length > 0 && icinde.some((_, i) => aranan.every((s, j) => icinde[i + j] === s));

const RED: CagriSonucu = { tamam: false, sebep: "ayristirma", ayrinti: "Sadece harf ve rakam içeren aramalar yapılabilir" };

/** `toplam` verilirse kaynağın bildirdiği sayı odur (sayfa kesik). */
export const sahteBedesten =
  (belgeler: readonly Belge[], toplam?: number) =>
  (istek: CagriIstegi): CagriSonucu => {
    const { phrase, ad, mevzuat_no, turler, sayfa = 1, boyut = 20, ...bilinmeyen } = istek.govde as { phrase?: string; ad?: string; mevzuat_no?: string; turler?: string[]; sayfa?: number; boyut?: number };
    if (istek.islem !== "mevzuat_ara" || Object.keys(bilinmeyen).length > 0) throw new Error(`sahte kaynak bu isteği tanımıyor: ${istek.islem} ${Object.keys(bilinmeyen).join(", ")}`);
    if (phrase !== undefined && /[^\p{L}\p{Nd}\s"+-]/u.test(phrase)) return RED;
    const terimler = [...(phrase ?? "").matchAll(/([+-]?)(?:"([^"]+)"|([^\s"]+))/gu)];
    const aranan = ad === undefined ? null : sozcukleri(ad);

    const uyan = belgeler.filter((b) => {
      const adda = sozcukleri(b.ad);
      const hepsi = [...adda, "", ...sozcukleri(b.metin ?? "")];
      return (
        (mevzuat_no === undefined || b.mevzuat_no === mevzuat_no) &&
        (turler === undefined || turler.includes(b.tur)) &&
        (aranan === null || yanYana(adda, aranan)) &&
        terimler.every(([, isaret, tam, tek]) => yanYana(hepsi, sozcukleri(tam ?? tek!)) !== (isaret === "-"))
      );
    });
    if (aranan !== null) uyan.sort((a, b) => Number(sozcukleri(b.ad).length === aranan.length) - Number(sozcukleri(a.ad).length === aranan.length));
    return { tamam: true, veri: { ogeler: kunyeler(uyan.slice((sayfa - 1) * boyut, sayfa * boyut)), toplam: uyan.length === 0 ? 0 : (toplam ?? uyan.length), uyarilar: [] } };
  };

// --- deneme düzeni ---------------------------------------------------------------------------------------------------------

export type Yanit = CagriSonucu | ((istek: CagriIstegi, sira: number) => CagriSonucu);
export type Ozel = { manifestler?: FederasyonManifestleri; durumlar?: Record<string, BekciDurumu>; arsiv?: boolean; saat?: Saat; secenek?: { yakinMaddeler?: boolean } };
export const BOZUK_KANARYA: Record<string, BekciDurumu> = { bedesten: { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: "2026-12-22T06:00:00+03:00", durum: "bozuk", toplam: 0 } } } };

/** Yalnız gece takibinin durumunu bilen D1: takip `simdi`ye kadar bakmış, bekleyen yok (`alinti-tazeligi.ts`). */
const takibiGuncelArsiv = (simdi: number): ArsivBaglami => {
  const results = [{ ad: TAKIP_SON_GUN_ADI, deger_json: JSON.stringify({ gun: new Date(simdi).toISOString().slice(0, 10) }) }];
  return { env: { ARSIV_SICAK: { prepare: () => ({ bind: () => ({ all: async () => ({ results }), first: async () => null }) }) } } } as unknown as ArsivBaglami;
};

/** `mevzuat_ara`yı sahte bekçiyle çalıştırır. `yanitlar`: kaynak → yanıt; işlevse o kaynağa giden kaçıncı istek olduğunu da alır. */
export async function mevzuatAraDene(girdi: Record<string, unknown>, yanitlar: Record<string, Yanit>, ozel: Ozel = {}) {
  const cagrilar: CagriIstegi[] = [];
  const onbellek = new Set<string>();
  const ctx: FederasyonBaglami = {
    env: {
      KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async (k: string) => void onbellek.add(k) } as unknown as KVNamespace,
      HAM: {} as R2Bucket,
    },
    manifestler: ozel.manifestler ?? (gercekManifestler as unknown as FederasyonManifestleri),
    bekci: (kova) => ({
      cagir: async (istek) => {
        cagrilar.push(istek);
        const y = yanitlar[istek.kaynak]!;
        return typeof y === "function" ? y(istek, cagrilar.filter((c) => c.kaynak === istek.kaynak).length) : y;
      },
      durum: async () => ozel.durumlar?.[kova] ?? { devre: "kapali", son_kanarya: {} },
    }),
    ...(ozel.arsiv === true ? { arsiv: takibiGuncelArsiv(ozel.saat?.simdi() ?? Date.now()) } : {}),
    ...(ozel.saat === undefined ? {} : { saat: ozel.saat }),
  };
  const zarf = await mevzuatAraZarfi(ctx, girdi, ozel.secenek);
  expect(Zarf.safeParse(zarf).success).toBe(true);
  const govdeler = cagrilar.filter((c) => c.kaynak === "bedesten").map((c) => c.govde as Record<string, unknown>);
  return {
    zarf,
    onbellek: [...onbellek],
    govdeler,
    /** Bedesten'e giden istekler, yalnız arama alanlarıyla: `{ no }`, `{ ad }`, `{ phrase }`. */
    istekler: govdeler.map(({ mevzuat_no, ad, phrase }) => ({ ...(mevzuat_no === undefined ? {} : { no: mevzuat_no }), ...(ad === undefined ? {} : { ad }), ...(phrase === undefined ? {} : { phrase }) })),
    nolar: zarf.sonuclar.map((s) => (s as MevzuatKunye).mevzuat_no),
    notlar: (onek: string) => zarf.sorgu_yorumu.notlar.filter((n) => n.startsWith(onek)),
  };
}
