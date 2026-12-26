// Görev 12b ek 1 — KANUN SERİ KORUMASI: arşiv kuyruğu tüketicisi `tr://kanun/<no>` kimliğine YALNIZ güncel seride (Düstur tertibi 4 ya da 5) olan kanunu yazar. 1960 öncesi seri (tertip 1–3) kaynak kimliğiyle
// (`bedesten_mevzuat:<id>`) yazılır (tur 7, Q); tertibi bilinmeyen kanun hiç yazılmaz.
//
// Kanun numarası 1960'ta yeniden başladı (eski seri: tertip 3, numaralar ≤ 7478; yeni seri: tertip 4/5): aynı numaralı iki ayrı kanun vardır ve `tr://kanun/<no>` yalnız numarayı taşır. Canlı okuma
// tertibe bakmadan kuyruğa iletir; tüketici korumazsa eski serinin 9501 sayılı kanunu `tr://kanun/9501` kaydını (yeni seri) ezerdi (probda görülen hata). Kural tohum (`mevzuat-tohum.ts`) ve günlük
// takip (`takip.ts`) ile aynıdır: tertibi {4, 5} dışında olan kanun `tr://kanun/<no>` kimliğiyle YAZILMAZ; KHK/CBK hiçbir zaman `tr://kanun/<no>` olmaz (kendi künye kimliğiyle yazılır).
// Tüketici D1/R2 gerçek yerel (miniflare); gömme/Vectorize ve kuyruk sahtedir. Metinler sentetiktir; ağa gidilmez.

import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";

import { GUNCEL_KANUN_TERTIPLERI, kanunKimligiYazilabilir } from "../../src/arsiv/kanun-seri";
import { arsivKuyruguIsle } from "../../src/arsiv/kuyruk";
import { belgeKimligi, sicakBelgeGetir } from "../../src/arsiv/sicak-depo";
import type { ArsivMesaji } from "../../src/arsiv/tipler";
import { hamYaz } from "../../src/ham-depo";
import { sha256Hex } from "../../src/ozet";
import { MevzuatKunye, type Belge } from "../../src/tipler";
import { GUNCEL_KANUN_TERTIPLERI as TAKIP_TERTIPLERI } from "../../src/arsiv/takip";
import { GUNCEL_KANUN_TERTIPLERI as KAYNAK_TERTIPLERI, guncelKanunTertibiMi } from "../../src/kaynak/kanun-serisi";
import { DB, kanun, sahteBaglam, temizle, type SahteBaglam } from "./sicak-ortak";

let ab: SahteBaglam;
let logSpy: MockInstance<typeof console.log>;
let errSpy: MockInstance<typeof console.error>;

