// `kurum_karari_ara` ve `kurum_karari_getir`: Reklam Kurulu, Rekabet Kurulu, SPK (Tur 13, Görev 8). Düz Node; bekçi, saat ve KV sahtedir. Bültenler sentetiktir, adlar uydurmadır.
// Manifest gerçektir, yalnız üç kurumun `durum`u burada `aktif` yazılır.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import type { AracBaglami } from "../src/araclar/baglam";
import { kararGetirZarfi } from "../src/araclar/karar";
import { SPK_GIZLILIK_NOTU } from "../src/araclar/bulten-getir";
import { bolumSuz } from "../src/araclar/konu-terimleri";
import { BULTEN_TARAMA, kurumAraIstegi, kurumBelgeAra, kurumBelgeGetirZarfi } from "../src/araclar/kurum-belge";
import { kurumKarariAra, kurumKarariAraclariniKaydet, kurumKarariGetir } from "../src/araclar/kurum-karari";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { GirdiHatasi } from "../src/girdi-hatasi";
import { bultenMetni, type BultenBolumu } from "../src/kaynak/bulten";
import { NUMARA_DOGRULANMADI, reklamBulteni } from "../src/kaynak/reklam-bulteni";
import { kunyeKaydet } from "../src/kunye-onbellek";
import { listeAyari, type ListeBelgeAyari, type ListeKurumu } from "../src/kurumlar";
import { manifestler as gercekManifestler, type Manifestler } from "../src/manifestler";
import { sha256Hex } from "../src/ozet";
import { Sonuc, type CagriSonucu, type KurumBelgesi, type Kunye, type Sebep } from "../src/tipler";
import { Zarf } from "../src/zarf";
import "./yardimci/reklam-metni";
import "./yardimci/spk-metni";

// --- sahte altyapı ---------------------------------------------------------------------------------------------------------

const SAAT0 = Date.UTC(2026, 11, 24, 6, 5, 9); // 24.12.2026 09:05 İstanbul

/** Süre kendiliğinden dolmaz; saati yanıtlar ilerletir. */
class SahteSaat implements Saat {
  now = SAAT0;
  simdi(): number {
    return this.now;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => (iptal?.aborted ? coz() : iptal?.addEventListener("abort", () => coz(), { once: true })));
  }
}

class SahteKV {
  depo = new Map<string, { deger: string; metadata: unknown }>();
  async get(anahtar: string): Promise<string | null> {
    return this.depo.get(anahtar)?.deger ?? null;
  }
  async getWithMetadata(anahtar: string): Promise<{ value: string | null; metadata: unknown }> {
    const k = this.depo.get(anahtar);
    return { value: k?.deger ?? null, metadata: k?.metadata ?? null };
  }
  async put(anahtar: string, deger: string, secenek?: { metadata?: unknown }): Promise<void> {
    this.depo.set(anahtar, { deger, metadata: secenek?.metadata ?? null });
  }
  get kunyeler(): string[] {
    return [...this.depo.keys()].filter((k) => k.startsWith("k:"));
  }
}

const acik = (ek: Partial<Record<ListeKurumu, Partial<ListeBelgeAyari>>> = {}): Manifestler => {
  const m = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string; genel_adaptor: object }> };
  for (const kurum of ["reklam", "rekabet", "spk"] as const) Object.assign(m.kaynaklar[kurum]!, { durum: "aktif", genel_adaptor: { ...m.kaynaklar[kurum]!.genel_adaptor, ...ek[kurum] } });
  return m as unknown as Manifestler;
};
/** SPK metninin bölüm başlığıyla sınırlı açıldığı ayar; yayımlanan ayar `metin: tam`dır. */
const SPK_METINLI = acik({ spk: { metin: "izinli_bolumler", izinli_basliklar: ["ÖRNEK"] } });

type Govde = Record<string, unknown>;
type Yanit = CagriSonucu | ((govde: Govde) => CagriSonucu | Promise<CagriSonucu>);

function duzen(manifestler: Manifestler = acik()) {
  const saat = new SahteSaat();
  const kv = new SahteKV();
  const yanitlar = new Map<string, Yanit>();
  const istekler: [string, Govde][] = [];
  let arkaPlan: Promise<unknown>[] = [];
  let engel: string | undefined;
  const baglam = {
    env: { KUNYE_KV: kv, HAM: { head: async () => null, put: async () => ({}) } },
    manifestler,
    bekci: () => ({
      cagir: async ({ kaynak, islem, govde }: CagriIstegi): Promise<CagriSonucu> => {
        istekler.push([`${kaynak}.${islem}`, govde as Govde]);
        const y = yanitlar.get(`${kaynak}.${islem}`);
        if (y === undefined) throw new Error("beklenmeyen istek");
        return typeof y === "function" ? y(govde as Govde) : y;
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {}, ...(engel === undefined ? {} : { son_engel_zamani: engel }) }),
    }),
    saat,
    arkaPlan: (soz: Promise<unknown>) => void arkaPlan.push(soz),
    arsiv: null,
  } as unknown as AracBaglami;
  return {
    baglam,
    saat,
    kv,
    yanit: (istek: string, y: Yanit): void => void yanitlar.set(istek, y),
    engelle: (zaman: string): void => void (engel = zaman),
    /** Arka plandaki yazmaları bekler; o ana kadarki istekleri verip sayacı sıfırlar. */
    async bitir(): Promise<[string, Govde][]> {
      await Promise.all(arkaPlan);
      arkaPlan = [];
      return istekler.splice(0);
    },
  };
}
type Duzen = ReturnType<typeof duzen>;

// --- veri üreticileri ------------------------------------------------------------------------------------------------------

const AD = { reklam: "Reklam Kurulu", spk: "Sermaye Piyasası Kurulu" } as const;
const adresi = (kurum: "reklam" | "spk", sayi: string): string =>
  kurum === "reklam" ? `https://ticaret.gov.tr/data/sentetik/${sayi}.pdf` : `https://spk.gov.tr/data/0123456789abcdef01234567/${sayi.replace("/", "-")}.pdf`;
const bulten = (kurum: "reklam" | "spk", sayi: string, ek: Record<string, unknown> = {}): KurumBelgesi =>
  Sonuc.parse({
    tip: "kurum_belgesi",
    kaynak: kurum,
    kimlik: `${kurum}:${sayi.replace("/", "-")}`,
    kurum: AD[kurum],
    tur: kurum === "reklam" ? "REKLAM_KURULU_BULTENI" : "SPK_BULTENI",
    sayi,
    tarih: "2026-10-08",
    baslik: `${sayi} sayılı bülten`,
    metin_durumu: "acilabilir",
    resmi_link: adresi(kurum, sayi),
    tr_uri: `tr://kurul/${kurum}/${sayi.replace("/", "-")}`,
    ...ek,
  }) as KurumBelgesi;
const inen = (bas: number, son: number): number[] => Array.from({ length: bas - son + 1 }, (_, i) => bas - i);
const reklamlar = (bas: number, son: number): KurumBelgesi[] => inen(bas, son).map((n) => bulten("reklam", String(n)));
const spkler = (bas: number, son: number, yil = 2026): KurumBelgesi[] => inen(bas, son).map((n) => bulten("spk", `${yil}/${n}`));

const UUID = "0a1b2c3d-1111-2222-3333-444455556666";
const rekabet = (no: string | null, ek: Partial<Kunye> = {}): Kunye =>
  Sonuc.parse({
    tip: "karar",
    kaynak: "rekabet",
    kimlik: no === null ? `rekabet:k${UUID}` : `rekabet:${no.replace("/", "-")}`,
    tur: "REKABET_KURULU_KARARI",
    mahkeme: "Rekabet Kurulu",
    daire: "Örnek Gıda A.Ş. ön araştırması",
    esas_no: "",
    karar_no: no,
    karar_tarihi: "2026-10-08",
    resmi_link: `https://www.rekabet.gov.tr/Karar?kararId=${UUID}`,
    tr_uri: no === null ? null : `tr://kurul/rekabet/${no.replace("/", "-")}`,
    ...ek,
  }) as Kunye;

const liste = (ogeler: Sonuc[], { toplam = ogeler.length, uyarilar = [] }: { toplam?: number; uyarilar?: string[] } = {}): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
const OTESI = hata("http_400", "sayfa_toplamin_otesinde");
const belge = async (metin: string): Promise<CagriSonucu> => ({ tamam: true, veri: { kunye: null, mime: "application/pdf", metin, ham_sha256: await sha256Hex(`ham ${metin}`), ham_b64: null, uyarilar: [] } });

const karar = (no: string, konu: string, govde = "İdari para cezası verilmesine karar verilmiştir."): BultenBolumu => ({ baslik: `${no} · Örnek Ticaret A.Ş. · ${konu}`, govde });
const GIDA = karar("2026/1001", "gıda takviyesi reklamı");
const KOZMETIK = karar("2026/1002", "kozmetik ürün tanıtımı");

/** Bütün bültenleri `reklam.getir`de verilen bölümleri taşıyan düzen; `bolumler`de olmayan bülten eşleşmez. */
async function reklamDuzeni(satirlar: Sonuc[], bolumler: Record<string, BultenBolumu[]> = {}, manifestler?: Manifestler): Promise<Duzen> {
  const d = duzen(manifestler);
  d.yanit("reklam.ara", liste(satirlar));
  d.yanit("reklam.getir", ({ sayi }) => belge(bultenMetni(bolumler[String(sayi)] ?? [KOZMETIK])));
  return d;
}

const zarfOku = (r: { isError?: boolean; structuredContent?: unknown }): Zarf => {
  expect(r.isError ?? false, JSON.stringify(r)).toBe(false);
  return Zarf.parse(r.structuredContent);
};
const ara = async (d: Duzen, girdi: Govde): Promise<Zarf> => zarfOku(await kurumKarariAra(girdi, d.baglam));
const getir = async (d: Duzen, girdi: Govde): Promise<Zarf> => zarfOku(await kurumKarariGetir(girdi, d.baglam));
const hataMetni = (r: { isError?: boolean; content: unknown[] }): string => {
  expect(r.isError).toBe(true);
  return (r.content[0] as { text: string }).text;
};
const kimlikler = (z: Zarf): string[] => z.sonuclar.map((s) => ("kimlik" in s ? s.kimlik : "?"));
const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
const okunan = (istekler: [string, Govde][]): unknown[] => istekler.filter(([i]) => i.endsWith(".getir")).map(([, g]) => g["sayi"]);

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// --- bölüm süzgeci -----------------------------------------------------------------------------------------------------------

describe("bolumSuz", () => {
  const bulur = (bolum: BultenBolumu, sorgu: string): boolean => bolumSuz([bolum], sorgu).length === 1;

  test("sozcuklerin_hepsi_gecer", () => {
    for (const sorgu of ["gıda takviyesi reklamı", "takviye gıda", "GIDA TAKVİYESİ", "GIDA TAKVIYESI", "gıda takviyelerinin reklamı", '"gıda takviyesi"', "gıda ve takviye", "(gıda), takviye;"]) expect(bulur(GIDA, sorgu), sorgu).toBe(true);
    for (const sorgu of ["gıda kozmetik", "kozmetik", "gıda takviyesi ve ilaç"]) expect(bulur(GIDA, sorgu), sorgu).toBe(false);
  });

  test("gövdede geçen sözcük de sayılır; başlık ile gövde birlikte bakılır", () => {
    expect(bulur(GIDA, "gıda para cezası")).toBe(true);
    expect(bolumSuz([KOZMETIK, GIDA, KOZMETIK], "takviye")).toEqual([GIDA]);
  });

  test("numara bölünmüş ve bitişik yazımıyla bulunur; kanun numarası «sayılı» olmadan da", () => {
    const kanunlu = karar("2026/1003", "örnek konu", "6502 sayılı Kanun'un 61 inci maddesine aykırıdır.");
    for (const sorgu of ["2026/1003", "6502", "6502 sayılı Kanun", "6502 sayılı Kanun madde 61", "61. maddesi", "m.61"]) expect(bulur(kanunlu, sorgu), sorgu).toBe(true);
    for (const sorgu of ["2026/1004", "4077", "4077 sayılı Kanun", "madde 62"]) expect(bulur(kanunlu, sorgu), sorgu).toBe(false);
  });

  test("yalnız durak sözcükse onlar aranır; harf ve rakam yoksa hiçbir bölüm eşleşmez", () => {
    expect(bulur(karar("2026/1", "örnek", "hakkında karar"), "hakkında")).toBe(true);
    expect(bulur(GIDA, "hakkında")).toBe(false);
    expect(bulur(GIDA, "?!")).toBe(false);
  });
});

// --- numara --------------------------------------------------------------------------------------------------------------------

