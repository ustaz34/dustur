// `scheduled` işleyicisi (Task 17) — düz Node, sahte bekçi.
//
// Cron tetikleyicisi (`wrangler.jsonc` `triggers.crons`) `kanaryaCalistir`'ı `ctx.waitUntil` altında çalıştırır; işleyici beklemeden döner.
// Worker'ın varsayılan dışa aktarımına bağlanması (fetch yanında scheduled) `kanarya.workers.test.ts`'te sınanır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { isIziYaz } from "../src/arsiv/is-izi";
import { geceYenidenKuyrukla, vektorKuyrugunuDoldur } from "../src/arsiv/kuyruk";
import { gunlukTakip } from "../src/arsiv/takip";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import { openaireDiliminiTazele } from "../src/doktrin/openaire-topla";
import { doktrinDeposunuTazele } from "../src/doktrin/topla";
import type { Env } from "../src/env";
import { sonTarihiTazele } from "../src/karsi-tez/aday";
import type { KanaryaSonucu } from "../src/kanarya-sonucu";
import type { CagriSonucu } from "../src/tipler";
import { kaynakNobeti } from "../src/uyum/nobet";
import { DOKTRIN_CRONU, DOLDURMA_CRONU, GECE_CRONU, KANARYA_CRONU, zamanlanmisKur } from "../src/zamanlanmis";
import aktifJson from "./manifestler/aktif.json";
import { ornekArama } from "./yardimci/kunye-ornek";

vi.mock("../src/doktrin/topla", () => ({ doktrinDeposunuTazele: vi.fn() }));
vi.mock("../src/doktrin/openaire-topla", async (orijinal) => {
  const g = await orijinal<typeof import("../src/doktrin/openaire-topla")>();
  return { ...g, openaireDiliminiTazele: vi.fn(g.openaireDiliminiTazele) };
});
vi.mock("../src/arsiv/is-izi", async (orijinal) => ({ ...(await orijinal<typeof import("../src/arsiv/is-izi")>()), isIziYaz: vi.fn() }));
vi.mock("../src/karsi-tez/aday", async (orijinal) => ({ ...(await orijinal<typeof import("../src/karsi-tez/aday")>()), sonTarihiTazele: vi.fn() }));
vi.mock("../src/uyum/nobet", async (orijinal) => ({ ...(await orijinal<typeof import("../src/uyum/nobet")>()), kaynakNobeti: vi.fn() }));
vi.mock("../src/arsiv/kuyruk", async (orijinal) => {
  const g = await orijinal<typeof import("../src/arsiv/kuyruk")>();
  return { ...g, geceYenidenKuyrukla: vi.fn(g.geceYenidenKuyrukla), vektorKuyrugunuDoldur: vi.fn(g.vektorKuyrugunuDoldur) };
});
vi.mock("../src/arsiv/takip", async (orijinal) => {
  const g = await orijinal<typeof import("../src/arsiv/takip")>();
  return { ...g, gunlukTakip: vi.fn(g.gunlukTakip) };
});

const ENV = {} as Env;
const DENETLEYICI = { cron: "17 6 * * *", scheduledTime: Date.UTC(2026, 11, 19, 6, 17, 0), type: "scheduled", noRetry: () => undefined } as unknown as ScheduledController;

function sahteBaglam() {
  const bekleyenler: Promise<unknown>[] = [];
  const ctx = { waitUntil: (s: Promise<unknown>) => void bekleyenler.push(s), passThroughOnException: () => undefined } as unknown as ExecutionContext;
  return { ctx, bekleyenler };
}

