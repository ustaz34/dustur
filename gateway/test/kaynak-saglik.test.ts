// `kaynak_saglik` aracı (Task 17) — düz Node, sahte bekçi.
//
// Durum ve kanarya bekçiden okunur (`durum()`): `devre`, `son_kanarya`. Gerçek bekçi ve işçi kapalı yolu `kaynak-saglik.workers.test.ts`'tedir.
// Eşzamanlı bekçi çağrılarının SIRASI belirsizdir; sonuçlar kaynak adına göre karşılaştırılır.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, describe, expect, test, vi } from "vitest";

import { ARAC_ONEKI } from "../src/araclar/ortak";
import type { AracBaglami } from "../src/araclar/baglam";
import { KANARYA_ESKI_MS, KANARYA_KAPSAM_NOTU, KAPSAM_DISI_NOTU, KAYNAK_SAGLIK_TANIMI, KaynakSaglikGirdisi, kaynakSaglik, kaynakSaglikAraciniKaydet, kaynakSaglikZarfi, type SaglikBaglami, type SaglikManifestleri } from "../src/araclar/kaynak-saglik";
import type { BekciDurumu, KanaryaSonucu, Saat } from "../src/bekci";
import type { Env } from "../src/env";
import { manifestler as gercekManifestler } from "../src/manifestler";
import { BILINEN_UYARILAR, istanbulZamani, SaglikSonucu, type Sebep } from "../src/tipler";
import { ajanIpucu, CAVEAT_UYARILARI, Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";

// --- yardımcılar ---------------------------------------------------------------------------------------------------------

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const zarfSemasi = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "zarf.schema.json"), "utf-8")) as { $id: string };
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema(zarfSemasi);
const zarfDogrula = ajv.compile({ $ref: zarfSemasi.$id });

const ENV = {} as Env;
const SIMDI = Date.UTC(2026, 11, 19, 9, 0, 0);
/** Bütün kaynakların listesi; alan yazılmadan yalnız sorunlular döner (`kisa_gorunum`). */
const HEPSI = { kaynak: "hepsi" } as const;
const KAYNAKLAR = ["aym", "bedesten", "mevzuat_gov", "resmi_gazete", "yargitay"] as const;

class SabitSaat implements Saat {
  simdi(): number {
    return SIMDI;
  }
  bekle(_ms: number, iptal?: AbortSignal): Promise<void> {
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      iptal?.addEventListener("abort", () => coz(), { once: true });
    });
  }
}

type TestManifest = { durum: string; kova: string; payda_notu: string | null; [k: string]: unknown };

/** `aktif.json` kopyası; her kaynağa ayırt edilebilir bir `payda_notu` yazılır. `degistir` ile durumlar oynanır. */
function manifestler(degistir?: (k: Record<string, TestManifest>) => void): SaglikManifestleri {
  const kopya = structuredClone(aktifJson) as unknown as { kaynaklar: Record<string, TestManifest> };
  for (const [kaynak, m] of Object.entries(kopya.kaynaklar)) m.payda_notu = `payda:${kaynak}`;
  degistir?.(kopya.kaynaklar);
  return kopya as unknown as SaglikManifestleri;
}

const kanarya = (kaynak: string, durum: KanaryaSonucu["durum"], toplam: number | null, sebep?: Sebep): KanaryaSonucu => ({
  kaynak,
  zaman: istanbulZamani(SIMDI - 3_600_000),
  durum,
  toplam,
  ...(sebep === undefined ? {} : { sebep }),
});

/** Bekçide her kovanın bütün kaynakları için taze, sağlıklı kanarya kaydı bulunur. */
const KOVALAR: Record<string, readonly string[]> = { aym: ["aym"], bedesten: ["bedesten"], cumhurbaskanligi: ["mevzuat_gov", "resmi_gazete"], yargitay: ["yargitay"] };
function tazeKanaryalar(bekci: { durumlar: Record<string, BekciDurumu | "hata"> }, zaman = SIMDI - 3_600_000): void {
  for (const [kova, kaynaklar] of Object.entries(KOVALAR)) {
    bekci.durumlar[kova] = { devre: "kapali", son_kanarya: Object.fromEntries(kaynaklar.map((k) => [k, { ...kanarya(k, "saglikli", 5), zaman: istanbulZamani(zaman) }])) };
  }
}

class SahteBekci {
  /** Kova → durum; "hata": `durum()` reddedilir; "tutuk": hiç dönmez. */
  durumlar: Record<string, BekciDurumu | "hata"> = {};
  durumCagrilari: string[] = [];
  cagirCagrilari = 0;

  ucu = (kova: string) => ({
    cagir: async () => {
      this.cagirCagrilari++;
      return { tamam: false as const, sebep: "ayristirma" as const };
    },
    durum: async (): Promise<BekciDurumu> => {
      this.durumCagrilari.push(kova);
      const d = this.durumlar[kova] ?? { devre: "kapali" as const, son_kanarya: {} };
      if (d === "hata") throw new Error("Durable Object sıfırlandı");
      return d;
    },
  });
}

function kur(m: SaglikManifestleri = manifestler()) {
  const bekci = new SahteBekci();
  const ctx: SaglikBaglami = { env: ENV as SaglikBaglami["env"], manifestler: m, bekci: bekci.ucu, saat: new SabitSaat() };
  return { bekci, ctx };
}

