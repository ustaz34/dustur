// Reklam Kurulu metni kapalıyken (`sources/reklam.yaml` `metin: yok`) uçtan uca: araç → federasyon → GERÇEK uyarlayıcı → sahte `fetch`. Liste ve numara araması çalışır, belge hiç indirilmez, metin hiçbir yoldan
// verilmez; metin açıkken dolmuş önbellek de onu vermez. Sayfalar sentetiktir, adlar uydurmadır; ağ yok. Hâli test kurar (`yardimci/reklam-metni.ts`), yayımlanan değere bakılmaz.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import type { AracBaglami } from "../src/araclar/baglam";
import { kararGetirZarfi } from "../src/araclar/karar";
import { trKaynaginiOku } from "../src/araclar/kaynak";
import { kurumKarariAra, kurumKarariAraclariniKaydet, kurumKarariGetir } from "../src/araclar/kurum-karari";
import { topluSorguZarfi } from "../src/araclar/toplu-sorgu";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import { kaynakCagirAyrintili, type CagirManifestleri } from "../src/kaynak/cagir";
import { manifestler as paket, type Manifestler } from "../src/manifestler";
import type { CagriSonucu, TopluIs } from "../src/tipler";
import { Zarf } from "../src/zarf";
import { pdfKur, type Sayfa } from "./kaynak/pdf-kur";
import { bayt, html, sahteAg } from "./kaynak/yardimci";
import { reklamMetni } from "./yardimci/reklam-metni";
import "./yardimci/spk-metni";

const METIN = "hakkında idari para cezası verilmesine karar verilmiştir";
const yazi = (...satirlar: string[]): Sayfa => ({ metin: satirlar.map((s, i) => [50, 780 - 14 * i, s] as const) });
const bulten = (no: number): Response =>
  bayt(
    pdfKur([yazi("BASIN BÜLTENİ", "Toplantı Tarihi : 8 Ekim 2026", `Toplantı Sayısı : ${no}`, "1)", "Dosya No: 2026/1001", "Şikayet Edilen: Örnek Ticaret A.Ş.", "Şikayet Edilen Reklam: gıda takviyesi", `Değerlendirme/Karar: gıda takviyesi ${METIN}.`)], {}),
    200,
    { "content-type": "application/pdf" },
  );
const adres = (no: number): string => `/data/6a00000000000000000000b1/${no}.${no < 227 ? "doc" : "pdf"}`;
const LISTE = `<html><body>${[374, 373, 372, 371, 226].map((no) => `<p>08 Ekim 2026 tarihli ${no} Sayılı Reklam Kurulu Toplantısı Basın Bülteni için <a href="${adres(no)}">tıklayınız.</a></p>`).join("")}</body></html>`;

function duzen() {
  const kv = new Map<string, { value: string; metadata: unknown }>();
  const istekler: string[] = [];
  const saat = { now: Date.UTC(2026, 11, 25, 18, 0, 0) };
  let arkaPlan: Promise<unknown>[] = [];
  const ag = sahteAg(({ url }) => {
    const { pathname } = new URL(url);
    istekler.push(pathname);
    return pathname.startsWith("/data/") ? bulten(Number(/([0-9]+)\.[a-z]+$/.exec(pathname)![1])) : html(LISTE);
  });
  const baglam = {
    env: {
      KUNYE_KV: {
        get: async (a: string) => kv.get(a)?.value ?? null,
        getWithMetadata: async (a: string) => kv.get(a) ?? { value: null, metadata: null },
        put: async (a: string, value: string, s?: { metadata?: unknown }) => void kv.set(a, { value, metadata: s?.metadata ?? null }),
      },
      HAM: { head: async () => null, put: async () => ({}) },
    },
    get manifestler(): Manifestler {
      const m = structuredClone(paket); // metnin o anki hâliyle
      Object.assign(m.kaynaklar.reklam, { durum: "aktif", hiz: { istek: 1000, saniye: 1, eszamanli: 1 } });
      return m;
    },
    bekci: () => ({
      cagir: async (i: CagriIstegi): Promise<CagriSonucu> =>
        (await kaynakCagirAyrintili({ UA_ILETISIM: "https://ornek.test" } as never, i.kaynak, i.islem, i.govde, { fetchFn: ag.fetchFn, manifestler: baglam.manifestler as unknown as CagirManifestleri, gunluk: () => undefined })).sonuc,
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat: { simdi: () => saat.now, bekle: (_ms: number, iptal?: AbortSignal) => new Promise<void>((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true }))) },
    arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz),
    arsiv: null,
  } as unknown as AracBaglami;
  return {
    baglam,
    kv,
    saat,
    /** Arka plandaki yazmaları bekler; o ana kadar siteye giden istekleri verip sayacı sıfırlar. */
    async bitir(): Promise<string[]> {
      await Promise.all(arkaPlan);
      arkaPlan = [];
      return istekler.splice(0);
    },
  };
}
type Duzen = ReturnType<typeof duzen>;