describe("zamanlanmisKur", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("kanarya ctx.waitUntil altında çalışır; işleyici beklemeden döner", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const cagrilar: string[] = [];
    let birak!: () => void;
    const tutulan = new Promise<void>((coz) => (birak = coz));
    const bekci = () => ({
      cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
        cagrilar.push(istek.kaynak);
        await tutulan; // bekçi yanıtı tutuluyor: işleyici yine de dönmeli
        return { tamam: true, veri: ornekArama(istek.kaynak, 9) }; // kanarya: toplam VE öğe sayısı ≥ beklenen_en_az (resmi_gazete: 2) ve kaynağın künye alanları dolu
      },
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    });
    const { ctx, bekleyenler } = sahteBaglam();
    const isleyici = zamanlanmisKur({ manifestler: aktifJson as never, bekci });

    await isleyici(DENETLEYICI, ENV, ctx); // bekçi tutulu olduğundan, beklenseydi burada asılı kalırdı
    expect(bekleyenler).toHaveLength(1);

    birak();
    const sonuc = (await bekleyenler[0]) as Record<string, KanaryaSonucu>;
    expect(cagrilar.sort()).toEqual(["aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"]);
    expect(Object.values(sonuc).every((s) => s.durum === "saglikli")).toBe(true);
  });

  // R3 M-11: cron `waitUntil` ömrünün canlıda kesilip kesilmediği çevrimdışı doğrulanamaz; "başladı" var ama "bitti" yoksa tur yarıda kesilmiştir (yayın sonrası günlük kontrolü).
  test("kanarya turu sabit tanı satırları yazar: başladı (önce) ve bitti (süre + durum sayıları); sorgu/kaynak adı/PII yok", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const bekci = () => ({
      cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => ({ tamam: true, veri: ornekArama(istek.kaynak, istek.kaynak === "aym" ? 0 : 9) }), // aym: 0 öğe → bozuk
      durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
    });
    const { ctx, bekleyenler } = sahteBaglam();
    await zamanlanmisKur({ manifestler: aktifJson as never, bekci })(DENETLEYICI, ENV, ctx);
    await bekleyenler[0];
    const satirlar = log.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);
    const tur = satirlar.filter((s) => s.olay === "kanarya_turu_basladi" || s.olay === "kanarya_turu_bitti");
    expect(tur.map((s) => s.olay)).toEqual(["kanarya_turu_basladi", "kanarya_turu_bitti"]);
    expect(satirlar[0]!.olay).toBe("kanarya_turu_basladi"); // kaynak satırlarından ÖNCE
    expect(satirlar.at(-1)!.olay).toBe("kanarya_turu_bitti"); // hepsinden SONRA
    expect(Object.keys(tur[0]!).sort()).toEqual(["olay", "zaman"]);
    expect(Object.keys(tur[1]!).sort()).toEqual(["bozuk", "erisilemedi", "kaynak_sayisi", "olay", "saglikli", "sure_ms", "zaman"]);
    expect(tur[1]).toMatchObject({ kaynak_sayisi: 5, saglikli: 4, bozuk: 1, erisilemedi: 0 });
    expect(typeof tur[1]!.sure_ms).toBe("number");
    expect(JSON.stringify(tur)).not.toMatch(/govde|sorgu|anahtar|aym|bedesten/);
  });

  test("aktif kaynak yoksa bekçiye hiç gidilmez ve işleyici hata vermez", async () => {
    const bekci = vi.fn(() => {
      throw new Error("çağrılmamalı");
    });
    const { ctx, bekleyenler } = sahteBaglam();
    const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, { durum: string }> };
    for (const m of Object.values(kopya.kaynaklar)) m.durum = "olculecek";

    await zamanlanmisKur({ manifestler: kopya as never, bekci })(DENETLEYICI, ENV, ctx);
    expect(await bekleyenler[0]).toEqual({});
    expect(bekci).not.toHaveBeenCalled();
  });
});