const saglikSonuclari = (z: Zarf): Record<string, SaglikSonucu> => Object.fromEntries(z.sonuclar.map((s) => [s.tip === "saglik" ? s.kaynak : "?", s as SaglikSonucu]));
const saglik = (z: Zarf): Record<string, string> => Object.fromEntries(Object.entries(saglikSonuclari(z)).map(([k, s]) => [k, s.saglik]));

afterEach(() => {
  vi.restoreAllMocks();
});

// --- sağlık hesabı --------------------------------------------------------------------------------------------------------

describe("kaynak_saglik: sağlık değeri", () => {
  test("kanaryası sağlıklı kaynaklar saglikli; son_kanarya ve canli_toplam kanaryadan, payda_notu manifestten gelir", async () => {
    const { bekci, ctx } = kur();
    for (const [kova, kaynaklar] of Object.entries({ aym: ["aym"], bedesten: ["bedesten"], cumhurbaskanligi: ["mevzuat_gov", "resmi_gazete"], yargitay: ["yargitay"] })) {
      bekci.durumlar[kova] = { devre: "kapali", son_kanarya: Object.fromEntries(kaynaklar.map((k, i) => [k, kanarya(k, "saglikli", 100 + i)])) };
    }
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf)).toEqual({ aym: "saglikli", bedesten: "saglikli", mevzuat_gov: "saglikli", resmi_gazete: "saglikli", yargitay: "saglikli" });
    const s = saglikSonuclari(zarf);
    expect(s.mevzuat_gov).toMatchObject({ tip: "saglik", kaynak: "mevzuat_gov", son_kanarya: kanarya("mevzuat_gov", "saglikli", 100), canli_toplam: 100, payda_notu: "payda:mevzuat_gov" });
    expect(s.resmi_gazete).toMatchObject({ son_kanarya: kanarya("resmi_gazete", "saglikli", 101), canli_toplam: 101, payda_notu: "payda:resmi_gazete" });
    // Kanarya kaynağa özgüdür: aynı kovadaki başka kaynağın kaydı sızmaz.
    expect(s.aym!.son_kanarya).toEqual(kanarya("aym", "saglikli", 100));
  });

  test("manifesti aktif olmayan kaynak aktif_degil olur ve bekçiye hiç sorulmaz", async () => {
    const { bekci, ctx } = kur(manifestler((k) => Object.assign(k.bedesten!, { durum: "olculecek" })));
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf).bedesten).toBe("aktif_degil");
    expect(saglikSonuclari(zarf).bedesten).toMatchObject({ son_kanarya: null, canli_toplam: null, payda_notu: "payda:bedesten" });
    expect(bekci.durumCagrilari).not.toContain("bedesten");
    // Her durumdaki manifest için aynı kural.
    for (const durum of ["izin_bekliyor", "olculecek", "kapali"]) {
      const { ctx: c } = kur(manifestler((k) => Object.assign(k.aym!, { durum })));
      expect(saglik(await kaynakSaglikZarfi(c, HEPSI)).aym).toBe("aktif_degil");
    }
  });

  test("devre açıkken kovadaki bütün aktif kaynaklar devre_acik olur (kanarya sonucundan önce gelir)", async () => {
    const { bekci, ctx } = kur();
    bekci.durumlar.cumhurbaskanligi = {
      devre: "acik",
      acik_kadar: istanbulZamani(SIMDI + 120_000),
      acan_sebep: "hiz_siniri",
      son_engel_zamani: istanbulZamani(SIMDI),
      son_kanarya: { mevzuat_gov: kanarya("mevzuat_gov", "bozuk", 0), resmi_gazete: kanarya("resmi_gazete", "saglikli", 9) },
    };
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf)).toMatchObject({ mevzuat_gov: "devre_acik", resmi_gazete: "devre_acik", aym: "saglikli" });
    // Son kanarya bilgisi yine de gösterilir.
    expect(saglikSonuclari(zarf).resmi_gazete!.son_kanarya).toEqual(kanarya("resmi_gazete", "saglikli", 9));
    expect(zarf.sorgu_yorumu.notlar.some((n) => n.includes("devre_acik") && n.includes("hiz_siniri"))).toBe(true);
  });

  test("devre KAPALI iken son_engel_zamani tek başına devre_acik yapmaz", async () => {
    const { bekci, ctx } = kur();
    bekci.durumlar.yargitay = {
      devre: "kapali",
      acan_sebep: "http_403",
      son_engel_zamani: istanbulZamani(SIMDI - 10_000), // 10 sn önce açılıp kapanmış
      son_kanarya: { yargitay: kanarya("yargitay", "saglikli", 4) },
    };
    expect(saglik(await kaynakSaglikZarfi(ctx, HEPSI)).yargitay).toBe("saglikli");
  });

  test("son kanarya tr_isci_cevrimdisi ise tr_isci_cevrimdisi; bozuk kanarya bozuk", async () => {
    const { bekci, ctx } = kur();
    bekci.durumlar.aym = { devre: "kapali", son_kanarya: { aym: kanarya("aym", "erisilemedi", null, "tr_isci_cevrimdisi") } };
    bekci.durumlar.bedesten = { devre: "kapali", son_kanarya: { bedesten: kanarya("bedesten", "bozuk", 0) } };
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf)).toMatchObject({ aym: "tr_isci_cevrimdisi", bedesten: "bozuk" });
    expect(saglikSonuclari(zarf).bedesten).toMatchObject({ canli_toplam: 0, son_kanarya: kanarya("bedesten", "bozuk", 0) });
    expect(saglikSonuclari(zarf).aym).toMatchObject({ canli_toplam: null });
  });

  test.each([["zaman_asimi"], ["ayristirma"], ["http_500"], ["tls"], ["hiz_siniri"], ["insan_dogrulamasi"], ["baglanti_kesildi"]] as const)(
    "son kanarya başka sebeple erisilemedi (%s): saglikli sayılmaz, bozuk olur",
    async (sebep) => {
      const { bekci, ctx } = kur();
      bekci.durumlar.yargitay = { devre: "kapali", son_kanarya: { yargitay: kanarya("yargitay", "erisilemedi", null, sebep) } };
      const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
      expect(saglik(zarf).yargitay).toBe("bozuk");
      expect(saglikSonuclari(zarf).yargitay).toMatchObject({ canli_toplam: null, son_kanarya: { durum: "erisilemedi", sebep } });
    },
  );

  test("henüz kanarya yoksa: saglikli, son_kanarya null; kanarya_yok uyarısı + not; ipucu proceed_with_caveat", async () => {
    const { ctx } = kur();
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf)).toEqual({ aym: "saglikli", bedesten: "saglikli", mevzuat_gov: "saglikli", resmi_gazete: "saglikli", yargitay: "saglikli" });
    expect(saglikSonuclari(zarf).aym).toMatchObject({ son_kanarya: null, canli_toplam: null });
    expect(zarf.uyari).toEqual(["kanarya_yok"]);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(zarf.sorgu_yorumu.notlar).toContain("kanarya_yok: aym, bedesten, mevzuat_gov, resmi_gazete, yargitay");
  });

  test("kanarya_yok yalnız bekçi durumu okunmuş AKTİF kaynak için: aktif_degil ve durumu okunamayan kaynakta yok; devre_acik'te var", async () => {
    const { bekci, ctx } = kur(manifestler((k) => Object.assign(k.aym!, { durum: "olculecek" })));
    tazeKanaryalar(bekci);
    bekci.durumlar.cumhurbaskanligi = "hata"; // mevzuat_gov/resmi_gazete: kanarya bilinmiyor (yok değil)
    bekci.durumlar.yargitay = { devre: "acik", acan_sebep: "hiz_siniri", acik_kadar: istanbulZamani(SIMDI + 60_000), son_engel_zamani: istanbulZamani(SIMDI), son_kanarya: {} };
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf)).toMatchObject({ aym: "aktif_degil", mevzuat_gov: "tr_isci_cevrimdisi", yargitay: "devre_acik", bedesten: "saglikli" });
    expect(zarf.uyari).toEqual(["kanarya_yok"]); // yalnız yargitay (devre açık, kayıt yok)
    expect(zarf.sorgu_yorumu.notlar).toContain("kanarya_yok: yargitay");
  });

  test("kanarya_eski: son kanarya 36 saatten eskiyse uyarı + proceed_with_caveat; sağlık kanaryanın kendi değeridir", async () => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    bekci.durumlar.bedesten = { devre: "kapali", son_kanarya: { bedesten: { ...kanarya("bedesten", "saglikli", 5), zaman: istanbulZamani(SIMDI - KANARYA_ESKI_MS - 1) } } };
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(zarf.uyari).toEqual(["kanarya_eski"]);
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
    expect(saglik(zarf).bedesten).toBe("saglikli");
    expect(zarf.sorgu_yorumu.notlar).toContain("kanarya_eski: bedesten");
  });

  test("kanarya_eski sınırı: tam 36 saat eski değildir; zamanı okunamayan kanarya eski sayılır; eski bozuk kanarya da uyarır", async () => {
    expect(KANARYA_ESKI_MS).toBe(36 * 3600 * 1000);
    const uyari = async (zaman: string, durum: KanaryaSonucu["durum"] = "saglikli"): Promise<string[]> => {
      const { bekci, ctx } = kur();
      tazeKanaryalar(bekci);
      bekci.durumlar.aym = { devre: "kapali", son_kanarya: { aym: { ...kanarya("aym", durum, durum === "saglikli" ? 5 : 0), zaman } } };
      return (await kaynakSaglikZarfi(ctx, HEPSI)).uyari;
    };
    expect(await uyari(istanbulZamani(SIMDI - KANARYA_ESKI_MS))).toEqual([]);
    expect(await uyari(istanbulZamani(SIMDI - KANARYA_ESKI_MS - 1))).toEqual(["kanarya_eski"]);
    expect(await uyari("dün akşam")).toEqual(["kanarya_eski"]);
    expect(await uyari(istanbulZamani(SIMDI - 40 * 3_600_000), "bozuk")).toEqual(["kanarya_eski"]);
    // Gelecekteki damga (saat kayması) eski değildir.
    expect(await uyari(istanbulZamani(SIMDI + 60_000))).toEqual([]);
  });

  test("taze kanaryalar: uyarı yok, ipucu auto_proceed; kanarya_yok ve kanarya_eski birlikte görünebilir", async () => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    const taze = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(taze.uyari).toEqual([]);
    expect(taze.agent_action_hint).toBe("auto_proceed");

    bekci.durumlar.aym = { devre: "kapali", son_kanarya: { aym: { ...kanarya("aym", "saglikli", 5), zaman: istanbulZamani(SIMDI - 2 * KANARYA_ESKI_MS) } } };
    bekci.durumlar.yargitay = { devre: "kapali", son_kanarya: {} };
    const karisik = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(karisik.uyari.sort()).toEqual(["kanarya_eski", "kanarya_yok"]);
    expect(karisik.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("kanarya_yok ve kanarya_eski kayıtlı bilinen uyarılardır ve ipucu kuralı zarf.ts'teki tek kaynaktan gelir (CAVEAT_UYARILARI)", () => {
    for (const kod of ["kanarya_yok", "kanarya_eski"]) {
      expect(BILINEN_UYARILAR as readonly string[]).toContain(kod);
      expect(CAVEAT_UYARILARI).toContain(kod);
      expect(ajanIpucu({ durum: "sonuc_var", uyari: [kod], kaynaklar_durumu: [] })).toBe("proceed_with_caveat");
    }
  });

  test("durum() kova başına bir kez sorulur; yalnız aktif kaynağı olan kovalara", async () => {
    const { bekci, ctx } = kur(manifestler((k) => Object.assign(k.aym!, { durum: "olculecek" })));
    await kaynakSaglikZarfi(ctx, HEPSI);
    expect([...bekci.durumCagrilari].sort()).toEqual(["bedesten", "cumhurbaskanligi", "yargitay"]);
    expect(bekci.cagirCagrilari).toBe(0); // sağlık sorgusu kaynağa istek ATMAZ
  });

  test("bekçi durumu okunamayan kovanın aktif kaynakları tr_isci_cevrimdisi (bekci_rpc) olur; kaynaklar_durumu erisilemedi; diğer kovalar etkilenmez", async () => {
    const { bekci, ctx } = kur();
    bekci.durumlar.cumhurbaskanligi = "hata";
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf)).toMatchObject({ mevzuat_gov: "tr_isci_cevrimdisi", resmi_gazete: "tr_isci_cevrimdisi", aym: "saglikli" });
    expect(saglikSonuclari(zarf).mevzuat_gov).toMatchObject({ son_kanarya: null, canli_toplam: null });
    const durumlar = Object.fromEntries(zarf.kaynaklar_durumu.map((k) => [k.kaynak, [k.durum, k.sebep]]));
    expect(durumlar.mevzuat_gov).toEqual(["erisilemedi", "tr_isci_cevrimdisi"]);
    expect(durumlar.aym).toEqual(["tamam", null]);
    expect(zarf.sorgu_yorumu.notlar).toContain("bekci_durumu_okunamadi: mevzuat_gov, resmi_gazete");
    expect(zarf.durum).toBe("sonuc_var");
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test.each([
    ["devre alanı bilinmeyen değer", { devre: "yarim", son_kanarya: {} }],
    ["devre alanı yok", { son_kanarya: {} }],
    ["son_kanarya yok", { devre: "kapali" }],
    ["son_kanarya null", { devre: "kapali", son_kanarya: null }],
    ["son_kanarya dizi", { devre: "kapali", son_kanarya: [] }],
    ["son_kanarya metin", { devre: "acik", son_kanarya: "yok" }],
    ["gövde metin", "yok"],
    ["gövde dizi", []],
  ] as const)("biçimsiz bekçi durumu okunamaz sayılır (%s): tr_isci_cevrimdisi, erisilemedi, not", async (_ad, ham) => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    bekci.durumlar.cumhurbaskanligi = ham as unknown as BekciDurumu;
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf)).toMatchObject({ mevzuat_gov: "tr_isci_cevrimdisi", resmi_gazete: "tr_isci_cevrimdisi", aym: "saglikli" });
    const durumlar = Object.fromEntries(zarf.kaynaklar_durumu.map((k) => [k.kaynak, [k.durum, k.sebep]]));
    expect(durumlar.mevzuat_gov).toEqual(["erisilemedi", "tr_isci_cevrimdisi"]);
    expect(durumlar.aym).toEqual(["tamam", null]);
    expect(zarf.sorgu_yorumu.notlar).toContain("bekci_durumu_okunamadi: mevzuat_gov, resmi_gazete");
    expect(zarf.uyari).toEqual([]); // kanarya bilinmiyor (yok değil): kanarya_yok yok; ipucu kaynaklar_durumu'ndan caveat
    expect(zarf.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("kapali.yaml kaynakları listede yer almaz (sağlık sorgulanabilir kaynak değildir)", async () => {
    const { ctx } = kur({ ...manifestler(), kapali: [{ kimlik: "gib", ad: "GİB özelgeler" }] } as SaglikManifestleri);
    expect(Object.keys(saglik(await kaynakSaglikZarfi(ctx, HEPSI))).sort()).toEqual([...KAYNAKLAR]);
  });
});

