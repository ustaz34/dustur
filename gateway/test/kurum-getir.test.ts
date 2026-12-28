// Kurum belgesini kimlikle getirme (Tur 13, Görev 7): künye deposu → liste → belge. Düz Node; bekçi, saat, KV ve R2 sahtedir, bütün veri uydurmadır.

import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { kararGetirZarfi } from "../src/araclar/karar";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { kararGetir, kurumBelgesiGetir, kvkkKarariGetir, tekCagri, yeniButce, type FederasyonBaglami, type FederasyonManifestleri, type TekSonuc } from "../src/federasyon";
import { GirdiHatasi } from "../src/girdi-hatasi";
import { YANIT_OMRU_SN, YANIT_SURUMU, yanitOnbellegi } from "../src/kaynak-onbellek";
import { depoKunyesi, kunyeKaydet } from "../src/kunye-onbellek";
import { kurumMetni, type Cagir } from "../src/kurum-getir";
import { kurumKimligiCoz, type KurumKimligi, type ListeBelgeAyari, type ListeKurumu } from "../src/kurumlar";
import { manifestler as gercekManifestler } from "../src/manifestler";
import { sha256Hex } from "../src/ozet";
import { Sonuc, type Belge, type CagriSonucu, type Kunye, type Sebep } from "../src/tipler";
import { Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";

// --- sahte altyapı ---------------------------------------------------------------------------------------------------------

const SAAT0 = Date.UTC(2026, 11, 24, 6, 5, 9); // 24.12.2026 09:05 İstanbul

class SahteSaat implements Saat {
  now = SAAT0;
  simdi(): number {
    return this.now;
  }
  /** Süre kendiliğinden dolmaz: bekleyiş yalnız iptalle biter, bütçenin bitişi `now` ile denenir. */
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true })));
  }
}

class SahteKV {
  depo = new Map<string, { deger: string; metadata: unknown; ttl: number | undefined }>();
  async get(anahtar: string): Promise<string | null> {
    return this.depo.get(anahtar)?.deger ?? null;
  }
  async getWithMetadata(anahtar: string): Promise<{ value: string | null; metadata: unknown }> {
    const k = this.depo.get(anahtar);
    return { value: k?.deger ?? null, metadata: k?.metadata ?? null };
  }
  async put(anahtar: string, deger: string, secenek?: { metadata?: unknown; expirationTtl?: number }): Promise<void> {
    this.depo.set(anahtar, { deger, metadata: secenek?.metadata ?? null, ttl: secenek?.expirationTtl });
  }
  /** Yanıt önbelleğinin kayıtları (`y…`). */
  get yanitlar(): string[] {
    return [...this.depo.keys()].filter((k) => k.startsWith("y"));
  }
}

type Yanit = CagriSonucu | ((govde: Record<string, unknown>) => CagriSonucu | Promise<CagriSonucu>);

function duzen(manifestler: FederasyonManifestleri) {
  const saat = new SahteSaat();
  const kv = new SahteKV();
  const r2: string[] = [];
  const yanitlar = new Map<string, Yanit>();
  const istekler: [string, Record<string, unknown>][] = [];
  let arkaPlan: Promise<unknown>[] = [];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: kv as unknown as KVNamespace, HAM: { head: async () => null, put: async (anahtar: string) => (r2.push(anahtar), {}) } as unknown as R2Bucket },
    manifestler,
    bekci: () => ({
      cagir: async ({ kaynak, islem, govde }: CagriIstegi): Promise<CagriSonucu> => {
        const g = govde as Record<string, unknown>;
        istekler.push([`${kaynak}.${islem}`, g]);
        const y = yanitlar.get(`${kaynak}.${islem}`);
        if (y === undefined) throw new Error("beklenmeyen istek");
        return typeof y === "function" ? y(g) : y;
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    }),
    saat,
    arkaPlan: (soz) => void arkaPlan.push(soz),
    arsiv: null,
  };
  return {
    ctx,
    saat,
    kv,
    r2,
    istekler,
    yanit(istek: string, y: Yanit): void {
      yanitlar.set(istek, y);
    },
    /** Arka plandaki yazmaları bekler; o ana kadarki istekleri verip sayacı sıfırlar. */
    async bitir(): Promise<[string, Record<string, unknown>][]> {
      await Promise.all(arkaPlan);
      arkaPlan = [];
      return istekler.splice(0);
    },
  };
}
type Duzen = ReturnType<typeof duzen>;

// --- veri üreticileri ------------------------------------------------------------------------------------------------------

const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;
const kararKunyesi = (ek: Partial<Kunye> & Pick<Kunye, "kaynak" | "kimlik" | "tur" | "resmi_link" | "tr_uri">): Kunye => ({
  tip: "karar",
  mahkeme: "Örnek Kurul",
  daire: null,
  esas_no: "",
  karar_no: "",
  karar_tarihi: "2026-10-08",
  ilk_derece_kaynagi: null,
  alt_mahkeme: null,
  es_kimlikler: [],
  ...AYRILMIS,
  ...ek,
});

const liste = (ogeler: Sonuc[], { toplam = ogeler.length, uyarilar = [] }: { toplam?: number; uyarilar?: string[] } = {}): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
async function belge(metin: string, ek: Partial<Belge> = {}): Promise<CagriSonucu> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  return { tamam: true, veri: { kunye: null, mime: "application/pdf", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [], ...ek } };
}

