// Hiçbir araç yanıtı istemcinin sınırını aşmaz, kesilen metin bunu sözle söyler (Tur 33). Düz Node, sahte Bedesten, ağ yok; metinler sentetiktir.

import { describe, expect, test } from "vitest";

import { kararGetirAraci, kararGetirZarfi } from "../src/araclar/karar";
import { mevzuatGetir } from "../src/araclar/mevzuat";
import { trKaynaginiOku } from "../src/araclar/kaynak";
import { zarfKur, zarfSonucu } from "../src/araclar/ortak";
import type { CagriIstegi } from "../src/bekci";
import type { FederasyonBaglami, FederasyonManifestleri } from "../src/federasyon";
import { sha256Hex } from "../src/ozet";
import type { Belge as BelgeTuru, CagriSonucu, Sonuc } from "../src/tipler";
import { ARAC_YANITI_AZAMI } from "../src/yanit-boyu";
import { Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";
import { belge as mevzuat, kunyeler } from "./sahte-mevzuat";

/** `boy` karakterlik metin: numaralı paragraflar. `kacisli`: tırnak, ters bölü ve satır sonu çoktur (JSON'da uzar). */
const uzunMetin = (boy: number, kacisli = false): string => {
  let m = "";
  for (let i = 1; m.length < boy; i++) m += kacisli ? `"${i}"\n\\\n"a"\n\n` : `${i}. paragraf: kira bedelinin tespitine ilişkin açıklama sürmektedir.\n\n`;
  return m.slice(0, boy).trimEnd() + ".";
};

const belgeSonucu = async (metin: string, kunye: Sonuc | null = null): Promise<CagriSonucu> => {
  const veri: BelgeTuru = { kunye, mime: "text/plain", metin, ham_sha256: await sha256Hex(new TextEncoder().encode(metin)), ham_b64: null, uyarilar: [] };
  return { tamam: true, veri };
};

function baglam(yanitlar: Record<string, CagriSonucu>): FederasyonBaglami {
  return {
    env: { KUNYE_KV: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }), put: async () => undefined } as unknown as KVNamespace, HAM: { head: async () => ({}), put: async () => ({}) } as unknown as R2Bucket },
    manifestler: aktifJson as unknown as FederasyonManifestleri,
    bekci: () => ({
      cagir: async (istek: CagriIstegi) => yanitlar[istek.islem] ?? ({ tamam: false, sebep: "http_404", ayrinti: "belge_servisi" } as CagriSonucu),
      durum: async () => ({ devre: "kapali", son_kanarya: {} }),
    }),
  };
}

const KARAR_KUNYESI = {
  tip: "karar", kaynak: "yargitay", kimlik: "yargitay:U1", tur: "YARGITAY", mahkeme: "Yargıtay", daire: "3. Hukuk Dairesi", esas_no: "2024/1", karar_no: "2025/2", karar_tarihi: "2025-06-03",
  resmi_link: "https://ornek.invalid/U1", tr_uri: null, ilk_derece_kaynagi: null, alt_mahkeme: null, es_kimlikler: [], validity_signal: null, bayatlik: null, consensus_signal: null,
} as Sonuc;

type Arac = (girdi: unknown, ctx: FederasyonBaglami) => Promise<{ content: { type: string; text?: string }[]; isError?: boolean }>;
const calistir = async (arac: Arac, ctx: FederasyonBaglami, girdi: Record<string, unknown>): Promise<{ boy: number; zarf: Zarf }> => {
  const s = await arac(girdi, ctx);
  const metin = s.content[0]!.text!;
  expect(s.isError, metin).toBeUndefined();
  return { boy: metin.length, zarf: Zarf.parse(JSON.parse(metin)) };
};

const kararla = async (metin: string) => baglam({ getir: await belgeSonucu(metin, KARAR_KUNYESI) });
const kanunla = async (metin: string, gerekce = "Gerekçe.") => {
  const kayitlar = kunyeler([{ ...mevzuat("6098", "TÜRK BORÇLAR KANUNU"), gerekce_id: "G1" }]);
  return baglam({ mevzuat_ara: { tamam: true, veri: { ogeler: kayitlar, toplam: 1, uyarilar: [] } }, mevzuat_metni: await belgeSonucu(metin), gerekce_getir: await belgeSonucu(gerekce) });
};

const kesikNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => /metin bitmedi|metnin sonu/.test(n));

/** `sira`daki belgeyi imleçle sonuna kadar okur; her yanıt sınırın altında olmalı. */
async function sayfalar(arac: Arac, ctx: FederasyonBaglami, girdi: Record<string, unknown>, ek: Record<string, unknown> = {}): Promise<{ metin: string; ilk: Zarf; son: Zarf; adet: number }> {
  let { boy, zarf } = await calistir(arac, ctx, girdi);
  expect(boy).toBeLessThanOrEqual(ARAC_YANITI_AZAMI);
  const ilk = zarf;
  let metin = zarf.belgeler[0]!.metin;
  let adet = 1;
  while (zarf.belgeler[0]!.devam_imleci !== null) {
    ({ boy, zarf } = await calistir(arac, ctx, { ...girdi, ...ek, devam_imleci: zarf.belgeler[0]!.devam_imleci }));
    expect(boy).toBeLessThanOrEqual(ARAC_YANITI_AZAMI);
    metin += zarf.belgeler[0]!.metin;
    expect(++adet).toBeLessThan(40);
  }
  return { metin, ilk, son: zarf, adet };
}