// --- görünümler -----------------------------------------------------------------------------------------------------------

/** Her görünümü ayırt eden karışık durum: aym ve mevzuat_gov sağlıklı, bedesten bozuk, resmi_gazete'nin kanaryası eski, yargitay'ın kovası devre dışı, `taslak` etkin değil. */
function karisik() {
  const k = kur(manifestler((m) => Object.assign(m, { taslak: { ...m.aym!, durum: "olculecek", kova: "taslak", payda_notu: "payda:taslak" } })));
  tazeKanaryalar(k.bekci);
  k.bekci.durumlar.bedesten = { devre: "kapali", son_kanarya: { bedesten: kanarya("bedesten", "bozuk", 0) } };
  k.bekci.durumlar.cumhurbaskanligi = {
    devre: "kapali",
    son_kanarya: { mevzuat_gov: kanarya("mevzuat_gov", "saglikli", 7), resmi_gazete: { ...kanarya("resmi_gazete", "saglikli", 9), zaman: istanbulZamani(SIMDI - KANARYA_ESKI_MS - 1) } },
  };
  k.bekci.durumlar.yargitay = { devre: "acik", acan_sebep: "hiz_siniri", acik_kadar: istanbulZamani(SIMDI + 60_000), son_engel_zamani: istanbulZamani(SIMDI), son_kanarya: {} };
  return k;
}
const adlar = (z: Zarf): string[] => z.sonuclar.map((s) => (s.tip === "saglik" ? s.kaynak : "?"));