let gunluk: MockInstance<typeof console.log>;
let hataGunlugu: MockInstance<typeof console.error>;
beforeEach(() => {
  gunluk = vi.spyOn(console, "log").mockImplementation(() => undefined);
  hataGunlugu = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// --- değişmeyen zincirler ----------------------------------------------------------------------------------------------------

/**
 * KVKK ve mahkeme zinciri, üç kurum bağlanmadan önceki kodla (`967d12c2`) üretilen yanıtlarla bayt bayt aynıdır. Özet zarfın, belgenin, giden isteklerin ve KV kayıtlarının JSON'undandır;
 * tutmazsa hata iletisi o JSON'u gösterir.
 */
describe("kvkk_ve_mahkeme_zinciri_bayt_bayt_ayni", () => {
  const KVKK_KUNYE = kararKunyesi({ kaynak: "kvkk", kimlik: "kvkk:2024-2196", tur: "KVKK_KURUL_KARARI", karar_no: "2024/2196", resmi_link: "https://www.kvkk.gov.tr/Icerik/8870/2024-2196", tr_uri: "tr://kurul/kvkk/2024-2196" });
  const MEVZUAT: Sonuc = {
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: "bedesten_mevzuat:1",
    mevzuat_no: "6098",
    ad: "ÖRNEK KANUN",
    tur: "KANUN",
    tertip: "5",
    rg_tarihi: "2011-02-04",
    rg_sayisi: "27836",
    gerekce_id: null,
    resmi_link: "https://mevzuat.invalid/1",
    tr_uri: "tr://kanun/6098",
    ...AYRILMIS,
  };
  const manifestler = () => ({ kaynaklar: { ...structuredClone(aktifJson).kaynaklar, kvkk: structuredClone(gercekManifestler.kaynaklar.kvkk) } }) as unknown as FederasyonManifestleri;
  const kvkkBelgesi = () => belge("Kurul karar özeti.", { kunye: KVKK_KUNYE });
  /** Aynı önbellekle iki kez çağırır: ikincisi saklandıysa kaynağa gitmez. */
  const ikiKez = async (d: Duzen, kaynak: string, islem: string, govde: Record<string, unknown>): Promise<unknown[]> => {
    const sonuclar: unknown[] = [];
    for (let i = 0; i < 2; i++) {
      const ctx = { ...d.ctx, yanitOnbellegi: yanitOnbellegi() };
      const butce = yeniButce(ctx);
      sonuclar.push(await tekCagri(ctx, butce, kaynak, islem, govde));
      butce.birak();
      sonuclar.push(await d.bitir());
      d.saat.now += 60_000;
    }
    return sonuclar;
  };

  const satirlar: [string, string, (d: Duzen) => Promise<unknown>][] = [
    ["kvkk, numarayla", "fdeae23c93fa915f", async (d) => (d.yanit("kvkk.getir", await kvkkBelgesi()), kvkkKarariGetir(d.ctx, { tur: "karar", karar: { yil: 2024, sira: 2196 } }, { kurum: "kvkk", karar_id: "2024/2196" }))],
    ["kvkk, karar_getir adresiyle", "3619c82b4e1779c9", async (d) => (d.yanit("kvkk.getir", await kvkkBelgesi()), kararGetir(d.ctx, { tr_uri: "tr://kurul/kvkk/2024-2196" }))],
    ["kvkk, numarası okunamayan kayıt", "1eec5560a1412311", (d) => kararGetir(d.ctx, { kimlik: "kvkk:s999" })],
    ["kvkk, kaynak hatası", "27c2e39e9a2859ce", (d) => (d.yanit("kvkk.getir", hata("tls", "kopru_tls")), kararGetir(d.ctx, { kimlik: "kvkk:2024-2196" }))],
    ["kvkk, önbellek açıkken de saklanmaz", "80e5d9e4d1a4c2f9", async (d) => (d.yanit("kvkk.getir", await kvkkBelgesi()), ikiKez(d, "kvkk", "getir", { karar_no: "2024/2196" }))],
    ["bedesten, karar metni", "34e7ffc8cd0327e8", async (d) => (d.yanit("bedesten.getir", await belge("Karar metni.")), kararGetir(d.ctx, { kimlik: "bedesten:B1" }))],
    ["bedesten, metin servisi 404", "ef3c50a67da0acc2", (d) => (d.yanit("bedesten.getir", hata("http_404")), kararGetir(d.ctx, { kimlik: "bedesten:B1" }))],
    ["bedesten, karar metni saklanmaz", "1043c87b0e5be53c", async (d) => (d.yanit("bedesten.getir", await belge("Karar metni.")), ikiKez(d, "bedesten", "getir", { document_id: "B1" }))],
    ["bedesten, kanun metni saklanır", "5799351c3212d63d", async (d) => (d.yanit("bedesten.mevzuat_metni", await belge("MADDE 1 – (1) Örnek hüküm.")), ikiKez(d, "bedesten", "mevzuat_metni", { mevzuat_id: "1" }))],
    ["bedesten, uyarılı kanun listesi saklanır", "26d2c7e48f00a2ec", (d) => (d.yanit("bedesten.mevzuat_ara", liste([MEVZUAT], { uyarilar: ["tertip_bilinmiyor"] })), ikiKez(d, "bedesten", "mevzuat_ara", { mevzuat_no: "6098", sayfa: 1, boyut: 20 }))],
    ["bedesten, kesik kanun listesi saklanmaz", "6ea2482856f6a66d", (d) => (d.yanit("bedesten.mevzuat_ara", liste([MEVZUAT], { toplam: 2 })), ikiKez(d, "bedesten", "mevzuat_ara", { mevzuat_no: "6098", sayfa: 1, boyut: 20 }))],
    // İleti Tur 17'de bilerek değişti: kurum kimliğini sayar, kapalı kaynağı önermez (sözü `federasyon.test.ts`te).
    ["tanınmayan kimlik", "21d02800c6f9a45b", (d) => kararGetir(d.ctx, { kimlik: "baska:1" }).catch((e: Error) => `${e.name}: ${e.message}`)],
  ];
  test.each(satirlar)("%s", async (_ad, beklenen, calistir) => {
    const d = duzen(manifestler());
    const sonuc = await calistir(d);
    const istekler = await d.bitir();
    const kayitlar = [...d.kv.depo].map(([anahtar, k]) => [anahtar.replace(`y${YANIT_SURUMU}:`, "y1:"), k.deger, k.ttl, anahtar.startsWith("y") ? k.metadata : null]); // künyenin yazım zamanı gerçek saattendir; `y1`: önbelleğin sürümü içeriği değiştirmez
    const json = JSON.stringify({ sonuc, istekler, kayitlar, r2: d.r2 });
    expect((await sha256Hex(json)).slice(0, 16), json).toBe(beklenen);
  });
});

// --- üç kurumun verisi -------------------------------------------------------------------------------------------------------

const ORTAK_AYAR = {
  tur: "liste_belge", sayfa_parametresi: null, sayfa_satiri: null, baglanti: "x", alanlar: { sayi: "x", esas: null, tarih: "x", konu: null }, arama: null, metin: "tam",
  tanim: "örnek", tip: "kurum_belgesi", sinif: "karar", alinan: null, kimlik_kalibi: null, numara_uzakligi: 120, belge: null, sabit_not: null,
} as const;
type IlkDilim = "reklam" | "spk" | "rekabet";
const AYARLAR: Record<IlkDilim, ListeBelgeAyari> = {
  reklam: { ...ORTAK_AYAR, kurum: "Reklam Kurulu", belge_turu: "REKLAM_KURULU_BULTENI", baslik: "{sayi} sayılı bülten", adres: "https://ticaret.gov.tr/ornek-liste", izinli_basliklar: [] },
  spk: { ...ORTAK_AYAR, kurum: "Sermaye Piyasası Kurulu", belge_turu: "SPK_BULTENI", baslik: "{sayi} sayılı bülten", adres: "https://spk.gov.tr/ornek-liste/{yil}", sayfa_parametresi: "s", sayfa_satiri: 30, metin: "izinli_bolumler", izinli_basliklar: ["ÖRNEK"] },
  rekabet: { ...ORTAK_AYAR, kurum: "Rekabet Kurumu", belge_turu: "REKABET_KURULU_KARARI", baslik: "{sayi} sayılı karar", adres: "https://www.rekabet.gov.tr/ornek-liste", sayfa_satiri: 10, arama: { yontem: "get", metin: "m", baslik: "b", sayi: "n", sabit: {} }, izinli_basliklar: [] },
};
const UUID = "0a1b2c3d-1111-2222-3333-444455556666";
const REKABET_ADRESI = `https://www.rekabet.gov.tr/Karar?kararId=${UUID}`;
/** Adres yüzde kodlanmış gelir ve olduğu gibi gider. */
const belgeAdresi = (kurum: "reklam" | "spk", sayi: string): string => `https://${kurum === "reklam" ? "ticaret" : "spk"}.gov.tr/data/%C3%B6rnek%20${sayi.replace("/", "-")}.pdf`;
const bulten = (kurum: "reklam" | "spk", sayi: string, ek: Record<string, unknown> = {}): Sonuc =>
  Sonuc.parse({
    tip: "kurum_belgesi",
    kaynak: kurum,
    kimlik: `${kurum}:${sayi.replace("/", "-")}`,
    kurum: AYARLAR[kurum].kurum,
    tur: AYARLAR[kurum].belge_turu,
    sayi,
    tarih: "2026-10-08",
    baslik: `${sayi} sayılı bülten`,
    metin_durumu: kurum === "reklam" ? "acilabilir" : "izinli_bolumler",
    resmi_link: belgeAdresi(kurum, sayi),
    tr_uri: `tr://kurul/${kurum}/${sayi.replace("/", "-")}`,
    ...ek,
  });
const rekabetKarari = (ek: Partial<Kunye> = {}): Kunye =>
  kararKunyesi({ kaynak: "rekabet", kimlik: "rekabet:26-32-939-397", tur: "REKABET_KURULU_KARARI", karar_no: "26-32/939-397", resmi_link: REKABET_ADRESI, tr_uri: "tr://kurul/rekabet/26-32-939-397", ...ek });
const hedefi = (kurum: ListeKurumu, girdi: string): KurumKimligi => kurumKimligiCoz(kurum, girdi)!;
const inen = (bas: number, son: number): number[] => Array.from({ length: bas - son + 1 }, (_, i) => bas - i);
const spkSatirlari = new Map<number, Sonuc>();
/** 2026 yılının `n` numaralı bülteni; tarama testleri aynı satırları on binlerce kez ister. */
const spkSatiri = (n: number): Sonuc => spkSatirlari.get(n) ?? spkSatirlari.set(n, bulten("spk", `2026/${n}`)).get(n)!;
/** SPK'nın `enBuyuk` bülteni olan yılının bir sayfası (yeni önce, 30'ar). */
const spkSayfasi = (enBuyuk: number, sayfa: number): Sonuc[] => {
  const bas = enBuyuk - (sayfa - 1) * 30;
  return Array.from({ length: Math.max(0, Math.min(30, bas)) }, (_, i) => spkSatiri(bas - i));
};

const OKUNAMADI = "metni okunamadı; resmî bağlantıdan açın";
const NUMARASIZ = "metni okunamadı: belgenin numarası resimde kalmış olabilir ya da bağlantı başka bir belgeyi açıyor; resmî bağlantıdan açın";
const VERILMIYOR = "metni verilmiyor; resmî bağlantıdan açın";

// --- zincir (saf) ------------------------------------------------------------------------------------------------------------

describe("kurumMetni", () => {
  const ara = (ogeler: Sonuc[], alinma?: number): TekSonuc => ({ tamam: true, islem: "ara", veri: { ogeler, toplam: ogeler.length, uyarilar: [] }, ...(alinma === undefined ? {} : { alinma }) });
  const metinli = (ek: Partial<Belge> = {}): TekSonuc => ({ tamam: true, islem: "getir", veri: { kunye: null, mime: "application/pdf", metin: "## Örnek\nMetin.", ham_sha256: "0".repeat(64), ham_b64: null, uyarilar: [], ...ek } });
  const ONBELLEKTEN = SAAT0;
  const OTESI: TekSonuc = { tamam: false, sebep: "http_400", ayrinti: "sayfa_toplamin_otesinde" };
  /** Verilen numaraları (azalan sırada) 30'ar satırlık sayfalara böler; son sayfadan sonrası sitede yoktur. */
  const spkListesi = (siralar: readonly number[], sayfa: number, alinma?: number): TekSonuc => {
    const dilim = siralar.slice((sayfa - 1) * 30, sayfa * 30);
    return dilim.length === 0 ? OTESI : ara(dilim.map(spkSatiri), alinma);
  };
  /** 92…1 arasından `eksik` kadar numara atılmış liste; tohum aynıysa liste de aynıdır. */
  const eksikliListe = (eksik: number, tohum: number): number[] => {
    const siralar = Array.from({ length: 92 }, (_, i) => 92 - i);
    for (let i = 0, x = tohum; i < eksik; i++) {
      x = (x * 1103515245 + 12345) % 2147483648;
      siralar.splice(x % siralar.length, 1);
    }
    return siralar;
  };
  const sayfasi = (g: Record<string, unknown>): number => (g["sayfa"] as number | undefined) ?? 1;
  const yenidenSorun = (sayfa: number): string => `yeniden sorun ya da resmî listeden bakın: https://spk.gov.tr/ornek-liste/2026${sayfa === 1 ? "" : `?s=${sayfa}`}`;

  type Islev = (govde: Record<string, unknown>) => TekSonuc;
  /** `ara`: önbellekli yol; `canli`: önbelleksiz yol. İstekler sırasıyla yazılır, canlı istek `!` taşır. */
  async function kos(hedef: KurumKimligi, o: { depo?: Sonuc; ara?: Islev; canli?: Islev; getir?: TekSonuc | Islev; ayar?: Partial<ListeBelgeAyari> }) {
    const istekler: [string, Record<string, unknown>][] = [];
    const yok: Islev = () => {
      throw new Error("beklenmeyen istek");
    };
    const yol =
      (isaret: string, liste: Islev): Cagir =>
      async (islem, govde) => {
        istekler.push([`${islem}${isaret}`, govde]);
        if (islem === "ara") return liste(govde);
        return typeof o.getir === "function" ? o.getir(govde) : (o.getir ?? yok(govde));
      };
    const sonuc = await kurumMetni(hedef, { ...AYARLAR[hedef.kurum as IlkDilim], ...o.ayar }, { sor: yol("", o.ara ?? yok), canliSor: yol("!", o.canli ?? yok), kunyeBul: async (kimlik) => (o.depo !== undefined && "kimlik" in o.depo && o.depo.kimlik === kimlik ? o.depo : null) });
    return { sonuc, istekler };
  }

  test("kunye_varsa_liste_istenmez", async () => {
    const kunye = bulten("reklam", "374");
    const { sonuc, istekler } = await kos(hedefi("reklam", "374"), { depo: kunye, getir: metinli() });
    expect(istekler).toEqual([["getir", { adres: belgeAdresi("reklam", "374"), sayi: "374" }]]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye, belge: { metin: "## Örnek\nMetin." } });
  });

  test.each<[ListeKurumu, string, Record<string, unknown>, Sonuc, Record<string, unknown>]>([
    ["reklam", "374", {}, bulten("reklam", "374"), { adres: belgeAdresi("reklam", "374"), sayi: "374" }],
    ["spk", "2026/92", { yil: 2026 }, bulten("spk", "2026/92"), { adres: belgeAdresi("spk", "2026/92"), sayi: "2026/92" }],
    ["rekabet", "26-32/939-397", { sayi: "26-32/939-397" }, rekabetKarari(), { adres: REKABET_ADRESI, sayi: "26-32/939-397" }],
  ])("kunye_yoksa_liste_sonra_belge: %s", async (kurum, no, liste, kunye, belgeGovdesi) => {
    const { sonuc, istekler } = await kos(hedefi(kurum, no), { ara: () => ara([kunye]), getir: metinli() });
    expect(istekler).toEqual([["ara", liste], ["getir", belgeGovdesi]]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye });
  });

  test("belgeden okunan künye listedekinin önüne geçer", async () => {
    const kunye = rekabetKarari({ karar_tarihi: "2026-08-06" });
    expect((await kos(hedefi("rekabet", "26-32/939-397"), { ara: () => ara([rekabetKarari()]), getir: metinli({ kunye }) })).sonuc).toMatchObject({ tur: "metin", kunye });
  });

  test("numarası okunamayan Rekabet kararının adresi kimliğindedir: liste istenmez, numara gönderilmez", async () => {
    const { sonuc, istekler } = await kos(hedefi("rekabet", `rekabet:k${UUID}`), { getir: metinli({ kunye: rekabetKarari() }) });
    expect(istekler).toEqual([["getir", { adres: REKABET_ADRESI }]]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye: rekabetKarari() });
  });

  // --- Rekabet'in numara araması ---

  describe("rekabet: site karar döndürdü, aranan numara aralarında yok", () => {
    const KOMSU = rekabetKarari({ kimlik: "rekabet:26-32-939-39", karar_no: "26-32/939-39", tr_uri: "tr://kurul/rekabet/26-32-939-39" });
    const bakilmadi = (sayi: string): string =>
      `rekabet:26-32-939-397: site ${sayi} karar döndürdü, aranan numara okunan satırlarda yok; bu, kararın olmadığını göstermez. Resmî arama: https://www.rekabet.gov.tr/ornek-liste?n=26-32%2F939-397`;

    test("yokluk söylenmez, ikinci istek gitmez", async () => {
      expect(await kos(hedefi("rekabet", "26-32/939-397"), { ara: () => ara([KOMSU]) })).toEqual({ sonuc: { tur: "bakilmadi", not: bakilmadi("1") }, istekler: [["ara", { sayi: "26-32/939-397" }]] });
      // Numarası okunamayan satır da satırdır.
      expect((await kos(hedefi("rekabet", "26-32/939-397"), { ara: () => ara([KOMSU, rekabetKarari({ kimlik: `rekabet:k${UUID}`, karar_no: null, tr_uri: null })]) })).sonuc).toEqual({ tur: "bakilmadi", not: bakilmadi("2") });
    });

    test("arama_sayi_null: sitenin numara araması yoksa öbür kurulda liste yolu işler, Rekabet'in resmî arama adresine numara yazılmaz", async () => {
      const ayar = { arama: { yontem: "get", metin: "m", baslik: null, sayi: null, sabit: {} } } as const;
      const listeden = await kos(hedefi("reklam", "374"), { ayar, ara: () => ara([bulten("reklam", "374")]), getir: metinli() });
      expect(listeden.istekler).toEqual([["ara", {}], ["getir", { adres: belgeAdresi("reklam", "374"), sayi: "374" }]]); // numara siteye gitmez
      const { sonuc } = await kos(hedefi("rekabet", "26-32/939-397"), { ayar, ara: () => ara([KOMSU]) });
      expect(sonuc).toEqual({ tur: "bakilmadi", not: bakilmadi("1").replace(/\?n=.*$/, "") });
    });

    test("önbellekteki yanıtta da yoksa canlıya bir kez sorulur", async () => {
      const canlida = await kos(hedefi("rekabet", "26-32/939-397"), { ara: () => ara([KOMSU], ONBELLEKTEN), canli: () => ara([rekabetKarari()]), getir: metinli() });
      expect(canlida.istekler.map(([islem]) => islem)).toEqual(["ara", "ara!", "getir"]);
      expect(canlida.sonuc.tur).toBe("metin");
      const yok = await kos(hedefi("rekabet", "26-32/939-397"), { ara: () => ara([KOMSU], ONBELLEKTEN), canli: () => ara([KOMSU]) });
      expect(yok.istekler.map(([islem]) => islem)).toEqual(["ara", "ara!"]);
      expect(yok.sonuc).toEqual({ tur: "bakilmadi", not: bakilmadi("1") });
    });

    test("belgenin adresi ölmüşse taşınıp taşınmadığı bilinmez", async () => {
      const { sonuc } = await kos(hedefi("rekabet", "26-32/939-397"), { depo: rekabetKarari(), canli: () => ara([KOMSU]), getir: { tamam: false, sebep: "http_404" } });
      expect(sonuc).toEqual({ tur: "bakilmadi", not: bakilmadi("1") });
    });
  });

  test("rekabet: baştaki sıfır sayılmaz; belge sitenin yazdığı numarayla istenir", async () => {
    const sifirli = rekabetKarari({ kimlik: "rekabet:26-04-70-31", karar_no: "26-04/70-31", tr_uri: "tr://kurul/rekabet/26-04-70-31" });
    const { sonuc, istekler } = await kos(hedefi("rekabet", "26-4/70-31"), { ara: () => ara([sifirli]), getir: metinli() });
    expect(istekler).toEqual([["ara", { sayi: "26-4/70-31" }], ["getir", { adres: REKABET_ADRESI, sayi: "26-04/70-31" }]]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye: sifirli });
    // Depodaki künye öbür yazımla da bulunur: liste istenmez.
    expect((await kos(hedefi("rekabet", "26-4/70-31"), { depo: sifirli, getir: metinli() })).istekler.map(([islem]) => islem)).toEqual(["getir"]);
    // Sıfırsız hâli de farklı olan numara başka karardır.
    for (const no of ["26-40/70-31", "26-4/70-310", "26-4/7-31"]) expect((await kos(hedefi("rekabet", no), { ara: () => ara([sifirli]) })).sonuc.tur, no).toBe("bakilmadi");
  });

  test("reklam ve spk: numara yolu değişmedi, satır gelip numara çıkmadıysa listede yoktur", async () => {
    expect((await kos(hedefi("reklam", "374"), { ara: () => ara([bulten("reklam", "373")]) })).sonuc).toEqual({ tur: "yok", not: "reklam:374: listede yok" });
    expect((await kos(hedefi("spk", "2026/91"), { ara: () => ara([spkSatiri(92), spkSatiri(90), spkSatiri(89)]) })).sonuc).toEqual({ tur: "yok", not: "spk:2026-91: listede yok" });
  });

  // --- SPK'nın sayfaları ---

  test("spk_ikinci_sayfa", async () => {
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/40"), { ara: ({ sayfa = 1 }) => ara(spkSayfasi(92, sayfa as number)), getir: metinli() });
    expect(istekler.slice(0, -1)).toEqual([["ara", { yil: 2026 }], ["ara", { yil: 2026, sayfa: 2 }]]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye: { kimlik: "spk:2026-40" } });
  });

  test.each([[63, undefined], [62, 2], [33, 2], [32, 3], [3, 3], [2, 4]])("spk: 2026/%i doğrudan sayfasına gider", async (sira, sayfa) => {
    const { istekler } = await kos(hedefi("spk", `2026/${sira}`), { ara: (g) => ara(spkSayfasi(92, (g["sayfa"] as number | undefined) ?? 1)), getir: metinli() });
    expect(istekler.filter(([islem]) => islem === "ara").map(([, g]) => g["sayfa"])).toEqual(sayfa === undefined ? [undefined] : [undefined, sayfa]);
  });

  test("spk: site sayfa numarasını yok sayarsa dördüncü istek yapılmaz, «yok» da denmez", async () => {
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/3"), { ara: () => ara(spkSayfasi(92, 1)) });
    expect(istekler.map(([, g]) => sayfasi(g))).toEqual([1, 3, 5]);
    expect(sonuc.tur).toBe("bakilmadi");
  });

  test("spk: numara atlanmışsa hesaplanan sayfadan geriye, aradaki sayfaya gidilir", async () => {
    const siralar = eksikliListe(0, 0).filter((n) => n !== 50); // 2026/32 hesapça 3., gerçekte 2. sayfada
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/32"), { ara: (g) => spkListesi(siralar, sayfasi(g)), getir: metinli() });
    expect(istekler.filter(([islem]) => islem === "ara").map(([, g]) => sayfasi(g))).toEqual([1, 3, 2]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye: { kimlik: "spk:2026-32" } });
    // Geri hesap da ileri hesap gibi kaçabilir: bakılmış ilk sayfaya dönülmez.
    const seyrek = [...Array.from({ length: 30 }, (_, i) => 300 - i), 230, 200, ...Array.from({ length: 100 }, (_, i) => 100 - i)];
    const s = await kos(hedefi("spk", "2026/200"), { ara: (g) => spkListesi(seyrek, sayfasi(g)), getir: metinli() });
    expect(s.istekler.filter(([islem]) => islem === "ara").map(([, g]) => sayfasi(g))).toEqual([1, 4, 2]);
    expect(s.sonuc.tur).toBe("metin");
  });

  test("spk: hesaplanan sayfa listenin sonunu aşıyorsa son sayfaya dönülür", async () => {
    const siralar = eksikliListe(0, 0).filter((n) => ![50, 51, 52].includes(n)); // 89 satır, 3 sayfa
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/2"), { ara: (g) => spkListesi(siralar, sayfasi(g)), getir: metinli() });
    expect(istekler.filter(([islem]) => islem === "ara").map(([, g]) => sayfasi(g))).toEqual([1, 4, 3]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye: { kimlik: "spk:2026-2" } });
    // Listenin sonundan sonrası da kesin yokluktur: 1 numara atlanmış.
    const yok = await kos(hedefi("spk", "2026/1"), { ara: (g) => spkListesi(siralar.filter((n) => n !== 1), sayfasi(g)) });
    expect(yok.sonuc).toEqual({ tur: "yok", not: "spk:2026-1: listede yok (bakılan sayfalar: 1, 3)" });
  });

  test("spk: istek hakkı biterse «listede yok» denmez, bakılmayan sayfa yazılır", async () => {
    const siralar = eksikliListe(0, 0).filter((n) => n > 60 || n < 25); // 2026/24'ten sonrası 2. sayfada; 56 satır
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/2"), { ara: (g) => spkListesi(siralar, sayfasi(g)) });
    expect(istekler.map(([, g]) => sayfasi(g))).toEqual([1, 4, 3]);
    expect(sonuc).toEqual({ tur: "bakilmadi", not: `spk:2026-2: 1. sayfada yok, 2. sayfaya bakılmadı; ${yenidenSorun(2)}` });
  });

  test("spk: canlısına sıra gelmeyen sayfa notta hem bakılmış hem bakılmamış görünmez", async () => {
    const sayfalar: Record<number, TekSonuc> = {
      1: ara(inen(180, 151).map(spkSatiri)),
      3: ara(inen(150, 141).map(spkSatiri), ONBELLEKTEN),
      5: ara(inen(80, 71).map(spkSatiri)),
      4: ara(inen(90, 81).map(spkSatiri)),
    };
    const uc = await kos(hedefi("spk", "2026/100"), { ara: (g) => sayfalar[sayfasi(g)]! });
    expect(uc.istekler.map(([, g]) => sayfasi(g))).toEqual([1, 3, 5, 4]);
    expect(uc.sonuc).toEqual({ tur: "bakilmadi", not: `spk:2026-100: 1., 4., 5. sayfada yok, 3. sayfaya bakılmadı; ${yenidenSorun(3)}` });
    // Bakılan tek sayfa oysa yalnız o yazılır.
    const bir = await kos(hedefi("spk", "2026/70"), { ara: (g) => (sayfasi(g) === 1 ? ara(inen(180, 151).map(spkSatiri), ONBELLEKTEN) : OTESI) });
    expect(bir.istekler.map(([, g]) => sayfasi(g))).toEqual([1, 4, 3, 2]);
    expect(bir.sonuc).toEqual({ tur: "bakilmadi", not: `spk:2026-70: 1. sayfaya bakılmadı; ${yenidenSorun(1)}` });
  });

  test.each([2, 0, 28])("spk: sırası bozuk tek satır sayfa hesabını bozmaz (%i. sırada)", async (yer) => {
    const siralar = eksikliListe(0, 0).filter((n) => n !== 5);
    siralar.splice(yer, 0, 5); // 92, 91, 5, 90 …
    for (const sira of siralar) expect((await kos(hedefi("spk", `2026/${sira}`), { ara: (g) => spkListesi(siralar, sayfasi(g)), getir: metinli() })).sonuc.tur, String(sira)).toBe("metin");
  });

  test("spk: sayfanın son satırı başka yerden gelmişse önündeki boşluk yokluk sayılmaz, sonraki sayfaya bakılır", async () => {
    const siralar = inen(92, 1).filter((n) => n !== 5);
    siralar.splice(29, 0, 5); // 92 … 64, 5
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/44"), { ara: (g) => spkListesi(siralar, sayfasi(g)), getir: metinli() });
    expect(istekler.filter(([islem]) => islem === "ara").map(([, g]) => sayfasi(g))).toEqual([1, 2]);
    expect(sonuc.tur).toBe("metin");
    // Komşu sayfa sınırı kapatınca yokluk yine kesindir.
    const yok = await kos(hedefi("spk", "2026/63"), { ara: (g) => spkListesi(inen(92, 1).filter((n) => n !== 63), sayfasi(g)) });
    expect(yok.sonuc).toEqual({ tur: "yok", not: "spk:2026-63: listede yok (bakılan sayfalar: 1, 2)" });
    const ilk = await kos(hedefi("spk", "2026/91"), { ara: (g) => spkListesi(inen(92, 1).filter((n) => n !== 91), sayfasi(g)) });
    expect(ilk).toEqual({ sonuc: { tur: "yok", not: "spk:2026-91: listede yok" }, istekler: [["ara", { yil: 2026 }]] });
  });

  test.each([30, 60, 90])("spk: sayfa sınırındaki iki bülten yer değiştirmişse ikisi de bulunur (%i. satır)", async (sinir) => {
    const siralar = inen(92, 1);
    [siralar[sinir - 1], siralar[sinir]] = [siralar[sinir]!, siralar[sinir - 1]!];
    for (const sira of siralar) expect((await kos(hedefi("spk", `2026/${sira}`), { ara: (g) => spkListesi(siralar, sayfasi(g)), getir: metinli() })).sonuc.tur, String(sira)).toBe("metin");
  });

  test("spk: bir sayfanın ilk ya da son sırasına başka yerden satır gelmişse, o satır dışında duran hiçbir bültene kesin «yok» denmez", async () => {
    let bulunan = 0;
    let bakilmayan = 0;
    // 92, 91, 90 … satır: son sayfada iki, bir ve otuz satır kalan hâller de içindedir.
    for (const eksik of [0, 1, 2, 3, 10, 30, 31, 32]) {
      for (let tohum = 1; tohum <= 8; tohum++) {
        for (const yer of [0, 29, 30, 59, 60, 89]) {
          const siralar = eksikliListe(eksik, eksik * 100 + tohum);
          const [yabanci] = siralar.splice((tohum * 37 + yer) % siralar.length, 1) as [number];
          siralar.splice(yer, 0, yabanci); // liste kısaysa sona gelir
          for (const sira of siralar.filter((n) => n !== yabanci)) {
            const { sonuc, istekler } = await kos(hedefi("spk", `2026/${sira}`), { ara: (g) => spkListesi(siralar, sayfasi(g)), getir: metinli() });
            const ad = `${sira}, ${eksik} eksik, tohum ${tohum}, ${yabanci} ${yer}. sırada`;
            expect(["metin", "bakilmadi"], ad).toContain(sonuc.tur);
            expect(istekler.filter(([islem]) => islem === "ara").length, ad).toBeLessThanOrEqual(3);
            sonuc.tur === "metin" ? bulunan++ : bakilmayan++;
          }
        }
      }
    }
    expect(bakilmayan / (bulunan + bakilmayan)).toBeLessThan(0.05);
  });

  test("spk: yalnız başka yılın satırlarını taşıyan ileri sayfa listenin sonrası sayılır", async () => {
    const siralar = inen(92, 1).filter((n) => ![50, 51, 52].includes(n)); // 89 satır, ardından önceki yıl
    const satirlar = [...siralar.map(spkSatiri), ...inen(60, 1).map((n) => bulten("spk", `2025/${n}`))];
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/2"), { ara: (g) => ara(satirlar.slice((sayfasi(g) - 1) * 30, sayfasi(g) * 30)), getir: metinli() });
    expect(istekler.filter(([islem]) => islem === "ara").map(([, g]) => sayfasi(g))).toEqual([1, 4, 3]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye: { kimlik: "spk:2026-2" } });
  });

  test("spk: ilk sayfada iki satır okunabildiyse liste bitmiş sayılmaz, sonraki sayfaya bakılır", async () => {
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/62"), { ara: (g) => (sayfasi(g) === 1 ? ara([92, 91].map(spkSatiri), undefined) : spkListesi(inen(92, 1), sayfasi(g))), getir: metinli() });
    expect(istekler.filter(([islem]) => islem === "ara").map(([, g]) => sayfasi(g))).toEqual([1, 2]);
    expect(sonuc.tur).toBe("metin");
  });

  test("spk: dolu ara sayfanın yalnız iki satırı okunabildiyse liste orada bitmiş sayılmaz", async () => {
    const okunan = [20, 10].map(spkSatiri); // 3. sayfanın 30 satırından
    const ucuncu: TekSonuc = { tamam: true, islem: "ara", veri: { ogeler: okunan, toplam: 90, uyarilar: ["ayristirma_kaymasi_olasi", "sonuc_tavani_kesildi"] } };
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/1"), {
      ara: (g) => (sayfasi(g) === 1 ? spkListesi(inen(89, 1), 1, ONBELLEKTEN) : sayfasi(g) === 3 ? ucuncu : spkListesi(inen(92, 1), sayfasi(g))),
      getir: metinli(),
    });
    expect(istekler.filter(([islem]) => islem === "ara").map(([, g]) => sayfasi(g))).toEqual([1, 3, 4]);
    expect(sonuc).toMatchObject({ tur: "metin", kunye: { kimlik: "spk:2026-1" } });
  });

  test("spk: ilk sayfanın http_400'ü listenin sonu değil, kaynağın hatasıdır", async () => {
    expect(await kos(hedefi("spk", "2026/2"), { ara: () => OTESI })).toEqual({ sonuc: { tur: "hata", islem: "ara", sonuc: OTESI }, istekler: [["ara", { yil: 2026 }]] });
  });

  test("spk: 92…1 arasında rastgele 0–50 numara eksikken listede duran hiçbir bültene kesin «yok» denmez, en çok üç canlı liste isteği gider", async () => {
    let bulunan = 0;
    let bakilmayan = 0;
    for (let eksik = 0; eksik <= 50; eksik++) {
      for (let tohum = 1; tohum <= 4; tohum++) {
        const siralar = eksikliListe(eksik, eksik * 100 + tohum);
        for (let sira = 1; sira <= 93; sira++) {
          const { sonuc, istekler } = await kos(hedefi("spk", `2026/${sira}`), { ara: (g) => spkListesi(siralar, sayfasi(g)), getir: metinli() });
          const ad = `${sira}, ${eksik} eksik, tohum ${tohum}`;
          const varMi = siralar.includes(sira);
          expect(sonuc.tur === "metin", ad).toBe(varMi && sonuc.tur !== "bakilmadi");
          if (varMi) expect(sonuc.tur, ad).not.toBe("yok");
          expect(istekler.filter(([islem]) => islem === "ara").length, ad).toBeLessThanOrEqual(3);
          if (varMi) sonuc.tur === "metin" ? bulunan++ : bakilmayan++;
        }
      }
    }
    expect(bakilmayan / (bulunan + bakilmayan)).toBeLessThan(0.02);
  });

  test("spk: eksikli liste önbellekte farklı günlerden kalmışsa da duran bültene kesin «yok» denmez", async () => {
    for (let tohum = 1; tohum <= 60; tohum++) {
      const bugun = eksikliListe(tohum % 40, tohum);
      // Sayfa, son `yeni` bülten yayımlanmadan önce alınmış; null: önbellekte yok.
      const onbellek = [tohum % 5, (tohum * 7) % 11, (tohum * 3) % 4].map((yeni, i) => ((tohum + i) % 3 === 0 ? null : yeni));
      for (const sira of bugun) {
        let canliIstek = 0;
        const canli: Islev = (g) => (canliIstek++, spkListesi(bugun, sayfasi(g)));
        const oku: Islev = (g) => {
          const yeni = onbellek[sayfasi(g) - 1] ?? null;
          const r = yeni === null ? OTESI : spkListesi(bugun.slice(yeni), sayfasi(g), ONBELLEKTEN);
          return r.tamam ? r : canli(g);
        };
        const { sonuc } = await kos(hedefi("spk", `2026/${sira}`), { ara: oku, canli, getir: metinli() });
        expect(sonuc.tur, `${sira}, tohum ${tohum}, önbellek ${onbellek.join("/")}`).not.toBe("yok");
        expect(canliIstek).toBeLessThanOrEqual(3);
      }
    }
  });

  test("spk: başka yılın satırları sayfa hesabına girmez", async () => {
    // Yılbaşı: yeni yılın sayfası boşken önceki yılınki okunur.
    const { sonuc, istekler } = await kos(hedefi("spk", "2027/1"), { ara: () => ara(spkSayfasi(92, 1)) });
    expect(istekler).toEqual([["ara", { yil: 2027 }]]);
    expect(sonuc).toMatchObject({ tur: "yok" });
  });

  test("spk: önbellekteki sayfalar hangi günden kalmış olursa olsun duran bülten en çok üç canlı liste isteğiyle bulunur", async () => {
    const BUGUN = 95;
    const eskiler = [null, 95, 94, 64, 40]; // sayfanın önbelleğe alındığı andaki en büyük numara; null: önbellekte yok
    for (const [s1, s2, s3] of eskiler.flatMap((a) => eskiler.flatMap((b) => eskiler.map((c) => [a, b, c] as const)))) {
      const onbellek = [s1, s2, s3, null];
      for (let sira = 1; sira <= BUGUN + 1; sira++) {
        let canliIstek = 0;
        const canli = (sayfa: number): TekSonuc => (canliIstek++, ara(spkSayfasi(BUGUN, sayfa)));
        const oku: Islev = ({ sayfa = 1 }) => {
          const eski = onbellek[(sayfa as number) - 1] ?? null;
          const ogeler = eski === null ? [] : spkSayfasi(eski, sayfa as number);
          return ogeler.length === 0 ? canli(sayfa as number) : ara(ogeler, ONBELLEKTEN);
        };
        const { sonuc } = await kos(hedefi("spk", `2026/${sira}`), { ara: oku, canli: ({ sayfa = 1 }) => canli(sayfa as number), getir: metinli() });
        const ad = `${sira}, önbellek ${onbellek.join("/")}`;
        expect(sonuc.tur, ad).toBe(sira <= BUGUN ? "metin" : "yok");
        expect(canliIstek, ad).toBeLessThanOrEqual(3);
      }
    }
  });

  // --- önbellekteki liste (P11) ---

  test("yeni_bulten_onbellekteki_listede_yoksa_canlidan_bakilir", async () => {
    const eski = [bulten("reklam", "373"), bulten("reklam", "372")];
    const bulunan = await kos(hedefi("reklam", "374"), { ara: () => ara(eski, ONBELLEKTEN), canli: () => ara([bulten("reklam", "374"), ...eski]), getir: metinli() });
    expect(bulunan.istekler.map(([islem]) => islem)).toEqual(["ara", "ara!", "getir"]);
    expect(bulunan.sonuc).toMatchObject({ tur: "metin", kunye: { kimlik: "reklam:374" } });

    const yok = await kos(hedefi("reklam", "374"), { ara: () => ara(eski, ONBELLEKTEN), canli: () => ara(eski) });
    expect(yok.istekler).toEqual([["ara", {}], ["ara!", {}]]);
    expect(yok.sonuc).toEqual({ tur: "yok", not: "reklam:374: listede yok" });
  });

  test("canlı listede olmayan numara için ikinci kez sorulmaz", async () => {
    const { sonuc, istekler } = await kos(hedefi("reklam", "9"), { ara: () => ara([bulten("reklam", "373")]) });
    expect(istekler).toHaveLength(1);
    expect(sonuc).toMatchObject({ tur: "yok" });
  });

  test("sayfalı listede not bakılan sayfaları yazar", async () => {
    const { sonuc } = await kos(hedefi("spk", "2026/40"), { ara: ({ sayfa = 1 }) => ara(spkSayfasi(92, sayfa as number).filter((s) => s.tip === "kurum_belgesi" && s.sayi !== "2026/40")) });
    expect(sonuc).toEqual({ tur: "yok", not: "spk:2026-40: listede yok (bakılan sayfalar: 1, 2)" });
  });

  test("liste okunamadıysa «yok» denmez: kaynağın hatası döner, önbellekteki listeden sonra da", async () => {
    const dustu: TekSonuc = { tamam: false, sebep: "http_503" };
    expect((await kos(hedefi("reklam", "374"), { ara: () => dustu })).sonuc).toEqual({ tur: "hata", islem: "ara", sonuc: dustu });
    expect((await kos(hedefi("reklam", "374"), { ara: () => ara([bulten("reklam", "373")], ONBELLEKTEN), canli: () => dustu })).sonuc).toEqual({ tur: "hata", islem: "ara", sonuc: dustu });
  });

  // --- metni verilmeyen belge ---

  test("okunamayan_belge_kunyeyle_doner", async () => {
    const okunamadi: TekSonuc = { tamam: false, sebep: "pdf_donusturulemedi", ayrinti: "metin_katmani_yok" };
    const { sonuc, istekler } = await kos(hedefi("reklam", "374"), { ara: () => ara([bulten("reklam", "374")]), getir: okunamadi });
    expect(istekler.map(([islem]) => islem)).toEqual(["ara", "getir"]);
    expect(sonuc).toEqual({ tur: "kunye", kunye: bulten("reklam", "374", { metin_durumu: "okunamadi" }), not: OKUNAMADI });
    // Kararın künyesinde `metin_durumu` alanı yoktur; künyesi bilinmeyen kararda gösterilecek bir şey de yoktur.
    expect((await kos(hedefi("rekabet", "26-32/939-397"), { depo: rekabetKarari(), getir: okunamadi })).sonuc).toEqual({ tur: "kunye", kunye: rekabetKarari(), not: OKUNAMADI });
    expect((await kos(hedefi("rekabet", `rekabet:k${UUID}`), { getir: okunamadi })).sonuc).toEqual({ tur: "hata", islem: "getir", sonuc: okunamadi });
  });

  test("belgede istenen numara okunamadıysa not iki olasılığı da yazar", async () => {
    const getir: TekSonuc = { tamam: false, sebep: "pdf_donusturulemedi", ayrinti: "numara_resimde_olabilir" };
    expect((await kos(hedefi("reklam", "374"), { ara: () => ara([bulten("reklam", "374")]), getir })).sonuc).toEqual({ tur: "kunye", kunye: bulten("reklam", "374", { metin_durumu: "okunamadi" }), not: NUMARASIZ });
    expect((await kos(hedefi("rekabet", "26-32/939-397"), { depo: rekabetKarari(), getir })).sonuc).toEqual({ tur: "kunye", kunye: rekabetKarari(), not: NUMARASIZ });
  });

  test("yazısı resimde kalan belgenin notu bunu söyler; bozuk belgeninki söylemez", async () => {
    const getir = (ayrinti: string): TekSonuc => ({ tamam: false, sebep: "pdf_donusturulemedi", ayrinti });
    const notu = async (ayrinti: string) => ((await kos(hedefi("reklam", "374"), { ara: () => ara([bulten("reklam", "374")]), getir: getir(ayrinti) })).sonuc as { not: string }).not;
    expect(await notu("metin_resimde_olabilir")).toBe("metni okunamadı: yazısı resimde kalmış olabilir; resmî bağlantıdan açın");
    for (const ayrinti of ["bozuk", "sifreli", "metin_katmani_yok"]) expect(await notu(ayrinti), ayrinti).toBe(OKUNAMADI);
  });

  test("gövde sınırını aşan belge ilk dilimde eskisi gibi hatadır (sonraki kurumlarda künyesiyle döner: `kaynak/liste/gaziantepbelediye.test.ts`)", async () => {
    const getir: TekSonuc = { tamam: false, sebep: "ayristirma", ayrinti: "govde_cok_buyuk" };
    expect((await kos(hedefi("reklam", "374"), { ara: () => ara([bulten("reklam", "374")]), getir })).sonuc).toEqual({ tur: "hata", islem: "getir", sonuc: getir });
  });

  test("doc_icin_belge_istenmez", async () => {
    const doc = bulten("reklam", "151", { metin_durumu: "okunamadi" });
    expect(await kos(hedefi("reklam", "151"), { depo: doc })).toEqual({ sonuc: { tur: "kunye", kunye: doc, not: OKUNAMADI }, istekler: [] });
    expect((await kos(hedefi("reklam", "151"), { ara: () => ara([doc]) })).istekler).toEqual([["ara", {}]]);
  });

  test("metni verilmeyen kurumun belgesi istenmez: ayar, 30 gün önce yazılmış künyeden önce gelir", async () => {
    const { sonuc, istekler } = await kos(hedefi("spk", "2026/92"), { depo: bulten("spk", "2026/92"), ayar: { metin: "yok" } });
    expect(istekler).toEqual([]);
    expect(sonuc).toEqual({ tur: "kunye", kunye: bulten("spk", "2026/92", { metin_durumu: "verilmiyor" }), not: VERILMIYOR });
    // Tersi de: kurum metni yeniden vermeye başladıysa depodaki eski «verilmiyor» sayılmaz.
    const acilan = await kos(hedefi("spk", "2026/92"), { depo: bulten("spk", "2026/92", { metin_durumu: "verilmiyor" }), getir: metinli() });
    expect(acilan.istekler.map(([islem]) => islem)).toEqual(["getir"]);
    expect(acilan.sonuc).toMatchObject({ tur: "metin", kunye: bulten("spk", "2026/92") });
    // Metnin tamamı yerine izinli bölümler verilmeye başladıysa künye bugünkü durumu yazar.
    const daralan = await kos(hedefi("spk", "2026/92"), { depo: bulten("spk", "2026/92", { metin_durumu: "acilabilir" }), getir: metinli() });
    expect(daralan.sonuc).toMatchObject({ kunye: { metin_durumu: "izinli_bolumler" } });
    // Künyesi bilinmeyen karar: adres vardır ama metin yine istenmez.
    expect(await kos(hedefi("rekabet", `rekabet:k${UUID}`), { ayar: { metin: "yok" } })).toEqual({ sonuc: { tur: "yok", not: `rekabet:k${UUID}: ${VERILMIYOR} (${REKABET_ADRESI})` }, istekler: [] });
  });

  test("öbür kaynak hataları olduğu gibi döner", async () => {
    for (const dustu of [{ tamam: false, sebep: "zaman_asimi" }, { tamam: false, sebep: "ayristirma", ayrinti: "kimlik_uyusmazligi" }, { tamam: false, sebep: "http_403" }] as const) {
      expect(await kos(hedefi("reklam", "374"), { depo: bulten("reklam", "374"), getir: dustu })).toEqual({ sonuc: { tur: "hata", islem: "getir", sonuc: dustu }, istekler: [["getir", { adres: belgeAdresi("reklam", "374"), sayi: "374" }]] });
    }
  });

  // --- depodaki künyenin adresi ölmüş ---

  describe("depodaki künyenin belgesi http_404 verince", () => {
    const YOK: TekSonuc = { tamam: false, sebep: "http_404" };
    const YENI_ADRES = "https://ticaret.gov.tr/data/yeni-ad.pdf";
    const eski = bulten("reklam", "374");
    const yeni = bulten("reklam", "374", { resmi_link: YENI_ADRES });
    const eskiIstek = ["getir", { adres: belgeAdresi("reklam", "374"), sayi: "374" }];
    /** Yalnız verilen adresteki belge açılır. */
    const yalniz = (adres: string): Islev => (g) => (g["adres"] === adres ? metinli() : YOK);

    test("liste canlıdan sorulur, belge yeni adresinden açılır", async () => {
      const { sonuc, istekler } = await kos(hedefi("reklam", "374"), { depo: eski, canli: () => ara([yeni]), getir: yalniz(YENI_ADRES) });
      expect(istekler).toEqual([eskiIstek, ["ara!", {}], ["getir", { adres: YENI_ADRES, sayi: "374" }]]);
      expect(sonuc).toMatchObject({ tur: "metin", kunye: yeni });
    });

    test.each<[string, Sonuc[]]>([
      ["adresi aynıysa", [eski]],
      ["listeden kalkmışsa", [bulten("reklam", "373")]],
    ])("%s http_404 kalır, belge yeniden istenmez", async (_ad, satirlar) => {
      expect(await kos(hedefi("reklam", "374"), { depo: eski, canli: () => ara(satirlar), getir: YOK })).toEqual({ sonuc: { tur: "hata", islem: "getir", sonuc: YOK }, istekler: [eskiIstek, ["ara!", {}]] });
    });

    test("künye bu istekte listeden geldiyse ya da adres kimlikteyse listeye dönülmez", async () => {
      expect(await kos(hedefi("reklam", "374"), { ara: () => ara([eski]), getir: YOK })).toEqual({ sonuc: { tur: "hata", islem: "getir", sonuc: YOK }, istekler: [["ara", {}], eskiIstek] });
      const kimlikli = rekabetKarari({ kimlik: `rekabet:k${UUID}`, tr_uri: null });
      expect(await kos(hedefi("rekabet", `rekabet:k${UUID}`), { depo: kimlikli, getir: YOK })).toEqual({ sonuc: { tur: "hata", islem: "getir", sonuc: YOK }, istekler: [["getir", { adres: REKABET_ADRESI }]] });
    });

    test("önbellekteki listeden gelen satır taze değildir: liste canlıdan sorulur, belge yeni adresinden açılır", async () => {
      const { sonuc, istekler } = await kos(hedefi("reklam", "374"), { ara: () => ara([eski], ONBELLEKTEN), canli: () => ara([yeni]), getir: yalniz(YENI_ADRES) });
      expect(istekler).toEqual([["ara", {}], eskiIstek, ["ara!", {}], ["getir", { adres: YENI_ADRES, sayi: "374" }]]);
      expect(sonuc).toMatchObject({ tur: "metin", kunye: yeni });
    });

    test("spk: bu istekte canlıdan okunmuş sayfa yeniden istenmez, dönüş satırın sayfasından başlar", async () => {
      const yenile = (r: TekSonuc): TekSonuc => (r.tamam && r.islem === "ara" ? ara(r.veri.ogeler.map((s) => ({ ...s, resmi_link: YENI_ADRES }) as Sonuc)) : r);
      const siralar = eksikliListe(0, 0);
      const { sonuc, istekler } = await kos(hedefi("spk", "2026/40"), {
        ara: (g) => spkListesi(siralar, sayfasi(g), sayfasi(g) === 2 ? ONBELLEKTEN : undefined),
        canli: (g) => yenile(spkListesi(siralar, sayfasi(g))),
        getir: yalniz(YENI_ADRES),
      });
      expect(istekler.map(([islem, g]) => [islem, g["sayfa"]])).toEqual([["ara", undefined], ["ara", 2], ["getir", undefined], ["ara!", 2], ["getir", undefined]]);
      expect(sonuc.tur).toBe("metin");
    });

    test("spk: dönüşte ilk taramanın canlı baktığı sayfalar yeniden istenmez", async () => {
      const dun = eksikliListe(0, 0).filter((n) => n !== 50);
      const bugun = dun.map((n) => (n === 32 ? 50 : n)).sort((a, b) => b - a); // 2026/32 kaldırılmış, öbür satırlar yerinde
      const { sonuc, istekler } = await kos(hedefi("spk", "2026/32"), {
        ara: (g) => (sayfasi(g) === 2 ? spkListesi(dun, 2, ONBELLEKTEN) : spkListesi(bugun, sayfasi(g))),
        canli: (g) => spkListesi(bugun, sayfasi(g)),
        getir: YOK,
      });
      expect(istekler.map(([islem, g]) => [islem, g["sayfa"]])).toEqual([["ara", undefined], ["ara", 3], ["ara", 2], ["getir", undefined], ["ara!", 2]]);
      expect(sonuc).toEqual({ tur: "hata", islem: "getir", sonuc: YOK });
    });

    test("spk: canlı listede istek hakkı biterse belgenin yokluğu söylenmez", async () => {
      const siralar = eksikliListe(0, 0).filter((n) => n > 60 || n < 25);
      const { sonuc, istekler } = await kos(hedefi("spk", "2026/2"), { depo: bulten("spk", "2026/2"), canli: (g) => spkListesi(siralar, sayfasi(g)), getir: YOK });
      expect(istekler.map(([islem, g]) => [islem, g["sayfa"]])).toEqual([["getir", undefined], ["ara!", undefined], ["ara!", 4], ["ara!", 3]]);
      expect(sonuc.tur).toBe("bakilmadi");
    });

    test("en çok iki liste ve iki belge isteği: yeni adres de ölmüşse orada durur", async () => {
      const yeniAdli = (g: Record<string, unknown>) => ara(spkSayfasi(92, (g["sayfa"] as number | undefined) ?? 1).map((s) => ({ ...s, resmi_link: "https://spk.gov.tr/data/yeni-ad.pdf" }) as Sonuc));
      const { sonuc, istekler } = await kos(hedefi("spk", "2026/40"), { depo: bulten("spk", "2026/40"), canli: yeniAdli, getir: YOK });
      expect(istekler.map(([islem, g]) => [islem, g["sayfa"]])).toEqual([["getir", undefined], ["ara!", undefined], ["ara!", 2], ["getir", undefined]]);
      expect(sonuc).toEqual({ tur: "hata", islem: "getir", sonuc: YOK });
    });

    test("yeni satırın metni okunamıyorsa künyesi döner, belge istenmez", async () => {
      const doc = { ...yeni, metin_durumu: "okunamadi" } as Sonuc;
      expect(await kos(hedefi("reklam", "374"), { depo: eski, canli: () => ara([doc]), getir: YOK })).toEqual({ sonuc: { tur: "kunye", kunye: doc, not: OKUNAMADI }, istekler: [eskiIstek, ["ara!", {}]] });
    });

    test("liste okunamıyorsa belgenin taşınıp taşınmadığı bilinmez: listenin hatası döner", async () => {
      const dustu: TekSonuc = { tamam: false, sebep: "http_503" };
      expect((await kos(hedefi("reklam", "374"), { depo: eski, canli: () => dustu, getir: YOK })).sonuc).toEqual({ tur: "hata", islem: "ara", sonuc: dustu });
    });
  });
});