describe("gece cron'u: kaynak nöbeti üçüncü, sınır günleri dördüncü ve bağımsız adımdır", () => {
  const kuyruk = vi.mocked(geceYenidenKuyrukla);
  const takip = vi.mocked(gunlukTakip);
  const nobet = vi.mocked(kaynakNobeti);
  const sonTarih = vi.mocked(sonTarihiTazele);
  const geceDenetleyicisi = { ...DENETLEYICI, cron: GECE_CRONU } as ScheduledController;
  const sira: string[] = [];
  let hata: MockInstance;
  beforeEach(() => {
    sira.length = 0;
    kuyruk.mockImplementation(async () => (sira.push("kuyruk"), 0));
    takip.mockImplementation(async () => (sira.push("takip"), { istek: 0, guncellenen: 0, uyarilar: [] }));
    nobet.mockImplementation(async () => (sira.push("nobet"), "okundu"));
    sonTarih.mockImplementation(async (_ab, kaynak) => void sira.push(kaynak));
    hata = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const f of [kuyruk, takip, nobet, sonTarih]) f.mockReset();
  });
  const kos = async (denetleyici: ScheduledController, dikis: Parameters<typeof zamanlanmisKur>[0] = {}): Promise<void> => {
    const { ctx, bekleyenler } = sahteBaglam();
    await zamanlanmisKur(dikis)(denetleyici, ENV, ctx);
    await Promise.all(bekleyenler);
  };
  const hatalar = (): unknown[] => hata.mock.calls.map((c) => c[0]);

  test("nobet_takipten_sonra_kosar_ve_dikisleri_alir", async () => {
    const dikis = { manifestler: aktifJson as never, bekci: vi.fn(), saat: { simdi: () => 0, bekle: async () => undefined } };
    await kos(geceDenetleyicisi, dikis);
    expect(sira).toEqual(["kuyruk", "takip", "nobet", "yargitay", "danistay"]);
    expect(nobet.mock.calls).toEqual([[ENV, dikis]]);
    expect(hatalar()).toEqual([]);
  });

  test("nobet_dusunce_oburleri_kosar", async () => {
    nobet.mockRejectedValue(new Error("gizli ayrıntı"));
    await kos(geceDenetleyicisi);
    expect(sira).toEqual(["kuyruk", "takip", "yargitay", "danistay"]);
    expect(hatalar()).toEqual([JSON.stringify({ olay: "kaynak_nobeti_hatasi" })]); // sabit satır: hata iletisi yazılmaz
  });

  test("sinir_gunleri_ayri_ayri_tazelenir_biri_dusunce_oburu_kosar", async () => {
    const arsiv = { env: ENV } as never;
    sonTarih.mockImplementation(async (_ab, kaynak) => (kaynak === "yargitay" ? Promise.reject(new Error("gizli ayrıntı")) : void sira.push(kaynak)));
    await kos(geceDenetleyicisi, { arsiv });
    expect(sira).toEqual(["kuyruk", "takip", "nobet", "danistay"]);
    expect(sonTarih.mock.calls).toEqual([[arsiv, "yargitay"], [arsiv, "danistay"]]);
    expect(hatalar()).toEqual([JSON.stringify({ olay: "sinir_gunu_hatasi" })]);
  });

  test("takip_dusunce_nobet_kosar", async () => {
    kuyruk.mockRejectedValue(new Error("x"));
    takip.mockRejectedValue(new Error("x"));
    await kos(geceDenetleyicisi);
    expect(sira).toEqual(["nobet", "yargitay", "danistay"]);
    expect(hatalar()).toEqual([JSON.stringify({ olay: "gece_yeniden_kuyruk_hatasi" }), JSON.stringify({ olay: "gunluk_takip_hatasi" })]);
  });

  test("nobet_yalniz_gece_cronunda", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    for (const cron of [KANARYA_CRONU, DOLDURMA_CRONU, DOKTRIN_CRONU, "0 0 1 1 *"]) await kos({ ...DENETLEYICI, cron } as ScheduledController, { manifestler: { kaynaklar: {} } as never, arsiv: {} as never });
    expect(nobet).not.toHaveBeenCalled();
    expect(sonTarih).not.toHaveBeenCalled();
    await kos(geceDenetleyicisi);
    expect(nobet).toHaveBeenCalledTimes(1);
  });
});