describe("kaynak_saglik: görünümler", () => {
  test("kisa_gorunum: alan yazılmazsa yalnız sorunlu ve kanıtsız kaynaklar döner; sağlıklıların ve etkin olmayanların sayısı notta", async () => {
    const { bekci, ctx } = karisik();
    const zarf = await kaynakSaglikZarfi(ctx, {});
    expect(adlar(zarf)).toEqual(["bedesten", "resmi_gazete", "yargitay"]);
    expect(zarf.kaynaklar_durumu.map((k) => k.kaynak)).toEqual(["bedesten", "resmi_gazete", "yargitay"]);
    expect(zarf).toMatchObject({ durum: "sonuc_var", toplam: 3, sorgu: {}, agent_action_hint: "proceed_with_caveat" });
    expect(zarf.sorgu_yorumu.notlar).toContain('5 etkin kaynağın 2 tanesi sağlıklı; hepsi için kaynak="hepsi"');
    // Ögeler, uyarılar ve öbür notlar tam listedekiyle aynıdır: kısa görünüm yalnız sağlıklıları atar.
    const tam = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(zarf.sonuclar).toEqual(tam.sonuclar.filter((s) => adlar(zarf).includes(s.tip === "saglik" ? s.kaynak : "?")));
    expect(zarf.uyari).toEqual(tam.uyari);
    for (const n of tam.sorgu_yorumu.notlar) expect(zarf.sorgu_yorumu.notlar).toContain(n);
    expect(bekci.cagirCagrilari).toBe(0);
  });

  test("kisa_gorunum: durumu okunamayan kaynak ve kanaryası hiç olmayan kaynak da listededir", async () => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    bekci.durumlar.cumhurbaskanligi = "hata";
    bekci.durumlar.aym = { devre: "kapali", son_kanarya: {} };
    const zarf = await kaynakSaglikZarfi(ctx, {});
    expect(saglik(zarf)).toEqual({ aym: "saglikli", mevzuat_gov: "tr_isci_cevrimdisi", resmi_gazete: "tr_isci_cevrimdisi" });
    expect(zarf.uyari).toEqual(["kanarya_yok"]);
    expect(zarf.sorgu_yorumu.notlar).toContain('5 etkin kaynağın 2 tanesi sağlıklı; hepsi için kaynak="hepsi"');
  });

  test("olculecek_kaynak_sorunlu_sayilmaz: etkin olmayan kaynak listelenmez, sayısı notta", async () => {
    const { ctx } = karisik();
    const zarf = await kaynakSaglikZarfi(ctx, {});
    expect(adlar(zarf)).not.toContain("taslak");
    expect(zarf.sorgu_yorumu.notlar).toContain("etkin olmayan kaynak: 1 (sorunlu sayılmaz)");
    const { bekci, ctx: hepsiEtkin } = kur();
    tazeKanaryalar(bekci);
    expect((await kaynakSaglikZarfi(hepsiEtkin, {})).sorgu_yorumu.notlar.some((n) => n.startsWith("etkin olmayan kaynak"))).toBe(false);
  });

  test("arşiv kapalı ve hepsi sağlıklıysa liste boştur: durum sonuc_yok, notta kaç kaynağın sağlıklı olduğu yazar", async () => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    const zarf = await kaynakSaglikZarfi(ctx, {});
    expect(zarf).toMatchObject({ durum: "sonuc_yok", sonuclar: [], toplam: 0, uyari: [], agent_action_hint: "auto_proceed" });
    expect(zarf.sorgu_yorumu.notlar).toContain('5 etkin kaynağın 5 tanesi sağlıklı; hepsi için kaynak="hepsi"');
  });

  test("hepsi_bugunkuyle_ayni: kaynak=\"hepsi\" yanıtı, alan eklenmeden önceki tam listeyle bayt bayt aynıdır", async () => {
    const { ctx } = karisik();
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(zarf.sorgu_yorumu.notlar).toContain(KANARYA_KAPSAM_NOTU);
    const eklenen = (n: string): boolean => n === KANARYA_KAPSAM_NOTU || n.startsWith("Belge metni: ");
    const metin = JSON.stringify({ ...zarf, sorgu_yorumu: { ...zarf.sorgu_yorumu, notlar: zarf.sorgu_yorumu.notlar.filter((n) => !eklenen(n)) } });
    // Özet, `kaynak` alanı eklenmeden önceki koddan (c02b9538) aynı durumla alındı; sonradan eklenenler kanaryanın kapsam notu ve belge metni satırıdır.
    expect(createHash("sha256").update(metin).digest("hex")).toBe("ffa6908d84eaa97cbdcf8007b7cfce9c7910fd03c38dd7674e5e062b83ed5467");
  });

  test("tek_kaynak: yalnız o kaynak döner, yalnız onun kovasına sorulur; sağlıklı ya da etkin olmaması fark etmez", async () => {
    const { bekci, ctx } = karisik();
    const zarf = await kaynakSaglikZarfi(ctx, { kaynak: "mevzuat_gov" });
    expect(adlar(zarf)).toEqual(["mevzuat_gov"]);
    expect(zarf).toMatchObject({ durum: "sonuc_var", kaynak: "mevzuat_gov", toplam: 1, sorgu: { kaynak: "mevzuat_gov" }, uyari: [], agent_action_hint: "auto_proceed" }); // aynı kovadaki resmi_gazete'nin eski kanaryası sızmaz
    expect(bekci.durumCagrilari).toEqual(["cumhurbaskanligi"]);
    expect(zarf.sorgu_yorumu.notlar).toEqual([KAPSAM_DISI_NOTU, "Kanarya yalnız «ara» işlemini sınar.", "Belge metni: henüz denenmedi."]);
    const taslak = await kaynakSaglikZarfi(ctx, { kaynak: "taslak" });
    expect(saglik(taslak)).toEqual({ taslak: "aktif_degil" });
    expect(taslak.sorgu_yorumu.notlar).toEqual([KAPSAM_DISI_NOTU]); // etkin olmayan kaynağın kanaryası koşmaz
    expect(bekci.durumCagrilari).toEqual(["cumhurbaskanligi"]);
  });

  test("taninmayan_ad: girdi hatasıdır, adları sayar ve verilen değeri yansıtmaz; bekçiye sorulmaz", async () => {
    const { bekci, ctx } = karisik();
    for (const kaynak of ["yargitay_yok", "", "HEPSI", "toString"]) {
      const sonuc = await kaynakSaglik({ kaynak }, ctx);
      expect(sonuc.isError, kaynak).toBe(true);
      expect((sonuc.content as { text: string }[])[0]!.text, kaynak).toBe("Geçersiz girdi: kaynak: tanınmayan ad; geçerli değerler: hepsi, aym, bedesten, mevzuat_gov, resmi_gazete, taslak, yargitay");
    }
    expect(bekci.durumCagrilari).toEqual([]);
  });

  // Araç açıklaması `arsiv` adını sayar: arşivsiz kurulumda «geçersiz girdi» demek adı yanlış yazılmış gibi gösterirdi.
  test("arsivsiz_kurulum: kaynak=arsiv girdi hatası değildir, bu kurulumda arşiv olmadığını söyler", async () => {
    const { bekci, ctx } = karisik();
    const zarf = await kaynakSaglikZarfi(ctx, { kaynak: "arsiv" });
    expect(zarf).toMatchObject({ durum: "kaynak_erisilemedi", sebep: "kaynak_aktif_degil", kaynak: "arsiv", sorgu: { kaynak: "arsiv" }, sonuclar: [] });
    expect(zarf.sorgu_yorumu.notlar).toEqual(["Bu kurulumda arşiv yok."]);
    expect(bekci.durumCagrilari).toEqual([]);
  });
});