beforeEach(async () => {
  await temizle();
  ab = sahteBaglam();
  logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

const gunluk = (): string[] => [logSpy, errSpy].flatMap((s) => s.mock.calls.map((c) => c.map((x) => String(x)).join(" ")));

type SahteIleti = Message<ArsivMesaji> & { ackSayisi: number; retryler: unknown[] };
function ileti(govde: unknown): SahteIleti {
  const m = {
    id: crypto.randomUUID(),
    timestamp: new Date("2026-12-20T09:15:00.000Z"),
    body: govde,
    attempts: 1,
    ackSayisi: 0,
    retryler: [] as unknown[],
    ack(): void {
      m.ackSayisi++;
    },
    retry(s?: unknown): void {
      m.retryler.push(s);
    },
  };
  return m as unknown as SahteIleti;
}
const toplu = (...iletiler: SahteIleti[]): MessageBatch<ArsivMesaji> => ({ queue: "ustaz-arsiv-ici", messages: iletiler, retryAll: () => undefined, ackAll: () => undefined }) as unknown as MessageBatch<ArsivMesaji>;

const KANUN_HTML = (ad: string): string => `<p>${ad}</p><p>MADDE 1- (1) Birinci madde metni.</p><p>MADDE 2- (1) İkinci madde metni.</p>`;

/** Bedesten künyesi (mevzuat): `ozel` ile tür, tertip, numara ve kimlik değişir. */
function bedestenKunyesi(no: string, id: string, ozel: Record<string, unknown> = {}): MevzuatKunye {
  return kanun(no, { kaynak: "bedesten", kimlik: `bedesten_mevzuat:${id}`, ad: `Sentetik Kanun ${id}`, rg_tarihi: "1950-01-02", ...ozel });
}

/** Ham belgeyi R2'ye yazar ve tüketicinin işleyeceği iletiyi kurar (`hamYazVeKuyrukla`nın ürettiği gövde). */
async function iletiKur(kunye: MevzuatKunye, html: string, tamlik: "tam" | "kismi" = "tam"): Promise<SahteIleti> {
  const bayt = new TextEncoder().encode(html);
  const sha = await sha256Hex(bayt);
  const belge: Belge = { kunye: null, mime: "text/html", metin: "ADAPTÖRÜN-METNİ-KULLANILMAMALI", ham_sha256: sha, ham_b64: btoa(String.fromCharCode(...bayt)), uyarilar: [] };
  expect(await hamYaz(env, "bedesten", kunye.kimlik, belge)).not.toBeNull();
  return ileti({ kaynak: "bedesten", kimlik: kunye.kimlik, ham_sha256: sha, kunye, tamlik });
}

const belgeler = async (): Promise<string[]> => (await DB.prepare("SELECT kimlik FROM belge ORDER BY kimlik").all<{ kimlik: string }>()).results.map((r) => r.kimlik);

describe("kanun_serisi_korumasi (kuyruk tüketicisi)", () => {
  test("tertip_3_eski_seri_kaynak_kimligiyle_yazilir_ve_yeni_seri_ezilmez", async () => {
    // Yeni seri (tertip 5) 9501 sayılı kanun zaten arşivde; eski seri (tertip 3) aynı numaralı başka bir kanun canlıdan okundu.
    const yeni = bedestenKunyesi("9501", "111", { tertip: "5", ad: "Yeni Seri Kanun", rg_tarihi: "2025-01-02" });
    const m1 = await iletiKur(yeni, KANUN_HTML("YENİ SERİ KANUN"));
    await arsivKuyruguIsle(toplu(m1), env, ab);
    expect(m1.ackSayisi).toBe(1);
    expect(await belgeler()).toEqual(["tr://kanun/9501"]);
    const once = await sicakBelgeGetir(ab, "tr://kanun/9501");
    expect(once?.metin).toContain("YENİ SERİ KANUN");

    const eski = bedestenKunyesi("9501", "222", { tertip: "3", ad: "Eski Seri Kanun", rg_tarihi: "1950-01-02" });
    const m2 = await iletiKur(eski, KANUN_HTML("ESKİ SERİ KANUN"));
    await arsivKuyruguIsle(toplu(m2), env, ab);

    expect(m2.ackSayisi).toBe(1);
    expect(m2.retryler).toEqual([]);
    expect(await belgeler()).toEqual(["bedesten_mevzuat:222", "tr://kanun/9501"]);
    expect(await sicakBelgeGetir(ab, "bedesten_mevzuat:222")).toMatchObject({ metin: expect.stringContaining("ESKİ SERİ KANUN"), kunye: { ad: "Eski Seri Kanun", mevzuat_no: "9501", tertip: "3", tr_uri: null } });
    const sonra = await sicakBelgeGetir(ab, "tr://kanun/9501");
    expect(sonra?.metin).toContain("YENİ SERİ KANUN");
    expect(sonra?.metin).not.toContain("ESKİ SERİ KANUN");
    expect((sonra?.kunye as MevzuatKunye).ad).toBe("Yeni Seri Kanun");
    expect(gunluk().some((s) => s.includes("arsiv_kuyruk_kanun_serisi_belirsiz"))).toBe(false);
  });

  test("eski_seri_yalniz_bedesten_kimligiyle_yazilir", async () => {
    // Aynı kanun iki kaynaktan iki ayrı belge olmasın: `mevzuat_gov:1.3.2004` yazılmaz.
    const k = bedestenKunyesi("2004", "0", { kaynak: "mevzuat_gov", kimlik: "mevzuat_gov:1.3.2004", tertip: "3" });
    expect(kanunKimligiYazilabilir(k)).toBe(false);
    const m = await iletiKur(k, KANUN_HTML("ESKİ SERİ"));
    await arsivKuyruguIsle(toplu(m), env, ab);
    expect(m.ackSayisi).toBe(1);
    expect(await belgeler()).toEqual([]);
    const g = gunluk().filter((s) => s.includes("arsiv_kuyruk_kanun_serisi_belirsiz"));
    expect(g).toHaveLength(1);
    expect(g[0]).toContain("mevzuat_gov:1.3.2004");
    expect(g[0]).not.toContain("ESKİ SERİ"); // metin günlüğe yazılmaz
  });

  test("tertip_bilinmiyor_tr_kanun_kimligine_yazilmaz", async () => {
    for (const [i, tertip] of [null, "", "x", "0", "6", "35", " 5"].entries()) {
      const k = bedestenKunyesi("7000", `30${i}`, { tertip });
      const m = await iletiKur(k, KANUN_HTML("BELİRSİZ SERİ"));
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi, `tertip=${String(tertip)}`).toBe(1);
    }
    expect(await belgeler()).toEqual([]);
    expect(gunluk().filter((s) => s.includes("arsiv_kuyruk_kanun_serisi_belirsiz"))).toHaveLength(7);
  });

  test("tertip_4_ve_5_guncel_seri_tr_kanun_kimligine_yazilir", async () => {
    for (const [no, id, tertip] of [
      ["6098", "401", "5"],
      ["351", "402", "4"],
    ] as const) {
      const k = bedestenKunyesi(no, id, { tertip, rg_tarihi: "2011-02-04" });
      const m = await iletiKur(k, KANUN_HTML(`KANUN ${no}`));
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi).toBe(1);
      expect(m.retryler).toEqual([]);
    }
    expect(await belgeler()).toEqual(["tr://kanun/351", "tr://kanun/6098"]);
    expect((await sicakBelgeGetir(ab, "tr://kanun/6098"))?.metin).toContain("KANUN 6098");
    expect(gunluk().some((s) => s.includes("arsiv_kuyruk_kanun_serisi_belirsiz"))).toBe(false);
  });

  test("khk_ve_cbk_asla_tr_kanun_olmaz_kendi_kunye_kimligiyle_yazilir", async () => {
    // KHK/CBK numarası kanun numarasıyla çakışabilir (KHK 375 / Kanun 375); tertip 3/null olsa da `tr://kanun/N` üretilmez ve belge kendi kimliğiyle yazılır.
    for (const [tur, id, tertip] of [
      ["KHK", "501", "5"],
      ["CBK", "502", "5"],
      ["Cumhurbaşkanlığı Kararnamesi", "503", null],
      ["KHK", "504", "3"],
    ] as const) {
      const k = bedestenKunyesi("375", id, { tur, tertip });
      expect(belgeKimligi(k)).toBe(`bedesten_mevzuat:${id}`);
      expect(kanunKimligiYazilabilir(k)).toBe(true); // kanun kimliği üretmediği için seri koruması gerekmez
      const m = await iletiKur(k, KANUN_HTML(`${tur} ${id}`));
      await arsivKuyruguIsle(toplu(m), env, ab);
      expect(m.ackSayisi).toBe(1);
    }
    const kimlikler = await belgeler();
    expect(kimlikler).toEqual(["bedesten_mevzuat:501", "bedesten_mevzuat:502", "bedesten_mevzuat:503", "bedesten_mevzuat:504"]);
    expect(kimlikler.some((k) => k.startsWith("tr://kanun/"))).toBe(false);
  });

  test("kanunKimligiYazilabilir: yalnız Kanun künyesinde tertibe bakar; 1–3 kaynak kimliğini, 4–5 tr://kanun/<no>yu alır; sabit küme takip.ts ile aynı", () => {
    const k = (tertip: string | null, tur = "Kanun") => bedestenKunyesi("6098", "1", { tertip, tur });
    expect(kanunKimligiYazilabilir(k("4"))).toBe(true);
    expect(kanunKimligiYazilabilir(k("5"))).toBe(true);
    for (const eski of ["1", "2", "3"]) {
      expect(kanunKimligiYazilabilir(k(eski)), eski).toBe(true);
      expect(belgeKimligi(k(eski)), eski).toBe("bedesten_mevzuat:1");
    }
    for (const tertip of ["4", "5", null, "6"]) expect(belgeKimligi(k(tertip)), String(tertip)).toBe("tr://kanun/6098");
    expect(kanunKimligiYazilabilir(k(null))).toBe(false);
    expect(kanunKimligiYazilabilir(k("5", "KANUN"))).toBe(true); // tür yazımı: Bedesten kodu
    expect(belgeKimligi(k("3", "KANUN"))).toBe("bedesten_mevzuat:1");
    expect(kanunKimligiYazilabilir(k(null, "Yönetmelik"))).toBe(true); // kanun kimliği üretmeyen tür
    expect(kanunKimligiYazilabilir(k(null, "TEBLIGLER"))).toBe(true);
    expect([...GUNCEL_KANUN_TERTIPLERI]).toEqual(["4", "5"]);
    expect(TAKIP_TERTIPLERI).toBe(GUNCEL_KANUN_TERTIPLERI); // tek tanım (takip.ts yeniden dışa açar)
    expect(KAYNAK_TERTIPLERI).toBe(GUNCEL_KANUN_TERTIPLERI); // tek tanım: canlı künye adaptörleri de `kaynak/kanun-serisi.ts`i kullanır
    for (const [tertip, beklenen] of [["4", true], ["5", true], ["3", false], ["1", false], ["6", false], ["35", false], ["05", false], [" 5", false], ["", false], ["x", false], [null, false], [undefined, false]] as const) {
      expect(guncelKanunTertibiMi(tertip), String(tertip)).toBe(beklenen);
    }
    // Karar ve RG künyesi seri korumasına tabi değildir.
    expect(kanunKimligiYazilabilir({ tip: "madde_dugumu", madde_id: "1", madde_no: "1", baslik: "x", cocuklar: [], validity_signal: null, bayatlik: null, consensus_signal: null })).toBe(true);
  });
});