describe("ara: sorgu bir numara", () => {
  test("belge listede aranır, metni açılmaz", async () => {
    for (const [kurum, sorgu, ogeler, istek] of [
      ["reklam", "373", reklamlar(374, 372), ["reklam.ara", {}]],
      ["spk", "2026/91", spkler(92, 63), ["spk.ara", { yil: 2026 }]],
      ["rekabet", "26-32/939-397", [rekabet("26-32/939-397"), rekabet("26-32/939-39")], ["rekabet.ara", { sayi: "26-32/939-397" }]],
    ] as const) {
      const d = duzen();
      d.yanit(`${kurum}.ara`, liste([...ogeler]));
      const z = await ara(d, { kurum, sorgu });
      expect(kimlikler(z), kurum).toEqual([`${kurum}:${sorgu.replace("/", "-")}`]);
      expect([z.durum, z.toplam], kurum).toEqual(["sonuc_var", 1]);
      expect(await d.bitir(), kurum).toEqual([istek]);
    }
  });

  test("SPK'da numara ilk sayfada değilse sayfasına gidilir", async () => {
    const d = duzen();
    d.yanit("spk.ara", ({ sayfa = 1 }) => liste(spkler(92 - (Number(sayfa) - 1) * 30, 63 - (Number(sayfa) - 1) * 30), { uyarilar: ["sonuc_tavani_kesildi"] }));
    expect(kimlikler(await ara(d, { kurum: "spk", sorgu: "2026/40" }))).toEqual(["spk:2026-40"]);
    expect(await d.bitir()).toEqual([["spk.ara", { yil: 2026 }], ["spk.ara", { yil: 2026, sayfa: 2 }]]);
  });

  test("aynı numarayı taşıyan belgelerin hepsi döner, hiçbiri depoya yazılmaz", async () => {
    const d = duzen();
    d.yanit("reklam.ara", liste([bulten("reklam", "374"), bulten("reklam", "373"), bulten("reklam", "373", { resmi_link: "https://ticaret.gov.tr/data/sentetik/baska.pdf" })], { uyarilar: ["eslesme_belirsiz"] }));
    const z = await ara(d, { kurum: "reklam", sorgu: "373" });
    expect(kimlikler(z)).toEqual(["reklam:373", "reklam:373"]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    await d.bitir();
    expect(d.kv.kunyeler).toEqual([]);
  });

  test("listede olmayan numara: «listede yok» notu, temkin ipucu; önbellekteki listeye değil canlıya dayanır", async () => {
    const d = duzen();
    d.yanit("reklam.ara", liste(reklamlar(373, 370)));
    await ara(d, { kurum: "reklam" });
    await d.bitir();
    d.saat.now += 60_000;
    const z = await ara(d, { kurum: "reklam", sorgu: "374" });
    expect(await d.bitir()).toEqual([["reklam.ara", {}]]);
    expect(z).toMatchObject({ durum: "sonuc_yok", toplam: 0, agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z)).toContain("reklam:374: listede yok");
    d.yanit("reklam.ara", liste(reklamlar(375, 370)));
    expect(kimlikler(await ara(d, { kurum: "reklam", sorgu: "375" }))).toEqual(["reklam:375"]);
  });

  test("liste düştüyse «yok» denmez", async () => {
    const d = duzen();
    d.yanit("reklam.ara", hata("http_503"));
    expect(await ara(d, { kurum: "reklam", sorgu: "374" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
  });

  test("numarada yok sayılan alanlar söylenir: tarih, sayfa, sayfa_boyutu", async () => {
    const d = duzen();
    d.yanit("reklam.ara", liste(reklamlar(374, 360)));
    const z = await ara(d, { kurum: "reklam", sorgu: "374", sayfa: 2, sayfa_boyutu: 5 });
    expect(kimlikler(z)).toEqual(["reklam:374"]);
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(notlar(z)).toContain("sayfa, sayfa_boyutu yok sayıldı: sorgu bir belge numarası");
    expect(notlar(await ara(d, { kurum: "reklam", sorgu: "374", sayfa: 2 }))).toContain("sayfa yok sayıldı: sorgu bir belge numarası");
    expect(notlar(await ara(d, { kurum: "reklam", sorgu: "374", tarih_bitis: "2026-01-01" }))).toContain("tarih süzgeci uygulanmadı: sorgu bir belge numarası");
    expect((await ara(d, { kurum: "reklam", sorgu: "374", sayfa: 1 })).uyari).not.toContain("filtre_yok_sayildi"); // yok sayılan bir şey yok
  });

  test("numarası bilinmeyen Rekabet kararının adresi aranmaz, getir'e yönlendirilir", async () => {
    const d = duzen();
    expect(hataMetni(await kurumKarariAra({ kurum: "rekabet", sorgu: `rekabet:k${UUID}` }, d.baglam))).toContain("kurum_karari_getir");
    expect(await d.bitir()).toEqual([]);
  });
});

// --- liste ---------------------------------------------------------------------------------------------------------------------

describe("ara: sorgu yok", () => {
  test("reklam: liste bütündür; sayfa ve sayfa_boyutu geçerli, yeni önce", async () => {
    const d = duzen();
    d.yanit("reklam.ara", liste([...reklamlar(200, 150), ...reklamlar(374, 201)]));
    const z = await ara(d, { kurum: "reklam" });
    expect(kimlikler(z)).toEqual(inen(374, 365).map((n) => `reklam:${n}`));
    expect(z).toMatchObject({ durum: "sonuc_var", toplam: 225, agent_action_hint: "auto_proceed" });
    expect(await d.bitir()).toEqual([["reklam.ara", {}]]);
    expect(kimlikler(await ara(d, { kurum: "reklam", sayfa: 3, sayfa_boyutu: 4 }))).toEqual(inen(366, 363).map((n) => `reklam:${n}`));
    expect(await ara(d, { kurum: "reklam", sayfa: 50 })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400" });
    expect(await d.bitir()).toEqual([]); // sonraki sayfalar önbellekteki listedendir
  });

  test("reklam: tarih süzgeci listenin bütününde; tarihi okunamayan satır girmez ve söylenir", async () => {
    const d = duzen();
    d.yanit("reklam.ara", liste([...inen(374, 340).map((n) => bulten("reklam", String(n), { tarih: `${n >= 360 ? 2026 : 2025}-01-15` })), bulten("reklam", "151", { tarih: null })]));
    const z = await ara(d, { kurum: "reklam", tarih_baslangic: "2025-01-01", tarih_bitis: "2025-12-31", sayfa: 2, sayfa_boyutu: 15 });
    expect(kimlikler(z)).toEqual(inen(344, 340).map((n) => `reklam:${n}`));
    expect(z.toplam).toBe(20);
    expect(z.uyari).not.toContain("istemci_tarafi_suzme");
    expect(notlar(z)).toContain("tarihi okunamayan 1 bülten");
    const bos = await ara(d, { kurum: "reklam", tarih_bitis: "2020-01-01" });
    expect(bos).toMatchObject({ durum: "sonuc_yok", toplam: 0, agent_action_hint: "proceed_with_caveat" }); // tarihsiz satır o güne ait olabilir
  });

  test("reklam: önbellekteki listede uyan yoksa canlıya bir kez sorulur", async () => {
    const d = duzen();
    d.yanit("reklam.ara", liste(reklamlar(373, 370)));
    await ara(d, { kurum: "reklam" });
    await d.bitir();
    d.saat.now += 60_000;
    d.yanit("reklam.ara", liste([bulten("reklam", "374", { tarih: "2026-12-20" }), ...reklamlar(373, 370)]));
    expect(kimlikler(await ara(d, { kurum: "reklam", tarih_baslangic: "2026-12-01" }))).toEqual(["reklam:374"]);
    expect(await d.bitir()).toEqual([["reklam.ara", {}]]);
  });

  test("spk: sitenin sayfası; tarih yoksa yıl gönderilmez, sonraki sayfa dönen numaraların yılıyla istenir", async () => {
    const d = duzen();
    d.yanit("spk.ara", ({ sayfa = 1 }) => liste(sayfa === 1 ? spkler(92, 63, 2025) : spkler(62, 33, 2025), { uyarilar: ["sonuc_tavani_kesildi"] }));
    const z = await ara(d, { kurum: "spk", sayfa_boyutu: 5 });
    expect(z.sonuclar).toHaveLength(30);
    expect(z.uyari).toEqual(expect.arrayContaining(["filtre_yok_sayildi", "sonuc_tavani_kesildi"]));
    expect(z.uyari).not.toContain("istemci_tarafi_suzme");
    expect(notlar(z)).toMatch(/sayfa_boyutu yok sayıldı: spk sayfa başına 30 bülten verir/);
    expect(await d.bitir()).toEqual([["spk.ara", {}]]);
    d.saat.now += 13 * 3_600_000; // önbelleğin ömrü doldu
    expect(kimlikler(await ara(d, { kurum: "spk", sayfa: 2 }))[0]).toBe("spk:2025-62");
    expect(await d.bitir()).toEqual([["spk.ara", {}], ["spk.ara", { yil: 2025, sayfa: 2 }]]);
  });

  test("spk: yıl tarih_bitis'ten, yoksa tarih_baslangic'tan; yalnız getirilen sayfa süzülür", async () => {
    const d = duzen();
    d.yanit("spk.ara", ({ yil }) => liste([bulten("spk", `${yil}/2`, { tarih: `${yil}-02-10` }), bulten("spk", `${yil}/1`, { tarih: `${yil}-01-10` })]));
    const z = await ara(d, { kurum: "spk", tarih_baslangic: "2024-05-01", tarih_bitis: "2025-01-31" });
    expect(kimlikler(z)).toEqual(["spk:2025-1"]);
    expect(z.uyari).toContain("istemci_tarafi_suzme");
    expect(notlar(z)).toContain("yalnız 2025 listesine bakıldı");
    await ara(d, { kurum: "spk", tarih_baslangic: "2024-02-01", sayfa: 2 });
    expect(await d.bitir()).toEqual([["spk.ara", { yil: 2025 }], ["spk.ara", { yil: 2024, sayfa: 2 }]]);
    expect(await ara(d, { kurum: "spk", tarih_baslangic: "2026-12-01", tarih_bitis: "2026-12-05" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
  });

  test("spk: yeni yılın sayfası ocakta henüz yoksa kaynak bozuk görünmez", async () => {
    const d = duzen();
    d.saat.now = Date.UTC(2027, 0, 3, 9);
    d.yanit("spk.ara", hata("ayristirma_kaymasi", "liste_bos"));
    const z = await ara(d, { kurum: "spk", tarih_baslangic: "2027-01-01" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_404" });
    expect(notlar(z)).toContain("2027 sayfası henüz açılmamış ya da boş olabilir");
    d.saat.now = Date.UTC(2027, 2, 3, 9);
    expect((await ara(d, { kurum: "spk", tarih_baslangic: "2027-01-01" })).sebep).toBe("ayristirma_kaymasi");
  });

  // Adres yıl taşır: toplam ve son sayfa yalnız o yılındır. Yıl dönen numaradan okunur, bugünden değil.
  test.each([
    ["yıl içinde", Date.UTC(2026, 11, 27, 9), spkler(92, 63), "spk: yalnız 2026 bültenleri listelendi, toplam o yılındır; 2025 için tarih_bitis: 2025-12-31"],
    ["yeni yılın sayfası yok, önceki yıl döndü", Date.UTC(2027, 0, 5, 9), spkler(92, 63), "spk: yalnız 2026 bültenleri listelendi, toplam o yılındır; 2027 listesi henüz açılmamış ya da boş; 2025 için tarih_bitis: 2025-12-31"],
    ["yeni yılın ilk bülteni", Date.UTC(2027, 0, 10, 9), spkler(1, 1, 2027), "spk: yalnız 2027 bültenleri listelendi, toplam o yılındır; 2026 için tarih_bitis: 2026-12-31"],
  ] as const)("spk: tarihsiz liste hangi yılın olduğunu söyler, otomatik devam etmez (%s)", async (_ad, simdi, satirlar, not) => {
    const d = duzen();
    d.saat.now = simdi;
    d.yanit("spk.ara", liste([...satirlar]));
    const z = await ara(d, { kurum: "spk" });
    expect(z.durum).toBe("sonuc_var");
    expect(z.sorgu_yorumu.notlar).toContain(not);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("spk: yılın son sayfası da yılı söyler; ocakta ilk sayfanın ötesi sorulunca önceki yılın yolu yazar", async () => {
    const d = duzen();
    d.saat.now = Date.UTC(2026, 11, 27, 9);
    d.yanit("spk.ara", ({ sayfa = 1 }) => (sayfa === 1 ? liste(spkler(92, 63), { uyarilar: ["sonuc_tavani_kesildi"] }) : liste(spkler(2, 1), { toplam: 92 })));
    const son = await ara(d, { kurum: "spk", sayfa: 4 });
    expect(son).toMatchObject({ toplam: 92, agent_action_hint: "proceed_with_caveat" });
    expect(notlar(son)).toContain("yalnız 2026 bültenleri listelendi");

    const o = duzen();
    o.saat.now = Date.UTC(2027, 0, 10, 9);
    o.yanit("spk.ara", ({ sayfa = 1 }) => (sayfa === 1 ? liste(spkler(1, 1, 2027)) : OTESI));
    const otesi = await ara(o, { kurum: "spk", sayfa: 2 });
    expect(otesi.sonuclar).toEqual([]);
    expect(otesi.agent_action_hint).not.toBe("auto_proceed");
    expect(notlar(otesi)).toContain("2026 için tarih_bitis: 2026-12-31");
  });

  test("spk: yıl dönümünü aşan tarih aralığında yalnız bakılan yıl yazar, yıl iki kez söylenmez", async () => {
    const d = duzen();
    d.saat.now = Date.UTC(2027, 0, 10, 9);
    d.yanit("spk.ara", ({ yil }) => liste([bulten("spk", `${yil}/1`, { tarih: `${yil}-01-08` })]));
    const z = await ara(d, { kurum: "spk", tarih_baslangic: "2026-12-01", tarih_bitis: "2027-01-10" });
    expect(kimlikler(z)).toEqual(["spk:2027-1"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(notlar(z)).toContain("yalnız 2027 listesine bakıldı");
    expect(notlar(z)).not.toContain("bültenleri listelendi");
  });

  test("rekabet: sitenin sayfası, sırası olduğu gibi; numarası ve tarihi okunamayan karar da döner", async () => {
    const d = duzen();
    d.yanit("rekabet.ara", liste([rekabet("26-32/939-397"), rekabet(null, { karar_tarihi: null, daire: null }), rekabet("26-40/1-1", { karar_tarihi: "2026-11-01" })], { toplam: 10_585 }));
    const z = await ara(d, { kurum: "rekabet", sayfa: 2 });
    expect(kimlikler(z)).toEqual(["rekabet:26-32-939-397", `rekabet:k${UUID}`, "rekabet:26-40-1-1"]);
    expect(z.toplam).toBe(10_585);
    expect(notlar(z)).toContain("rekabet: liste karar tarihi sırasında değildir");
    expect(await d.bitir()).toEqual([["rekabet.ara", { sayfa: 2 }]]);
  });
});

// --- konu: bültenler -------------------------------------------------------------------------------------------------------------

describe("ara: bültenlerde konu", () => {
  test("son_uc_bulten_ve_ikinci_sayfa", async () => {
    const satirlar = [...reklamlar(374, 372), bulten("reklam", "371", { metin_durumu: "okunamadi" }), ...reklamlar(370, 360)];
    const d = await reklamDuzeni(satirlar, { 374: [KOZMETIK, GIDA], 372: [GIDA], 370: [GIDA] });
    const { zarf, sureYetmedi } = await kurumBelgeAra(d.baglam, { kurum: "reklam", sorgu: "gıda takviyesi" }, "reklam");
    expect(await d.bitir()).toEqual([["reklam.ara", {}], ...[374, 373, 372].map((n) => ["reklam.getir", { adres: adresi("reklam", String(n)), sayi: String(n) }])]);
    expect(zarf.sonuclar).toEqual([bulten("reklam", "374", { eslesen_bolumler: [GIDA.baslik] }), bulten("reklam", "372", { eslesen_bolumler: [GIDA.baslik] })]);
    expect([zarf.durum, zarf.toplam, sureYetmedi]).toEqual(["sonuc_var", 2, false]);
    expect(zarf.sorgu_yorumu.notlar).toContain("reklam: konu yalnız şu bültenlerin metninde arandı: 374, 373, 372. Daha eskileri için sayfa: 2.");
    expect(zarf.uyari).toContain("sorgu_dar_olabilir"); // sonuç varken de: 225 bültenin üçüne bakıldı
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");

    d.saat.now += 60_000;
    const iki = await ara(d, { kurum: "reklam", sorgu: "gıda takviyesi", sayfa: 2 });
    expect(okunan(await d.bitir())).toEqual(["370", "369", "368"]); // 371 .doc: atlanır, sayılmaz
    expect(kimlikler(iki)).toEqual(["reklam:370"]);
    expect(notlar(iki)).toContain("arandı: 370, 369, 368. Daha eskileri için sayfa: 3.");
    expect(notlar(iki)).toContain("371 taranmadı (metni okunamıyor)");
  });

  test("daha eskisi yoksa sonraki sayfa önerilmez; listenin sonrası sayfa ötesidir", async () => {
    const d = await reklamDuzeni(reklamlar(374, 372), { 373: [GIDA] });
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(z.sorgu_yorumu.notlar).toContain("reklam: konu yalnız şu bültenlerin metninde arandı: 374, 373, 372.");
    expect(await ara(d, { kurum: "reklam", sorgu: "gıda", sayfa: 2 })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400" });
  });

  test("SPK'da bir sayfası resim olan bültenin okunan metni aranır, eksiği ayrıca yazar", async () => {
    const d = duzen(SPK_METINLI);
    d.yanit("spk.ara", liste(spkler(92, 90)));
    d.yanit("spk.getir", async ({ sayi }) => {
      const b = (await belge(bultenMetni([GIDA]))) as Extract<CagriSonucu, { tamam: true }>;
      return { ...b, veri: { ...(b.veri as object), uyarilar: sayi === "2026/91" ? ["govde_resim_olabilir"] : [] } } as CagriSonucu;
    });
    const z = await ara(d, { kurum: "spk", sorgu: "gıda" });
    expect(kimlikler(z)).toEqual(["spk:2026-92", "spk:2026-91", "spk:2026-90"]);
    expect(z.uyari).toContain("govde_resim_olabilir");
    expect(notlar(z)).toContain("spk: konu yalnız şu bültenlerin metninde arandı: 2026/92, 2026/91, 2026/90. 2026/91: en az bir sayfasında yazının yerinde resim olabilir, oradaki yazı aranmadı; bulunmayan konu için orada «yok» denemez.");
  });

  test("tarih süzgecine uyan en yeni üç bülten okunur", async () => {
    const d = await reklamDuzeni(inen(374, 360).map((n) => bulten("reklam", String(n), { tarih: n >= 370 ? "2026-10-08" : "2026-02-08" })), { 369: [GIDA] });
    expect(kimlikler(await ara(d, { kurum: "reklam", sorgu: "gıda", tarih_bitis: "2026-06-30" }))).toEqual(["reklam:369"]);
    expect(okunan(await d.bitir())).toEqual(["369", "368", "367"]);
  });

  test("aralıkta bülten yoksa konunun hiçbir metinde aranmadığı söylenir, sorguyu genişletmek önerilmez", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda", tarih_bitis: "2020-06-30" });
    expect(okunan(await d.bitir())).toEqual([]);
    expect(z).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).not.toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain("reklam: bu tarih aralığında bülten gelmedi; konu hiçbir metinde aranmadı, sorguyu değil tarihi değiştirin");
  });

  test("sure_yetmezse_okunanlar_doner_okunmayan_soylenir", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    let sayi = 0;
    d.yanit("reklam.getir", async () => {
      if (++sayi === 2) d.saat.now = SAAT0 + 26_000; // kalan 24 sn < 25 sn
      return belge(bultenMetni([GIDA]));
    });
    const { zarf, sureYetmedi } = await kurumBelgeAra(d.baglam, { kurum: "reklam", sorgu: "gıda" }, "reklam");
    expect(okunan(await d.bitir())).toEqual(["374", "373"]);
    expect(kimlikler(zarf)).toEqual(["reklam:374", "reklam:373"]);
    expect(notlar(zarf)).toContain("372 okunmadı (süre yetmedi)");
    expect(notlar(zarf)).toContain("arandı: 374, 373.");
    expect(sureYetmedi).toBe(true);
  });

  test("süre bitince eşleşme de yoksa «sonuç yok» denmez", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    d.yanit("reklam.getir", async () => ((d.saat.now = SAAT0 + 26_000), belge(bultenMetni([KOZMETIK]))));
    const { zarf, sureYetmedi } = await kurumBelgeAra(d.baglam, { kurum: "reklam", sorgu: "gıda" }, "reklam");
    expect([zarf.durum, zarf.sebep, sureYetmedi]).toEqual(["kaynak_erisilemedi", "zaman_asimi", true]);
    expect(notlar(zarf)).toContain("arandı: 374.");
    expect(notlar(zarf)).toContain("373, 372 okunmadı (süre yetmedi)");
  });

  test("süre azaldıysa da önbellekteki metin okunur: siteye gidilmez", async () => {
    const d = await reklamDuzeni(reklamlar(374, 372), { 372: [GIDA] });
    await ara(d, { kurum: "reklam", sorgu: "gıda" });
    await d.bitir();
    d.saat.now += 60_000;
    const { zarf, sureYetmedi } = await kurumBelgeAra({ ...d.baglam, sonAn: d.saat.now + 10_000 } as AracBaglami, { kurum: "reklam", sorgu: "gıda" }, "reklam");
    expect([kimlikler(zarf), sureYetmedi]).toEqual([["reklam:372"], false]);
    expect(await d.bitir()).toEqual([]);
  });

  test("bir_bulten_okunamazsa_oburleri_doner", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    d.yanit("reklam.getir", ({ sayi }) => (sayi === "373" ? hata("pdf_donusturulemedi") : belge(bultenMetni([GIDA]))));
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(okunan(await d.bitir())).toEqual(["374", "373", "372"]);
    expect(kimlikler(z)).toEqual(["reklam:374", "reklam:372"]);
    expect(notlar(z)).toContain("arandı: 374, 372.");
    expect(notlar(z)).toContain("373 okunamadı (pdf_donusturulemedi)");
  });

  test("belgede istenen numara okunamadıysa taramanın notu iki olasılığı da yazar", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    d.yanit("reklam.getir", ({ sayi }) => (sayi === "373" ? hata("pdf_donusturulemedi", "numara_resimde_olabilir") : belge(bultenMetni([GIDA]))));
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(kimlikler(z)).toEqual(["reklam:374", "reklam:372"]);
    expect(z.sorgu_yorumu.notlar).toContain("reklam: 373 taranmadı: belgenin numarası resimde kalmış olabilir ya da bağlantı başka bir belgeyi açıyor");
    expect(z.uyari).toContain("govde_resim_olabilir");
  });

  test("yazısı resimde kalan bülten resimli sayılır, bozuk bülten okunamamış", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    d.yanit("reklam.getir", ({ sayi }) => (sayi === "374" ? belge(bultenMetni([KOZMETIK])) : hata("pdf_donusturulemedi", sayi === "373" ? "metin_resimde_olabilir" : "bozuk")));
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(z.uyari).toContain("govde_resim_olabilir");
    expect(notlar(z)).toContain("arandı: 374. 373: en az bir sayfasında yazının yerinde resim olabilir, kararlarının metni verilmedi; konu orada aranamadı, «yok» denemez.");
    expect(notlar(z)).toContain("372 okunamadı (pdf_donusturulemedi)");
    expect(notlar(z)).not.toContain("373 okunamadı");
    expect(notlar(z)).not.toContain("taranmadı"); // başka belge olasılığı yalnız numarası okunamayan bültende söylenir
  });

  test("tek belgenin 400'ü taramayı durdurmaz", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    d.yanit("reklam.getir", ({ sayi }) => (sayi === "373" ? hata("http_400") : belge(bultenMetni([GIDA]))));
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(okunan(await d.bitir())).toEqual(["374", "373", "372"]);
    expect(kimlikler(z)).toEqual(["reklam:374", "reklam:372"]);
    expect(notlar(z)).toContain("arandı: 374, 372.");
    expect(notlar(z)).toContain("373 okunamadı (http_400)");
  });

  test("ne zaman yineleneceği nedene göredir: süre bittiyse hemen, kaynak düştüyse birkaç dakika sonra", async () => {
    const YINELE = "aynı çağrıyı yineleyin, okunanlar yeniden indirilmez";
    for (const sebep of ["http_403", "http_503", "hiz_siniri"] as const) {
      const d = await reklamDuzeni(reklamlar(374, 360));
      d.yanit("reklam.getir", ({ sayi }) => (sayi === "374" ? belge(bultenMetni([GIDA])) : hata(sebep)));
      expect(notlar(await ara(d, { kurum: "reklam", sorgu: "gıda" })), sebep).toContain(`373, 372 okunmadı (${sebep}); birkaç dakika sonra ${YINELE}`);
    }
    const d = await reklamDuzeni(reklamlar(374, 360));
    d.yanit("reklam.getir", async () => ((d.saat.now = SAAT0 + 26_000), belge(bultenMetni([GIDA]))));
    expect(notlar(await ara(d, { kurum: "reklam", sorgu: "gıda" }))).toContain(`373, 372 okunmadı (süre yetmedi); ${YINELE}`);
  });

  describe("önbellekteki listenin adresi ölmüşse", () => {
    const YENI = "https://ticaret.gov.tr/data/sentetik/yeni-ad.pdf";
    const yeniListe = (): Sonuc[] => [bulten("reklam", "374", { resmi_link: YENI }), ...reklamlar(373, 360)];
    /** Liste önbellektedir; sonra kurum 374'ü yeni adla yükler. */
    async function eskiListeli(onbellektekiler: string[] = []): Promise<Duzen> {
      const d = await reklamDuzeni(reklamlar(374, 360));
      d.yanit("reklam.getir", ({ sayi, adres }) => (adres === adresi("reklam", "374") ? hata("http_404") : belge(bultenMetni([sayi === "374" ? GIDA : KOZMETIK]))));
      await ara(d, { kurum: "reklam" });
      for (const sayi of onbellektekiler) await getir(d, { kurum: "reklam", karar_id: sayi });
      await d.bitir();
      d.saat.now += 60_000;
      d.yanit("reklam.ara", liste(yeniListe()));
      return d;
    }

    test("liste bir kez canlıdan alınır, bülten yeni adresinden okunur; siteden yine en çok üç bülten istenir", async () => {
      const d = await eskiListeli();
      const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
      expect((await d.bitir()).map(([i, g]) => [i, g["adres"]])).toEqual([
        ["reklam.getir", adresi("reklam", "374")],
        ["reklam.ara", undefined],
        ["reklam.getir", YENI],
        ["reklam.getir", adresi("reklam", "373")],
      ]);
      expect(z.sonuclar).toEqual([bulten("reklam", "374", { resmi_link: YENI, eslesen_bolumler: [GIDA.baslik] })]);
      expect(notlar(z)).toContain("arandı: 374, 373.");
      expect(notlar(z)).toContain("372 okunmadı (bir çağrıda en çok 3 bülten istenir); aynı çağrıyı yineleyin");
      expect(notlar(z)).toContain("reklam: liste önbellekten"); // hangi bültenlere bakılacağını eski liste söyledi
      expect(JSON.parse(d.kv.depo.get("k:reklam:374")!.deger)).toMatchObject({ resmi_link: YENI });

      d.saat.now += 60_000;
      const iki = await ara(d, { kurum: "reklam", sorgu: "gıda" }); // yinelenince kalan tek bülten istenir
      expect(okunan(await d.bitir())).toEqual(["372"]);
      expect(notlar(iki)).toContain("arandı: 374, 373, 372.");
    });

    test("öbür bültenler önbellekteyse üçü de okunur", async () => {
      const d = await eskiListeli(["373", "372"]);
      const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
      expect((await d.bitir()).map(([i]) => i)).toEqual(["reklam.getir", "reklam.ara", "reklam.getir"]);
      expect(notlar(z)).toContain("arandı: 374, 373, 372.");
    });

    test("canlı liste de aynı adresi veriyorsa ya da alınamıyorsa öbür bültenlere geçilir; ölü bağlantı önerilmez, liste ikinci kez istenmez", async () => {
      for (const canli of [liste(reklamlar(374, 360)), hata("http_503")]) {
        const d = await eskiListeli();
        d.yanit("reklam.ara", canli);
        d.yanit("reklam.getir", ({ sayi }) => (sayi === "372" ? belge(bultenMetni([GIDA])) : hata("http_404")));
        const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
        expect((await d.bitir()).map(([i, g]) => g["sayi"] ?? i)).toEqual(["374", "reklam.ara", "373", "372"]);
        expect(kimlikler(z)).toEqual(["reklam:372"]);
        expect(notlar(z)).toContain("374 okunamadı (http_404); bağlantısı açılmıyor, kurumun listesinden bakın");
        expect(notlar(z)).not.toContain("resmî bağlantısından açın");
        expect(notlar(z)).toContain("reklam: liste önbellekten");
      }
    });

    test("süre azaldıysa liste istenmez", async () => {
      const d = await eskiListeli();
      d.yanit("reklam.getir", () => ((d.saat.now += 26_000), hata("http_404")));
      const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
      expect((await d.bitir()).map(([i]) => i)).toEqual(["reklam.getir"]);
      expect(notlar(z)).toContain("374 okunamadı (http_404)");
      expect(notlar(z)).toContain("373, 372 okunmadı (süre yetmedi)");
    });

    test("liste zaten canlıdan geldiyse yeniden istenmez", async () => {
      const d = await reklamDuzeni(reklamlar(374, 360));
      d.yanit("reklam.getir", ({ sayi }) => (sayi === "374" ? hata("http_404") : belge(bultenMetni([GIDA]))));
      await ara(d, { kurum: "reklam", sorgu: "gıda" });
      expect((await d.bitir()).map(([i, g]) => g["sayi"] ?? i)).toEqual(["reklam.ara", "374", "373", "372"]);
    });

    test("aynı numaralı iki belge: yalnız adresi ölen değişir, ikisi de öldüyse yeni adresler paylaşılır", async () => {
      const [IKINCI, UCUNCU] = ["ikinci", "ucuncu"].map((ad) => `https://ticaret.gov.tr/data/sentetik/${ad}.pdf`) as [string, string];
      const numarali = (...adresler: string[]): CagriSonucu => liste(adresler.map((resmi_link) => bulten("reklam", "374", { resmi_link })));
      const ESKI = adresi("reklam", "374");
      for (const [canli, beklenen] of [[[IKINCI, YENI], [YENI, IKINCI]], [[YENI, UCUNCU], [YENI, UCUNCU]]] as const) {
        const d = duzen();
        d.yanit("reklam.ara", numarali(ESKI, IKINCI));
        await ara(d, { kurum: "reklam" });
        await d.bitir();
        d.saat.now += 60_000;
        d.yanit("reklam.ara", numarali(...canli));
        d.yanit("reklam.getir", ({ adres }) => ((canli as readonly unknown[]).includes(adres) ? belge(bultenMetni([GIDA])) : hata("http_404")));
        const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
        expect(z.sonuclar.map((s) => (s as KurumBelgesi).resmi_link)).toEqual(beklenen);
      }
    });
  });

  test("aranmayan tek harf notta yazar", async () => {
    const d = await reklamDuzeni(reklamlar(374, 372), { 374: [karar("2026/1", "B vitamini reklamı")] });
    const NOT = "tek harf aranmaz: sorgudaki «C» yok sayıldı, eşleşenlerde bu harfe siz bakın";
    const z = await ara(d, { kurum: "reklam", sorgu: "C vitamini" });
    expect(kimlikler(z)).toEqual(["reklam:374"]);
    expect(z.sorgu_yorumu.notlar).toContain(`reklam: ${NOT}`);
    expect(notlar(await getir(d, { kurum: "reklam", karar_id: "374", sorgu: "C vitamini" }))).toContain(NOT);
    for (const sorgu of ["vitamini", "vitamini ve reklam", "C"]) expect(notlar(await ara(d, { kurum: "reklam", sorgu })), sorgu).not.toContain("tek harf"); // tek başına yazılan harf aranır
    expect(notlar(await getir(d, { kurum: "reklam", karar_id: "374", sorgu: "vitamini" }))).not.toContain("tek harf");
  });

  test("hiçbiri okunamadıysa ya da kaynak düştüyse «sonuç yok» denmez; kaynak düşünce öbür bültenler istenmez", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    d.yanit("reklam.getir", hata("pdf_donusturulemedi"));
    const okunamayan = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(okunamayan).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "pdf_donusturulemedi" });
    expect(okunamayan.uyari).not.toContain("govde_resim_olabilir");
    expect(okunan(await d.bitir())).toEqual(["374", "373", "372"]);

    d.yanit("reklam.getir", ({ sayi }) => (sayi === "374" ? belge(bultenMetni([KOZMETIK])) : hata("http_503")));
    d.saat.now += 60_000;
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(okunan(await d.bitir())).toEqual(["374", "373"]);
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
    expect(notlar(z)).toContain("373, 372 okunmadı (http_503)");
  });

  test("bos_sonuc_yokluk_demez", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360));
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda takviyesi" });
    expect(z).toMatchObject({ durum: "sonuc_yok", toplam: 0, sonuclar: [], agent_action_hint: "proceed_with_caveat" });
    expect(z.uyari).toContain("sorgu_dar_olabilir");
    expect(notlar(z)).toContain("arandı: 374, 373, 372. Daha eskileri için sayfa: 2.");
  });

  test("onbellekten_gelenin_alinma_ani_yazilir", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360), { 374: [GIDA] });
    await ara(d, { kurum: "reklam", sorgu: "gıda" });
    await d.bitir();
    d.saat.now += 3_600_000;
    const z = await ara(d, { kurum: "reklam", sorgu: "kozmetik" });
    expect(await d.bitir()).toEqual([]);
    expect(notlar(z)).toContain("reklam: liste önbellekten, 24.12.2026 09:05 tarihinde alındı");
    expect(notlar(z)).toContain("reklam: 374, 373, 372 önbellekten, 24.12.2026 09:05 tarihinde alındı");
  });

  test("en çok on başlık yazılır, fazlası sayılır", async () => {
    const d = await reklamDuzeni(reklamlar(374, 374), { 374: Array.from({ length: 14 }, (_, i) => karar(`2026/${i + 1}`, "gıda takviyesi")) });
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect((z.sonuclar[0] as KurumBelgesi).eslesen_bolumler).toHaveLength(10);
    expect(notlar(z)).toContain("374: 14 karar eşleşti, en çok 10 başlık verilir");
  });

  test("numarası doğrulanmayan bültenin uyarısı eşleşme sayılmaz, notta söylenir", async () => {
    const uyari = { baslik: NUMARA_DOGRULANMADI, govde: "Örnek uyarı: gıda numarası okunamadı." };
    const d = await reklamDuzeni(reklamlar(374, 373), { 374: [uyari, KOZMETIK], 373: [uyari, GIDA] });
    const z = await ara(d, { kurum: "reklam", sorgu: "gıda" });
    expect(z.sonuclar).toEqual([bulten("reklam", "373", { eslesen_bolumler: [GIDA.baslik] })]);
    // Söz bültenin kendi uyarı bölümündendir: getirdeki notun aynısı, bülten numarasıyla.
    for (const no of ["374", "373"]) expect(z.sorgu_yorumu.notlar).toContain(`reklam: ${no}: ${NUMARA_DOGRULANMADI}: ${uyari.govde}`);
  });

  test("depoya gösterilen künyeler girer, eşleşen bölümler ve aynı numaralı belgeler girmez", async () => {
    const d = await reklamDuzeni([...reklamlar(374, 372), bulten("reklam", "373", { resmi_link: "https://ticaret.gov.tr/data/sentetik/baska.pdf" }), ...reklamlar(371, 360)], { 374: [GIDA], 373: [GIDA] });
    await ara(d, { kurum: "reklam", sorgu: "gıda" });
    await d.bitir();
    expect(d.kv.kunyeler).toEqual(["k:reklam:374"]);
    expect(JSON.parse(d.kv.depo.get("k:reklam:374")!.deger)).toEqual(bulten("reklam", "374"));
  });

  test("spk (metni verildiğinde): 31. bültenden sonrası sitenin sonraki sayfasından", async () => {
    const d = duzen(SPK_METINLI);
    d.yanit("spk.ara", ({ sayfa = 1 }) => (Number(sayfa) > 4 ? OTESI : liste(spkler(92 - (Number(sayfa) - 1) * 30, Math.max(1, 63 - (Number(sayfa) - 1) * 30)), { uyarilar: Number(sayfa) < 4 ? ["sonuc_tavani_kesildi"] : [] })));
    d.yanit("spk.getir", () => belge(bultenMetni([GIDA])));
    const on = await ara(d, { kurum: "spk", sorgu: "gıda", sayfa: 10 });
    expect(await d.bitir()).toMatchObject([["spk.ara", {}], ["spk.getir", { sayi: "2026/65" }], ["spk.getir", { sayi: "2026/64" }], ["spk.getir", { sayi: "2026/63" }]]);
    expect(notlar(on)).toContain("spk: konu yalnız şu bültenlerin metninde arandı: 2026/65, 2026/64, 2026/63. Daha eskileri için sayfa: 11.");
    d.saat.now += 13 * 3_600_000;
    await ara(d, { kurum: "spk", sorgu: "gıda", sayfa: 11 });
    expect(await d.bitir()).toMatchObject([["spk.ara", {}], ["spk.ara", { yil: 2026, sayfa: 2 }], ["spk.getir", { sayi: "2026/62" }], ["spk.getir", { sayi: "2026/61" }], ["spk.getir", { sayi: "2026/60" }]]);
  });

  test("metin: yok olan kurumda liste döner, hiçbir bülten açılmaz", async () => {
    const d = duzen();
    d.yanit("spk.ara", liste(spkler(92, 63)));
    const z = await ara(d, { kurum: "spk", sorgu: "halka arz" });
    expect(await d.bitir()).toEqual([["spk.ara", {}]]);
    expect(z.sonuclar).toHaveLength(30);
    expect(z.sorgu_yorumu.notlar).toContain("spk: bültenlerin metni verilmiyor; konu aranmadı");
    expect(z.uyari).toContain("filtre_yok_sayildi");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });
});