describe("kaynak_saglik: kanaryanın kapsamı ve nedeni", () => {
  test("genel_not_her_etkin_kaynakta_dogrudur: kanarya tek işlem sınar, manifestte sınanmayan işlem vardır (metni olmayan `tufe` dışında)", async () => {
    const etkin = Object.entries(gercekManifestler.kaynaklar).filter(([, m]) => m.durum === "aktif");
    for (const [kaynak, m] of etkin) {
      expect(["ara", "fihrist"], kaynak).toContain(m.kanarya.islem);
      if (kaynak === "tufe") expect(m.islemler).toEqual([m.kanarya.islem]);
      else expect(m.islemler.length, kaynak).toBeGreaterThan(1);
    }
    expect(KANARYA_KAPSAM_NOTU).toBe("Kanarya yalnız arama ya da listeyi sınar: «saglikli», belge metninin de okunduğunu göstermez.");
    const { ctx } = kur(gercekManifestler as unknown as SaglikManifestleri);
    for (const girdi of [{}, HEPSI]) expect((await kaynakSaglikZarfi(ctx, girdi)).sorgu_yorumu.notlar.filter((n) => n.startsWith("Kanarya "))).toEqual([KANARYA_KAPSAM_NOTU]);
    const notu = async (kaynak: string) => (await kaynakSaglikZarfi(ctx, { kaynak })).sorgu_yorumu.notlar.filter((n) => n.startsWith("Kanarya "));
    expect(await notu("resmi_gazete")).toEqual(["Kanarya yalnız «fihrist» işlemini sınar."]);
    expect(await notu("aym")).toEqual(["Kanarya yalnız «ara» işlemini sınar."]);
  });

  test("bozuk_kanaryanin_nedeni_gorunur; nedensiz eski kayıt da okunur", async () => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    bekci.durumlar.aym = { devre: "kapali", son_kanarya: { aym: { ...kanarya("aym", "bozuk", 0), neden: "esik_toplam" } } };
    bekci.durumlar.bedesten = { devre: "kapali", son_kanarya: { bedesten: kanarya("bedesten", "bozuk", 9) } };
    const s = saglikSonuclari(await kaynakSaglikZarfi(ctx, HEPSI));
    expect(s.aym!.son_kanarya).toMatchObject({ durum: "bozuk", neden: "esik_toplam" });
    expect(s.bedesten).toMatchObject({ saglik: "bozuk", son_kanarya: { durum: "bozuk" } });
    expect(s.bedesten!.son_kanarya).not.toHaveProperty("neden");
  });
});

