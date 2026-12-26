// Test yardımcısı: kayıtlardan bitmiş bir sayım sürümünü R2'ye yazar (`ozet.json`, 64 kova ve dizinleri, işaret). Kapının okuyucusunu ve onu kullanan araçları sınamak içindir; gerçek yazıcı `ice-aktarma/sayim-kova.ts`tir.
//
// Üye biçimleri (Görev 3 ile ortak, bağlayıcı):
//   dağılım üyesi  maddenin `kovalaraBol`daki dağılım satırları, kod birimi sırasında; bütün kümeler bir arada
//   liste üyesi    satır başına bir karar kaydı; yeni tarih önde, tarihsizler sonda, tarih eşitse kod birimi sırası
// Her satır, sonuncusu da, satır sonuyla biter.

import type { ArsivBaglami } from "../../../src/arsiv/baglam";
import { PaketYazici } from "../../../src/arsiv/paket";
import type { KararKaydi } from "../../../src/arsiv/sayim/karar-kaydi";
import { BICIM_SURUMU, GUNCEL_ANAHTARI, kovaAdi, kovalaraBol, satirCoz, SAYIM_SURUMU, surumYolu, type GuncelSurum, type Kaynaklar, type KovaDizini, type ListeUyesi, type SurumOzeti } from "../../../src/arsiv/sayim/surum";
import { bosSayim, sayimaEkle, turToplamlari } from "../../../src/arsiv/sayim/toplama";

export async function gzipJson(deger: unknown): Promise<Uint8Array> {
  const y = new PaketYazici();
  await y.ekle(JSON.stringify(deger));
  return y.bitir();
}

const tarihi = (kayit: string): string => (JSON.parse(kayit) as [string | null])[0] ?? "";
/** Yeni tarih önde, tarihsiz (`""`) sonda, eşitlikte kod birimi sırası. */
const sirala = (kayitlar: readonly string[]): { tarih: string; kayit: string }[] =>
  kayitlar.map((kayit) => ({ tarih: tarihi(kayit), kayit })).sort((a, b) => (a.tarih === b.tarih ? (a.kayit < b.kayit ? -1 : 1) : a.tarih > b.tarih ? -1 : 1));

/** Az anılan maddede tek üye; çok anılanda yıl, yıl da `uyeSatiri`lık üyelere bölünür. */
function uyelereBol(kayitlar: readonly string[], uyeSatiri: number): string[][] {
  const sirali = sirala(kayitlar);
  if (sirali.length <= uyeSatiri) return sirali.length === 0 ? [] : [sirali.map((x) => x.kayit)];
  const yillar = new Map<string, string[]>();
  for (const { tarih, kayit } of sirali) {
    const l = yillar.get(tarih.slice(0, 4));
    if (l === undefined) yillar.set(tarih.slice(0, 4), [kayit]);
    else l.push(kayit);
  }
  return [...yillar.values()].flatMap((l) => Array.from({ length: Math.ceil(l.length / uyeSatiri) }, (_, i) => l.slice(i * uyeSatiri, (i + 1) * uyeSatiri)));
}

/** Sayımın bütün kaynakları (`kunye.source`). */
export const BUTUN_KAYNAKLAR = ["yargitay", "danistay", "emsal", "aym_norm", "aym_bb"] as const;

/**
 * `tarih`: sayım günü. `yayimla: false` verilmedikçe işaret bu sürüme çevrilir. `uyeSatiri`: liste üyesindeki en çok kayıt. `sayilan`: kararı verilmese de özette sayılmış görünecek kaynaklar; verilmezse özette yalnız
 * kararların kimliklerindeki kaynaklar vardır.
 */