describe.each([
  ["karar_getir", async (m: string) => ({ arac: kararGetirAraci as Arac, ctx: await kararla(m), girdi: { kimlik: "yargitay:U1", depth: "full" } as Record<string, unknown> }), "sorgu"],
  ["mevzuat_getir", async (m: string) => ({ arac: mevzuatGetir as Arac, ctx: await kanunla(m), girdi: { mevzuat_no: "6098", depth: "full" } as Record<string, unknown> }), "madde"],
])("%s: uzun metin", (_ad, kur, oneri) => {
  test.each([
    ["max_tokens yok", false, {}],
    ["max_tokens 20000", false, { max_tokens: 20_000 }],
    ["tırnağı ve satır sonu çok metin", true, {}],
  ])("sayfa sayfa gelir, not söyler, sayfalar birleşince özgün metindir (%s)", async (_b, kacisli, ek) => {
    const ozgun = uzunMetin(200_000, kacisli);
    const { arac, ctx, girdi } = await kur(ozgun);
    const { metin, ilk, son, adet } = await sayfalar(arac, ctx, { ...girdi, ...ek });
    expect(metin).toBe(ozgun);
    expect(adet).toBeGreaterThan(3);
    const [ilkNot] = kesikNotlari(ilk);
    expect(ilkNot).toContain("metin bitmedi");
    expect(ilk.sorgu_yorumu.notlar[0]).toBe(ilkNot);
    expect(ilkNot).toContain(`${ozgun.length} karakter`);
    expect(ilkNot).toContain(`1–${ilk.belgeler[0]!.metin.length}.`);
    expect(ilkNot).toContain("devam_imleci");
    expect(ilkNot).toContain(oneri);
    const sonNot = kesikNotlari(son);
    expect(sonNot).toHaveLength(1);
    expect(sonNot[0]).toContain("metnin sonu");
    expect(sonNot[0]).toContain(`–${ozgun.length}.`);
  });

  test("kısa metinde not yoktur", async () => {
    const { arac, ctx, girdi } = await kur("MADDE 1- Kısa metin.");
    const { zarf } = await calistir(arac, ctx, girdi);
    expect(zarf.belgeler[0]!.metin).toBe("MADDE 1- Kısa metin.");
    expect(zarf.belgeler[0]!.devam_imleci).toBeNull();
    expect(kesikNotlari(zarf)).toEqual([]);
  });
});

test("karar_getir önerisinde madde alanı yoktur", async () => {
  const { zarf } = await calistir(kararGetirAraci as Arac, await kararla(uzunMetin(100_000)), { kimlik: "yargitay:U1", depth: "full" });
  expect(kesikNotlari(zarf)[0]).not.toContain("madde");
});

test("mevzuat_getir + gerekçe: iki uzun belge birlikte sınırın altında; her birinin notu kendi devamını söyler", async () => {
  const [kanun, gerekce] = [uzunMetin(150_000), uzunMetin(120_000, true)];
  const ctx = await kanunla(kanun, gerekce);
  const girdi = { mevzuat_no: "6098", depth: "full", gerekce: true };
  const { boy, zarf } = await calistir(mevzuatGetir as Arac, ctx, girdi);
  expect(boy).toBeLessThanOrEqual(ARAC_YANITI_AZAMI);
  expect(zarf.belgeler).toHaveLength(2);
  const notlar = kesikNotlari(zarf);
  expect(notlar).toHaveLength(2);
  expect(notlar[0]).toContain("gerekce yazmadan");
  expect(notlar[1]).toContain("gerekce=true");
  let metin = zarf.belgeler[1]!.metin;
  let imlec = zarf.belgeler[1]!.devam_imleci;
  while (imlec !== null) {
    const s = await calistir(mevzuatGetir as Arac, ctx, { ...girdi, devam_imleci: imlec });
    expect(s.boy).toBeLessThanOrEqual(ARAC_YANITI_AZAMI);
    metin += s.zarf.belgeler[0]!.metin;
    imlec = s.zarf.belgeler[0]!.devam_imleci;
  }
  expect(metin).toBe(gerekce);
});

test("toplu çağrının payı (gorunumAzami) eskisi gibidir: uzunluk notu eklenmez", async () => {
  const ctx = { ...(await kararla(uzunMetin(100_000))), gorunumAzami: 5_000 };
  const z = await kararGetirZarfi(ctx, { kimlik: "yargitay:U1", depth: "full" });
  expect(z.belgeler[0]!.devam_imleci).not.toBeNull();
  expect(kesikNotlari(z)).toEqual([]);
});

test("son güvence: sınırı aşan zarf sessiz geçmez, içerik de atılmaz", () => {
  const zarf = zarfKur({ durum: "sonuc_var", kaynaklarDurumu: [{ kaynak: "uyum", durum: "tamam" }], sorgu: {}, notlar: ["x".repeat(60_000)], toplam: 1, belgeler: [{ kunye: null, mime: "text/plain", metin: "m", token_tahmini: 1, devam_imleci: null, rol: "ana" }], simdi: 0 });
  const s = zarfSonucu(zarf);
  const yazi = (s.content[0] as { text: string }).text;
  const z = JSON.parse(yazi) as Zarf;
  expect(z.uyari).toContain("yanit_hedefi_asildi");
  expect(z.sorgu_yorumu.notlar[0]).toContain("yanit_hedefi_asildi");
  expect(z.belgeler).toHaveLength(1);
  expect(s.isError).toBeUndefined();
});

test("tr:// kaynak okuması: kesilen metin devamının hangi araçtan okunacağını söyler", async () => {
  const z = await trKaynaginiOku("tr://kanun/6098", await kanunla(uzunMetin(100_000)));
  expect(z.belgeler[0]!.devam_imleci).not.toBeNull();
  expect(kesikNotlari(z)).toHaveLength(1);
  expect(z.sorgu_yorumu.notlar.join()).toContain('mevzuat_getir aracını bu tr_uri, depth="full" ve devam_imleci ile çağırın');
});