// --- zarf -----------------------------------------------------------------------------------------------------------------

describe("kaynak_saglik: zarf", () => {
  test("zarf şemaya (zod ve JSON Schema) uyar; kaynak_saglik sonuçları saglik tipindedir", async () => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    bekci.durumlar.aym = { devre: "kapali", son_kanarya: { aym: kanarya("aym", "bozuk", 0) } }; // bozuk kaynak da zarfı caveat'e çevirmez: araç görevini yaptı
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(Zarf.safeParse(zarf).success).toBe(true);
    expect(zarfDogrula(JSON.parse(JSON.stringify(zarf))), JSON.stringify(zarfDogrula.errors)).toBe(true);

    expect(zarf).toMatchObject({
      durum: "sonuc_var",
      sebep: null,
      kapsam_notu: null,
      toplam: 5,
      sorgu: {},
      kaynak: "aym,bedesten,mevzuat_gov,resmi_gazete,yargitay",
      uyari: [],
      agent_action_hint: "auto_proceed",
      olcum_zamani: istanbulZamani(SIMDI),
      belgeler: [],
    });
    expect(zarf.sonuclar.map((s) => s.tip)).toEqual(["saglik", "saglik", "saglik", "saglik", "saglik"]);
    // Sonuçlar kaynak adına göre sıralıdır (belirli çıktı).
    expect(zarf.sonuclar.map((s) => (s.tip === "saglik" ? s.kaynak : ""))).toEqual([...KAYNAKLAR]);
    expect(zarf.kaynaklar_durumu.map((k) => k.kaynak)).toEqual([...KAYNAKLAR]);
  });

  test("kapsam dışı notu sorgu_yorumu.notlar içinde sabit metindir", async () => {
    const { ctx } = kur();
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(KAPSAM_DISI_NOTU).toBe("İstinaf ceza (BAM ceza), BİM ve tüketici hakem heyeti kararları için kamuya açık kaynak yok.");
    expect(zarf.sorgu_yorumu.notlar).toContain(KAPSAM_DISI_NOTU);
  });

  test("payda_notu gerçek manifestlerden birebir gelir (brief metinleri)", async () => {
    const { ctx } = kur(gercekManifestler as unknown as SaglikManifestleri);
    const s = saglikSonuclari(await kaynakSaglikZarfi(ctx, HEPSI));
    expect(s.bedesten!.payda_notu).toBe(
      "Yargıtay ~10,07M; Danıştay ~432 bin; istinaf hukuk ~256 bin; ilk derece hukuk ~633 bin (seçki, yıllık üretimin ~%21'i); KYB ~1.341. Payda: HSK / Adalet İstatistikleri (sayısal payda Aşama 2).",
    );
    expect(s.yargitay!.payda_notu).toBe(
      "Yargıtay ~10,07M. İlk derece ceza ve idare kararlarının metni kamuya açık değil; künyesi üst karar üzerinden görünür, yalnız kanun yoluna gelenler (seçim yanlılığı).",
    );
    expect(s.aym!.payda_notu).toBe("Norm denetimi + bireysel başvuru ~25.900.");
    expect(s.resmi_gazete!.payda_notu).toBe("Günlük fihrist ve kalemler; 2001 öncesi tek sayfa, eski PDF'ler OCR isteyebilir.");
    expect(s.mevzuat_gov!.payda_notu).toBe("Konsolide mevzuat metni; çelişkide Resmî Gazete esas alınır.");
  });

  test("payda_notu null olan manifest null döner (alan zorunlu değil)", async () => {
    const { ctx } = kur(manifestler((k) => Object.assign(k.aym!, { payda_notu: null })));
    expect(saglikSonuclari(await kaynakSaglikZarfi(ctx, HEPSI)).aym!.payda_notu).toBeNull();
  });

  test("hiç manifest yoksa sonuc_yok (boş liste kaynak hatası değil, 'sağlıklı' da değil)", async () => {
    const { ctx } = kur({ kaynaklar: {} });
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(zarf).toMatchObject({ durum: "sonuc_yok", sonuclar: [], toplam: 0, kaynak: "" });
    expect(Zarf.safeParse(zarf).success).toBe(true);
  });

  test("biçimsiz (tanınmayan) kanarya kaydı: kaynak bozuk sayılır, son_kanarya null; kanarya_yok uyarısı EKLENMEZ (kayıt var ama okunamıyor)", async () => {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    bekci.durumlar.yargitay = { devre: "kapali", son_kanarya: { yargitay: { kaynak: "yargitay", zaman: istanbulZamani(SIMDI), durum: "yarim", toplam: 3 } as unknown as KanaryaSonucu } };
    const zarf = await kaynakSaglikZarfi(ctx, HEPSI);
    expect(saglik(zarf).yargitay).toBe("bozuk");
    expect(saglikSonuclari(zarf).yargitay).toMatchObject({ son_kanarya: null, canli_toplam: null });
    expect(zarf.uyari).toEqual([]);
    expect(zarf.agent_action_hint).toBe("auto_proceed");
  });

  test("D3: araç açıklaması kanıtsız sağlık kuralını DOĞRU söyler: kanarya_yok/kanarya_eski yalnız aktif kaynak için; aktif_degil, okunamayan durum ve bozuk kayıtta son_kanarya null ama uyarı yok", () => {
    const a = KAYNAK_SAGLIK_TANIMI.description;
    // yanlış genelleme kalktı: "son_kanarya null ⇒ her zaman caveat" değildir
    expect(a).not.toContain("son_kanarya null ya da 36 saatten eskiyse sağlık kanıtsızdır; zarf proceed_with_caveat döner.");
    expect(a).toContain("Aktif bir kaynakta son_kanarya yoksa (null) kanarya_yok, 36 saatten eskiyse ya da zamanı okunamıyorsa kanarya_eski uyarısı eklenir: sağlık kanıtsızdır ve zarf proceed_with_caveat döner.");
    // son_kanarya null olup uyarı olmayan üç durum tek tek anlatılır; devre açıksa devre_acik önceliklidir: «bozuk» yalnız devre kapalıyken doğrudur (düzeltme turu 1, Minor 3)
    expect(a).toContain(
      "son_kanarya null iken uyarı eklenmeyen kaynak: aktif_degil olan (kanarya beklenmez), bekçi durumu okunamayan (tr_isci_cevrimdisi, zarfta erisilemedi, ipucu yine proceed_with_caveat), " +
        "kanarya kaydı biçimsiz olan (bozuk; devre açıksa devre_acik).",
    );
  });

  test("girdi şeması strict: tek alan kaynak (isteğe bağlı metin); bilinmeyen alan reddedilir", async () => {
    expect(KaynakSaglikGirdisi.safeParse({}).success).toBe(true);
    expect(KaynakSaglikGirdisi.safeParse({ kaynak: "aym" }).success).toBe(true);
    expect(KaynakSaglikGirdisi.safeParse({ kaynak: ["aym"] }).success).toBe(false);
    expect(KaynakSaglikGirdisi.safeParse({ kaynaklar: "aym" }).success).toBe(false);
    const { ctx } = kur();
    const sonuc = await kaynakSaglik({ kaynaklar: "aym" }, ctx);
    expect(sonuc.isError).toBe(true);
    expect(JSON.stringify(sonuc.content)).toContain("bilinmeyen alan");
  });
});