export async function surumYaz(
  ab: ArsivBaglami,
  g: { surum: string; tarih?: string; kararlar: readonly (readonly [string, KararKaydi])[]; yayimla?: boolean; uyeSatiri?: number; sayilan?: readonly string[] },
): Promise<void> {
  const r2 = ab.env.ARSIV_PAKET;
  const s = bosSayim();
  const kaynaklar: Kaynaklar = {};
  for (const [kimlik, k] of g.kararlar) {
    sayimaEkle(s, kimlik, k);
    const o = (kaynaklar[kimlik.slice(0, kimlik.indexOf(":"))] ??= { adet: 0, en_eski: null, en_yeni: null });
    o.adet++;
    if (k.tarih !== null && (o.en_eski === null || k.tarih < o.en_eski)) o.en_eski = k.tarih;
    if (k.tarih !== null && (o.en_yeni === null || k.tarih > o.en_yeni)) o.en_yeni = k.tarih;
  }
  for (const kaynak of g.sayilan ?? []) kaynaklar[kaynak] ??= { adet: 1, en_eski: null, en_yeni: null };

  let madde = 0;
  await Promise.all(
    kovalaraBol(s).map(async (bolum, kova) => {
      const satirlar = new Map<string, { d: string[]; l: string[] }>();
      for (const satir of bolum.split("\n").filter((x) => x !== "")) {
        const c = satirCoz(satir);
        const m = satirlar.get(c.madde) ?? { d: [], l: [] };
        satirlar.set(c.madde, m);
        if (c.tur === "dagilim") m.d.push(satir);
        else m.l.push(...(JSON.parse(c.kayitlar) as unknown[]).map((x) => JSON.stringify(x)));
      }
      madde += satirlar.size;
      const yazici = new PaketYazici();
      const ekle = (l: readonly string[]) => yazici.ekle(l.map((x) => `${x}\n`).join(""));
      const dizin: KovaDizini = { bicim: BICIM_SURUMU, surum: g.surum, kova, maddeler: {} };
      for (const [ad, { d }] of satirlar) {
        const { ofset, uzunluk } = await ekle([...d].sort());
        dizin.maddeler[ad] = { d: [ofset, uzunluk], l: [] };
      }
      for (const [ad, { l }] of satirlar) {
        for (const uye of uyelereBol(l, g.uyeSatiri ?? 5_000)) {
          const { ofset, uzunluk } = await ekle(uye);
          const tarihler = uye.map(tarihi).filter((t) => t !== "");
          dizin.maddeler[ad]!.l.push([tarihler[0] ?? null, tarihler.at(-1) ?? null, uye.length, ofset, uzunluk] satisfies ListeUyesi);
        }
      }
      if (satirlar.size > 0) await r2.put(surumYolu(g.surum, kovaAdi(kova, "bin")), yazici.bitir()); // boş kovanın üyesi istenmez; yazıcı boş nesne de yazar
      await r2.put(surumYolu(g.surum, kovaAdi(kova, "json.gz")), await gzipJson(dizin));
    }),
  );

  const toplamlar = turToplamlari(s);
  const ozet: SurumOzeti = {
    surum: g.surum,
    bicim: BICIM_SURUMU,
    sayim_surumu: SAYIM_SURUMU,
    taban: null,
    bas: 1,
    son: g.kararlar.length,
    son_kimlik: g.kararlar.at(-1)?.[0] ?? "",
    kismi: false,
    durum: "tamam",
    sayim_tarihi: g.tarih ?? "2027-01-20",
    kunye_satiri: g.kararlar.length,
    islenen: s.islenen,
    acilamayan: 0,
    nedenler: { paket_yok: 0, uye_bozuk: 0, ozet_uyusmuyor: 0, kayit_cikarilamadi: 0 },
    kunyesiz_uye: 0,
    paket: 1,
    kaynaklar,
    sayaclar: s.sayaclar,
    tur_toplamlari: toplamlar.kararlar,
    ilk_derece_tur_toplamlari: toplamlar.ilk_derece,
    madde,
    liste_cifti: [...s.liste.values()].reduce((t, l) => t + l.length, 0),
    bayt: { okunan: 0, parca: 0, kova: 0, dizin: 0 },
    denetim: { bakilan: 0, ayni: 0, aranan: 0, farkli: [] },
  };
  await r2.put(surumYolu(g.surum, "ozet.json"), JSON.stringify(ozet));
  if (g.yayimla !== false) await isaretYaz(ab, g.surum);
}

/** İşareti çevirir; `null` yayından kaldırır. */
export async function isaretYaz(ab: ArsivBaglami, surum: string | null): Promise<void> {
  await ab.env.ARSIV_PAKET.put(GUNCEL_ANAHTARI, JSON.stringify({ surum, onceki: null, yayin: ab.saat().toISOString() } satisfies GuncelSurum));
}