// --- federasyon ----------------------------------------------------------------------------------------------------------------

describe("kurumBelgesiGetir ve karar_getir", () => {
  const KOVALAR: Record<IlkDilim, string> = { reklam: "ticaret", spk: "spk", rekabet: "rekabet" };
  /** Ham saklama burada bilerek açıktır: zincir manifeste bakmadan da ham belge yazmaz. */
  const manifestler = (ek: Partial<Record<ListeKurumu, Record<string, unknown>>> = {}): FederasyonManifestleri => {
    const m = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, unknown> };
    for (const kurum of ["reklam", "spk", "rekabet"] as const) m.kaynaklar[kurum] = { durum: "aktif", kova: KOVALAR[kurum], kapsam: [], kisisel_veri: "dusuk", ham_saklama: true, genel_adaptor: AYARLAR[kurum], ...ek[kurum] };
    return m as unknown as FederasyonManifestleri;
  };
  const METIN = "## 2026/1 — Örnek Ticaret A.Ş. — örnek konu\nÖrnek karar metni.";
  /** 374 ve 373 sayılı bültenler sitede, metinleri okunuyor. */
  async function reklamDuzeni(ek?: Parameters<typeof manifestler>[0]): Promise<Duzen> {
    const d = duzen(manifestler(ek));
    d.yanit("reklam.ara", liste([bulten("reklam", "374"), bulten("reklam", "373")]));
    d.yanit("reklam.getir", await belge(METIN));
    return d;
  }
  const LISTE_VE_BELGE = [
    ["reklam.ara", {}],
    ["reklam.getir", { adres: belgeAdresi("reklam", "374"), sayi: "374" }],
  ];

  test("künyesi bilinmeyen bülten listeden bulunur; zarf metni ve künyeyi taşır, ham belge yazılmaz", async () => {
    const d = await reklamDuzeni();
    const { zarf, belge: b } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"), { kurum: "reklam", karar_id: "374" });
    expect(await d.bitir()).toEqual(LISTE_VE_BELGE);
    expect(Zarf.parse(zarf)).toMatchObject({ durum: "sonuc_var", sebep: null, uyari: [], kaynak: "reklam", kaynaklar_durumu: [{ kaynak: "reklam", durum: "tamam" }], sorgu: { kurum: "reklam", karar_id: "374" }, toplam: 1, sonuclar: [], agent_action_hint: "auto_proceed" });
    expect(zarf.belgeler).toMatchObject([{ kunye: bulten("reklam", "374"), metin: METIN }]);
    expect(b).toMatchObject({ kunye: bulten("reklam", "374"), metin: METIN, ham_b64: null });
    expect(d.r2).toEqual([]);
  });

  test("karar_getir_ayni_yoldan", async () => {
    for (const girdi of [{ kimlik: "reklam:374" }, { tr_uri: "tr://kurul/reklam/374" }]) {
      const d = await reklamDuzeni();
      const arsiv = vi.fn();
      d.ctx.arsiv = new Proxy({}, { get: arsiv, has: arsiv }) as NonNullable<FederasyonBaglami["arsiv"]>;
      const { zarf, belge: b } = await kararGetir(d.ctx, girdi);
      expect(await d.bitir(), JSON.stringify(girdi)).toEqual(LISTE_VE_BELGE);
      expect(b?.metin).toBe(METIN);
      expect(zarf.sorgu).toEqual(girdi);
      expect(arsiv).not.toHaveBeenCalled();
    }
    for (const [girdi, istek] of [[{ kimlik: "spk:2026-92" }, ["spk.ara", { yil: 2026 }]], [{ kimlik: "rekabet:26-32-939-397" }, ["rekabet.ara", { sayi: "26-32/939-397" }]], [{ tr_uri: "tr://kurul/rekabet/26-32-939-397" }, ["rekabet.ara", { sayi: "26-32/939-397" }]]] as const) {
      const d = duzen(manifestler());
      d.yanit(istek[0], hata("http_503"));
      expect((await kararGetir(d.ctx, girdi)).zarf.sebep).toBe("http_503");
      expect(await d.bitir()).toEqual([istek]);
    }
  });

  test.each<[string, Record<string, unknown> | undefined]>([
    ["manifesti olmayan", undefined],
    ["ölçülecek", { durum: "olculecek" }],
    ["ayarı olmayan", { genel_adaptor: null }],
  ])("%s kurum kapalıdır: kaynak_aktif_degil, istek yok; depodaki künye de verilmez", async (_ad, ek) => {
    const m = manifestler(ek === undefined ? {} : { reklam: ek });
    if (ek === undefined) delete (m.kaynaklar as Record<string, unknown>)["reklam"];
    for (const iste of [(d: Duzen) => kararGetir(d.ctx, { kimlik: "reklam:374" }), (d: Duzen) => kararGetir(d.ctx, { tr_uri: "tr://kurul/reklam/374" }), (d: Duzen) => kurumBelgesiGetir(d.ctx, hedefi("reklam", "374")), (d: Duzen) => kurumBelgesiGetir(d.ctx, hedefi("reklam", "151"))]) {
      const d = duzen(m);
      await kunyeKaydet(d.ctx.env, [bulten("reklam", "374"), bulten("reklam", "151", { metin_durumu: "okunamadi" })]);
      const { zarf, belge: b } = await iste(d);
      expect([zarf.durum, zarf.sebep, b]).toEqual(["kaynak_erisilemedi", "kaynak_aktif_degil", undefined]);
      expect(zarf.kaynaklar_durumu).toEqual([{ kaynak: "reklam", durum: "erisilemedi", sebep: "kaynak_aktif_degil", toplam: null }]);
      expect(await d.bitir()).toEqual([]);
    }
  });

  test("kapatılan kurumda karar_getir aracı siteye gitmez, depodaki künyeyi de vermez", async () => {
    const kapali = { durum: "olculecek" };
    const okunamayan = { metin_durumu: "okunamadi" } as const; // belgesi istenmeden künyesi dönen hâl: kapı kalkarsa saklı künye buradan sızar
    for (const [kimlik, kunye] of [["reklam:374", bulten("reklam", "374", okunamayan)], ["spk:2026-92", bulten("spk", "2026/92", okunamayan)], ["rekabet:26-32-939-397", rekabetKarari()]] as const) {
      const d = duzen(manifestler({ reklam: kapali, spk: kapali, rekabet: kapali }));
      await kunyeKaydet(d.ctx.env, [kunye]);
      expect(await kararGetirZarfi(d.ctx, { kimlik }), kimlik).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", sonuclar: [], belgeler: [] });
      expect(await d.bitir()).toEqual([]);
    }
  });

  test("biçimsiz numara girdi hatasıdır, kurumun örneğini yazar; kaynağa gidilmez", async () => {
    for (const [girdi, ornek] of [[{ kimlik: "reklam:37x" }, "reklam:374"], [{ kimlik: "spk:92" }, "spk:2026-92"], [{ tr_uri: "tr://kurul/rekabet/2024-2" }, "tr://kurul/rekabet/26-32-939-397"]] as const) {
      const d = duzen(manifestler());
      const soz = kararGetir(d.ctx, girdi);
      await expect(soz).rejects.toBeInstanceOf(GirdiHatasi);
      await expect(soz).rejects.toThrow(ornek);
      expect(await d.bitir()).toEqual([]);
    }
  });

  /** SPK sitesi: `siralar` 30'ar satırlık sayfalarda; `uyari` yalnız 1. sayfada. */
  function spkDuzeni(siralar: number[], uyari: string[] = []): Duzen {
    const d = duzen(manifestler());
    d.yanit("spk.ara", ({ sayfa = 1 }) => {
      const dilim = siralar.slice(((sayfa as number) - 1) * 30, (sayfa as number) * 30);
      return dilim.length === 0 ? hata("http_400", "sayfa_toplamin_otesinde") : liste(dilim.map((n) => bulten("spk", `2026/${n}`)), { toplam: 92, uyarilar: ["sonuc_tavani_kesildi", ...(sayfa === 1 ? uyari : [])] });
    });
    return d;
  }

  test("ilk sayfanın uyarısı ikinci sayfa okununca kaybolmaz", async () => {
    const d = spkDuzeni(inen(92, 1).filter((n) => n !== 63), ["ayristirma_kaymasi_olasi"]);
    const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("spk", "2026/63"));
    expect(zarf.sebep).toBe("indeks_yok");
    expect(zarf.uyari).toContain("ayristirma_kaymasi_olasi");
    const iki = spkDuzeni(inen(92, 1).filter((n) => n !== 40), ["ayristirma_kaymasi_olasi"]);
    const z = (await kurumBelgesiGetir(iki.ctx, hedefi("spk", "2026/40"))).zarf;
    expect(z.sorgu_yorumu.notlar).toEqual(["spk:2026-40: listede görülmedi (bakılan sayfalar: 1, 2), ama listede okunamayan satır olabilir; bu, belgenin olmadığını göstermez. Resmî liste: https://spk.gov.tr/ornek-liste/2026"]);
    expect(z.uyari).toContain("ayristirma_kaymasi_olasi");
    const uyarisiz = spkDuzeni(inen(92, 1).filter((n) => n !== 40));
    expect((await kurumBelgesiGetir(uyarisiz.ctx, hedefi("spk", "2026/40"))).zarf.sorgu_yorumu.notlar).toEqual(["spk:2026-40: listede yok (bakılan sayfalar: 1, 2)"]);
  });

  test("bakılmayan sayfa kaldıysa zarf kesin yokluk demez; okunan sayfalar önbellekte olduğundan ikinci çağrı bulur", async () => {
    const d = spkDuzeni([...inen(92, 61), ...inen(24, 1)]);
    d.yanit("spk.getir", await belge(METIN));
    const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("spk", "2026/2"));
    expect(Zarf.parse(zarf)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", uyari: ["istemci_tarafi_suzme"], agent_action_hint: "proceed_with_caveat", kaynaklar_durumu: [{ kaynak: "spk", durum: "erisilemedi", sebep: "indeks_yok" }] });
    expect(zarf.sorgu_yorumu.notlar).toEqual(["spk:2026-2: 1. sayfada yok, 2. sayfaya bakılmadı; yeniden sorun ya da resmî listeden bakın: https://spk.gov.tr/ornek-liste/2026?s=2"]);
    expect((await d.bitir()).length).toBe(3);
    expect((await kurumBelgesiGetir(d.ctx, hedefi("spk", "2026/2"))).belge?.metin).toBe(METIN);
    expect((await d.bitir()).filter(([istek]) => istek === "spk.ara").length).toBeLessThanOrEqual(3);
  });

  test("ayar değişince eski ayarla alınmış yanıt önbellekten gelmez", async () => {
    const d = spkDuzeni(inen(92, 1));
    d.yanit("spk.getir", await belge(METIN));
    await kurumBelgesiGetir(d.ctx, hedefi("spk", "2026/92"));
    await d.bitir();
    d.saat.now += 60_000;
    await kurumBelgesiGetir(d.ctx, hedefi("spk", "2026/92"));
    expect(await d.bitir()).toEqual([]);
    d.ctx.manifestler = manifestler({ spk: { genel_adaptor: { ...AYARLAR.spk, izinli_basliklar: ["BAŞKA"] } } });
    await kurumBelgesiGetir(d.ctx, hedefi("spk", "2026/92"));
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["spk.getir"]);
  });

  describe("resmî adres notu açılmayan sayfayı göstermez", () => {
    test("listeden taze gelen belge 404 verirse not listeyi gösterir", async () => {
      const d = await reklamDuzeni();
      d.yanit("reklam.getir", hata("http_404"));
      expect((await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"))).zarf.sorgu_yorumu.notlar).toEqual([`resmî adres: ${AYARLAR.reklam.adres}`]);
    });

    test("yılın sayfası yoksa ya da o yıl sorulamıyorsa adresi yazılmaz", async () => {
      for (const [no, dusen, notlar] of [
        ["2019/5", hata("http_404"), ["2019 yılının liste sayfası açılmadı"]],
        ["1985/1", hata("ayristirma", "gecersiz_govde"), ["ayrinti.spk: gecersiz_govde", "1985 yılının liste sayfası açılmadı"]],
      ] as const) {
        const d = duzen(manifestler());
        d.yanit("spk.ara", dusen);
        expect((await kurumBelgesiGetir(d.ctx, hedefi("spk", no))).zarf.sorgu_yorumu.notlar).toEqual(notlar);
      }
    });

    test("künyesiz dönen Rekabet metninde not belgenin adresini yazar", async () => {
      const d = duzen(manifestler());
      d.yanit("rekabet.getir", await belge("Karar metni."));
      const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("rekabet", `rekabet:k${UUID}`));
      expect(zarf.belgeler).toMatchObject([{ kunye: null, metin: "Karar metni." }]);
      expect(zarf.sorgu_yorumu.notlar).toEqual([`resmî adres: ${REKABET_ADRESI}`]);
    });
  });

  describe("yılbaşı: yeni yılın sayfası", () => {
    const sor = async (an: number, no: string, dusen: CagriSonucu) => {
      const d = duzen(manifestler());
      d.saat.now = an;
      d.yanit("spk.ara", dusen);
      return (await kurumBelgesiGetir(d.ctx, hedefi("spk", no))).zarf;
    };
    const OCAK = Date.UTC(2026, 11, 31, 21, 30); // İstanbul'da 1 Ocak 2027 00.30
    const BOS = hata("ayristirma_kaymasi", "liste_bos");

    test.each([["açılmamışsa", hata("http_404")], ["boşsa", BOS]])("%s kaynak bozuk görünmez", async (_ad, dusen) => {
      const zarf = await sor(OCAK, "2027/1", dusen);
      expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", kaynaklar_durumu: [{ kaynak: "spk", sebep: "http_404" }] });
      expect(zarf.sorgu_yorumu.notlar).toEqual(["2027 sayfası henüz açılmamış ya da boş olabilir; bülten bulunamadı"]);
    });

    test("satırı olup okunamayan sayfa boş sayılmaz: kayma gizlenmez", async () => {
      const zarf = await sor(OCAK, "2027/1", hata("ayristirma_kaymasi", "liste_ogeleri_okunamadi"));
      expect(zarf.sebep).toBe("ayristirma_kaymasi");
      expect(zarf.sorgu_yorumu.notlar).toEqual(["ayrinti.spk: liste_ogeleri_okunamadi", "resmî adres: https://spk.gov.tr/ornek-liste/2027"]);
    });

    test("künyesi bilinen bültenin sayfası açılmıştı: belge ve liste 404 verirse olağan not düşer", async () => {
      const d = duzen(manifestler());
      d.saat.now = OCAK;
      await kunyeKaydet(d.ctx.env, [bulten("spk", "2027/1")]);
      d.yanit("spk.getir", hata("http_404"));
      d.yanit("spk.ara", hata("http_404"));
      const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("spk", "2027/1"));
      expect((await d.bitir()).map(([istek]) => istek)).toEqual(["spk.getir", "spk.ara"]);
      expect(zarf).toMatchObject({ sebep: "http_404", sorgu_yorumu: { notlar: ["2027 yılının liste sayfası açılmadı"] } });
    });

    test("bu istekte listenin bir sayfası okunabildiyse yılın sayfası açılmıştı: olağan not düşer", async () => {
      const d = duzen(manifestler());
      d.saat.now = OCAK + 19 * 86_400_000;
      d.yanit("spk.ara", liste([5, 4, 3, 2, 1].map((n) => bulten("spk", `2027/${n}`))));
      d.yanit("spk.getir", await belge(METIN));
      await kurumBelgesiGetir(d.ctx, hedefi("spk", "2027/5")); // liste önbelleğe girer
      await d.bitir();
      d.saat.now += 60_000;
      d.yanit("spk.ara", hata("http_404"));
      const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("spk", "2027/6"));
      expect((await d.bitir()).map(([istek]) => istek)).toEqual(["spk.ara"]);
      expect(zarf).toMatchObject({ sebep: "http_404", sorgu_yorumu: { notlar: ["2027 yılının liste sayfası açılmadı"] } });
    });

    test("ocak dışında ve başka yılda boş sayfa kaymadır, gizlenmez", async () => {
      expect((await sor(OCAK, "2026/1", BOS)).sebep).toBe("ayristirma_kaymasi");
      expect((await sor(OCAK + 40 * 86_400_000, "2027/1", BOS)).sebep).toBe("ayristirma_kaymasi");
    });
  });

  test("listede olmayan numara http_404 olur, not bunu söyler", async () => {
    const d = duzen(manifestler());
    d.yanit("reklam.ara", liste([bulten("reklam", "373")], { uyarilar: ["sonuc_tavani_kesildi"] }));
    const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
    expect(Zarf.parse(zarf)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", uyari: [], kaynaklar_durumu: [{ kaynak: "reklam", durum: "erisilemedi", sebep: "http_404" }] });
    expect(zarf.sorgu_yorumu.notlar).toEqual(["reklam:374: listede yok"]);
  });

  test.each([
    ["reklam", "374", ["373"], "https://ticaret.gov.tr/ornek-liste"],
    ["spk", "2025/64", ["2025/65", "2025/63"], "https://spk.gov.tr/ornek-liste/2025"],
  ] as const)("%s: listede okunamayan satır olabilirse çıkmayan numaraya «yok» denmez, «listede görülmedi» denir", async (kurum, no, listedeki, adres) => {
    const d = duzen(manifestler());
    d.yanit(`${kurum}.ara`, liste(listedeki.map((n) => bulten(kurum, n)), { uyarilar: ["ayristirma_kaymasi_olasi"] }));
    const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi(kurum, no));
    expect(Zarf.parse(zarf)).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok", kaynaklar_durumu: [{ kaynak: kurum, durum: "erisilemedi", sebep: "indeks_yok" }], agent_action_hint: "proceed_with_caveat" });
    expect(zarf.uyari).toContain("ayristirma_kaymasi_olasi");
    expect(zarf.sorgu_yorumu.notlar).toEqual([`${kurum}:${no.replace("/", "-")}: listede görülmedi, ama listede okunamayan satır olabilir; bu, belgenin olmadığını göstermez. Resmî liste: ${adres}`]);
  });

  test("kaynak düştüğünde not resmî adresi yazar: belge bulunduysa belgenin, bulunamadıysa listenin", async () => {
    const d = await reklamDuzeni();
    d.yanit("reklam.getir", hata("ayristirma", "kimlik_uyusmazligi"));
    const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
    expect([zarf.durum, zarf.sebep]).toEqual(["kaynak_erisilemedi", "ayristirma"]);
    expect(zarf.sorgu_yorumu.notlar).toEqual(["ayrinti.reklam: kimlik_uyusmazligi", `resmî adres: ${belgeAdresi("reklam", "374")}`]);

    const s = duzen(manifestler());
    s.yanit("spk.ara", hata("http_503"));
    expect((await kurumBelgesiGetir(s.ctx, hedefi("spk", "2026/92"))).zarf.sorgu_yorumu.notlar).toEqual(["resmî adres: https://spk.gov.tr/ornek-liste/2026"]);
  });

  test("metni okunamayan belgenin zarfı künyeyi verir; künye deposuna «okunamadı» yazılmaz, sonraki çağrı yeniden dener", async () => {
    const d = await reklamDuzeni();
    d.yanit("reklam.getir", hata("pdf_donusturulemedi", "bozuk"));
    for (const beklenen of [LISTE_VE_BELGE, LISTE_VE_BELGE.slice(1)]) {
      const z = await kararGetirZarfi(d.ctx, { kimlik: "reklam:374" });
      expect(Zarf.parse(z)).toMatchObject({ durum: "sonuc_var", sebep: null, toplam: 1, sonuclar: [bulten("reklam", "374", { metin_durumu: "okunamadi" })], belgeler: [], agent_action_hint: "proceed_with_caveat" });
      expect(z.sorgu_yorumu.notlar).toContain(OKUNAMADI);
      expect(await d.bitir()).toEqual(beklenen);
    }
  });

  test("resim uyarısı hatayla birlikte taşınır; bozuk belgede yoktur", async () => {
    for (const [ayrinti, uyari] of [["metin_resimde_olabilir", ["govde_resim_olabilir"]], ["numara_resimde_olabilir", ["govde_resim_olabilir"]], ["metin_katmani_yok", []], ["bozuk", []]] as const) {
      const d = await reklamDuzeni();
      d.yanit("reklam.getir", hata("pdf_donusturulemedi", ayrinti));
      const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
      expect(Zarf.parse(zarf), ayrinti).toMatchObject({ durum: "sonuc_var", uyari, belgeler: [], agent_action_hint: "proceed_with_caveat" });
      // Künyesi bilinmeyen kararda gösterilecek kayıt yoktur, uyarı hatayla gelir.
      const r = duzen(manifestler());
      r.yanit("rekabet.getir", hata("pdf_donusturulemedi", ayrinti));
      const karar = (await kurumBelgesiGetir(r.ctx, hedefi("rekabet", `rekabet:k${UUID}`))).zarf;
      expect(karar, ayrinti).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi", uyari });
      expect(karar.sorgu_yorumu.notlar).toContain(`ayrinti.rekabet: ${ayrinti}`);
    }
  });

  test("belge istenmeden dönen künyenin zarfı da kaynağı ve temkini yazar", async () => {
    const d = duzen(manifestler());
    await kunyeKaydet(d.ctx.env, [bulten("reklam", "151", { metin_durumu: "okunamadi" })]);
    const { zarf, belge: b } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "151"));
    expect(Zarf.parse(zarf)).toMatchObject({ durum: "sonuc_var", kaynak: "reklam", kaynaklar_durumu: [{ kaynak: "reklam", durum: "tamam", sebep: null }], belgeler: [], agent_action_hint: "proceed_with_caveat" });
    expect(b).toBeUndefined();
    expect(await d.bitir()).toEqual([]);
  });

  test("ayni_gun_ikinci_okuma_siteye_gitmez", async () => {
    const d = await reklamDuzeni();
    await kararGetir(d.ctx, { kimlik: "reklam:374" });
    expect(await d.bitir()).toEqual(LISTE_VE_BELGE);
    // Önbelleği açmayan `karar_getir` de okur: alınma anını zincir söyler.
    d.saat.now = SAAT0 + YANIT_OMRU_SN * 1000 - 9_000;
    const { zarf, belge: b } = await kararGetir(d.ctx, { kimlik: "reklam:374" });
    expect(await d.bitir()).toEqual([]);
    expect(b?.metin).toBe(METIN);
    expect(zarf.sorgu_yorumu.notlar).toEqual(["reklam:374: metin önbellekten, 24.12.2026 09:05 tarihinde alındı"]);
    // Künye 30 gün durur, metin 12 saat: yalnız belge yeniden istenir.
    d.saat.now = SAAT0 + (YANIT_OMRU_SN + 1) * 1000;
    expect((await kararGetir(d.ctx, { kimlik: "reklam:374" })).zarf.sorgu_yorumu.notlar).toEqual([]);
    expect(await d.bitir()).toEqual(LISTE_VE_BELGE.slice(1));
  });

  test("aracın açtığı önbellek kullanılır ve en eski alınma anı ona yazılır", async () => {
    const d = await reklamDuzeni();
    await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
    await d.bitir();
    d.saat.now += 60_000;
    const onbellek = yanitOnbellegi();
    await kurumBelgesiGetir({ ...d.ctx, yanitOnbellegi: onbellek }, hedefi("reklam", "374"));
    expect(onbellek.enEski).toBe(SAAT0);
  });

  test("önbellekteki listede olmayan yeni bülten canlı listeden bulunur; belgesiz dönen künyede not listenin anını yazar", async () => {
    const d = await reklamDuzeni();
    await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
    await d.bitir();
    d.saat.now += 3_600_000;
    d.yanit("reklam.ara", liste([bulten("reklam", "375"), bulten("reklam", "374"), bulten("reklam", "372", { metin_durumu: "okunamadi" })]));
    const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "375"));
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["reklam.ara", "reklam.getir"]);
    expect(zarf.belgeler[0]?.kunye).toMatchObject({ kimlik: "reklam:375" });
    d.saat.now += 60_000;
    const doc = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "372"));
    expect(await d.bitir()).toEqual([]);
    expect(doc.zarf.sorgu_yorumu.notlar).toEqual([OKUNAMADI, "reklam:372: liste önbellekten, 24.12.2026 10:05 tarihinde alındı"]);
  });

  test("listenin yalnız istenen satırı künye deposuna yazılır", async () => {
    const d = duzen(manifestler());
    d.yanit("reklam.ara", liste(Array.from({ length: 225 }, (_, i) => bulten("reklam", String(374 - i)))));
    d.yanit("reklam.getir", await belge(METIN));
    await kurumBelgesiGetir(d.ctx, hedefi("reklam", "200"));
    await d.bitir();
    expect([...d.kv.depo.keys()].filter((k) => !k.startsWith("y"))).toEqual(["k:reklam:200", "u:tr://kurul/reklam/200"]);
    expect(d.kv.yanitlar).toHaveLength(2);
  });

  test("eşleşen bölümler aramaya özgüdür: depoya yazılmaz, depodan okunan künyede çıkmaz", async () => {
    const aramadan = bulten("reklam", "374", { eslesen_bolumler: ["2026/1 — örnek konu"] });
    const d = await reklamDuzeni();
    d.yanit("reklam.ara", liste([aramadan]));
    await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
    await d.bitir();
    expect(JSON.parse(d.kv.depo.get("k:reklam:374")!.deger)).toEqual(bulten("reklam", "374"));

    // Depoda eskiden kalmış kayıt da göstermez.
    await d.kv.put("k:reklam:374", JSON.stringify(aramadan));
    const { zarf, belge: b } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
    for (const kunye of [zarf.belgeler[0]?.kunye, b?.kunye]) {
      expect(kunye).toMatchObject({ kimlik: "reklam:374" });
      expect(kunye).not.toHaveProperty("eslesen_bolumler");
    }
  });

  test("depoya kim yazarsa yazsın eşleşen bölümler ayıklanır; öbür künyeler aynı nesne olarak geçer", async () => {
    const d = duzen(manifestler());
    await kunyeKaydet(d.ctx.env, [bulten("spk", "2026/92", { eslesen_bolumler: ["Örnek bölüm"] }), rekabetKarari()]);
    expect(JSON.parse(d.kv.depo.get("k:spk:2026-92")!.deger)).toEqual(bulten("spk", "2026/92"));
    expect(d.kv.depo.get("k:rekabet:26-32-939-397")!.deger).toBe(JSON.stringify(Sonuc.parse(rekabetKarari())));
    const karar = rekabetKarari();
    expect(depoKunyesi(karar)).toBe(karar);
  });

  test("adresi değişen belge listeden bulunur, depodaki künye yenilenir: sonraki çağrı doğrudan yeni adrese gider", async () => {
    const YENI_ADRES = "https://ticaret.gov.tr/data/yeni-ad.pdf";
    const d = await reklamDuzeni();
    await kunyeKaydet(d.ctx.env, [bulten("reklam", "374")]);
    d.yanit("reklam.ara", liste([bulten("reklam", "374", { resmi_link: YENI_ADRES })]));
    const metin = await belge(METIN);
    d.yanit("reklam.getir", ({ adres }) => (adres === YENI_ADRES ? metin : hata("http_404")));
    const { zarf } = await kararGetir(d.ctx, { kimlik: "reklam:374" });
    expect((await d.bitir()).map(([istek]) => istek)).toEqual(["reklam.getir", "reklam.ara", "reklam.getir"]);
    expect(zarf).toMatchObject({ durum: "sonuc_var", kaynaklar_durumu: [{ durum: "tamam", sebep: null }], belgeler: [{ kunye: { resmi_link: YENI_ADRES } }] });
    d.saat.now += (YANIT_OMRU_SN + 1) * 1000;
    await kararGetir(d.ctx, { kimlik: "reklam:374" });
    expect(await d.bitir()).toEqual([["reklam.getir", { adres: YENI_ADRES, sayi: "374" }]]);
  });

  test("404 veren adres listede de aynıysa zarf http_404'tür; not ölü adresi değil listeyi gösterir", async () => {
    const d = await reklamDuzeni();
    await kunyeKaydet(d.ctx.env, [bulten("reklam", "374")]);
    d.yanit("reklam.getir", hata("http_404"));
    const { zarf } = await kararGetir(d.ctx, { kimlik: "reklam:374" });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404", kaynaklar_durumu: [{ kaynak: "reklam", durum: "erisilemedi", sebep: "http_404" }] });
    expect(zarf.sorgu_yorumu.notlar).toEqual([`resmî adres: ${AYARLAR.reklam.adres}`]);
  });

  describe("aynı numarayla birden çok belge", () => {
    const adres = (n: number): string => `https://www.rekabet.gov.tr/Karar?kararId=${n}${UUID.slice(1)}`;
    async function cokluDuzen(...adresler: string[]): Promise<Duzen> {
      const d = duzen(manifestler());
      d.yanit("rekabet.ara", liste([rekabetKarari({ kimlik: "rekabet:26-1-1-1", karar_no: "26-1/1-1" }), ...adresler.map((resmi_link) => rekabetKarari({ resmi_link }))]));
      d.yanit("rekabet.getir", await belge("Karar metni.", { kunye: rekabetKarari({ resmi_link: adresler[0]! }) }));
      return d;
    }
    const sor = async (d: Duzen) => (await kararGetir(d.ctx, { kimlik: "rekabet:26-32-939-397" })).zarf;

    const NOT = (n: number): string => `rekabet:26-32-939-397: aynı numarayla 2 belge var, ilki verildi; öbürleri: ${adres(n)}`;

    test("ilki verilir, not öbürlerinin adresini yazar; künye depoya yazılmaz, sonraki çağrı da söyler", async () => {
      const d = await cokluDuzen(adres(1), adres(1), adres(2));
      const ilk = await sor(d);
      expect(await d.bitir()).toEqual([["rekabet.ara", { sayi: "26-32/939-397" }], ["rekabet.getir", { adres: adres(1), sayi: "26-32/939-397" }]]);
      expect(ilk.belgeler[0]?.kunye).toMatchObject({ resmi_link: adres(1) });
      expect(ilk.sorgu_yorumu.notlar).toEqual([NOT(2)]);
      expect(ilk).toMatchObject({ uyari: ["eslesme_belirsiz"], agent_action_hint: "proceed_with_caveat" });
      expect([...d.kv.depo.keys()].filter((k) => !k.startsWith("y"))).toEqual([]);
      // Sitenin numara araması saklanmaz: yeniden sorulur, metin önbellektendir.
      expect((await sor(d)).sorgu_yorumu.notlar).toContain(NOT(2));
      expect(await d.bitir()).toEqual([["rekabet.ara", { sayi: "26-32/939-397" }]]);
    });

    test("bültende sonraki çağrının notu önbellekteki listeden gelir, siteye gidilmez", async () => {
      const d = await reklamDuzeni();
      const IKINCI = "https://ticaret.gov.tr/data/ikinci.pdf";
      d.yanit("reklam.ara", liste([bulten("reklam", "374"), bulten("reklam", "374", { resmi_link: IKINCI })], { uyarilar: ["eslesme_belirsiz"] }));
      for (const istekler of [LISTE_VE_BELGE, []]) {
        const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
        expect(zarf.sorgu_yorumu.notlar).toContain(`reklam:374: aynı numarayla 2 belge var, ilki verildi; öbürleri: ${IKINCI}`);
        expect(await d.bitir()).toEqual(istekler);
      }
    });

    test("depoda eskiden kalmış künye varsa o kullanılır, liste okunmaz", async () => {
      const d = await cokluDuzen(adres(1), adres(2));
      await kunyeKaydet(d.ctx.env, [rekabetKarari({ resmi_link: adres(2) })]);
      expect((await sor(d)).sorgu_yorumu.notlar).toEqual([]);
      expect(await d.bitir()).toEqual([["rekabet.getir", { adres: adres(2), sayi: "26-32/939-397" }]]);
    });

    test("sayı bütününü, not en çok üç adresi yazar", async () => {
      const zarf = await sor(await cokluDuzen(...[1, 2, 3, 4, 5].map(adres)));
      expect(zarf.sorgu_yorumu.notlar).toEqual([`rekabet:26-32-939-397: aynı numarayla 5 belge var, ilki verildi; öbürleri: ${[2, 3, 4].map(adres).join(", ")}`]);
    });

    test("metni verilmeyen ilk belge için «ilki verildi» denmez", async () => {
      const d = await reklamDuzeni();
      const IKINCI = "https://ticaret.gov.tr/data/ikinci.pdf";
      d.yanit("reklam.ara", liste([bulten("reklam", "374", { metin_durumu: "okunamadi" }), bulten("reklam", "374", { resmi_link: IKINCI })]));
      expect((await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"))).zarf.sorgu_yorumu.notlar).toEqual([OKUNAMADI, `reklam:374: aynı numarayla 2 belge var, ilkinin künyesi verildi; öbürleri: ${IKINCI}`]);
    });

    test("başka numaranın iki belgeli olması istenen numarayı belirsiz yapmaz", async () => {
      const d = await reklamDuzeni();
      d.yanit("reklam.ara", liste([bulten("reklam", "300"), bulten("reklam", "300", { resmi_link: "https://ticaret.gov.tr/data/ikinci.pdf" })], { uyarilar: ["eslesme_belirsiz"] }));
      expect((await kurumBelgesiGetir(d.ctx, hedefi("reklam", "299"))).zarf).toMatchObject({ sebep: "http_404", uyari: [] });
    });

    test("önbellekteki listenin ilk adresi ölmüşse liste canlıdan sorulur", async () => {
      const d = await reklamDuzeni();
      const [ILK, YENI, IKINCI] = ["ilk", "yeni", "ikinci"].map((ad) => `https://ticaret.gov.tr/data/${ad}.pdf`) as [string, string, string];
      const ikili = (ilk: string) => liste([bulten("reklam", "374", { resmi_link: ilk }), bulten("reklam", "374", { resmi_link: IKINCI })], { uyarilar: ["eslesme_belirsiz"] });
      d.yanit("reklam.ara", ikili(ILK));
      await kurumBelgesiGetir(d.ctx, hedefi("reklam", "300")); // liste önbelleğe girer
      await d.bitir();
      d.saat.now += 60_000;
      const metin = await belge(METIN);
      d.yanit("reklam.ara", ikili(YENI));
      d.yanit("reklam.getir", ({ adres }) => (adres === YENI ? metin : hata("http_404")));
      const { zarf } = await kurumBelgesiGetir(d.ctx, hedefi("reklam", "374"));
      expect((await d.bitir()).map(([istek]) => istek)).toEqual(["reklam.getir", "reklam.ara", "reklam.getir"]);
      expect(zarf.belgeler[0]?.kunye).toMatchObject({ resmi_link: YENI });
    });

    test("yinelenmiş satır ikinci belge sayılmaz", async () => {
      const d = await cokluDuzen(adres(1), adres(1));
      expect((await sor(d)).sorgu_yorumu.notlar).toEqual([]);
      await d.bitir();
      expect(d.kv.depo.has("k:rekabet:26-32-939-397")).toBe(true);
    });

    test("ilki açılamadıysa «verildi» denmez", async () => {
      const d = await cokluDuzen(adres(1), adres(2));
      d.yanit("rekabet.getir", hata("http_503"));
      const zarf = await sor(d);
      expect(zarf.sorgu_yorumu.notlar).toEqual([`resmî adres: ${adres(1)}`, `rekabet:26-32-939-397: aynı numarayla 2 belge var, ilki istendi; öbürleri: ${adres(2)}`]);
      expect(zarf.uyari).toEqual(["eslesme_belirsiz"]);
    });
  });

  test("belgeden okunan künye de depoya yazılır: adresiyle açılan karar sonra numarasıyla listesiz bulunur", async () => {
    const d = duzen(manifestler());
    d.yanit("rekabet.getir", await belge("Karar metni.", { kunye: rekabetKarari() }));
    await kurumBelgesiGetir(d.ctx, hedefi("rekabet", REKABET_ADRESI));
    expect(await d.bitir()).toEqual([["rekabet.getir", { adres: REKABET_ADRESI }]]);
    const { zarf } = await kararGetir(d.ctx, { kimlik: "rekabet:26-32-939-397" });
    expect(await d.bitir()).toEqual([["rekabet.getir", { adres: REKABET_ADRESI, sayi: "26-32/939-397" }]]);
    expect(zarf.belgeler[0]?.kunye).toEqual(rekabetKarari());
  });

  test("istek kurumun kovasına gider; günlükte numara, adres ve metin yoktur", async () => {
    const d = await reklamDuzeni();
    const kovalar: string[] = [];
    const { bekci } = d.ctx;
    await kurumBelgesiGetir({ ...d.ctx, bekci: (kova) => (kovalar.push(kova), bekci!(kova)) }, hedefi("reklam", "374"));
    await d.bitir();
    expect(new Set(kovalar)).toEqual(new Set(["ticaret"]));
    const yazilan = JSON.stringify([...gunluk.mock.calls, ...hataGunlugu.mock.calls]);
    expect(gunluk).toHaveBeenCalledTimes(2);
    for (const gizli of ["374", "ticaret.gov.tr", "Örnek", "sayılı"]) expect(yazilan).not.toContain(gizli);
  });
});