// --- MCP kaydı -------------------------------------------------------------------------------------------------------------

describe("kaynak_saglik: MCP aracı", () => {
  async function istemciKur() {
    const { bekci, ctx } = kur();
    tazeKanaryalar(bekci);
    const sunucu = new McpServer({ name: "test", version: "0.0.0" });
    kaynakSaglikAraciniKaydet(sunucu, ctx as unknown as AracBaglami);
    const [istemciUcu, sunucuUcu] = InMemoryTransport.createLinkedPair();
    const istemci = new Client({ name: "test-istemci", version: "0.0.0" });
    await Promise.all([sunucu.connect(sunucuUcu), istemci.connect(istemciUcu)]);
    return { istemci, sunucu };
  }

  test("tools/list: tek isteğe bağlı alan (kaynak), salt okunur anotasyon", async () => {
    const { istemci } = await istemciKur();
    const { tools } = await istemci.listTools();
    expect(tools.map((t) => t.name)).toEqual(["kaynak_saglik"]);
    const arac = tools[0]!;
    expect(arac.inputSchema).toMatchObject({ type: "object", properties: { kaynak: { type: "string" } }, additionalProperties: false });
    expect(Object.keys(arac.inputSchema.properties ?? {})).toEqual(["kaynak"]);
    expect(JSON.stringify(arac.inputSchema)).toContain('\\"hepsi\\"'); // tam listenin yolu alanın açıklamasında yazar
    expect(arac.inputSchema.required ?? []).toEqual([]);
    expect(arac.annotations).toMatchObject({ readOnlyHint: true });
    expect(arac.description).toContain("kanarya");
    expect(arac.description).toBe(ARAC_ONEKI + KAYNAK_SAGLIK_TANIMI.description); // istemciye giden açıklama tanımla aynı (D3 metni)
    expect(arac.description).toContain("kanarya_yok");
  });

  test("tools/call: argümansız, {} ve kaynak=\"hepsi\" ile çağrılır; sonuç zarf (structuredContent) ve metin aynıdır", async () => {
    const { istemci } = await istemciKur();
    for (const [arguments_, adet] of [[undefined, 0], [{}, 0], [HEPSI, 5]] as const) {
      const sonuc = await istemci.callTool({ name: "kaynak_saglik", ...(arguments_ === undefined ? {} : { arguments: arguments_ }) });
      expect(sonuc.isError).toBeFalsy();
      const zarf = Zarf.parse(sonuc.structuredContent);
      expect(zarf.sonuclar).toHaveLength(adet); // kanaryalar taze ve arşiv kapalı: kısa görünüm boştur
      expect(JSON.parse((sonuc.content as { text: string }[])[0]!.text)).toEqual(sonuc.structuredContent);
    }
  });

  test("tools/call: bilinmeyen alan MCP araç hatasıdır (sessizce yok sayılmaz)", async () => {
    const { istemci } = await istemciKur();
    const sonuc = await istemci.callTool({ name: "kaynak_saglik", arguments: { kaynaklar: "aym" } });
    expect(sonuc.isError).toBe(true);
    expect(JSON.stringify(sonuc.content)).toContain("bilinmeyen alan");
  });
});