/** Metin açıkken okunmuş ve aranmış bülten: 12 saatlik önbellekte metni, 30 günlük depoda «açılabilir» künyesi durur. Bir dakika sonra metin kapanır. */
async function acikkenDolmus(): Promise<Duzen> {
  const d = duzen();
  reklamMetni("tam");
  expect((await getir(d, { karar_id: "374", depth: "full" })).belgeler[0]!.metin).toContain(METIN);
  expect((await ara(d, { sorgu: "gıda takviyesi" })).sonuclar[0]).toHaveProperty("eslesen_bolumler");
  await d.bitir();
  expect([...d.kv.values()].filter(({ value }) => value.includes(METIN))).toHaveLength(3);
  expect(d.kv.get("k:reklam:374")!.value).toContain('"acilabilir"');
  reklamMetni("yok");
  d.saat.now += 60_000;
  return d;
}

const zarfOku = (r: { isError?: boolean; structuredContent?: unknown }): Zarf => {
  expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
  return Zarf.parse(r.structuredContent);
};
const ara = async (d: Duzen, g: Record<string, unknown> = {}): Promise<Zarf> => zarfOku(await kurumKarariAra({ kurum: "reklam", ...g }, d.baglam));
const getir = async (d: Duzen, g: Record<string, unknown>): Promise<Zarf> => zarfOku(await kurumKarariGetir({ kurum: "reklam", ...g }, d.baglam));
const toplu = async (d: Duzen, g: Record<string, unknown>): Promise<Zarf> => Zarf.parse(await topluSorguZarfi(d.baglam, g));
const indirilen = async (d: Duzen): Promise<string[]> => (await d.bitir()).filter((p) => p.startsWith("/data/"));

const NEDEN = /reklam: kararların metni şimdilik verilmiyor: kişi adlarını gizleyen adım canlı denemede bazı adları açıkta bıraktı/;
/** Metnin kendisi, bir kararın başlığı ve metni açık sanan sözler. */
const METINDEN = new RegExp(`${METIN}|2026/1001|eslesen_bolumler|ucuncu_kisi_adi_kalabilir|adı kalmış olabilir|içindekiler|bültene bakıldı|metin önbellekten`);
const metinsiz = (z: Zarf): void => {
  expect(JSON.stringify(z)).not.toMatch(METINDEN);
  expect(z.sorgu_yorumu.notlar.filter((n) => NEDEN.test(n))).toHaveLength(1);
};
const KUNYE = { kimlik: "reklam:374", sayi: "374", tarih: "2026-10-08", metin_durumu: "verilmiyor", resmi_link: `https://ticaret.gov.tr${adres(374)}` };

beforeEach(() => {
  reklamMetni("yok");
  for (const ad of ["log", "error"] as const) vi.spyOn(console, ad).mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

describe.each([
  ["önbellek boş", async () => duzen()],
  ["önbellek metin açıkken dolmuş", acikkenDolmus],
] as const)("metin kapalı, %s", (_hal, kur) => {
  test("sorgusuz liste: numara, tarih ve resmî bağlantı; tek istek listeye gider", async () => {
    const d = await kur();
    const z = await ara(d);
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 5, uyari: [], agent_action_hint: "auto_proceed" });
    expect(z.sonuclar.map((s) => (s as { sayi: string }).sayi)).toEqual(["374", "373", "372", "371", "226"]);
    expect(z.sonuclar[0]).toMatchObject(KUNYE);
    metinsiz(z);
    expect(await d.bitir()).toHaveLength(1);
  });

  test("bülten numarası araması o bülteni verir; olmayan numarada konu araması önerilmez", async () => {
    const d = await kur();
    const z = await ara(d, { sorgu: "374" });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 1, uyari: [], sonuclar: [KUNYE] });
    metinsiz(z);
    const yok = await ara(d, { sorgu: "999" });
    expect(yok).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    expect(yok.sorgu_yorumu.notlar).toContain("reklam: tek başına yazılan sayı bülten numarası sayılır");
    expect(yok.sorgu_yorumu.notlar.join("\n")).not.toContain("konu aramak için");
    expect(await indirilen(d)).toEqual([]);
  });

  test("konu aranmaz: SPK'daki gibi liste, uyarı ve not gelir; hiçbir bülten indirilmez", async () => {
    const d = await kur();
    const z = await ara(d, { sorgu: "gıda takviyesi" });
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 5, uyari: ["filtre_yok_sayildi"], agent_action_hint: "proceed_with_caveat" });
    expect(z.sorgu_yorumu.notlar).toContain("reklam: bültenlerin metni verilmiyor; konu aranmadı");
    metinsiz(z);
    const t = await toplu(d, { aramalar: [{ ad: "k", arac: "kurum_karari_ara", girdi: { kurum: "reklam", sorgu: "gıda takviyesi" } }] });
    expect(t).toMatchObject({ durum: "sonuc_var", kalanlar: null, dokum: { tam: 1, yarim: 0, yapilamayan: 0 } });
    expect(t.dokum!.satirlar.join("\n")).toContain("konu aranmadı, yalnız bülten listesi verildi");
    expect(JSON.stringify(t.dokum)).not.toMatch(/arandı|eşleşme/);
    metinsiz(t);
    expect(await indirilen(d)).toEqual([]);
  });

  test.each([
    ["kurum_karari_getir", (d: Duzen, ek: object) => getir(d, { karar_id: "374", ...ek })],
    ["karar_getir (kimlik)", (d: Duzen, ek: object) => kararGetirZarfi(d.baglam, { kimlik: "reklam:374", ...ek })],
    ["karar_getir (tr_uri)", (d: Duzen, ek: object) => kararGetirZarfi(d.baglam, { tr_uri: "tr://kurul/reklam/374", ...ek })],
    ["resources/read", (d: Duzen) => trKaynaginiOku("tr://kurul/reklam/374", d.baglam)],
  ] as const)("%s: künye, resmî bağlantı ve neden; bülten indirilmez", async (_ad, ac) => {
    const d = await kur();
    for (const ek of [{}, { depth: "full" }, { depth: "skeleton" }, { sorgu: "gıda takviyesi" }]) {
      const z = await ac(d, ek);
      expect(z, JSON.stringify(ek)).toMatchObject({ durum: "sonuc_var", sebep: null, belgeler: [], sonuclar: [KUNYE] });
      expect(z.sorgu_yorumu.notlar).toContain("metni verilmiyor; resmî bağlantıdan açın");
      metinsiz(z);
    }
    expect(await indirilen(d)).toEqual([]);
  });

  test("toplu_sorgu'nun belgesi bitmiş iştir; neden çağrının notlarında bir kez yazar", async () => {
    const d = await kur();
    const z = await toplu(d, { belgeler: [{ ad: "b", kimlik: "reklam:374" }, { ad: "c", tr_uri: "tr://kurul/reklam/373" }] });
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], kalanlar: null, dokum: { istenen: 2, tam: 2, yarim: 0, yapilamayan: 0 } });
    const [b, c] = z.sonuclar as TopluIs[];
    expect(b).toMatchObject({ ad: "b", kosu: "tam", kayitlar: [KUNYE], belge_sirasi: null });
    expect(z.dokum!.satirlar.join("\n")).toContain("metni verilmiyor, resmî bağlantısı satırında");
    for (const is of [b!, c!]) expect(is.notlar.join("\n")).not.toMatch(NEDEN);
    metinsiz(z);
    expect(await indirilen(d)).toEqual([]);
  });
});