// --- konu: Rekabet ----------------------------------------------------------------------------------------------------------------

describe("ara: rekabet konusu", () => {
  test("önce karar metninde aranır; bulunduysa ikinci istek yok", async () => {
    const d = duzen();
    d.yanit("rekabet.ara", liste([rekabet("26-32/939-397")]));
    const z = await ara(d, { kurum: "rekabet", sorgu: "gıda", sayfa_boyutu: 5 });
    expect(await d.bitir()).toEqual([["rekabet.ara", { metin: "gıda" }]]);
    expect(notlar(z)).toContain("rekabet: «gıda» karar metinlerinde bulundu");
    expect(z.uyari).toEqual(["filtre_yok_sayildi"]);
  });

  test("site boş dönerse başlıkta aranır; ilk boş yanıtın kuşkusu düşer", async () => {
    const d = duzen();
    d.yanit("rekabet.ara", ({ metin }) => (metin === undefined ? liste([rekabet("26-32/939-397")]) : liste([], { uyarilar: ["ayristirma_kaymasi_olasi"] })));
    const z = await ara(d, { kurum: "rekabet", sorgu: "gıda" });
    expect(await d.bitir()).toEqual([["rekabet.ara", { metin: "gıda" }], ["rekabet.ara", { baslik: "gıda" }]]);
    expect(kimlikler(z)).toEqual(["rekabet:26-32-939-397"]);
    expect(z.uyari).toEqual([]);
    expect(notlar(z)).toContain("rekabet: «gıda» karar metinlerinde bulunmadı, başlıklarda bulundu");
  });

  test("ikisi de boşsa yokluk kanıtlanmaz; ikincisi düşerse «sonuç yok» denmez", async () => {
    const d = duzen();
    d.yanit("rekabet.ara", liste([]));
    const z = await ara(d, { kurum: "rekabet", sorgu: "gıda" });
    expect(await d.bitir()).toHaveLength(2);
    expect(z).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    d.yanit("rekabet.ara", ({ metin }) => (metin === undefined ? hata("http_503") : liste([])));
    expect(await ara(d, { kurum: "rekabet", sorgu: "gıda" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
  });

  test("yavaş sitede de başlıkta aranır; süre gerçekten bittiyse aranmadığı söylenir", async () => {
    for (const [saniye, istek] of [[21, 2], [36, 1]] as const) {
      const d = duzen();
      d.yanit("rekabet.ara", ({ metin }) => ((d.saat.now += saniye * 1000), metin === undefined ? liste([rekabet("26-32/939-397")]) : liste([])));
      const sonAn = d.saat.now + 45_000; // toplu işin süresi
      const { zarf, sureYetmedi } = await kurumBelgeAra({ ...d.baglam, sonAn } as AracBaglami, { kurum: "rekabet", sorgu: "gıda" }, "rekabet");
      expect(await d.bitir(), String(saniye)).toHaveLength(istek);
      expect([zarf.durum, zarf.sebep, sureYetmedi]).toEqual(istek === 2 ? ["sonuc_var", null, false] : ["kaynak_erisilemedi", "zaman_asimi", true]);
      expect(notlar(zarf)).toContain(istek === 2 ? "karar metinlerinde bulunmadı, başlıklarda bulundu" : "karar metinlerinde bulunmadı, başlıklarda aranmadı (süre yetmedi)");
    }
  });

  test("tarih yalnız getirilen sayfada süzülür; boşalan sayfa yokluk değildir ve ikinci arama yapılmaz", async () => {
    const d = duzen();
    d.yanit("rekabet.ara", liste([rekabet("26-32/939-397"), rekabet("20-1/1-1", { karar_tarihi: "2020-01-09" })], { toplam: 40 }));
    const z = await ara(d, { kurum: "rekabet", sorgu: "gıda", tarih_bitis: "2020-12-31" });
    expect(kimlikler(z)).toEqual(["rekabet:20-1-1-1"]);
    expect(z.uyari).toContain("istemci_tarafi_suzme");
    expect(await ara(d, { kurum: "rekabet", sorgu: "gıda", tarih_bitis: "2010-12-31" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    expect(await d.bitir()).toHaveLength(2);
  });

  describe("sonraki sayfa ilk aramanın listesini sürdürür", () => {
    /** Metin ve başlık araması ayrı listelerdir; numaralar listeyi ve sırayı gösterir. `tavanli`: site toplamı yazmaz, dolu sayfada toplam alt sınırdır. */
    function sitede(metinde: number, baslikta: number, tavanli = false): Duzen {
      const d = duzen();
      d.yanit("rekabet.ara", ({ metin, sayfa = 1 }) => {
        const [on, sayi] = metin === undefined ? [30, baslikta] : [20, metinde];
        const bas = (Number(sayfa) - 1) * 10;
        const ogeler = inen(sayi, 1).slice(bas, bas + 10).map((n) => rekabet(`${on}-1/${n}-1`));
        if (ogeler.length === 0 && bas > 0) return OTESI;
        return tavanli ? liste(ogeler, { toplam: bas + ogeler.length, uyarilar: ogeler.length === 10 ? ["sonuc_tavani_kesildi"] : [] }) : liste(ogeler, { toplam: sayi });
      });
      return d;
    }
    const istenen = async (d: Duzen): Promise<Govde[]> => (await d.bitir()).map(([, g]) => g);
    const sayfasi = (d: Duzen, sayfa: number): Promise<Zarf> => ara(d, { kurum: "rekabet", sorgu: "gıda", sayfa });

    test("metin araması sonuç verdiyse başlık aramasına geçilmez; sayfa ötesi «bulunmadı» değildir", async () => {
      const d = sitede(8, 25);
      const ilk = await sayfasi(d, 1);
      expect([ilk.toplam, notlar(ilk).includes("rekabet: «gıda» karar metinlerinde bulundu")]).toEqual([8, true]);
      await d.bitir();
      for (const sayfa of [2, 4]) {
        const z = await sayfasi(d, sayfa);
        expect(await istenen(d), String(sayfa)).toEqual([{ metin: "gıda", sayfa }, { metin: "gıda" }]); // boş mu, kısa mı: 1. sayfası söyler
        expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400", sonuclar: [] });
        expect(notlar(z)).toContain(`rekabet: «gıda» için metin aramasının ${sayfa}. sayfası yok (8 karar, 1 sayfa); sonuçlar önceki sayfalardadır. Başlıklarda aranmadı`);
        expect(notlar(z)).not.toContain("bulunmadı");
      }
    });

    test("metin aramasının ikinci sayfası metin aramasındandır; toplamı bilinmeyen listenin sonu siteye sorulur", async () => {
      const d = sitede(12, 25);
      const iki = await sayfasi(d, 2);
      expect(kimlikler(iki)).toEqual(["rekabet:20-1-2-1", "rekabet:20-1-1-1"]);
      expect(notlar(iki)).toContain("karar metinlerinde bulundu");
      expect(await istenen(d)).toEqual([{ metin: "gıda", sayfa: 2 }]); // sayfa varsa tek istek

      const tavanli = sitede(20, 0, true);
      const uc = await sayfasi(tavanli, 3);
      expect(await istenen(tavanli)).toEqual([{ metin: "gıda", sayfa: 3 }, { metin: "gıda" }]);
      expect(uc.sebep).toBe("http_400");
      expect(notlar(uc)).toContain("rekabet: «gıda» için metin aramasının 3. sayfası yok; sonuçlar önceki sayfalardadır. Başlıklarda aranmadı");
      expect(notlar(uc)).not.toContain("bulunmadı");
    });

    test("metin araması boşsa başlık aramasının sayfası gelir; not ayrı liste olduğunu ve ilk sayfasını söyler", async () => {
      const d = sitede(0, 12);
      expect(notlar(await sayfasi(d, 1))).toContain("karar metinlerinde bulunmadı, başlıklarda bulundu");
      await d.bitir();
      const iki = await sayfasi(d, 2);
      expect(kimlikler(iki)).toEqual(["rekabet:30-1-2-1", "rekabet:30-1-1-1"]);
      expect(await istenen(d)).toEqual([{ metin: "gıda", sayfa: 2 }, { metin: "gıda" }, { baslik: "gıda", sayfa: 2 }]);
      expect(notlar(iki)).toContain("rekabet: bu, «gıda» için başlık aramasının 2. sayfasıdır; metin aramasından ayrı bir listedir, ilk sayfası için aynı sorguyu sayfa: 1 ile isteyin");
      expect(notlar(iki)).not.toContain("bulunmadı");
    });

    test("listenin sonrası ve iki aramada da sonuç olmayan sorgunun sonraki sayfası 1. sayfaya gönderir", async () => {
      for (const [baslikta, sayfa] of [[12, 9], [0, 3]] as const) {
        const d = sitede(0, baslikta);
        const z = await sayfasi(d, sayfa);
        expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400" });
        expect(notlar(z)).toContain(`rekabet: «gıda» için başlık aramasının ${sayfa}. sayfası yok; ilk sayfası için aynı sorguyu sayfa: 1 ile isteyin`);
        expect(notlar(z)).not.toContain("bulunmadı");
      }
    });

    test("süre yetmezse bakılamayan yer söylenir; kısa sürede de sürer, yoksa yinelenen iş hiç bitmezdi", async () => {
      const sureli = async (saniye: number, sureler: number[]) => {
        const d = sitede(0, 12);
        const { baglam } = d;
        const cagir = baglam.bekci!("rekabet");
        baglam.bekci = () => ({ ...cagir, cagir: async (i) => ((d.saat.now += (sureler.shift() ?? 0) * 1000), cagir.cagir(i)) });
        const { zarf, sureYetmedi } = await kurumBelgeAra({ ...baglam, sonAn: d.saat.now + saniye * 1000 } as AracBaglami, { kurum: "rekabet", sorgu: "gıda", sayfa: 2 }, "rekabet");
        return { istek: (await d.bitir()).length, zarf, sureYetmedi };
      };
      for (const [sureler, istek, not] of [
        [[36], 1, "rekabet: «gıda» için metin aramasının 2. sayfası yok; ilk sayfasına bakılmadı (süre yetmedi)"],
        [[18, 18], 2, "rekabet: «gıda» için başlık aramasının 2. sayfası istenmedi (süre yetmedi)"],
      ] as [number[], number, string][]) {
        const r = await sureli(45, sureler);
        expect([r.istek, r.zarf.durum, r.zarf.sebep, r.sureYetmedi]).toEqual([istek, "kaynak_erisilemedi", "zaman_asimi", true]);
        expect(notlar(r.zarf)).toContain(not);
        expect(notlar(r.zarf)).not.toContain("bulunmadı");
      }
      expect(await sureli(45, [11, 11, 11])).toMatchObject({ istek: 3, sureYetmedi: false, zarf: { durum: "sonuc_var" } });
    });

    test("sayfa alınamadıysa kaynağın hatası döner, hangi sayfa olduğu yazar", async () => {
      const dusen: [(g: Govde) => boolean, number, string][] = [
        [({ metin, sayfa }) => metin !== undefined && sayfa === 2, 25, "metin aramasının 2. sayfası alınamadı"],
        [({ metin, sayfa }) => metin !== undefined && sayfa === undefined, 8, "metin aramasının 2. sayfası yok; ilk sayfası alınamadı"],
        [({ baslik }) => baslik !== undefined, 0, "başlık aramasının 2. sayfası alınamadı"],
      ];
      for (const [bu, metinde, not] of dusen) {
        const d = sitede(metinde, 25);
        const { baglam } = d;
        const uc = baglam.bekci!("rekabet");
        baglam.bekci = () => ({ ...uc, cagir: async (i) => (bu(i.govde as Govde) ? hata("http_503") : uc.cagir(i)) });
        const z = await sayfasi(d, 2);
        expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
        expect(notlar(z)).toContain(`rekabet: «gıda» için ${not}`);
        expect(notlar(z)).not.toMatch(/bulunmadı|bulundu/);
      }
    });
  });
});

// Site tırnak içini tam ifade olarak arar; tırnaksız sorguda sözcüklerin hepsi geçmeyen kararlar da gelir (canlı kabul, 25 Aralık 2026: «yeniden satış fiyatı» tırnaksız 3.379, tırnaklı 161 karar; tırnaksız ilk karar konuyu taşımıyordu).
describe("ara: rekabet'te birden çok sözcüklü konu", () => {
  const KONU = "yeniden satış fiyatı";
  const TAM = `"${KONU}"`;
  type Sayilar = { ifadede?: number; sozcuklerde?: number; baslikta?: number };
  /** Üç ayrı liste: tırnaklı metin (10-…), tırnaksız metin (20-…), başlık (30-…). `sure`: sıradaki isteklerin süresi (sn). */
  function sitede({ ifadede = 0, sozcuklerde = 0, baslikta = 0 }: Sayilar, sure: number[] = []): Duzen {
    const d = duzen();
    d.yanit("rekabet.ara", ({ metin, sayfa = 1 }) => {
      d.saat.now += (sure.shift() ?? 0) * 1000;
      const [on, sayi] = metin === undefined ? [30, baslikta] : String(metin).startsWith('"') ? [10, ifadede] : [20, sozcuklerde];
      const bas = (Number(sayfa) - 1) * 10;
      const ogeler = inen(sayi, 1).slice(bas, bas + 10).map((n) => rekabet(`${on}-1/${n}-1`));
      return ogeler.length === 0 && bas > 0 ? OTESI : liste(ogeler, { toplam: sayi });
    });
    return d;
  }
  const istenen = async (d: Duzen): Promise<Govde[]> => (await d.bitir()).map(([, g]) => g);
  const konu = (d: Duzen, ek: Govde = {}): Promise<Zarf> => ara(d, { kurum: "rekabet", sorgu: KONU, ...ek });
  const sureli = (d: Duzen, ek: Govde = {}) => kurumBelgeAra({ ...d.baglam, sonAn: d.saat.now + 45_000 } as AracBaglami, { kurum: "rekabet", sorgu: KONU, ...ek }, "rekabet");
  const GENIS = `rekabet: «${KONU}» tam ifade olarak bulunamadı; tırnaksız arandı: sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir`;

  test("önce tam ifade aranır; bulunduysa ikinci istek yok", async () => {
    const d = sitede({ ifadede: 161, sozcuklerde: 3379, baslikta: 4 });
    const z = await konu(d);
    expect(await istenen(d)).toEqual([{ metin: TAM }]);
    expect([z.toplam, kimlikler(z)[0]]).toEqual([161, "rekabet:10-1-161-1"]);
    expect(notlar(z)).toContain(`rekabet: «${KONU}» karar metinlerinde bulundu (tam ifade olarak arandı)`);
    expect(z.uyari).toEqual([]);
  });

  test("tam ifade yoksa sözcükler aranır; not ve uyarı ilk kararların konuyu taşımayabileceğini söyler", async () => {
    const d = sitede({ sozcuklerde: 3379, baslikta: 4 });
    const z = await konu(d);
    expect(await istenen(d)).toEqual([{ metin: TAM }, { metin: KONU }]);
    expect([z.durum, z.toplam, kimlikler(z)[0]]).toEqual(["sonuc_var", 3379, "rekabet:20-1-3379-1"]);
    expect(notlar(z)).toContain(GENIS);
    expect(notlar(z)).toContain(`rekabet: «${KONU}» için kararlar sitenin metin aramasından geldi; konunun kararda geçtiği doğrulanmadı`);
    expect(notlar(z)).not.toContain("metinlerinde bulundu");
    expect([z.uyari, z.agent_action_hint]).toEqual([["sorgu_genisletildi"], "proceed_with_caveat"]);
  });

  test("metinde sözcükler de yoksa bugünkü gibi tırnaksız başlık araması; orada da yoksa genişletme uyarısı düşmez", async () => {
    const d = sitede({ baslikta: 4 });
    const z = await konu(d);
    expect(await istenen(d)).toEqual([{ metin: TAM }, { metin: KONU }, { baslik: KONU }]);
    expect(kimlikler(z)[0]).toBe("rekabet:30-1-4-1");
    expect(notlar(z)).toContain(GENIS);
    expect(notlar(z)).toContain(`rekabet: «${KONU}» karar metinlerinde bulunmadı, kararlar sitenin başlık aramasından geldi`);
    expect(z.uyari).toEqual(["sorgu_genisletildi"]);

    const yok = sitede({});
    const bosu = await konu(yok);
    expect(await istenen(yok)).toHaveLength(3);
    expect([bosu.durum, bosu.uyari]).toEqual(["sonuc_yok", ["sorgu_dar_olabilir"]]);
    expect(notlar(bosu)).toContain("karar metinlerinde bulunmadı, başlıklarda da bulunmadı; bu, böyle bir karar olmadığını göstermez");
    expect(notlar(bosu)).not.toContain("taşımayabilir");
  });

  test("tek sözcük yazıldığı gibi aranır", async () => {
    const d = sitede({ sozcuklerde: 3 });
    const z = await konu(d, { sorgu: "çimento" });
    expect(await istenen(d)).toEqual([{ metin: "çimento" }]);
    expect(notlar(z)).toContain("rekabet: «çimento» karar metinlerinde bulundu");
    expect(notlar(z)).not.toContain("tam ifade");
    expect(z.uyari).toEqual([]);
  });

  test("bütünü bir tırnak çiftinin içindeki sorgu tam ifadedir: düz tırnakla gider, sonraki adımları da aynıdır", async () => {
    for (const sorgu of [TAM, `«${KONU}»`, `“${KONU}”`, `„${KONU}“`, `'${KONU}'`, `‘${KONU}’`, `« ${KONU} »`, `“${KONU}”?`]) {
      const d = sitede({ ifadede: 3, sozcuklerde: 9 });
      const z = await konu(d, { sorgu });
      expect(await istenen(d), sorgu).toEqual([{ metin: TAM }]);
      expect(notlar(z), sorgu).toContain(`rekabet: «${KONU}» karar metinlerinde bulundu (tam ifade olarak arandı)`);
      expect(z.uyari, sorgu).toEqual([]);
      const yok = sitede({ baslikta: 2 });
      expect(notlar(await konu(yok, { sorgu })), sorgu).toContain(GENIS);
      expect(await istenen(yok), sorgu).toEqual([{ metin: TAM }, { metin: KONU }, { baslik: KONU }]);
    }
    for (const [sorgu, giden] of [["'Kanun'un 4. maddesi'", "\"Kanun'un 4. maddesi\""], ["«Rekabet Kurulu kararları»", '"Rekabet Kurulu kararları"'], ["«çimento»", '"çimento"']] as const) {
      const d = sitede({ ifadede: 3 });
      await konu(d, { sorgu });
      expect(await istenen(d), sorgu).toEqual([{ metin: giden }]); // tırnağın içine dokunulmaz
    }
  });

  test("karışık ya da kapanmamış tırnak, işaret ve bölünmüş söz yazıldığı gibi gider; «bulundu» denmez", async () => {
    const TIRNAKTA = "tırnaklar sorgunun bütününü sarmıyor";
    const BOLUK = "tek söz «/» ya da «-» ile bölünmüş";
    for (const [sorgu, neden] of [
      ['"bilgi değişimi" çimento', TIRNAKTA], ["«bilgi değişimi", TIRNAKTA], ['"bilgi" "değişimi"', TIRNAKTA], ['«bilgi değişimi"', TIRNAKTA], ["'bilgi değişimi", TIRNAKTA], ["'bilgi' ve 'belge'", TIRNAKTA],
      ["bilgi -çimento", "işaretli sözcük var"], ["+bilgi +değişimi", "işaretli sözcük var"], ["fiyat tespiti,-bilgi", "işaretli sözcük var"],
      ["e-ticaret", BOLUK], ["fiyat/maliyet", BOLUK], ["hub–spoke", BOLUK],
    ] as const) {
      for (const ek of [{}, { sayfa: 2 }]) {
        const d = sitede({ ifadede: 13, sozcuklerde: 13 });
        const z = await konu(d, { sorgu, ...ek });
        expect(await istenen(d), sorgu).toEqual([{ metin: sorgu, ...ek }]);
        expect(notlar(z), sorgu).toContain(`rekabet: «${sorgu}» tam ifade olarak aranmadı (${neden}): sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir`);
        expect(notlar(z), sorgu).not.toContain("metinlerinde bulundu");
        expect(z.uyari, sorgu).toEqual(["sorgu_genisletildi"]);
      }
      const yok = sitede({});
      expect((await konu(yok, { sorgu })).uyari, sorgu).toEqual(["sorgu_dar_olabilir"]);
      expect(await istenen(yok), sorgu).toEqual([{ metin: sorgu }, { baslik: sorgu }]);
    }
    const tamlama = sitede({ ifadede: 3 });
    await konu(tamlama, { sorgu: "e-ticaret platformu" });
    expect(await istenen(tamlama)).toEqual([{ metin: '"e-ticaret platformu"' }]); // birden çok sözcükte tırnak bölünmeyi de tutar
  });

  test("baştaki kurul adı ve sondaki karar sözleri aranmaz; geriye konu kalmıyorsa sorgu olduğu gibi gider", async () => {
    for (const bas of ["", "Rekabet Kurulu ", "Rekabet Kurulunun ", "Rekabet Kurulu'nun ", "REKABET KURULU’NUN ", "rekabet kurulu, "]) {
      for (const son of ["", " kararı", " kararları", " KARARLARI", " ile ilgili kararlar", " hakkında kararlar", " hakkında emsal kararları", " emsal karar", " ile ilgili kararları", ", ile ilgili kararları"]) {
        const sorgu = `${bas}${KONU}${son}`;
        const d = sitede({ ifadede: 3 });
        const z = await konu(d, { sorgu });
        expect(await istenen(d), sorgu).toEqual([{ metin: TAM }]);
        expect(notlar(z), sorgu).toContain(`rekabet: «${KONU}» karar metinlerinde bulundu (tam ifade olarak arandı)`); // ne arandığı
      }
    }
    for (const [sorgu, giden] of [["Rekabet Kurulu çimento kararları", "çimento"], ["çimento emsal karar", "çimento"], ["nihai karar", '"nihai karar"'], ["Rekabet Kurumu uzmanı", '"Rekabet Kurumu uzmanı"'], ["kararların gerekçesi", '"kararların gerekçesi"']] as const) {
      const d = sitede({ ifadede: 3, sozcuklerde: 3 });
      await konu(d, { sorgu });
      expect(await istenen(d), sorgu).toEqual([{ metin: giden }]);
    }
    for (const sorgu of ["Rekabet Kurulu", "Rekabet Kurulu kararları", "Rekabet Kurulunun emsal kararları", "emsal karar", "ile ilgili kararlar"]) {
      const d = sitede({ sozcuklerde: 3 });
      const z = await konu(d, { sorgu });
      expect(await istenen(d), sorgu).toEqual([{ metin: sorgu }]);
      expect(notlar(z), sorgu).toContain(`rekabet: «${sorgu}» tam ifade olarak aranmadı (konu sözü yok): sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir`);
      expect(z.uyari, sorgu).toEqual(["sorgu_genisletildi"]);
    }
  });

  test("dolgu sözleri tırnağa girmez; konunun başındaki «ilgili» konudur", async () => {
    for (const [sorgu, giden] of [
      ["yeniden satış fiyatı hakkında emsal karar", TAM],
      ["emsal karar yeniden satış fiyatı", TAM],
      ["yeniden satış fiyatı hakkında", TAM],
      ["yeniden satış fiyatı ile ilgili", TAM],
      ["yeniden   satış fiyatı?", TAM],
      ["ilgili pazar", '"ilgili pazar"'],
      ["ilgili ürün pazarı ve coğrafi pazar", '"ilgili ürün pazarı ve coğrafi pazar"'],
      ["çimento hakkında", "çimento"], // geriye tek sözcük kalır: tek sözcük gibi aranır
      ["Danıştay iptal kararı", '"Danıştay iptal"'], // mahkeme adı burada süzgeç değildir
      ["Danıştay 13. Dairesi bilgi değişimi", '"Danıştay 13. Dairesi bilgi değişimi"'],
    ] as const) {
      const d = sitede({ ifadede: 3, sozcuklerde: 3 });
      const z = await konu(d, { sorgu });
      expect(await istenen(d), sorgu).toEqual([{ metin: giden }]);
      expect(notlar(z), sorgu).toContain(`rekabet: «${giden.replaceAll('"', "")}» karar metinlerinde bulundu`);
    }
    const d = sitede({ baslikta: 1 });
    await konu(d, { sorgu: "yeniden satış fiyatı hakkında emsal karar" });
    expect(await istenen(d)).toEqual([{ metin: TAM }, { metin: KONU }, { baslik: KONU }]); // «karar» her metinde geçer: sözcük aramasına da girmez
  });

  test("«teşebbüs birliği kararları» konudur: kararları düşmez", async () => {
    for (const konusu of ["teşebbüs birliği kararı", "teşebbüs birliği kararları", "TEŞEBBÜS BİRLİĞİ KARARLARI", "teşebbüs birlikleri kararları", "teşebbüs birliğinin kararı", "teşebbüs birliklerinin kararları"]) {
      for (const [bas, son] of [["", ""], ["Rekabet Kurulu ", ""], ["", " hakkında emsal karar"], ["", " ile ilgili kararlar"]] as const) {
        const d = sitede({ ifadede: 3 });
        await konu(d, { sorgu: `${bas}${konusu}${son}` });
        expect(await istenen(d), `${bas}${konusu}${son}`).toEqual([{ metin: `"${konusu}"` }]);
      }
    }
    const d = sitede({ ifadede: 3 });
    await konu(d, { sorgu: "teşebbüs birliği ile ilgili kararlar" });
    expect(await istenen(d)).toEqual([{ metin: '"teşebbüs birliği"' }]); // burada karar sözü konuya bağlı değildir
  });

  test("atılan söz nota yazılır, konunun parçasıysa ne yapılacağı da; atılmadıysa not yoktur", async () => {
    const ATILDI = /rekabet: sorgudaki (.*) aranmadı; konunun parçasıysa sorguyu tırnağa alın/;
    for (const [sorgu, atilan] of [
      ["genel kurul kararları", "«kararları»"],
      ["mahkeme kararı", "«kararı»"],
      [`${KONU} hakkında emsal karar`, "«hakkında emsal karar»"],
      [`emsal karar ${KONU}`, "«emsal karar»"],
      [`Rekabet Kurulu'nun ${KONU}, ile ilgili kararları`, "«Rekabet Kurulu'nun», «ile ilgili kararları»"],
      ["çimento hakkında", "«hakkında»"],
    ] as const) {
      for (const ek of [{}, { sayfa: 2 }]) {
        const z = await konu(sitede({ ifadede: 13, sozcuklerde: 13 }), { sorgu, ...ek });
        expect(ATILDI.exec(notlar(z))?.[1], sorgu).toBe(atilan);
        expect(z.uyari, sorgu).toEqual([]);
      }
      expect(notlar(await konu(sitede({}), { sorgu })), sorgu).toMatch(ATILDI); // sonuç yokken de
    }
    for (const sorgu of [KONU, `${KONU}?`, `“${KONU} kararları”`, "çimento", "ilgili pazar", "Rekabet Kurulu kararları", '"bilgi değişimi" kararları', "teşebbüs birliği kararları"]) {
      expect(notlar(await konu(sitede({ ifadede: 3, sozcuklerde: 3 }), { sorgu })), sorgu).not.toMatch(ATILDI);
    }
  });

  test("tırnağıyla sitenin sınırını aşan sorguda tam ifade sorulmaz, not bunu söyler", async () => {
    const uzun = (n: number): string => `bilgi ${"a".repeat(n - 6)}`;
    const sigan = sitede({ ifadede: 1 });
    await konu(sigan, { sorgu: uzun(198) });
    expect(await istenen(sigan)).toEqual([{ metin: `"${uzun(198)}"` }]);
    for (const ek of [{}, { sayfa: 2 }]) {
      const d = sitede({ sozcuklerde: 15 });
      const z = await konu(d, { sorgu: uzun(199), ...ek });
      expect(await istenen(d)).toEqual([{ metin: uzun(199), ...ek }]);
      expect(notlar(z)).toContain("tam ifade olarak aranmadı (sorgu uzun): sözcüklerin hepsi geçmeyebilir, ilk kararlar konuyu taşımayabilir");
      expect(notlar(z)).not.toContain("metinlerinde bulundu");
      expect(z.uyari).toEqual(["sorgu_genisletildi"]);
    }
  });

  test("süre yetmezse sıradaki arama atlanır, not hangisi olduğunu söyler", async () => {
    for (const [sure, istek, not] of [
      [[36], 1, `rekabet: «${KONU}» tam ifade olarak bulunamadı; tırnaksız aranmadı (süre yetmedi)`],
      [[18, 18], 2, `rekabet: «${KONU}» karar metinlerinde bulunmadı, başlıklarda aranmadı (süre yetmedi)`],
    ] as [number[], number, string][]) {
      const d = sitede({ baslikta: 4 }, sure);
      const { zarf, sureYetmedi } = await sureli(d);
      expect(await istenen(d)).toHaveLength(istek);
      expect([zarf.durum, zarf.sebep, sureYetmedi]).toEqual(["kaynak_erisilemedi", "zaman_asimi", true]);
      expect(notlar(zarf)).toContain(not);
      expect(zarf.uyari).not.toContain("sorgu_genisletildi");
    }
    const d = sitede({ baslikta: 4 }, [11, 11, 11]);
    expect(await sureli(d)).toMatchObject({ sureYetmedi: false, zarf: { durum: "sonuc_var" } });
  });

  test("aramalardan biri düşerse kaynağın hatası döner; sonuç gelmeden «arandı» denmez", async () => {
    for (const [kacinci, metin] of [[1, TAM], [2, KONU]] as const) {
      const d = duzen();
      d.yanit("rekabet.ara", (g) => (g["metin"] === metin ? hata("http_503") : liste([])));
      const z = await konu(d);
      expect(await istenen(d)).toHaveLength(kacinci);
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
      expect(notlar(z)).not.toMatch(/tırnaksız arandı|bulundu/);
      expect(z.uyari).not.toContain("sorgu_genisletildi");
    }
  });

  test("tarih süzgeci sayfayı boşaltsa da genişletme söylenir", async () => {
    const d = sitede({ sozcuklerde: 40 });
    const z = await konu(d, { tarih_bitis: "2010-12-31" });
    expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "indeks_yok" });
    expect(z.uyari).toContain("sorgu_genisletildi");
    expect(notlar(z)).toContain(GENIS);
  });

  describe("sonraki sayfa ilk aramanın listesini sürdürür", () => {
    test("tam ifadenin sayfası varsa tek istek", async () => {
      const d = sitede({ ifadede: 161, sozcuklerde: 3379 });
      const z = await konu(d, { sayfa: 2 });
      expect(await istenen(d)).toEqual([{ metin: TAM, sayfa: 2 }]);
      expect([kimlikler(z)[0], z.uyari]).toEqual(["rekabet:10-1-151-1", []]);
      expect(notlar(z)).toContain(`rekabet: «${KONU}» karar metinlerinde bulundu (tam ifade olarak arandı)`);
    });

    test("tam ifadenin listesi kısaysa sözcüklerin listesine geçilmez", async () => {
      const d = sitede({ ifadede: 8, sozcuklerde: 3379 });
      const z = await konu(d, { sayfa: 2 });
      expect(await istenen(d)).toEqual([{ metin: TAM, sayfa: 2 }, { metin: TAM }]);
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400", sonuclar: [] });
      expect(notlar(z)).toContain(`rekabet: «${KONU}» için metin aramasının 2. sayfası yok (8 karar, 1 sayfa); sonuçlar önceki sayfalardadır`);
      expect(z.uyari).not.toContain("sorgu_genisletildi");
    });

    test("tam ifade hiç yoksa sözcüklerin o sayfası gelir, uyarısı ve notu 1. sayfadakidir", async () => {
      const d = sitede({ sozcuklerde: 25, baslikta: 30 });
      const z = await konu(d, { sayfa: 2 });
      expect(await istenen(d)).toEqual([{ metin: TAM, sayfa: 2 }, { metin: TAM }, { metin: KONU, sayfa: 2 }]);
      expect([kimlikler(z)[0], z.uyari]).toEqual(["rekabet:20-1-15-1", ["sorgu_genisletildi"]]);
      expect(notlar(z)).toContain(GENIS);
    });

    test("sözcüklerin de o sayfası yoksa üç istekte durulur; hangi listenin sürdüğü bilinmez, 1. sayfaya gönderilir", async () => {
      for (const sayilar of [{ sozcuklerde: 8, baslikta: 30 }, { baslikta: 30 }, {}]) {
        const d = sitede(sayilar);
        const z = await konu(d, { sayfa: 2 });
        expect(await istenen(d)).toHaveLength(3);
        expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_400", sonuclar: [] });
        expect(notlar(z)).toContain(`rekabet: «${KONU}» tam ifade olarak bulunamadı, tırnaksız metin aramasının da 2. sayfası yok; başlıklarda aranmadı (bir çağrıda en çok üç istek). İlk sayfası için aynı sorguyu sayfa: 1 ile isteyin`);
        expect(z.uyari).not.toContain("sorgu_genisletildi");
      }
    });

    test("süre yetmezse ya da sayfa alınamazsa hangisi olduğu yazar", async () => {
      for (const [sure, istek, not] of [
        [[36], 1, `rekabet: «${KONU}» için metin aramasının 2. sayfası yok; ilk sayfasına bakılmadı (süre yetmedi)`],
        [[18, 18], 2, `rekabet: «${KONU}» tam ifade olarak bulunamadı; tırnaksız aranmadı (süre yetmedi)`],
      ] as [number[], number, string][]) {
        const d = sitede({ sozcuklerde: 25 }, sure);
        const { zarf, sureYetmedi } = await sureli(d, { sayfa: 2 });
        expect([(await istenen(d)).length, zarf.sebep, sureYetmedi]).toEqual([istek, "zaman_asimi", true]);
        expect(notlar(zarf)).toContain(not);
      }
      const d = duzen();
      d.yanit("rekabet.ara", ({ metin, sayfa }) => (metin === KONU ? hata("http_503") : sayfa === undefined ? liste([]) : OTESI));
      const z = await konu(d, { sayfa: 2 });
      expect(z).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "http_503" });
      expect(notlar(z)).toContain(`rekabet: «${KONU}» için metin aramasının 2. sayfası alınamadı`);
      expect(notlar(z)).not.toContain("tırnaksız arandı");
    });
  });

  test("hiçbir hâlde payından çok istek gitmez, en kötü hâlde payının hepsi gider", async () => {
    const m = acik();
    const ayar = m.kaynaklar["rekabet" as keyof typeof m.kaynaklar] as unknown as { genel_adaptor: ListeBelgeAyari };
    for (const [sorgu, ilk] of [["çimento", 2], [TAM, 3], [`«${KONU}»`, 3], ['"bilgi değişimi" çimento', 2], ["e-ticaret", 2], ["Rekabet Kurulu kararları", 2], ["çimento hakkında", 2], [KONU, 3], [`${KONU} hakkında emsal karar`, 3], [`bilgi ${"a".repeat(193)}`, 2]] as const) {
      for (const sayfa of [1, 2]) {
        const giden: number[] = [];
        for (const sayilar of [{ ifadede: 25 }, { ifadede: 3 }, { sozcuklerde: 25 }, { sozcuklerde: 3 }, { baslikta: 25 }, { baslikta: 3 }, {}]) {
          const d = sitede(sayilar);
          await konu(d, { sorgu, sayfa });
          giden.push((await d.bitir()).length);
        }
        const pay = kurumAraIstegi("rekabet", ayar.genel_adaptor, { kurum: "rekabet", sorgu, sayfa });
        expect([sorgu, sayfa, Math.max(...giden)]).toEqual([sorgu, sayfa, pay]);
        expect(pay).toBe(sayfa === 1 ? ilk : 3);
      }
    }
  });
});

// --- ortak kurallar ----------------------------------------------------------------------------------------------------------------

describe("ara: ortak", () => {
  test.each<[Govde, RegExp]>([
    [{ kurum: "reklam", sorgu: "?!" }, /sorgu: aranacak söz yok/],
    [{ kurum: "rekabet", sorgu: "a".repeat(201) }, /sorgu: rekabet için en çok 200 karakter/],
    [{ kurum: "reklam", tarih_baslangic: "2026-02-01", tarih_bitis: "2026-01-01" }, /tarih_baslangic: tarih_bitis'ten sonra olamaz/],
    [{ kurum: "spk", tarih_bitis: "1999-01-01" }, /2000 yılından öncesi/],
    [{ kurum: "spk", sayfa: 51 }, /sayfa: spk için en çok 50/],
  ])("geçersiz girdi araç hatasıdır, kaynağa gidilmez: %j", async (girdi, beklenen) => {
    const d = duzen();
    expect(hataMetni(await kurumKarariAra(girdi, d.baglam))).toMatch(beklenen);
    expect(await d.bitir()).toEqual([]);
  });

  test("kapalı kurum bugünkü gibi kaynak_aktif_degil döner", async () => {
    const kapali = structuredClone(gercekManifestler) as unknown as { kaynaklar: Record<string, { durum: string }> };
    for (const kurum of ["reklam", "rekabet", "spk"]) kapali.kaynaklar[kurum]!.durum = "olculecek";
    const d = duzen(kapali as unknown as Manifestler);
    for (const kurum of ["reklam", "rekabet", "spk"]) {
      expect(await ara(d, { kurum, sorgu: "gıda" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil" });
      expect(await getir(d, { kurum, karar_id: "374" })).toMatchObject({ sebep: "kaynak_aktif_degil" });
    }
    expect(await d.bitir()).toEqual([]);
  });

  test("kovada yakın engel varken gelen boş liste yokluk sayılmaz", async () => {
    const d = duzen();
    d.yanit("rekabet.ara", liste([]));
    d.engelle("2026-12-24T09:05:00+03:00");
    expect(await ara(d, { kurum: "rekabet", sorgu: "gıda" })).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "hiz_siniri" });
  });

  test("reklam yanıtlarının hepsi üçüncü kişi uyarısını taşır; öbür kurumlar taşımaz", async () => {
    const d = await reklamDuzeni(reklamlar(374, 360), { 374: [GIDA] });
    const yanitlar = [
      await ara(d, { kurum: "reklam" }),
      await ara(d, { kurum: "reklam", sorgu: "374" }),
      await ara(d, { kurum: "reklam", sorgu: "gıda" }),
      await getir(d, { kurum: "reklam", karar_id: "374" }),
      await getir(d, { kurum: "reklam", karar_id: "374", depth: "full" }),
      await kararGetirZarfi(d.baglam, { kimlik: "reklam:374" }),
      await kararGetirZarfi(d.baglam, { tr_uri: "tr://kurul/reklam/374", sorgu: "gıda" }),
    ];
    d.yanit("reklam.ara", hata("http_503"));
    d.yanit("reklam.getir", hata("http_503"));
    d.saat.now += 13 * 3_600_000;
    yanitlar.push(await ara(d, { kurum: "reklam" }), await getir(d, { kurum: "reklam", karar_id: "370" }));
    for (const [i, z] of yanitlar.entries()) {
      expect(z.uyari, String(i)).toContain("ucuncu_kisi_adi_kalabilir");
      expect(notlar(z), String(i)).toMatch(/kişinin adı kalmış olabilir/);
    }
    expect(yanitlar[0]!.agent_action_hint).toBe("auto_proceed"); // sabit bilgi tek başına ipucunu düşürmez
    d.yanit("rekabet.ara", liste([rekabet("26-32/939-397")]));
    expect((await ara(d, { kurum: "rekabet" })).uyari).toEqual([]);
  });
});

// --- gizlenen ad ------------------------------------------------------------------------------------------------------------------

describe("adı gizlenen taraf", () => {
  const AD_SOYAD = "Uydurmacan Zırtapozoğlu";
  const GIZLI_NOT = "bunlar aranamaz: şirket, marka ya da reklam sözüyle aramanın boş dönmesi karar olmadığını göstermez";
  /** Uydurma ham bülten; gerçek süzgeçten geçer. */
  const maskeli = (taraf: string): string =>
    reklamBulteni(
      [
        "Reklam Kurulu Başkanlığı",
        "BASIN BÜLTENİ",
        "Toplantı Tarihi : 08.10.2026",
        "Toplantı Sayısı : 374",
        "1)",
        "Dosya No: 2026/1001",
        `Şikayet Edilen: ${taraf}`,
        `Şikayet Edilen Reklam: ${taraf} tarafından yapılan gıda takviyesi tanıtımları`,
        "Tespitler: Sentetik tespit.",
        `Değerlendirme/Karar: ${taraf} hakkında gıda takviyesi reklamlarının durdurulmasına karar verilmiştir.`,
      ].join("\n"),
      { sayi: "374", eksik: false },
    );
  async function duzeni(taraf: string): Promise<Duzen> {
    const d = duzen();
    d.yanit("reklam.ara", liste(reklamlar(374, 374)));
    d.yanit("reklam.getir", await belge(maskeli(taraf)));
    return d;
  }

  test("adla aramanın yanıtı, o ad bültende geçse de geçmese de aynıdır", async () => {
    expect(maskeli(AD_SOYAD)).not.toContain("Uydurmacan");
    expect(maskeli(AD_SOYAD)).toContain("\n[…] hakkında gıda takviyesi reklamlarının durdurulmasına");
    const yanitlar = async (taraf: string): Promise<Zarf[]> => {
      const d = await duzeni(taraf);
      return [await ara(d, { kurum: "reklam", sorgu: AD_SOYAD }), await getir(d, { kurum: "reklam", karar_id: "374", sorgu: AD_SOYAD })];
    };
    const [gecen, gecmeyen] = [await yanitlar(AD_SOYAD), await yanitlar("Hayalişan Denemeyıldız")];
    expect(gecen).toEqual(gecmeyen);
    expect(gecen[0]).toMatchObject({ durum: "sonuc_yok", agent_action_hint: "proceed_with_caveat" });
    for (const z of gecen) expect(notlar(z)).not.toMatch(/Uydurmacan|Zırtapozoğlu/); // ad notlarda yankılanmaz
  });

  test("not her Reklam yanıtında aynıdır, sonuca göre değişmez", async () => {
    const d = await duzeni(AD_SOYAD);
    const yanitlar = [
      await ara(d, { kurum: "reklam", sorgu: AD_SOYAD }),
      await ara(d, { kurum: "reklam", sorgu: "gıda takviyesi" }),
      await ara(d, { kurum: "reklam", sorgu: "sigorta" }),
      await ara(d, { kurum: "reklam", sorgu: "374" }),
      await ara(d, { kurum: "reklam" }),
      await getir(d, { kurum: "reklam", karar_id: "374" }),
      await getir(d, { kurum: "reklam", karar_id: "374", sorgu: AD_SOYAD }),
    ];
    expect(yanitlar.slice(0, 5).map((z) => z.sonuclar.length)).toEqual([0, 1, 0, 1, 1]);
    const gizlilik = yanitlar.map((z) => z.sorgu_yorumu.notlar.filter((n) => n.includes("aranamaz")));
    for (const n of gizlilik) expect(n).toEqual([expect.stringContaining(GIZLI_NOT)]);
    expect(new Set(gizlilik.flat()).size).toBe(1);
  });
});

// --- getir ------------------------------------------------------------------------------------------------------------------------

describe("getir", () => {
  const BOLUMLER = [GIDA, KOZMETIK, karar("2026/1003", "gıda takviyesinde sağlık beyanı", "Uzun gövde.\n\nİkinci paragraf.")];
  const METIN = bultenMetni(BOLUMLER);
  const uzun = Array.from({ length: 60 }, (_, i) => karar(`2026/${i + 1}`, `örnek konu ${i + 1} için uzunca bir başlık`));

  test("getir_icindekiler_sorgu_tam", async () => {
    const d = await reklamDuzeni(reklamlar(374, 370), { 374: BOLUMLER });
    const icindekiler = await getir(d, { kurum: "reklam", karar_id: "374" });
    expect(icindekiler.belgeler[0]!.metin.split(/\n+/)).toEqual(BOLUMLER.map((b, i) => `${i + 1}. ${b.baslik}`));
    expect(icindekiler).toMatchObject({ durum: "sonuc_var", sorgu: { kurum: "reklam", karar_id: "374", depth: "skeleton" }, belgeler: [{ kunye: bulten("reklam", "374") }] });
    expect(notlar(icindekiler)).toMatch(/yalnız içindekiler döndü/);

    const eslesen = await getir(d, { kurum: "reklam", karar_id: "reklam:374", sorgu: "gıda takviyesi" });
    expect(eslesen.belgeler[0]!.metin).toBe(bultenMetni([BOLUMLER[0]!, BOLUMLER[2]!]));
    expect(eslesen.uyari).not.toContain("extract_eslesme_yok");
    expect(notlar(eslesen)).toContain("bültendeki 3 karardan eşleşen: 2");

    const eslesmeyen = await getir(d, { kurum: "reklam", karar_id: "374", sorgu: "sigorta" });
    expect(eslesmeyen.belgeler[0]!.metin).toBe(icindekiler.belgeler[0]!.metin);
    expect(eslesmeyen.uyari).toContain("extract_eslesme_yok");

    expect((await getir(d, { kurum: "reklam", karar_id: "tr://kurul/reklam/374", depth: "full" })).belgeler[0]!.metin).toBe(METIN);
    expect((await getir(d, { kurum: "reklam", karar_id: "374", depth: "skeleton", sorgu: "gıda" })).belgeler[0]!.metin).toBe(icindekiler.belgeler[0]!.metin);
    expect((await getir(d, { kurum: "reklam", karar_id: "374", depth: "extract" })).uyari).toContain("extract_sorgusuz");
  });

  test("içindekiler satır sonunda kesilir, imleç kaldığı satırdan sürer; başka görünümün imleci geçmez", async () => {
    const d = await reklamDuzeni(reklamlar(374, 374), { 374: uzun });
    const satirlar: string[] = [];
    let devam_imleci: string | undefined;
    let ilkImlec = "";
    for (let sayfa = 0; sayfa < 40; sayfa++) {
      const b = (await getir(d, { kurum: "reklam", karar_id: "374", max_tokens: 200, ...(devam_imleci === undefined ? {} : { devam_imleci }) })).belgeler[0]!;
      expect(b.token_tahmini).toBeLessThanOrEqual(200);
      satirlar.push(...b.metin.trim().split(/\n+/));
      devam_imleci = b.devam_imleci ?? undefined;
      if (sayfa === 0) ilkImlec = devam_imleci!;
      if (devam_imleci === undefined) break;
    }
    expect(satirlar).toEqual(uzun.map((b, i) => `${i + 1}. ${b.baslik}`));
    for (const ek of [{ depth: "full" }, { sorgu: "örnek" }]) {
      expect(hataMetni(await kurumKarariGetir({ kurum: "reklam", karar_id: "374", max_tokens: 200, devam_imleci: ilkImlec, ...ek }, d.baglam)), JSON.stringify(ek)).toContain("bu belgeye ait değil");
    }
  });

  test("uzun başlıklı içindekiler de satır ortasında kesilmez", async () => {
    // 200 token 700 karakterdir; ilk iki satır onun dörtte üçünü doldurmaz, olağan kesim üçüncü satırın ortasına düşerdi.
    const bolumler = [180, 180, 260, 180].map((boy, i) => karar(`2026/${i + 1}`, "ö".repeat(boy)));
    const d = await reklamDuzeni(reklamlar(374, 374), { 374: bolumler });
    const satirlar = bolumler.map((b, i) => `${i + 1}. ${b.baslik}`);
    const ilk = (await getir(d, { kurum: "reklam", karar_id: "374", max_tokens: 200 })).belgeler[0]!;
    expect(ilk.metin.trim().split("\n\n")).toEqual(satirlar.slice(0, 2));
    const ikinci = (await getir(d, { kurum: "reklam", karar_id: "374", max_tokens: 200, devam_imleci: ilk.devam_imleci })).belgeler[0]!;
    expect(ikinci.metin.startsWith(satirlar[2]!)).toBe(true);
  });

  test("max_tokens yazılmamış uzun metin tek yanıta dökülmez, imleçle sürer", async () => {
    const d = await reklamDuzeni(reklamlar(374, 374), { 374: [karar("2026/1", "gıda", "Örnek cümle. ".repeat(8_000))] });
    const z = await getir(d, { kurum: "reklam", karar_id: "374", depth: "full" });
    expect(z.belgeler[0]!.token_tahmini).toBeLessThanOrEqual(20_000);
    expect(z.belgeler[0]!.devam_imleci).toEqual(expect.any(String));
  });

  test("numarası doğrulanmayan bültende uyarı her görünümde vardır", async () => {
    const uyari = { baslik: NUMARA_DOGRULANMADI, govde: "Örnek uyarı metni." };
    const d = await reklamDuzeni(reklamlar(374, 374), { 374: [uyari, ...BOLUMLER] });
    for (const ek of [{}, { sorgu: "gıda" }, { sorgu: "sigorta" }, { depth: "full" }]) {
      const z = await getir(d, { kurum: "reklam", karar_id: "374", ...ek });
      expect(notlar(z), JSON.stringify(ek)).toContain(`${NUMARA_DOGRULANMADI}: Örnek uyarı metni.`);
    }
    expect((await getir(d, { kurum: "reklam", karar_id: "374", sorgu: "gıda" })).belgeler[0]!.metin.startsWith(`## ${NUMARA_DOGRULANMADI}\n`)).toBe(true);
    expect((await getir(d, { kurum: "reklam", karar_id: "374" })).belgeler[0]!.metin.startsWith(`1. ${GIDA.baslik}`)).toBe(true);
  });

  test("bülten karar_getir'de de aynı görünümle açılır; atıf ve dayanak listelenmez", async () => {
    const d = await reklamDuzeni(reklamlar(374, 374), { 374: [karar("2026/1", "örnek", "KARAR: 6502 sayılı Kanun m. 61 uyarınca ceza.")] });
    const [a, b] = [await getir(d, { kurum: "reklam", karar_id: "374" }), await kararGetirZarfi(d.baglam, { kimlik: "reklam:374" })];
    expect(b.belgeler).toEqual(a.belgeler);
    expect(b.belgeler[0]).not.toHaveProperty("dayanak_durumu");
    expect(b.sorgu).toEqual({ kimlik: "reklam:374", depth: "skeleton" });
    await expect(kararGetirZarfi(d.baglam, { kimlik: "reklam:374", tr_uri: "bozuk" })).rejects.toBeInstanceOf(GirdiHatasi);
  });

  test("metni verilmeyen kurumda künye ve bağlantı döner, belge istenmez", async () => {
    const d = duzen();
    d.yanit("spk.ara", liste(spkler(92, 63)));
    const z = await getir(d, { kurum: "spk", karar_id: "2026/92", sorgu: "halka arz" });
    expect(z).toMatchObject({ durum: "sonuc_var", belgeler: [], sonuclar: [{ kimlik: "spk:2026-92", metin_durumu: "verilmiyor" }], agent_action_hint: "proceed_with_caveat" });
    expect(notlar(z)).toContain("metni verilmiyor; resmî bağlantıdan açın");
    expect(await d.bitir()).toEqual([["spk.ara", { yil: 2026 }]]);
  });

  test("önbellekten gelen metnin anı bir kez yazılır", async () => {
    const d = await reklamDuzeni(reklamlar(374, 374), { 374: BOLUMLER });
    await getir(d, { kurum: "reklam", karar_id: "374" });
    await d.bitir();
    d.saat.now += 60_000;
    const z = await getir(d, { kurum: "reklam", karar_id: "374" });
    expect(await d.bitir()).toEqual([]);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("önbellekten"))).toEqual(["reklam:374: metin önbellekten, 24.12.2026 09:05 tarihinde alındı"]);
  });

  test.each([
    ["reklam", ["374", "reklam:374", "tr://kurul/reklam/374"]],
    ["rekabet", ["26-32/939-397", "rekabet:26-32-939-397", "tr://kurul/rekabet/26-32-939-397"]],
    ["spk", ["2026/92", "spk:2026-92", "tr://kurul/spk/2026-92"]],
  ] as const)("tanınmayan ya da eksik karar_id üç biçimi de örnekler: %s", async (kurum, ornekler) => {
    const d = duzen();
    for (const girdi of [{ kurum }, { kurum, karar_id: "abc" }, { kurum, karar_id: "tr://kurul/kvkk/2024-1" }]) {
      const ileti = hataMetni(await kurumKarariGetir(girdi, d.baglam));
      expect(ileti).toMatch("karar_id" in girdi ? /karar_id: biçim tanınmadı/ : /karar_id: .* zorunlu/);
      for (const o of ornekler) expect(ileti).toContain(o);
    }
    await expect(kurumBelgeGetirZarfi(d.baglam, { kurum }, kurum)).rejects.toBeInstanceOf(GirdiHatasi);
    expect(await d.bitir()).toEqual([]);
  });

  test("rekabet kararı karar_getir'in derinlik kuralıyla açılır; kendi adresiyle de", async () => {
    const d = duzen();
    d.yanit("rekabet.ara", liste([rekabet("26-32/939-397")]));
    d.yanit("rekabet.getir", await belge("Dosya konusu: gıda pazarında örnek iddia.\n\nBaşka bir paragraf.\n\nKARAR\n\nSoruşturma açılmamasına karar verilmiştir."));
    for (const ek of [{}, { sorgu: "gıda pazarı" }, { depth: "full" }]) {
      const z = await getir(d, { kurum: "rekabet", karar_id: "26-32/939-397", ...ek });
      const beklenen = await kararGetirZarfi(d.baglam, { kimlik: "rekabet:26-32-939-397", ...ek });
      expect(z.belgeler, JSON.stringify(ek)).toEqual(beklenen.belgeler);
      expect(z.sorgu).toMatchObject({ kurum: "rekabet", karar_id: "26-32/939-397", depth: "depth" in ek ? "full" : "sorgu" in ek ? "extract" : "skeleton" });
    }
    await d.bitir();
    expect((await getir(d, { kurum: "rekabet", karar_id: `https://www.rekabet.gov.tr/Karar?kararId=${UUID}`, depth: "full" })).belgeler).toHaveLength(1);
  });
});

describe("spk: metin açıldığında (`metin: tam`)", () => {
  const SPK_ACIK = acik({ spk: { metin: "tam" } });
  const CEZA: BultenBolumu = { baslik: "C.1.a · Yaptırımlar: idari para cezası", govde: "İdari Para Cezaları\n- […] Holding AŞ […] II-15.1 sayılı Özel Durumlar Tebliği’nin 5 inci maddesi 1.234.567" };
  const FON: BultenBolumu = { baslik: "B.1 · Faaliyet izinleri: fon", govde: "Fonun kuruluşuna izin verilmesi talebi olumlu karşılanmıştır." };
  const spkDuzeni = (manifestler = SPK_ACIK): Duzen => {
    const d = duzen(manifestler);
    d.yanit("spk.ara", liste(spkler(92, 63)));
    d.yanit("spk.getir", () => belge(bultenMetni([FON, CEZA])));
    return d;
  };

  test("sorgu yoksa içindekiler, sorgu varsa ilgili kararlar, full ile bütün bülten; hepsinde gizlilik notu", async () => {
    const d = spkDuzeni();
    const yok = await getir(d, { kurum: "spk", karar_id: "2026/92" });
    expect(yok.belgeler[0]!.metin).toBe(`1. ${FON.baslik}\n\n2. ${CEZA.baslik}`);
    expect(notlar(yok)).toMatch(/yalnız içindekiler döndü; bir kararın metni için sorgu alanına konusunu/);
    const ceza = await getir(d, { kurum: "spk", karar_id: "2026/92", sorgu: "idari para cezası" });
    expect(ceza.belgeler[0]!.metin).toBe(bultenMetni([CEZA]));
    expect(notlar(ceza)).toContain("bültendeki 2 karardan eşleşen: 1");
    const full = await getir(d, { kurum: "spk", karar_id: "2026/92", depth: "full" });
    expect(full.belgeler[0]!.metin).toBe(bultenMetni([FON, CEZA]));
    for (const z of [yok, ceza, full]) {
      expect(z.uyari).toContain("ucuncu_kisi_adi_kalabilir");
      expect(z.sorgu_yorumu.notlar.filter((n) => n === SPK_GIZLILIK_NOTU)).toHaveLength(1);
      expect(notlar(z)).not.toMatch(/reklam|dosya numarası/);
    }
  });

  test("bulunmayan sözde içindekiler döner ve gizli adın aranamadığı yazar", async () => {
    const z = await getir(spkDuzeni(), { kurum: "spk", karar_id: "2026/92", sorgu: "Örnekad Uydurmasoy" });
    expect(z.uyari).toContain("extract_eslesme_yok");
    expect(notlar(z)).toContain("bunlarla arama boş döner, bu karar olmadığını göstermez");
  });

  test("listede konu aranmaz: bülten indirilmez, nedeni ve yolu yazar", async () => {
    const d = spkDuzeni();
    const z = await ara(d, { kurum: "spk", sorgu: "halka arz" });
    expect(await d.bitir()).toEqual([["spk.ara", {}]]);
    expect(kimlikler(z)).toHaveLength(30);
    expect(notlar(z)).toContain("spk: konu bültenlerin metninde aranmadı, dönen liste konunun sonucu değildir");
    expect(notlar(z)).not.toContain("metni verilmiyor");
    expect(kurumAraIstegi("spk", listeAyari("spk", SPK_ACIK)!, { kurum: "spk", sorgu: "halka arz" })).toBe(1);
  });

  test("metin kapalıyken yanıt değişmez: ne not ne uyarı", async () => {
    const z = await getir(spkDuzeni(acik()), { kurum: "spk", karar_id: "2026/92" });
    expect(z.belgeler).toEqual([]);
    expect(z.uyari).not.toContain("ucuncu_kisi_adi_kalabilir");
    expect(z.sorgu_yorumu.notlar).not.toContain(SPK_GIZLILIK_NOTU);
  });

  test.each([["reklam da açık", SPK_ACIK], ["reklam kapalı", acik({ spk: { metin: "tam" }, reklam: { metin: "yok" } })]])("açıklamalar metnin verildiğini, gizleneni ve konu aranmadığını söyler (%s)", (_, manifestler) => {
    const tanimlar = new Map<string, { description: string; inputSchema: z.ZodType }>();
    kurumKarariAraclariniKaydet({ registerTool: (ad: string, t: never) => void tanimlar.set(ad, t) } as never, duzen(manifestler).baglam);
    const [a, g] = ["kurum_karari_ara", "kurum_karari_getir"].map((ad) => tanimlar.get(ad)!);
    for (const t of [a!, g!]) {
      expect([...t.description].length).toBeLessThanOrEqual(2_048);
      expect(t.description).not.toMatch(/spk'nin bülten metni verilmez|reklam ve spk bülteninin metni verilmez/);
    }
    expect(a!.description).toContain("spk'de konu aranmaz, bülten listesi döner");
    expect(g!.description).toMatch(/spk bülteninde .*sorgu yoksa içindekiler.*kişi listelerinin, Yaptırımlar bölümündeki ve yaptırım sözü geçen kararlardaki tabloların satırları verilmez/);
    expect(JSON.stringify(z.toJSONSchema(g!.inputSchema))).toContain("spk bülteninde içindekiler");
  });
});

test("depodaki künye varsa bülten listeye bakmadan açılır", async () => {
  const d = await reklamDuzeni([], { 374: [GIDA] });
  await kunyeKaydet(d.baglam.env, [bulten("reklam", "374")]);
  await getir(d, { kurum: "reklam", karar_id: "374" });
  expect((await d.bitir()).map(([i]) => i)).toEqual(["reklam.getir"]);
});

// --- açıklamalar --------------------------------------------------------------------------------------------------------------------

test("aciklamalar", () => {
  const tanimlar = new Map<string, { description: string; inputSchema: { meta(): { required?: string[] }; shape: Record<string, { meta(): { description?: string } | undefined }> } }>();
  kurumKarariAraclariniKaydet({ registerTool: (ad: string, t: never) => void tanimlar.set(ad, t) } as never, duzen().baglam);
  for (const ad of ["kurum_karari_ara", "kurum_karari_getir"]) {
    const { description } = tanimlar.get(ad)!;
    expect(description.length, ad).toBeLessThanOrEqual(2_048);
    for (const kurum of ["kvkk", "reklam", "rekabet", "spk"]) expect(description, ad).toContain(kurum);
    expect(description, ad).not.toContain("yalnız kurum=kvkk");
  }
  const araAciklamasi = tanimlar.get("kurum_karari_ara")!.description;
  for (const soz of ["bitişik ve yazıldığı sırayla arar", "konusu daire alanındadır"]) expect(araAciklamasi.slice(0, 500)).toContain(soz);
  expect(araAciklamasi).toContain(
    "reklam'da site araması yoktur: konu en yeni üç bültenin metninde aranır (sayfa: 2 sonraki üç); hangilerine bakıldığını notlar yazar, yanıtınızda söyleyin.",
  );
  expect(araAciklamasi).toContain("rekabet'te sorgu sitenin kendi aramasına gider.");
  // SPK bülteninin metni kapalıyken metinde arama ve bütün metin yalnız Reklam Kurulu içindir; açık hâli yukarıdadır.
  expect(araAciklamasi).toContain("spk'nin bülten metni verilmez: konu aranmaz, bülten listesi ve resmî bağlantı döner.");
  const getirAciklamasi = tanimlar.get("kurum_karari_getir")!.description;
  expect(getirAciklamasi).toContain("spk'nin bülten metni verilmez: künye ve resmî bağlantı döner.");
  for (const cumle of [araAciklamasi, getirAciklamasi].flatMap((a) => a.split(/(?<=\.) /))) {
    if (/metninde aranır|depth=full bütün bülten|eslesen_bolumler/.test(cumle)) expect(cumle).not.toContain("spk");
  }
  // Reklam'da yalnız gerekçe verilir ve aranır: gizlenenle aramanın boş dönmesi yokluk sanılmasın.
  expect(araAciklamasi).toContain("Yalnız kararların gerekçesi aranır: taraf, şirket, marka ve reklam sözü gizlidir, onlarla aramanın boş dönmesi karar olmadığını göstermez.");
  expect(getirAciklamasi).toContain("yalnız gerekçeleri verilir (taraf ve reklam metni yok; […] gizlenen söz, [alıntı] reklamdan alıntı)");
  expect(BULTEN_TARAMA).toBe(3);
});