describe("doktrin cron'u", () => {
  const topla = vi.mocked(doktrinDeposunuTazele);
  const doktrinDenetleyicisi = { ...DENETLEYICI, cron: DOKTRIN_CRONU } as ScheduledController;
  afterEach(() => {
    vi.restoreAllMocks();
    topla.mockReset();
  });

  test("doktrin_cronu_yalniz_doktrini_kosar", async () => {
    topla.mockResolvedValue("guncel");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const bekci = vi.fn(() => {
      throw new Error("çağrılmamalı"); // kanarya ve gece takibi bekçiye gider
    });
    const { ctx, bekleyenler } = sahteBaglam();
    const saat = { simdi: () => 0, bekle: vi.fn(async () => undefined) };
    const isleyici = zamanlanmisKur({ manifestler: aktifJson as never, bekci, saat });

    await isleyici(doktrinDenetleyicisi, ENV, ctx);
    await Promise.all(bekleyenler);
    expect(bekleyenler).toHaveLength(1);
    expect(topla).toHaveBeenCalledTimes(1);
    expect(bekci).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled(); // kanarya turunun tanı satırı yok

    const ortam = topla.mock.calls[0]![0];
    expect(ortam.env).toBe(ENV);
    expect(ortam.saat).toBe(saat);
    await ortam.bekle(1000);
    expect(saat.bekle).toHaveBeenCalledWith(1000);

    // Öbür cron'lar doktrini çalıştırmaz (tanınmayan ifade de).
    topla.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const cron of [KANARYA_CRONU, GECE_CRONU, DOLDURMA_CRONU, "0 0 1 1 *"]) await zamanlanmisKur({ manifestler: { kaynaklar: {} } as never, bekci, arsiv: {} as never })({ ...DENETLEYICI, cron } as ScheduledController, ENV, ctx);
    await Promise.all(bekleyenler);
    expect(topla).not.toHaveBeenCalled();
  });

  // `fetch` nesne üyesi olarak çağrılırsa Workers "Illegal invocation" verir (`kaynak/istemci.ts`): ortama bağsız çağrılabilen bir işlev konur.
  test("doktrin_ortamindaki_getir_baglamsiz_cagrilir", async () => {
    topla.mockResolvedValue("guncel");
    const { ctx, bekleyenler } = sahteBaglam();
    await zamanlanmisKur()(doktrinDenetleyicisi, ENV, ctx);
    await Promise.all(bekleyenler);
    const cagrilar: unknown[] = [];
    vi.stubGlobal("fetch", function (this: unknown, ...a: unknown[]) {
      cagrilar.push([this, ...a]);
      return Promise.resolve(new Response("x"));
    });
    try {
      const ortam = topla.mock.calls[0]![0];
      await ortam.getir("https://ornek.invalid/", { method: "GET" });
      expect(cagrilar).toEqual([[undefined, "https://ornek.invalid/", { method: "GET" }]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("doktrin_dusunce_istisna_firlamaz", async () => {
    const gizli = "gizli ayrıntı";
    topla.mockRejectedValue(new Error(gizli));
    const hata = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { ctx, bekleyenler } = sahteBaglam();
    await zamanlanmisKur()(doktrinDenetleyicisi, ENV, ctx);
    await expect(Promise.all(bekleyenler)).resolves.toBeDefined();
    expect(hata.mock.calls.map((c) => c[0])).toEqual([JSON.stringify({ olay: "doktrin_toplama_hatasi" })]); // sabit satır: hata iletisi yazılmaz
  });
});

describe("her adım iz bırakır", () => {
  const iz = vi.mocked(isIziYaz);
  const kuyruk = vi.mocked(geceYenidenKuyrukla);
  const doldurma = vi.mocked(vektorKuyrugunuDoldur);
  const takip = vi.mocked(gunlukTakip);
  const nobet = vi.mocked(kaynakNobeti);
  const sonTarih = vi.mocked(sonTarihiTazele);
  const topla = vi.mocked(doktrinDeposunuTazele);
  const openaire = vi.mocked(openaireDiliminiTazele);
  const SIMDI = Date.UTC(2026, 11, 27, 0, 30);
  const VERITABANI = { ad: "sicak" } as never;
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    kuyruk.mockResolvedValue(0);
    doldurma.mockResolvedValue(0);
    takip.mockResolvedValue({ istek: 0, guncellenen: 0, uyarilar: ["takip_gun_yok"] });
    nobet.mockResolvedValue("okundu");
    sonTarih.mockResolvedValue(undefined);
    topla.mockResolvedValue("guncel");
    openaire.mockResolvedValue("yazildi");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const f of [iz, kuyruk, doldurma, takip, nobet, sonTarih, topla, openaire]) f.mockReset();
  });
  const kos = async (cron: string): Promise<unknown[][]> => {
    iz.mockClear();
    const { ctx, bekleyenler } = sahteBaglam();
    await zamanlanmisKur({ manifestler: { kaynaklar: {} } as never, saat: { simdi: () => SIMDI, bekle: async () => undefined } })({ ...DENETLEYICI, cron } as ScheduledController, { ARSIV_SICAK: VERITABANI } as unknown as Env, ctx);
    await Promise.all(bekleyenler);
    for (const [db, , , simdi] of iz.mock.calls) expect([db, simdi]).toEqual([VERITABANI, SIMDI]);
    return iz.mock.calls.map(([, ad, neden]) => [ad, neden]);
  };

  test("basarili_kosu_her_is_icin_bir_iz", async () => {
    expect(await kos(GECE_CRONU)).toEqual([["gece_vektor", null], ["takip", null], ["nobet", null], ["sinir_gunu", null]]);
    expect(await kos(DOLDURMA_CRONU)).toEqual([["vektor_doldurma", null]]);
    expect(await kos(DOKTRIN_CRONU)).toEqual([["doktrin", null], ["openaire", null]]);
    expect(await kos(KANARYA_CRONU)).toEqual([["kanarya", null], ["metin_turu", null]]);
  });

  test("dusen_is_hata_adiyla_iz_birakir_oburleri_surer", async () => {
    kuyruk.mockRejectedValue(new TypeError("gizli ayrıntı"));
    sonTarih.mockRejectedValueOnce(new RangeError("gizli ayrıntı"));
    doldurma.mockRejectedValue(new Error("gizli ayrıntı"));
    expect(await kos(GECE_CRONU)).toEqual([["gece_vektor", "TypeError"], ["takip", null], ["nobet", null], ["sinir_gunu", "RangeError"]]);
    expect(sonTarih).toHaveBeenCalledTimes(2);
    expect(await kos(DOLDURMA_CRONU)).toEqual([["vektor_doldurma", "Error"]]);
  });

  // Takip, nöbet ve toplama fırlatmadan da düşer: dönen sonuç okunmazsa düşen gece başarı görünürdü.
  test("firlatmadan_dusen_is_basari_sayilmaz", async () => {
    nobet.mockResolvedValue("atlandi");
    for (const uyari of ["takip_beklenmeyen_hata", "takip_kaynak_kapali"]) {
      takip.mockResolvedValue({ istek: 0, guncellenen: 0, uyarilar: [uyari] });
      expect(await kos(GECE_CRONU)).toEqual([["gece_vektor", null], ["takip", uyari], ["nobet", "atlandi"], ["sinir_gunu", null]]);
    }
    for (const neden of ["kuyruk_olculemedi", "kuyruk_ilerlemiyor", "kota:gomme_parca_aylik"] as const) {
      kuyruk.mockResolvedValueOnce(neden);
      expect((await kos(GECE_CRONU))[0]).toEqual(["gece_vektor", neden]);
    }
    for (const neden of ["kuyruk_olculemedi", "kuyruk_ilerlemiyor", "basarisiz_birikti", "kota:vektor_saklanan"] as const) {
      doldurma.mockResolvedValueOnce(neden);
      expect(await kos(DOLDURMA_CRONU)).toEqual([["vektor_doldurma", neden]]);
    }
    for (const sonuc of ["atlandi", "yetersiz", "ayar:UA_ILETISIM"] as const) {
      topla.mockResolvedValue("guncel");
      openaire.mockResolvedValue(sonuc);
      expect(await kos(DOKTRIN_CRONU)).toEqual([["doktrin", null], ["openaire", sonuc]]);
      topla.mockResolvedValue(sonuc);
      expect(await kos(DOKTRIN_CRONU)).toEqual([["doktrin", sonuc]]);
    }
    topla.mockResolvedValue("yazildi");
    expect(await kos(DOKTRIN_CRONU)).toEqual([["doktrin", null]]);
  });
});

describe("wrangler.jsonc", () => {
  test("dört cron tanımlıdır: kanarya 17 6 * * * (06:17 UTC = 09:17 İstanbul), gece arşiv bakımı 30 0 * * * (00:30 UTC = 03:30 İstanbul), on dakikada bir vektör doldurma ve doktrin toplama 50 2 * * * (02:50 UTC = 05:50 İstanbul)", () => {
    const yol = join(dirname(fileURLToPath(import.meta.url)), "..", "wrangler.jsonc");
    // JSONC: tam satır ve satır sonu açıklamaları atılır (`https://` içindeki `//` boşluk önünde olmadığından korunur).
    const metin = readFileSync(yol, "utf-8").replace(/(^|\s)\/\/.*$/gm, "$1");
    const yapilandirma = JSON.parse(metin) as { triggers?: { crons?: string[] } };
    expect(yapilandirma.triggers).toEqual({ crons: [KANARYA_CRONU, GECE_CRONU, DOLDURMA_CRONU, DOKTRIN_CRONU] });
    expect(DOKTRIN_CRONU).toBe("50 2 * * *");
  });
});