test("metin açıkken alınmış devam imleci kapanınca metin getirmez", async () => {
  const d = duzen();
  reklamMetni("tam");
  const devam_imleci = (await getir(d, { karar_id: "374", depth: "full", max_tokens: 20 })).belgeler[0]!.devam_imleci;
  expect(devam_imleci).toEqual(expect.any(String));
  await d.bitir();
  reklamMetni("yok");
  const z = await getir(d, { karar_id: "374", depth: "full", max_tokens: 20, devam_imleci });
  expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [KUNYE] });
  metinsiz(z);
  expect(await indirilen(d)).toEqual([]);
});

test("metin yeniden açılınca depodaki «verilmiyor» künyesi onu kapalı tutmaz", async () => {
  const d = duzen();
  await getir(d, { karar_id: "374" });
  await d.bitir();
  expect(d.kv.get("k:reklam:374")!.value).toContain('"verilmiyor"');
  reklamMetni("tam");
  const z = await getir(d, { karar_id: "374", depth: "full" });
  expect(z.belgeler[0]!.metin).toContain(METIN);
  expect(z.uyari).toContain("ucuncu_kisi_adi_kalabilir");
  expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/verilmiyor/);
});

describe("araç açıklamaları manifestteki hâli anlatır", () => {
  const tanimlar = (metin: "tam" | "yok"): Record<string, string> => {
    reklamMetni(metin);
    const araclar: Record<string, string> = {};
    const kayit = (ad: string, t: { description: string; inputSchema: z.ZodType }): void => {
      expect([...t.description].length, ad).toBeLessThanOrEqual(2_048);
      araclar[ad] = `${t.description}\n${JSON.stringify(z.toJSONSchema(t.inputSchema))}`; // alanların açıklamaları da
    };
    kurumKarariAraclariniKaydet({ registerTool: kayit } as never, duzen().baglam);
    return araclar;
  };
  const ACIK_SOZLERI = /en yeni üç bültenin|eslesen_bolumler|\[taraf\]|içindekiler|onlarca karar taşır|eşleşen kararların/;

  test("kapalıyken konu arandığını ya da metin geldiğini söylemez", () => {
    const { kurum_karari_ara: arama, kurum_karari_getir: okuma } = tanimlar("yok");
    expect(arama).toContain("reklam ve spk bülteninin metni verilmez: konu aranmaz, bülten listesi ve resmî bağlantı döner. rekabet'te sorgu");
    expect(okuma).toContain("reklam ve spk bülteninin metni verilmez: künye ve resmî bağlantı döner. rekabet kararı");
    for (const a of [arama, okuma]) expect(a).not.toMatch(ACIK_SOZLERI);
  });

  test("açıkken eski sözler durur", () => {
    for (const a of Object.values(tanimlar("tam"))) {
      expect(a).toMatch(ACIK_SOZLERI);
      expect(a).not.toContain("reklam ve spk bülteninin");
    }
  });
});
