// `kunye_dogrula` ve atıf ayıklayıcı testleri (Task 16) — düz Node, sahte bekçi.
//
// Bekçi (`KovaBekcisi`), saat, KV ve R2 sahtedir (`FederasyonBaglami` dikişleri). Sahte bekçi her istek gövdesini `isci.schema.json`'a karşı
// doğrular (`govdeHatalari` her testten sonra boş olmalı). Eşzamanlı bekçi çağrılarının SIRASI ASLA sınanmaz: parçalar kovalara göre ve
// belirsiz sırayla gelir; çağrılar `kaynak/işlem` anahtarıyla süzülür ya da sıralanarak karşılaştırılır.
//
// Test adları brief'teki 8 adla birebir aynıdır (`test_…`); ek kenar durumlar ayrı `describe` bloklarındadır.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import Ajv2020 from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { z } from "zod";

import type { AracBaglami } from "../src/araclar/baglam";
import { KUNYE_DOGRULA_TANIMI, kunyeDogrulaAraci, kunyeDogrulaKaydet } from "../src/araclar/kunye-dogrula";
import { Atif, atifAnahtari, atifMetni, atiflariAyikla, atiflariAyiklaDetay, daireyiNormallestir, KararAtfi } from "../src/atif-ayikla";
import type { BekciDurumu, CagriIstegi, Saat } from "../src/bekci";
import { GirdiHatasi, type FederasyonBaglami, type FederasyonManifestleri, type KapsamKaydi } from "../src/federasyon";
import { GOVDE_RESIM_UYARISI } from "../src/govde-resim";
import * as cekirdek from "../src/kunye-dogrula";
import { kunyeDogrula } from "../src/kunye-dogrula";
import { kunyeKaydet } from "../src/kunye-onbellek";
import { sha256Hex } from "../src/ozet";
import { BILINEN_UYARILAR, istanbulZamani, type Belge, type CagriSonucu, type DogrulamaSonucu, type Kunye, type MevzuatKunye, type Sebep, type Sonuc } from "../src/tipler";
import { slug } from "../src/tr-uri";
import { CAVEAT_UYARILARI, Zarf } from "../src/zarf";
import aktifJson from "./manifestler/aktif.json";
import { ARAC_ONEKI } from "../src/araclar/ortak";

// --- sahte altyapı ------------------------------------------------------------------------------------------------------------

const KOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const isci = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "isci.schema.json"), "utf-8")) as { $id: string };
const zarfSemasi = JSON.parse(readFileSync(join(KOK, "contract", "schemas", "zarf.schema.json"), "utf-8")) as { $id: string };
const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
ajv.addSchema(zarfSemasi);
ajv.addSchema(isci);
const zarfDogrula = ajv.compile({ $ref: zarfSemasi.$id });

const gercekBekle = (ms = 5) => new Promise<void>((coz) => setTimeout(coz, ms));

type Degistirilebilir<T> = { -readonly [K in keyof T]: T[K] };
type TestKaynagi = { durum: string; kova: string; kapsam: Degistirilebilir<KapsamKaydi>[]; kisisel_veri: string; ham_saklama?: boolean; [k: string]: unknown };
type TestManifestleri = { kaynaklar: Record<string, TestKaynagi> };

function manifestler(degistir?: (m: TestManifestleri) => void): FederasyonManifestleri {
  const kopya = structuredClone(aktifJson) as unknown as TestManifestleri;
  degistir?.(kopya);
  return kopya;
}

class SahteSaat implements Saat {
  now = Date.UTC(2026, 11, 19, 9, 0, 0); // 2026-12-19 12:00 İstanbul
  kurulan = 0;
  private bekleyenler: { hedef: number; coz: () => void }[] = [];
  get bekleyen(): number {
    return this.bekleyenler.length;
  }
  simdi(): number {
    return this.now;
  }
  bekle(ms: number, iptal?: AbortSignal): Promise<void> {
    this.kurulan++;
    return new Promise((coz) => {
      if (iptal?.aborted) return coz();
      const kayit = { hedef: this.now + ms, coz };
      this.bekleyenler.push(kayit);
      iptal?.addEventListener(
        "abort",
        () => {
          this.bekleyenler = this.bekleyenler.filter((b) => b !== kayit);
          coz();
        },
        { once: true },
      );
    });
  }
  /** Sanal zamanı ilerletir; vadesi gelen zamanlayıcıları çözer ve sözlerin yayılması için kısa süre bekler. */
  async ilerle(ms: number): Promise<void> {
    this.now += ms;
    const hazir = this.bekleyenler.filter((b) => b.hedef <= this.now);
    this.bekleyenler = this.bekleyenler.filter((b) => b.hedef > this.now);
    for (const b of hazir) b.coz();
    await gercekBekle(10);
  }
}

type Yanitlayici = (istek: CagriIstegi, kova: string) => CagriSonucu | Promise<CagriSonucu>;

class SahteBekci {
  cagrilar: { kova: string; istek: CagriIstegi }[] = [];
  yanitlar = new Map<string, Yanitlayici>();
  durumlar: Record<string, BekciDurumu> = {};
  cagirHatasi = false;
  /** Şemaya uymayan istek gövdeleri (her testten sonra boş olmalı). */
  govdeHatalari: string[] = [];
  /** Kova başına her çağrının sahte saati ilerleteceği süre (ms): bekçinin hız sınırını taklit eder. */
  kovaSuresi: Record<string, number> = {};
  saat: SahteSaat | null = null;

  yanit(kaynak: string, islem: string, y: Yanitlayici | CagriSonucu): this {
    this.yanitlar.set(`${kaynak}/${islem}`, typeof y === "function" ? y : () => y);
    return this;
  }
  ucu = (kova: string) => ({
    cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
      this.cagrilar.push({ kova, istek });
      const dogrula = ajv.compile({ $ref: `${isci.$id}#/islemler/${istek.kaynak}/${istek.islem}` });
      if (!dogrula(JSON.parse(JSON.stringify(istek.govde)))) this.govdeHatalari.push(`${istek.kaynak}/${istek.islem} ${JSON.stringify(istek.govde)} ${JSON.stringify(dogrula.errors)}`);
      if (this.cagirHatasi) throw new Error("rpc reddedildi");
      await new Promise<void>((coz) => setTimeout(coz, 1));
      if (this.saat !== null) this.saat.now += this.kovaSuresi[kova] ?? 0;
      const y = this.yanitlar.get(`${istek.kaynak}/${istek.islem}`);
      return y === undefined ? arama([]) : y(istek, kova);
    },
    durum: async (): Promise<BekciDurumu> => this.durumlar[kova] ?? { devre: "kapali", son_kanarya: {} },
  });
  /** Bir kaynağa yapılan çağrıların gövdeleri (sıra ASLA sınanmaz). */
  govdeler(kaynak: string, islem: string): Record<string, unknown>[] {
    return this.cagrilar.filter((c) => c.istek.kaynak === kaynak && c.istek.islem === islem).map((c) => c.istek.govde as Record<string, unknown>);
  }
  sayi(kaynak: string, islem?: string): number {
    return this.cagrilar.filter((c) => c.istek.kaynak === kaynak && (islem === undefined || c.istek.islem === islem)).length;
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
}

class SahteR2 {
  yazilanlar = new Map<string, Uint8Array>();
  async head(anahtar: string): Promise<object | null> {
    return this.yazilanlar.has(anahtar) ? {} : null;
  }
  async put(anahtar: string, bayt: Uint8Array): Promise<object> {
    this.yazilanlar.set(anahtar, bayt);
    return {};
  }
}

type Duzen = { ctx: FederasyonBaglami; bekci: SahteBekci; saat: SahteSaat; kv: SahteKV; arkaPlan: Promise<unknown>[] };

function duzen(ozel: { manifestler?: FederasyonManifestleri } = {}): Duzen {
  const bekci = new SahteBekci();
  const saat = new SahteSaat();
  bekci.saat = saat;
  const kv = new SahteKV();
  const arkaPlan: Promise<unknown>[] = [];
  const ctx: FederasyonBaglami = {
    env: { KUNYE_KV: kv as unknown as KVNamespace, HAM: new SahteR2() as unknown as R2Bucket },
    manifestler: ozel.manifestler ?? manifestler(),
    bekci: bekci.ucu,
    saat,
    arkaPlan: (soz) => void arkaPlan.push(soz),
  };
  return { ctx, bekci, saat, kv, arkaPlan };
}

// --- veri üreticileri ---------------------------------------------------------------------------------------------------------

const AYRILMIS = { validity_signal: null, bayatlik: null, consensus_signal: null } as const;

type Kayit = { uuid: string; daire: string; esas: string; karar: string; tarih: string | null; metin: string };
const DAIRE9 = "9. Hukuk Dairesi";

function kayit(no: number, o: Partial<Kayit> = {}): Kayit {
  return { uuid: `U${no}`, daire: DAIRE9, esas: `2024/${no}`, karar: `2025/${no + 1000}`, tarih: "2025-06-03", metin: `Karar ${no}: kira bedelinin tespiti uyuşmazlığı hakkındadır.`, ...o };
}

const tire = (no: string): string => no.replace("/", "-");
const trUriOf = (k: Kayit, tur = "yargitay"): string => `tr://${tur}/${slug(k.daire)}/${tire(k.esas)}/${tire(k.karar)}`;

function yargitayKunyesi(k: Kayit): Kunye {
  return {
    tip: "karar",
    kaynak: "yargitay",
    kimlik: `yargitay:${k.uuid}`,
    tur: "YARGITAY",
    mahkeme: "Yargıtay",
    daire: k.daire,
    esas_no: k.esas,
    karar_no: k.karar,
    karar_tarihi: k.tarih,
    resmi_link: `https://karararama.invalid/${k.uuid}`,
    tr_uri: trUriOf(k),
    ilk_derece_kaynagi: null,
    alt_mahkeme: null,
    es_kimlikler: [],
    ...AYRILMIS,
  };
}

function bedestenKunyesi(k: Kayit, o: Partial<Kunye> = {}): Kunye {
  return { ...yargitayKunyesi(k), kaynak: "bedesten", kimlik: `bedesten:B${k.uuid}`, tur: "YARGITAYKARARI", resmi_link: `https://bedesten.invalid/ictihat/B${k.uuid}`, ...o };
}

function danistayKunyesi(k: Kayit): Kunye {
  return bedestenKunyesi(k, { tur: "DANISTAYKARAR", mahkeme: "Danıştay", tr_uri: trUriOf(k, "danistay") });
}

function bedestenMevzuat(id: string, no: string, ad: string, o: Partial<MevzuatKunye> = {}): MevzuatKunye {
  return {
    tip: "mevzuat",
    kaynak: "bedesten",
    kimlik: `bedesten_mevzuat:${id}`,
    mevzuat_no: no,
    ad,
    tur: "Kanun",
    tertip: null,
    rg_tarihi: "2016-04-07",
    rg_sayisi: "29677",
    gerekce_id: null,
    resmi_link: `https://mevzuat.invalid/mevzuat/${id}`,
    tr_uri: `tr://kanun/${no}`,
    ...AYRILMIS,
    ...o,
  };
}

function maddeDugumu(madde_id: string, madde_no: string | null, baslik: string, cocuklar: Sonuc[] = []): Sonuc {
  return { tip: "madde_dugumu", madde_id, madde_no, baslik, cocuklar: cocuklar as never, ...AYRILMIS };
}

const arama = (ogeler: Sonuc[], toplam: number = ogeler.length, uyarilar: string[] = []): CagriSonucu => ({ tamam: true, veri: { ogeler, toplam, uyarilar } });
const hata = (sebep: Sebep, ayrinti?: string): CagriSonucu => (ayrinti === undefined ? { tamam: false, sebep } : { tamam: false, sebep, ayrinti });
const askida = (): Promise<CagriSonucu> => new Promise(() => undefined);

async function belgeUret(metin: string): Promise<Belge> {
  const ham = new TextEncoder().encode(`<p>${metin}</p>`);
  return { kunye: null, mime: "text/html", metin, ham_sha256: await sha256Hex(ham), ham_b64: Buffer.from(ham).toString("base64"), uyarilar: [] };
}
const belgeYaniti = (b: Belge): CagriSonucu => ({ tamam: true, veri: b });

type Sayilar = { esas_yil?: number; esas_sira?: number; karar_yil?: number; karar_sira?: number };
function sayiAyir(no: string): { yil: number; sira: number } {
  const [y, s] = no.split("/");
  return { yil: Number(y), sira: Number(s) };
}
/** Kaynak sunucu tarafında (Bedesten) ya da istemcide (Yargıtay REST) numaralara göre süzer: verilmeyen numara süzmez. */
function numaraUyar(k: Kayit, g: Sayilar): boolean {
  const e = sayiAyir(k.esas);
  const r = sayiAyir(k.karar);
  return (g.esas_yil === undefined || (g.esas_yil === e.yil && g.esas_sira === e.sira)) && (g.karar_yil === undefined || (g.karar_yil === r.yil && g.karar_sira === r.sira));
}

/**
 * Gerçekçi bir dünya: Yargıtay REST numara süzgecini İSTEMCİDE uygular (her yanıt `istemci_tarafi_suzme` taşır; 0 sonuç yokluk kanıtı değildir);
 * Bedesten süzgeci sunucuda uygular. Metinler `getir` ile gelir.
 */
function dunya(d: Duzen, o: { yargitay?: Kayit[]; bedesten?: Kayit[]; danistay?: Kayit[] } = {}): void {
  const hepsi = [...(o.yargitay ?? []), ...(o.bedesten ?? []), ...(o.danistay ?? [])];
  d.bekci
    .yanit("yargitay", "ara", (istek) => {
      const hit = (o.yargitay ?? []).filter((k) => numaraUyar(k, istek.govde as Sayilar));
      return arama(hit.map(yargitayKunyesi), hit.length, ["istemci_tarafi_suzme"]);
    })
    .yanit("bedesten", "ara", (istek) => {
      const g = istek.govde as Sayilar & { turler?: string[] };
      const turler = g.turler ?? [];
      const ogeler: Sonuc[] = [];
      if (turler.includes("YARGITAYKARARI")) ogeler.push(...(o.bedesten ?? []).filter((k) => numaraUyar(k, g)).map((k) => bedestenKunyesi(k)));
      if (turler.includes("DANISTAYKARAR")) ogeler.push(...(o.danistay ?? []).filter((k) => numaraUyar(k, g)).map(danistayKunyesi));
      return arama(ogeler);
    })
    .yanit("yargitay", "getir", async (istek) => {
      const k = hepsi.find((x) => x.uuid === (istek.govde as { uuid: string }).uuid);
      return k === undefined ? hata("http_404") : belgeYaniti(await belgeUret(k.metin));
    })
    .yanit("bedesten", "getir", async (istek) => {
      const k = hepsi.find((x) => `B${x.uuid}` === (istek.govde as { document_id: string }).document_id);
      return k === undefined ? hata("http_404") : belgeYaniti(await belgeUret(k.metin));
    });
}

function atifOf(k: Kayit, o: Partial<KararAtfi> = {}): KararAtfi {
  return { tur: "karar", mahkeme: "Yargıtay", daire: k.daire, esas_no: k.esas, karar_no: k.karar, ...o };
}

// --- doğrulayıcılar ---------------------------------------------------------------------------------------------------------

/** Zarf her zaman hem zod hem JSON Schema şemasına uymalı. */
function gecerli(z: Zarf): Zarf {
  const s = Zarf.safeParse(z);
  expect(s.success, s.success ? "" : JSON.stringify(s.error.issues)).toBe(true);
  expect(zarfDogrula(z), JSON.stringify(zarfDogrula.errors)).toBe(true);
  return z;
}

/** Notlar, toplanmış atıf notları atıf başına açılmış olarak: `atif_3, atif_7: söz` → `atif_3: söz`, `atif_7: söz`. */
const acikNotlar = (z: Zarf): string[] =>
  z.sorgu_yorumu.notlar.flatMap((not) => {
    const m = /^(atif_\d+(?:, atif_\d+)+): ([\s\S]+)$/.exec(not);
    return m === null ? [not] : m[1]!.split(", ").map((atif) => `${atif}: ${m[2]!}`);
  });

function sonuc(z: Zarf, i: number): DogrulamaSonucu {
  const s = z.sonuclar[i];
  expect(s, `sonuclar[${i}]`).toBeDefined();
  expect(s!.tip).toBe("dogrulama");
  return s as DogrulamaSonucu;
}

const kaynakDurumu = (z: Zarf, kaynak: string) => z.kaynaklar_durumu.find((k) => k.kaynak === kaynak);

let acikDuzenler: Duzen[] = [];
let errSpy: MockInstance<typeof console.error>;
let fetchSpy: MockInstance<typeof fetch>;
const yeniDuzen = (ozel: Parameters<typeof duzen>[0] = {}): Duzen => {
  const d = duzen(ozel);
  acikDuzenler.push(d);
  return d;
};
beforeEach(() => {
  acikDuzenler = [];
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  // Hiçbir test gerçek ağa çıkamaz: `fetch` reddedilir ve çağrılmadığı afterEach'te doğrulanır.
  fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ağ erişimi yasak"));
});
afterEach(() => {
  // Hiçbir test bekçiye şemaya aykırı gövde göndermiş olmamalı ve ağa çıkmamış olmalı.
  for (const d of acikDuzenler) expect(d.bekci.govdeHatalari).toEqual([]);
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

// ===========================================================================================================================
// atıf ayıklama
// ===========================================================================================================================

const karar = (mahkeme: "Yargıtay" | "Danıştay", daire: string, esas_no: string, karar_no: string, tarih?: string): Atif => ({
  tur: "karar",
  mahkeme,
  daire,
  esas_no,
  karar_no,
  ...(tarih === undefined ? {} : { tarih }),
});

describe("atıf ayıklama", () => {
  test("test_ayikla_karar_olumlu_6_ornek", () => {
    expect(atiflariAyikla("Yargıtay 9. Hukuk Dairesi 2026/6327 E., 2026/10989 K.")).toStrictEqual([karar("Yargıtay", "9. Hukuk Dairesi", "2026/6327", "2026/10989")]);
    expect(atiflariAyikla("9. HD 2026/6327 E. 2026/10989 K.")).toStrictEqual([karar("Yargıtay", "9. Hukuk Dairesi", "2026/6327", "2026/10989")]);
    expect(atiflariAyikla("Yargıtay HGK 2024/100 E., 2025/200 K.")).toStrictEqual([karar("Yargıtay", "Hukuk Genel Kurulu", "2024/100", "2025/200")]);
    expect(atiflariAyikla("Danıştay 6. Daire 2024/1500 E., 2025/300 K.")).toStrictEqual([karar("Danıştay", "6. Daire", "2024/1500", "2025/300")]);
    expect(atiflariAyikla("12. CD 2023/55 E., 2024/66 K.")).toStrictEqual([karar("Yargıtay", "12. Ceza Dairesi", "2023/55", "2024/66")]);
    // tarihli örnek: tarih esas numarasından önce ("12.03.2025 tarihli ve …") ya da karar numarasından sonra ("…, 12.03.2025")
    expect(atiflariAyikla("Yargıtay 3. Hukuk Dairesi'nin 12.03.2025 tarihli ve 2024/512 E., 2025/880 K. sayılı kararı")).toStrictEqual([karar("Yargıtay", "3. Hukuk Dairesi", "2024/512", "2025/880", "2025-03-12")]);
    expect(atiflariAyikla("Yargıtay 3. Hukuk Dairesi, 2024/512 E., 2025/880 K., 12.03.2025 T.")).toStrictEqual([karar("Yargıtay", "3. Hukuk Dairesi", "2024/512", "2025/880", "2025-03-12")]);
  });

  test("test_ayikla_karar_olumsuz_3_ornek", () => {
    // 1) daire yok: yalnız esas/karar numaraları
    expect(atiflariAyikla("Dosyanın 2026/6327 E., 2026/10989 K. sayılı olduğu bildirildi.")).toEqual([]);
    // 2) tarih ve "9. kat": daire/esas/karar yok
    expect(atiflariAyikla("Toplantı 12.03.2026 tarihinde 9. katta yapıldı; 15.04.2025 tarihli yazı da eklendi.")).toEqual([]);
    // 3) daire adı var ama numaralar yok
    expect(atiflariAyikla("Yargıtay 9. Hukuk Dairesi bu konuda farklı görüşler benimsemiştir; 12. CD ise başka.")).toEqual([]);
    // bunlara ek: "5. D" gibi tesadüfi kısaltma, sıradan sayılar
    expect(atiflariAyikla("5. D blok, 1000/2000 oranında, 2026/12 sayılı yazı")).toEqual([]);
    expect(atiflariAyikla("")).toEqual([]);
  });

  test("test_ayikla_kanun_6698_m5_f2", () => {
    expect(atiflariAyikla("6698 sayılı Kişisel Verilerin Korunması Kanunu'nun 5. maddesinin 2. fıkrası uyarınca")).toStrictEqual([{ tur: "kanun", no: "6698", madde: "5", fikra: 2 }]);
    // fıkra olmadan; değişik yazımlar
    expect(atiflariAyikla("6098 sayılı Türk Borçlar Kanunu'nun 26. maddesi")).toStrictEqual([{ tur: "kanun", no: "6098", madde: "26" }]);
    expect(atiflariAyikla("818 sayılı Borçlar Kanunu 18. madde")).toStrictEqual([{ tur: "kanun", no: "818", madde: "18" }]);
    expect(atiflariAyikla("5237 SAYILI TÜRK CEZA KANUNU'NUN 53. MADDESİNİN 1. FIKRASI")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "53", fikra: 1 }]);
    // madde numarası olmadan atıf sayılmaz
    expect(atiflariAyikla("6698 sayılı Kanun kapsamında işlem yapıldı.")).toEqual([]);
  });

  test("Türkçe büyük/küçük harf ve ASCII yazım: İ/ı normalize edilir", () => {
    const beklenen = [karar("Yargıtay", "9. Hukuk Dairesi", "2026/6327", "2026/10989")];
    expect(atiflariAyikla("YARGITAY 9. HUKUK DAİRESİ 2026/6327 E., 2026/10989 K.")).toStrictEqual(beklenen);
    expect(atiflariAyikla("yargıtay 9. hukuk dairesi 2026/6327 esas, 2026/10989 karar")).toStrictEqual(beklenen);
    expect(atiflariAyikla("Yargitay 9. Hukuk Dairesi 2026/6327 E., 2026/10989 K.")).toStrictEqual(beklenen);
    expect(atiflariAyikla("Yargıtay'ın 9. Hukuk Dairesi'nin 2026 / 6327 E. ve 2026 / 10989 K. sayılı kararı")).toStrictEqual(beklenen);
    expect(atiflariAyikla("DANIŞTAY 6. DAİRE 2024/1500 E., 2025/300 K.")).toStrictEqual([karar("Danıştay", "6. Daire", "2024/1500", "2025/300")]);
    expect(atiflariAyikla("Yargıtay Ceza Genel Kurulu 2024/1 E., 2024/2 K.")).toStrictEqual([karar("Yargıtay", "Ceza Genel Kurulu", "2024/1", "2024/2")]);
  });

  test("birden çok atıf metin sırasıyla; aynı atıf bir kez; kanun ve karar karışık", () => {
    const metin = [
      "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı kararında 6698 sayılı Kanun'un 5. maddesi uygulanmıştır.",
      "Aynı daire (9. HD, 2024/512 E., 2025/880 K.) yinelendi; ayrıca 10. HD 2023/7 E., 2024/8 K. ve 6698 sayılı Kanun'un 5. maddesi.",
    ].join(" ");
    expect(atiflariAyikla(metin)).toStrictEqual([
      karar("Yargıtay", "9. Hukuk Dairesi", "2024/512", "2025/880"),
      { tur: "kanun", no: "6698", madde: "5" },
      karar("Yargıtay", "10. Hukuk Dairesi", "2023/7", "2024/8"),
    ]);
  });

  test("kanun olmayan ve belirsiz atıflar ayıklanmaz: KHK, yönetmelik, sonradan anılan mükerrerlik, istinaf (BAM) dairesi; önekli madde kendi adıyla ayıklanır", () => {
    expect(atiflariAyikla("375 sayılı Kanun Hükmünde Kararname'nin 5. maddesi")).toEqual([]);
    expect(atiflariAyikla("703 sayılı Cumhurbaşkanlığı Kararnamesi'nin 3. maddesi")).toEqual([]);
    expect(atiflariAyikla("6098 sayılı Türk Borçlar Kanunu'nun geçici 1. maddesi")).toEqual([{ tur: "kanun", no: "6098", madde: "geçici 1" }]);
    expect(atiflariAyikla("375 sayılı Kanun Hükmünde Kararname'nin ek 5. maddesi")).toEqual([]);
    expect(atiflariAyikla("6098 sayılı Kanunun 5. madde mükerrer hükmü")).toEqual([]);
    expect(atiflariAyikla("İstanbul BAM 9. HD 2024/512 E., 2025/880 K.")).toEqual([]);
    expect(atiflariAyikla("İstanbul Bölge Adliye Mahkemesi 9. HD 2024/512 E., 2025/880 K.")).toEqual([]);
    // "Yargıtay 9. Daire": hukuk/ceza belirtilmemiş, adrese çevrilemez
    expect(atiflariAyikla("Yargıtay 9. Daire 2024/512 E., 2025/880 K.")).toEqual([]);
  });

  test("tarih yalnız karar numarasına bitişikse alınır; başka tarih atfa karışmaz", () => {
    const t = atiflariAyikla("Dava 03.01.2024 tarihinde açıldı. Yargıtay 9. HD 2024/512 E., 2025/880 K. sayılı karar uzun bir gerekçeyle verildi; ayrıca 05.05.2025 tarihli yazı.");
    expect(t).toStrictEqual([karar("Yargıtay", "9. Hukuk Dairesi", "2024/512", "2025/880")]);
    // geçersiz takvim günü tarih sayılmaz ama atıf yine ayıklanır
    expect(atiflariAyikla("Yargıtay 9. HD 2024/512 E., 2025/880 K., 31.02.2025")).toStrictEqual([karar("Yargıtay", "9. Hukuk Dairesi", "2024/512", "2025/880")]);
  });

  test("atifAnahtari ve atifMetni: kimlik ve kısa gösterim", () => {
    const k = karar("Yargıtay", "9. Hukuk Dairesi", "2024/512", "2025/880", "2025-03-12");
    const kanun: Atif = { tur: "kanun", no: "6698", madde: "5", fikra: 2 };
    expect(atifAnahtari(k)).toBe(atifAnahtari({ ...k, alinti: "x" } as Atif)); // alıntı kimliğe girmez
    expect(atifAnahtari(k)).not.toBe(atifAnahtari(kanun));
    expect(atifMetni(k)).toBe("Yargıtay 9. Hukuk Dairesi, 2024/512 E., 2025/880 K., 12.03.2025");
    expect(atifMetni(kanun)).toBe("6698 sayılı Kanun m. 5/f. 2");
    expect(atifMetni({ tur: "kanun", no: "6098", madde: "26" })).toBe("6098 sayılı Kanun m. 26");
  });

  test("doğrusal zaman: 200k karakterlik düşmanca girdiler hızlı biter (ReDoS yok)", () => {
    const girdiler: Record<string, string> = {
      sayili_tekrari: "6698 sayılı ".repeat(20_000),
      daire_tekrari: "9. HD ".repeat(33_000),
      yargitay_tekrari: "Yargıtay 9. Hukuk Dairesi ".repeat(7_000),
      esas_karar_tekrari: "2024/512 E. 2025/880 K. ".repeat(8_000),
      kanun_bosluk: `6698 sayılı ${"a ".repeat(100_000)}5. madde`,
      kanun_rakam: `6698 sayılı ${"1".repeat(190_000)}. madde`,
      bosluk_seli: `Yargıtay 9. Hukuk Dairesi${" ".repeat(190_000)}2024/512 E.`,
      rakam_seli: "1".repeat(200_000),
      madde_zinciri: "6698 sayılı Kanun'un 5. maddesinin 2. fıkrası ".repeat(4_500),
      tarih_tekrari: "12.03.2025 tarihli ve ".repeat(9_000),
      nokta_seli: ".".repeat(200_000),
      sayili_rakamli: "6698 sayılı 12345678 ".repeat(10_000),
      kanun_bolme_zinciri: `6698 sayılı ${"12/".repeat(60_000)} madde`,
      kanun_bolme_bosluklu: `6698 sayılı ${"1 / ".repeat(45_000)}madde`,
      kanun_bent_zinciri: "6698 sayılı 53/1-a-a-a-a ".repeat(8_000),
      numara_seli: "2024/512 ".repeat(22_000),
      bosluklu_bolme_zinciri: "1 / 512 sayılı ".repeat(13_000),
      bosluklu_bolme_sayili: `6698 sayılı ${"9   /   ".repeat(25_000)}madde`,
      fikra_penceresi: `6698 sayılı 5. maddesinin ${"a ".repeat(99_000)}fıkrası`,
      fikra_penceresi_tekrar: "6698 sayılı 5. maddesinin ikinci ".repeat(6_000),
      uzun_fikra_rakami: `6698 sayılı 5. maddesinin ${"9".repeat(190_000)}. fıkrası`,
      fikra_sira_noktalari: "6698 sayılı 5. maddesinin 1. 2. 3. 4. 5. 6. 7. 8. 9. ".repeat(4_000), // D1: rakam+nokta yedek kuralda cümle sonu değildir
      fikra_sira_noktali_madde_zinciri: "6698 sayılı 5. maddesi 1. ve 2. fıkraları, ".repeat(5_000),
      fikra_nokta_rakam_seli: `6698 sayılı 5. maddesi ${"1.".repeat(95_000)} fıkra`,
    };
    for (const [ad, girdi] of Object.entries(girdiler)) {
      expect(girdi.length, ad).toBeLessThanOrEqual(240_000);
      const bas = performance.now();
      const r = atiflariAyikla(girdi);
      const sure = performance.now() - bas;
      expect(sure, `${ad}: ${sure.toFixed(0)} ms`).toBeLessThan(1000);
      expect(r.length, ad).toBeLessThanOrEqual(100);
    }
  });

  test("I5: 'N/M. madde' yazımı yanlış maddeye kaymaz: madde N, fıkra M (asla madde M)", () => {
    expect(atiflariAyikla("5237 sayılı TCK'nın 53/1. maddesi")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "53", fikra: 1 }]);
    expect(atiflariAyikla("5237 sayılı Türk Ceza Kanunu'nun 53/1-a maddesi uyarınca")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "53", fikra: 1 }]);
    expect(atiflariAyikla("5271 sayılı CMK'nın 231/5. maddesi")).toStrictEqual([{ tur: "kanun", no: "5271", madde: "231", fikra: 5 }]);
    expect(atiflariAyikla("5271 sayılı CMK'nın 231 / 5. maddesi")).toStrictEqual([{ tur: "kanun", no: "5271", madde: "231", fikra: 5 }]);
    // sıradan yazım bozulmaz
    expect(atiflariAyikla("6098 sayılı TBK'nın 26. maddesi")).toStrictEqual([{ tur: "kanun", no: "6098", madde: "26" }]);
    expect(atiflariAyikla("6698 sayılı Kanun'un 5. maddesinin 2. fıkrası")).toStrictEqual([{ tur: "kanun", no: "6698", madde: "5", fikra: 2 }]);
    // hiçbir biçimde "madde 1" çıkmaz
    for (const m of ["5237 sayılı TCK'nın 53/1. maddesi", "5237 sayılı TCK'nın 53/1-a maddesi", "5237 sayılı TCK 53-1. maddesi", "5237 sayılı TCK'nın 5/A maddesi"]) {
      for (const a of atiflariAyikla(m)) expect(a.tur === "kanun" && a.madde, m).not.toBe("1");
    }
    // büyük harf maddeye aittir (E6): harfli madde kendi adıyla çıkar, "madde 5" sanılmaz
    expect(atiflariAyikla("5237 sayılı TCK'nın 5/A maddesi")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "5/A" }]);
  });

  test("X1: kanun numarası '/' ya da '-' sonrasında başlamaz: karar numarası ('2024/512 sayılı') kanun sanılmaz", () => {
    for (const m of [
      "2024/512 sayılı karar 53/1. maddesi uyarınca",
      "2025/880 sayılı kararın 12. maddesi",
      "Dosya 2024/512 sayılı olup 5237 sayılı değildir; ilgili 7. madde",
      "ek 1-5237 sayılı Kanun'un 5. maddesi",
      "2024 / 512 sayılı karar 53/1. maddesi", // boşluklu "/" (ESAS/KARAR desenleri de bunu kabul eder)
      "2024/ 512 sayılı karar 53/1. maddesi",
      "2024  /  512 sayılı kararın 12. maddesi",
    ]) {
      const r = atiflariAyikla(m);
      expect(
        r.filter((a) => a.tur === "kanun" && (a.no === "512" || a.no === "880" || a.no === "5237")),
        m,
      ).toEqual([]);
    }
    // "-" için BOŞLUKLU kural yok: "12.12.2012 - 6098 sayılı" gerçek bir atıftır
    expect(atiflariAyikla("12.12.2012 - 6098 sayılı TBK'nın 26. maddesi")).toStrictEqual([{ tur: "kanun", no: "6098", madde: "26" }]);
    expect(atiflariAyikla("2012 - 6098 sayılı Türk Borçlar Kanunu'nun 26. maddesi")).toStrictEqual([{ tur: "kanun", no: "6098", madde: "26" }]);
    // sıradan yazım ve karar + kanun karışımı bozulmaz
    expect(atiflariAyikla("5237 sayılı Kanun'un 5. maddesi")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "5" }]);
    expect(atiflariAyikla("Yargıtay 9. HD 2024/512 E., 2025/880 K. sayılı kararında 6698 sayılı Kanun'un 5. maddesi")).toStrictEqual([
      karar("Yargıtay", "9. Hukuk Dairesi", "2024/512", "2025/880"),
      { tur: "kanun", no: "6698", madde: "5" },
    ]);
  });

  test("N2: şema dışı fıkra (> 99) üretilmez: madde kalır, fıkra atlanır; her ayıklanan atıf şemaya uyar", () => {
    expect(atiflariAyikla("5237 sayılı TCK'nın 53/100. maddesi")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "53" }]);
    expect(atiflariAyikla("5237 sayılı TCK'nın 53. maddesinin 100. fıkrası")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "53" }]);
    expect(atiflariAyikla("5237 sayılı TCK'nın 53/99. maddesi")).toStrictEqual([{ tur: "kanun", no: "5237", madde: "53", fikra: 99 }]);
    for (const m of ["5237 sayılı TCK'nın 53/100. maddesi", "5237 sayılı TCK'nın 53/999-a maddesi", "6698 sayılı Kanun'un 5. maddesinin 123. fıkrası", "5271 sayılı CMK'nın 231/5. maddesi"]) {
      for (const a of atiflariAyikla(m)) expect(Atif.safeParse(a).success, `${m} → ${JSON.stringify(a)}`).toBe(true);
    }
  });

  test("Ö1: geçersiz fıkra (0 ya da > 99) sessizce düşmez: atıf madde düzeyinde kalır ve 'geçersiz fıkra' işaretlenir", () => {
    for (const m of ["6698 sayılı Kanun'un 5/100. maddesi", "6698 sayılı Kanun'un 5. maddesinin 100. fıkrası", "6698 sayılı Kanun'un 5/0. maddesi", "6698 sayılı Kanun'un 5. maddesinin 0. fıkrası"]) {
      const r = atiflariAyiklaDetay(m);
      expect(r.atiflar, m).toStrictEqual([{ tur: "kanun", no: "6698", madde: "5" }]); // şema dışı değer yok
      expect(r.atiflar.every((a) => Atif.safeParse(a).success), m).toBe(true);
      expect([...r.gecersizFikra], m).toEqual([atifAnahtari({ tur: "kanun", no: "6698", madde: "5" })]);
    }
    // geçerli fıkra ve fıkrasız madde işaretlenmez
    for (const m of ["6698 sayılı Kanun'un 5/99. maddesi", "6698 sayılı Kanun'un 5. maddesinin 2. fıkrası", "6698 sayılı Kanun'un 5. maddesi"]) {
      expect([...atiflariAyiklaDetay(m).gecersizFikra], m).toEqual([]);
    }
    // aynı madde hem fıkrasız hem geçersiz fıkrayla anılırsa tek atıf (tekilleştirme) ve işaret korunur: temkinli
    const iki = atiflariAyiklaDetay("6698 sayılı Kanun'un 5. maddesi. Ayrıca 6698 sayılı Kanun'un 5/100. maddesi.");
    expect(iki.atiflar).toStrictEqual([{ tur: "kanun", no: "6698", madde: "5" }]);
    expect(iki.gecersizFikra.size).toBe(1);
  });

  test("Ö2: madde atfının hemen ardındaki 'fıkra' ifadesi 1–99 sayısına çözülemiyorsa (4+ hane, sözcük, 'son', '2 nci') işaretlenir", () => {
    const anahtar = atifAnahtari({ tur: "kanun", no: "6698", madde: "5" });
    for (const m of [
      "6698 sayılı Kanun'un 5. maddesinin 1000. fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin 0100. fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin 12345. fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin ikinci fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin 2 nci fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin son fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin (2) numaralı fıkrası",
      "6698 SAYILI KANUN'UN 5. MADDESİNİN BİRİNCİ FIKRASI",
      "6698 sayılı Kanun'un 5/1000. maddesi",
    ]) {
      const r = atiflariAyiklaDetay(m);
      expect(r.atiflar, m).toStrictEqual([{ tur: "kanun", no: "6698", madde: "5" }]); // şema geçerli, fıkra taşınmaz
      expect([...r.gecersizFikra], m).toEqual([anahtar]);
    }
    // kontrol: geçerli fıkra, fıkrasız madde ve "fıkra" sözcüğünün ilgisiz geçtiği metinler işaretlenmez
    for (const m of [
      "6698 sayılı Kanun'un 5. maddesinin 2. fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin 2 fıkrası",
      "6698 sayılı Kanun'un 5/2. maddesi",
      "6698 sayılı Kanun'un 5. maddesi uyarınca. Bu fıkra ile ilgilidir",
      "6698 sayılı Kanun'un 5. maddesi uyarınca, ayrıca 3. maddenin 2. fıkrası",
      "6698 sayılı Kanun'un 5. maddesi",
    ]) {
      expect([...atiflariAyiklaDetay(m).gecersizFikra], m).toEqual([]);
    }
    expect(atiflariAyikla("6698 sayılı Kanun'un 5. maddesinin 2. fıkrası")).toStrictEqual([{ tur: "kanun", no: "6698", madde: "5", fikra: 2 }]);
  });

  test("D1: yedek fıkra kuralı 'rakam+nokta'yı cümle sonu saymaz: çoklu/aralıklı fıkra yazımları ve 10+ haneli sayı işaretlenir", () => {
    const anahtar = atifAnahtari({ tur: "kanun", no: "6698", madde: "5" });
    const anahtar26 = atifAnahtari({ tur: "kanun", no: "6698", madde: "26" });
    const olumsuz: [string, string][] = [
      ["6698 sayılı Kanun'un 26. maddesinin 1. ve 2. fıkraları", anahtar26], // brief
      ["6698 sayılı Kanun'un 5. maddesinin 9999999999. fıkrası", anahtar], // brief: > 9 haneli
      ["6698 sayılı Kanun'un 5. maddesinin 2. ve 3. fıkraları", anahtar],
      ["6698 sayılı Kanun'un 5. maddesinin 1., 2. ve 3. fıkraları", anahtar],
      ["6698 sayılı Kanun'un 5. maddesinin 1 ve 2. fıkraları", anahtar],
      ["6698 sayılı Kanun'un 5. maddesinin 1 ila 3. fıkraları", anahtar],
      ["6698 sayılı Kanun'un 5. maddesinin 2.-3. fıkraları", anahtar],
      ["6698 sayılı Kanun'un 5. maddesi ile 1000. fıkrası", anahtar],
      ["6698 sayılı Kanun'un 5. maddesinin 1000 . fıkrası", anahtar],
      ["6698 sayılı Kanun'un 5. maddesinin 1.000. fıkrası", anahtar],
      ["6698 sayılı Kanun'un 5. maddesinin 12345678901234567890. fıkrası", anahtar],
    ];
    for (const [m, beklenenAnahtar] of olumsuz) {
      const r = atiflariAyiklaDetay(m);
      expect(r.atiflar.length, m).toBe(1);
      expect(r.atiflar.every((a) => Atif.safeParse(a).success), m).toBe(true); // şema geçerli; fıkra taşınmaz
      expect((r.atiflar[0] as { fikra?: number }).fikra, m).toBeUndefined();
      expect([...r.gecersizFikra], m).toEqual([beklenenAnahtar]);
    }
    // kontrol: gerçek cümle sonu (harften sonra nokta), araya giren başka madde, geçerli fıkra ve fıkrasız madde işaretlenmez
    for (const m of [
      "6698 sayılı Kanun'un 5. maddesi uyarınca. Bu fıkra ile ilgilidir",
      "6698 sayılı Kanun'un 5. maddesi uyarınca, ayrıca 3. maddenin 2. fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin 2. fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin 99. fıkrası",
      "6698 sayılı Kanun'un 5. maddesi",
      "6698 sayılı Kanun'un 5. maddesi. 2024. yılında fıkra",
    ]) {
      expect([...atiflariAyiklaDetay(m).gecersizFikra], m).toEqual([]);
    }
  });

  test("D1: yedek kuralın sınırları — sıra noktalı yazımda da en çok 25 karakter ve aynı cümle (uzak 'fıkra' sözcüğü işaretlemez)", () => {
    // "fıkra" sözcüğü madde atfından 25 karakterden uzaktaysa sıra noktaları olsa bile işaretlenmez
    expect([...atiflariAyiklaDetay(`6698 sayılı Kanun'un 5. maddesi ${"1. ".repeat(12)}fıkra`).gecersizFikra]).toEqual([]);
    // araya başka "madde" girerse bu atfın fıkrası değildir
    expect([...atiflariAyiklaDetay("6698 sayılı Kanun'un 5. maddesi 1. ve 2. maddenin fıkrası").gecersizFikra]).toEqual([]);
  });

  test("C1: daireyiNormallestir — yazım biçimleri kanonik adlara çevrilir, tanınmayan olduğu gibi kalır", () => {
    const tablo: [string, string, string][] = [
      ["Yargıtay", "9. HD", "9. Hukuk Dairesi"],
      ["Yargıtay", "Yargıtay 9. Hukuk Dairesi", "9. Hukuk Dairesi"],
      ["Yargıtay", "YARGITAY 9. HUKUK DAİRESİ", "9. Hukuk Dairesi"],
      ["Yargıtay", "Yargıtay'ın 12. Ceza Dairesi", "12. Ceza Dairesi"],
      ["Yargıtay", "12. CD", "12. Ceza Dairesi"],
      ["Yargıtay", "9.Hukuk Daire", "9. Hukuk Dairesi"],
      ["Yargıtay", "Dokuzuncu Hukuk Dairesi", "9. Hukuk Dairesi"],
      ["Yargıtay", "On İkinci Ceza Dairesi", "12. Ceza Dairesi"],
      ["Yargıtay", "HGK", "Hukuk Genel Kurulu"],
      ["Yargıtay", "Yargıtay Ceza Genel Kurulu", "Ceza Genel Kurulu"],
      ["Danıştay", "Danıştay 6. Daire", "6. Daire"],
      ["Danıştay", "6. Dairesi", "6. Daire"],
      ["Danıştay", "Danıştay Altıncı Daire", "6. Daire"],
      ["Danıştay", "Danistay 6.Daire", "6. Daire"],
      ["Danıştay", "DANIŞTAY 6. DAİRESİ", "6. Daire"],
      ["Danıştay", "6. D", "6. Daire"],
      ["Danıştay", "Danıştay'ın 10. Dairesi", "10. Daire"],
      ["Danıştay", "Yirmi Birinci Daire", "21. Daire"],
      // olduğu gibi kalanlar: kanonik, tanınmayan, çelişkili
      ["Yargıtay", "9. Hukuk Dairesi", "9. Hukuk Dairesi"],
      ["Yargıtay", "9. Daire", "9. Daire"],
      ["Yargıtay", "Danıştay 6. Daire", "Danıştay 6. Daire"],
      ["Danıştay", "9. Hukuk Dairesi", "9. Hukuk Dairesi"],
      // Danıştay kurulları kaynağın künyesindeki adla (E6): Bedesten "İdare Dava Daireleri Kurulu" yazar
      ["Danıştay", "İdari Dava Daireleri Kurulu", "İdare Dava Daireleri Kurulu"],
      ["Danıştay", "Danıştay İdari Dava Daireleri Genel Kurulu", "İdare Dava Daireleri Kurulu"],
      ["Danıştay", "İDDK", "İdare Dava Daireleri Kurulu"],
      ["Danıştay", "D.İ.D.D.K.", "İdare Dava Daireleri Kurulu"],
      ["Danıştay", "Vergi Dava Daireleri Kurulu", "Vergi Dava Daireleri Kurulu"],
      ["Danıştay", "Danıştay VDDK", "Vergi Dava Daireleri Kurulu"],
      ["Danıştay", "Danıştay (Kapatılan) Onyedinci Dairesi", "17. Daire"],
      ["Danıştay", "6. D.", "6. Daire"],
      ["Yargıtay", "YHGK", "Hukuk Genel Kurulu"],
      ["Yargıtay", "Y.C.G.K.", "Ceza Genel Kurulu"],
      ["Yargıtay", "Yarg. 9. HD", "9. Hukuk Dairesi"],
      ["Yargıtay", "Y. 9. HD", "9. Hukuk Dairesi"],
      ["Yargıtay", "9 H.D.", "9. Hukuk Dairesi"],
      ["Yargıtay", "Yargıtay (Kapatılan) 17. Hukuk Dairesi", "17. Hukuk Dairesi"],
      ["Yargıtay", "Onikinci Hukuk Dairesi", "12. Hukuk Dairesi"],
      ["Yargıtay", "Yargıtay 9. Hukuk Dairesi'nin", "9. Hukuk Dairesi"],
      ["Yargıtay", "İDDK", "İDDK"],
      ["Danıştay", "HGK", "HGK"],
      ["Yargıtay", "İçtihadı Birleştirme Hukuk Genel Kurulu", "İçtihadı Birleştirme Hukuk Genel Kurulu"],
      ["Yargıtay", "İstanbul BAM 9. Hukuk Dairesi", "İstanbul BAM 9. Hukuk Dairesi"],
      ["Danıştay", "Başkanlar Kurulu", "Başkanlar Kurulu"],
      ["Yargıtay", "0. Hukuk Dairesi", "0. Hukuk Dairesi"],
      ["Yargıtay", "Altı No'lu Daire", "Altı No'lu Daire"],
    ];
    for (const [mahkeme, girdi, beklenen] of tablo) expect(daireyiNormallestir(mahkeme as "Yargıtay" | "Danıştay", girdi), `${mahkeme}: ${girdi}`).toBe(beklenen);
    // Tablo: katlanmış Türkçe harfler (İ/ı/ü/ç) ve ASCII yazım aynı sonucu verir
    expect(daireyiNormallestir("Danıştay", "ALTINCI DAİRE")).toBe("6. Daire");
    expect(daireyiNormallestir("Danıştay", "altinci daire")).toBe("6. Daire");
    expect(daireyiNormallestir("Yargıtay", "Üçüncü Hukuk Dairesi")).toBe("3. Hukuk Dairesi");
  });

  test("M1: ayıklanamayan numara sayacı — tanınan atfın numaraları sayılmaz, tanınmayan biçimin numaraları sayılır", () => {
    expect(atiflariAyiklaDetay("Yargıtay 9. HD 2024/512 E., 2025/880 K. sayılı karar").ayiklanamayanNumara).toBe(0);
    // aynı atfa sonradan yapılan salt numara anışı yeni bir atıf sayılmaz
    expect(atiflariAyiklaDetay("Yargıtay 9. HD 2024/512 E., 2025/880 K. ... bu 2024/512 sayılı dosya").ayiklanamayanNumara).toBe(0);
    // E6'dan beri tanınan biçimlerin numaraları tüketilir
    expect(atiflariAyiklaDetay("Yargıtay 9. HD, E. 2024/512, K. 2025/880").ayiklanamayanNumara).toBe(0);
    expect(atiflariAyiklaDetay("Yargıtay HGK 2018/13-123 E., 2019/456 K.").ayiklanamayanNumara).toBe(0);
    // tanınmayanlar sayılır: önek/sonek karışık, daire yok, alt mahkeme, AYM başvurusu
    expect(atiflariAyiklaDetay("Yargıtay 9. HD, 2024/512 E., K. 2025/880").ayiklanamayanNumara).toBe(2);
    expect(atiflariAyiklaDetay("Ankara 5. İş Mahkemesinin 2024/512 E., 2025/880 K. sayılı kararı").ayiklanamayanNumara).toBe(2);
    expect(atiflariAyiklaDetay("AYM, B. No: 2018/1234, 12/3/2021").ayiklanamayanNumara).toBe(1);
    expect(atiflariAyiklaDetay("Esas No: 2024/512 Karar No: 2025/880").ayiklanamayanNumara).toBe(2);
    expect(atiflariAyiklaDetay("Bu metinde numara yok. 1000/2000 oranı ve 12/03/2025 tarihi.").ayiklanamayanNumara).toBe(0);
    expect(atiflariAyiklaDetay("").ayiklanamayanNumara).toBe(0);
  });

  test("girdi tavanı: 200.000 karakterden sonrası okunmaz; atıf tavanı 100", () => {
    const atif = "Yargıtay 9. HD 2024/512 E., 2025/880 K.";
    const doldur = " ".repeat(200_000);
    const dis = atiflariAyiklaDetay(`${doldur}${atif}`);
    expect(dis.atiflar).toEqual([]);
    expect(dis.metinKesildi).toBe(true);
    const ic = atiflariAyiklaDetay(`${atif}${doldur}`);
    expect(ic.atiflar).toHaveLength(1);
    expect(ic.metinKesildi).toBe(true);

    const cok = Array.from({ length: 150 }, (_, i) => `Yargıtay 9. HD ${2000 + (i % 40)}/${i + 1} E., ${2001 + (i % 40)}/${i + 1} K.`).join(" ");
    const r = atiflariAyiklaDetay(cok);
    expect(r.atiflar).toHaveLength(100);
    expect(r.atifTavaniAsildi).toBe(true);
    expect(atiflariAyikla(cok)).toHaveLength(100);
    expect(atiflariAyiklaDetay(atif).atifTavaniAsildi).toBe(false);
    expect(atiflariAyiklaDetay(atif).metinKesildi).toBe(false);
  });
});

// ===========================================================================================================================
// doğrulama — brief'in 5 adı
// ===========================================================================================================================

describe("doğrulama", () => {
  test("test_esas_tutuyor_karar_tutmuyor_kunye_uyusmaz", async () => {
    const d = yeniDuzen();
    const gercek = kayit(512, { karar: "2025/880" });
    dunya(d, { yargitay: [gercek], bedesten: [gercek] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek, { karar_no: "2025/999" })] }));
    expect(z.sonuclar).toHaveLength(1);
    const s = sonuc(z, 0);
    expect(s.var).toBe(true); // aynı esas ve daire ile kayıt var
    expect(s.kunye_eslesir).toBe(false);
    expect(s.hata_kodu).toBe("kunye_uyusmaz");
    expect(s.alinti_eslesir).toBe("bilinmiyor");
    expect(s.yururlukte).toBe("bilinmiyor");
    expect(s.resmi_link).toMatch(/^https:\/\//);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("2025/880"); // kayıttaki gerçek karar numarası
    expect(z.uyari).toContain("olumsuz_bulgu_var"); // kesin olumsuz bulgu (kunye_eslesir:false) otomatik devam ettirmez (M8)
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    // esas-yalnız araması Bedesten'e gitti (karar numarası olmadan)
    expect(d.bekci.govdeler("bedesten", "ara").some((g) => g["esas_yil"] === 2024 && g["karar_yil"] === undefined)).toBe(true);
    expect(z.durum).toBe("sonuc_var");
  });

  test("test_alinti_buyuk_I_kucuk_i_normalize_eslesir", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { metin: "T.C. YARGITAY\nGEREKÇE\nIRAK ve KIRA BEDELİNİN TESPİTİ  için\n  davacı haklıdır.\u00a0Ispat YÜKÜ davacıdadır." });
    dunya(d, { yargitay: [k] });
    const alintilar = [
      "kira bedelinin tespiti için davacı haklıdır", // büyük I/İ ↔ küçük i: "KIRA BEDELİNİN TESPİTİ" ≙ "kira bedelinin tespiti"
      "ırak ve kıra bedelinin tespiti", // noktasız ı ≙ I ≙ i
      "KİRA BEDELİNİN TESPİTİ İÇİN DAVACI HAKLIDIR.", // tamamı büyük, noktalı İ
      "“ispat yükü davacıdadır”", // metinde "Ispat" (büyük I) + eğri tırnak
      "ispat   yükü   davacıdadır", // fazladan boşluk
    ];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: alintilar.map((a) => atifOf(k, { alinti: a })) }));
    expect(z.sonuclar).toHaveLength(alintilar.length);
    for (let i = 0; i < alintilar.length; i++) {
      const s = sonuc(z, i);
      expect([i, s.var, s.alinti_eslesir, s.hata_kodu]).toEqual([i, true, true, null]);
    }
    // aynı karar için tek arama + tek metin çekimi (sonuç paylaşılır)
    expect(d.bekci.sayi("yargitay", "getir")).toBe(1);
    expect(z.agent_action_hint).toBe("auto_proceed");
  });

  test("test_metin_alinamazsa_alinti_bilinmiyor_metin_erisilemedi", async () => {
    const d = yeniDuzen();
    const k = kayit(512);
    dunya(d, { yargitay: [k] });
    d.bekci.yanit("yargitay", "getir", hata("zaman_asimi"));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "kira bedelinin tespiti" })] }));
    const s = sonuc(z, 0);
    expect(s.var).toBe(true); // künye çözüldü
    expect(s.kunye_eslesir).toBe(true);
    expect(s.alinti_eslesir).toBe("bilinmiyor");
    expect(s.hata_kodu).toBe("metin_erisilemedi");
    expect(s.hata_kodu).not.toBe("alinti_yok");
    expect(z.agent_action_hint).not.toBe("auto_proceed");
    expect(kaynakDurumu(z, "yargitay")?.durum).toBe("erisilemedi");

    // metin boş gelirse de aynı: metin_erisilemedi, alinti_yok değil
    const d2 = yeniDuzen();
    dunya(d2, { yargitay: [k] });
    d2.bekci.yanit("yargitay", "getir", belgeYaniti({ ...(await belgeUret("x")), metin: "   " }));
    const s2 = sonuc(gecerli(await kunyeDogrula(d2.ctx, { atiflar: [atifOf(k, { alinti: "kira bedelinin tespiti" })] })), 0);
    expect([s2.var, s2.alinti_eslesir, s2.hata_kodu]).toEqual([true, "bilinmiyor", "metin_erisilemedi"]);

    // alıntı istenmediyse metnin alınamaması hata kodu üretmez; künye yine doğrulanır
    const d3 = yeniDuzen();
    dunya(d3, { yargitay: [k] });
    d3.bekci.yanit("yargitay", "getir", hata("baglanti_kesildi"));
    const s3 = sonuc(gecerli(await kunyeDogrula(d3.ctx, { atiflar: [atifOf(k)] })), 0);
    expect([s3.var, s3.kunye_eslesir, s3.alinti_eslesir, s3.hata_kodu]).toEqual([true, true, "bilinmiyor", null]);
  });

  test("test_kaynak_erisilemez_var_bilinmiyor", async () => {
    const d = yeniDuzen();
    const k = kayit(512);
    d.bekci.yanit("yargitay", "ara", hata("tr_isci_cevrimdisi", "ag")).yanit("bedesten", "ara", hata("baglanti_kesildi"));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "kira bedelinin tespiti" })] }));
    const s = sonuc(z, 0);
    expect(s.var).toBe("bilinmiyor");
    expect(s.var).not.toBe(false); // KRİTİK: erişilemeyen kaynak "yok" demek değildir
    expect(s.kunye_eslesir).toBe("bilinmiyor");
    expect(s.alinti_eslesir).toBe("bilinmiyor");
    expect(s.hata_kodu).toBe("kaynak_erisilemedi");
    expect(s.yururlukte).toBe("bilinmiyor");
    // zarf dürüst: sonuç var (doğrulama sonucu), kaynaklar erişilemedi, ipucu temkinli
    expect(z.durum).toBe("sonuc_var");
    expect(z.sebep).toBeNull();
    expect(kaynakDurumu(z, "yargitay")).toMatchObject({ durum: "erisilemedi", sebep: "tr_isci_cevrimdisi" });
    expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "baglanti_kesildi" });
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("test_21_atif_butce_asildi", async () => {
    const d = yeniDuzen();
    const kayitlar = Array.from({ length: 21 }, (_, i) => kayit(100 + i));
    dunya(d, { yargitay: kayitlar });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: kayitlar.map((k) => atifOf(k)) }));
    expect(z.sonuclar).toHaveLength(21);
    expect(z.toplam).toBe(21);
    for (let i = 0; i < 20; i++) expect([i, sonuc(z, i).var, sonuc(z, i).hata_kodu]).toEqual([i, true, null]);
    const son = sonuc(z, 20);
    expect(son.var).toBe("bilinmiyor");
    expect(son.kunye_eslesir).toBe("bilinmiyor");
    expect(son.alinti_eslesir).toBe("bilinmiyor");
    expect(son.hata_kodu).toBe("butce_asildi");
    expect(son.atif).toMatchObject({ esas_no: "2024/120" });
    // 21. atıf için kaynağa hiç gidilmedi
    expect(d.bekci.govdeler("yargitay", "ara").some((g) => g["esas_sira"] === 120)).toBe(false);
    expect(d.bekci.govdeler("bedesten", "ara").some((g) => g["esas_sira"] === 120)).toBe(false);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("butce_asildi");
  });
});

// ===========================================================================================================================
// doğrulama — karar atfı kenar durumları
// ===========================================================================================================================

describe("karar atfı", () => {
  test("tam eşleşme: var, künye ve alıntı eşleşir; sorgu girdinin özeti; ipucu auto_proceed", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { metin: "Mahkeme kira bedelinin tespiti için bilirkişi incelemesi yaptırmıştır." });
    dunya(d, { yargitay: [k] });
    const girdi = { atiflar: [atifOf(k, { alinti: "bilirkişi incelemesi yaptırmıştır", tarih: "2025-06-03" })] };
    const z = gecerli(await kunyeDogrula(d.ctx, girdi));
    expect(z.sorgu).toEqual({ atif_sayisi: 1, atiflar: girdi.atiflar }); // kısa atıflar olduğu gibi (özet: sayı + ilk 5)
    const s = sonuc(z, 0);
    expect(s).toMatchObject({ tip: "dogrulama", var: true, kunye_eslesir: true, alinti_eslesir: true, yururlukte: "bilinmiyor", hata_kodu: null, resmi_link: "https://karararama.invalid/U512" });
    expect(s.atif).toMatchObject({ tur: "karar", esas_no: "2024/512", karar_no: "2025/1512" });
    expect(z.durum).toBe("sonuc_var");
    expect(z.toplam).toBe(1);
    expect(z.sebep).toBeNull();
    expect(z.kaynak.split(",").sort()).toEqual(["bedesten", "yargitay"]);
    expect(z.kaynaklar_durumu.every((x) => x.durum === "tamam")).toBe(true);
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(z.uyari).toEqual([]); // olumlu sonuç: hiçbir uyarı yok (olumsuz_bulgu_var yalnız kesin olumsuz bulguda)
    expect(z.belgeler).toEqual([]);
    expect(z.sonuclar[0]).toMatchObject({ validity_signal: null, bayatlik: null, consensus_signal: null });
    expect(d.saat.bekleyen).toBe(0); // zamanlayıcı sızmaz
  });

  test("gövdesi resim olan karar: okunan satırlarda olmayan alıntıya «yok» denmez, olan alıntı yine bulunur", async () => {
    const d = yeniDuzen();
    const k = kayit(512);
    dunya(d, { yargitay: [k] });
    d.bekci.yanit("yargitay", "getir", belgeYaniti({ ...(await belgeUret("T.C. Yargıtay 9. Hukuk Dairesi Başkanlığı")), uyarilar: [GOVDE_RESIM_UYARISI] }));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: ["tazminata hükmedilmesi gerekir", "9. Hukuk Dairesi Başkanlığı"].map((alinti) => atifOf(k, { alinti })) }));
    expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).alinti_eslesir, sonuc(z, i).hata_kodu])).toEqual([[true, "bilinmiyor", "metin_erisilemedi"], [true, true, null]]);
    expect(z.uyari).toContain(GOVDE_RESIM_UYARISI);
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("metnin tamamı okunamamış olabilir");
  });

  test("alıntı yok: metin okundu ve alıntı bulunamadı → alinti_yok (yalnız bu durumda)", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { metin: "Mahkeme kira bedelinin tespitine karar vermiştir." });
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "tazminata hükmedilmesi gerekir" })] }));
    const s = sonuc(z, 0);
    expect([s.var, s.kunye_eslesir, s.alinti_eslesir, s.hata_kodu]).toEqual([true, true, false, "alinti_yok"]);
    // N1: not, gerçek karşılaştırma kuralını (katla + noktalama) söyler; eski "yalnız İ/ı, boşluk ve tırnak" ifadesi kalmadı
    const alintiNotu = z.sorgu_yorumu.notlar.find((x) => x.includes("alıntı karar metninde bulunamadı")) ?? "";
    expect(alintiNotu).toMatch(/noktalama/);
    expect(alintiNotu).toMatch(/Türkçe harf/);
    // kesin olumsuz bulgu (M8): ajan "otomatik devam" demesin → olumsuz_bulgu_var caveat uyarısı
    expect(z.uyari).toContain("olumsuz_bulgu_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("alıntı yoksa alinti_eslesir bilinmiyor ve hata kodu yok; metin ÇEKİLMEZ (yalnız künye çözülür) (M2)", async () => {
    const d = yeniDuzen();
    const k = kayit(512);
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k)] }));
    const s = sonuc(z, 0);
    expect([s.var, s.kunye_eslesir, s.alinti_eslesir, s.hata_kodu]).toEqual([true, true, "bilinmiyor", null]);
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(d.bekci.sayi("yargitay", "getir")).toBe(0);
    expect(d.bekci.sayi("bedesten", "getir")).toBe(0);
    expect(d.bekci.sayi("yargitay", "ara")).toBe(1); // künye araması
    // aynı karar için biri alıntılı biri alıntısız iki atıf: metin yine tek kez çekilir ve her ikisi de doğrulanır
    const d2 = yeniDuzen();
    dunya(d2, { yargitay: [k] });
    const z2 = gecerli(await kunyeDogrula(d2.ctx, { atiflar: [atifOf(k), atifOf(k, { alinti: "kira bedelinin tespiti" })] }));
    expect([sonuc(z2, 0).var, sonuc(z2, 0).alinti_eslesir, sonuc(z2, 1).var, sonuc(z2, 1).alinti_eslesir]).toEqual([true, "bilinmiyor", true, true]);
    expect(d2.bekci.sayi("yargitay", "getir")).toBe(1);
  });

  describe("alıntı kimin sözü", () => {
    const COGUNLUK = "Boş kâğıda atılan imzanın sonradan doldurulması taahhüdü geçersiz kılmaz; ispat yükü kiracıdadır.";
    const KAPANIS = "SONUÇ: Hükmün BOZULMASINA, 03.06.2025 tarihinde oyçokluğuyla karar verildi.";
    const AZINLIK = "Tahliye taahhüdü boş olarak alınmışsa kiracı lehine karine kabul edilmelidir; ispat yükü kiracıdadır denemez.";
    const sor = async (metin: string, alinti: string) => {
      const d = yeniDuzen();
      const k = kayit(512, { metin });
      dunya(d, { yargitay: [k] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti, tarih: "2025-06-03" })] }));
      return { z, s: sonuc(z, 0), not: acikNotlar(z).filter((n) => /mahkemenin görüşü|ayrılamadı|bulunamadı|karşı oy olabilir/.test(n)) };
    };

    test.each([
      ["KARŞI OY", "tahliye taahhüdü boş olarak alınmışsa kiracı lehine karine", "«karşı oy» bölümünde"],
      ["(X) KARŞI OY :", "kiracı lehine karine kabul edilmelidir", "«karşı oy» bölümünde"],
      ["FARKLI GEREKÇE", "kiracı lehine karine kabul edilmelidir", "«farklı gerekçe» bölümünde"],
      ["KARŞI OY", "imzanın sonradan doldurulması … kiracı lehine karine kabul", "alıntının bir parçası kararın «karşı oy» bölümünde"],
    ])("yalnız %s altında geçen alıntı: eşleşir, ama uyarı ve not düşer (%s)", async (baslik, alinti, soz) => {
      const { z, s, not } = await sor([COGUNLUK, KAPANIS, baslik, AZINLIK].join("\n\n"), alinti);
      expect(s).toMatchObject({ var: true, kunye_eslesir: true, alinti_eslesir: true, hata_kodu: null });
      expect(z.uyari).toContain("karsi_oy_paragrafi");
      expect(z.agent_action_hint).toBe("proceed_with_caveat");
      expect(not).toHaveLength(1);
      expect(not[0]).toMatch(/^atif_1: .*geçiyor; mahkemenin görüşü değildir$/);
      expect(not[0]).toContain(soz);
    });

    // Özüt paragrafı "[karşı oy] …" diye verir; alıntı etiketiyle birlikte kopyalanmış olabilir. Üç sözcük ölçüsüne etiket girmez.
    test.each(["karşı oy", "KARŞI OY", "Karşı Oy", "MUHALEFET ŞERHİ", "KARŞI OY YA DA EK GEREKÇE", "ÇOĞUNLUĞUN BENİMSEMEDİĞİ GÖRÜŞ", "muhalefet şerhi", "farklı gerekçe", "karşı oy ya da ek gerekçe", "çoğunluğun benimsemediği görüş"])("özütün etiketi [%s] alıntının sözü sayılmaz", async (ad) => {
      const metin = [COGUNLUK, KAPANIS, "KARŞI OY", `Sayın çoğunluğa katılmıyorum. ${AZINLIK}`].join("\n\n");
      const { z, s } = await sor(metin, `[${ad}] Tahliye taahhüdü boş olarak alınmışsa kiracı lehine karine`);
      expect(s).toMatchObject({ alinti_eslesir: true, hata_kodu: null });
      expect(z.uyari).toContain("karsi_oy_paragrafi");
      expect((await sor(metin, `[${ad}] kiracı lehine`)).s).toMatchObject({ alinti_eslesir: "bilinmiyor", hata_kodu: null });
    });

    test.each([
      ["çoğunluğun gerekçesinde", [COGUNLUK, KAPANIS, "KARŞI OY", AZINLIK], "sonradan doldurulması taahhüdü geçersiz kılmaz"],
      ["hem gerekçede hem karşı oyda", [COGUNLUK, KAPANIS, "KARŞI OY", AZINLIK], "ispat yükü kiracıdadır"],
      ["karşı oydan söz eden gerekçede", [`Bozma ilamının karşı oyunda da belirtildiği gibi ${COGUNLUK}`, KAPANIS.replace("oyçokluğuyla", "oybirliğiyle")], "karşı oyunda da belirtildiği gibi"],
    ])("%s geçen alıntıda uyarı yok", async (_ad, satirlar, alinti) => {
      const { z, s, not } = await sor(satirlar.join("\n\n"), alinti);
      expect(s.alinti_eslesir).toBe(true);
      expect(z.uyari).not.toContain("karsi_oy_paragrafi");
      expect(z.agent_action_hint).toBe("auto_proceed");
      expect(not).toEqual([]);
    });

    test("karşı oyun yeri ayrılamıyorsa bu söylenir", async () => {
      const { z, s, not } = await sor([COGUNLUK, "KARŞI OY", AZINLIK, "Mahkemece önceki kararda direnilmiştir.", KAPANIS].join("\n\n"), "mahkemece önceki kararda direnilmiştir");
      expect(s.alinti_eslesir).toBe(true);
      expect(z.uyari).toContain("karsi_oy_paragrafi");
      expect(not).toEqual(["atif_1: kararda karşı oy var ama yeri ayrılamadı: sözün kimin olduğuna tam metinden bakın"]);
      // Hiçbir yer bulunamadı ama gerekçede karşı oy anılıyor: çoğunluğun sözü sanılmasın.
      const izli = await sor([COGUNLUK, "Bir üye, taahhüdün geçersiz olduğu yönünde karşı oy bildirmiştir.", KAPANIS].join("\n\n"), "taahhüdün geçersiz olduğu yönünde");
      expect(izli.not).toEqual(["atif_1: kararda karşı oy var ama yeri ayrılamadı: sözün kimin olduğuna tam metinden bakın"]);
      expect(izli.z.agent_action_hint).toBe("proceed_with_caveat");
      // Karşı oyun metni hiç bulunamadı: alıntı yine de onun olabilir, not kesin konuşmaz.
      const metinsiz = await sor([COGUNLUK, KAPANIS].join("\n\n"), "sonradan doldurulması taahhüdü geçersiz kılmaz");
      expect(metinsiz.not).toEqual(["atif_1: kararda karşı oy var ama metni bu belgede bulunamadı; söz karşı oydan olabilir, tam metinden bakın"]);
      expect(metinsiz.z.uyari).toContain("karsi_oy_paragrafi");
    });

    test("alıntının kendisi birinci kişiyle konuşuyor, yeri bulunamadı: karşı oy olabilir", async () => {
      const { z, not } = await sor([COGUNLUK, "Üye müzakerede taahhüdün geçerli olduğu yolundaki çözüme katılmıyorum demiştir.", KAPANIS.replace("oyçokluğuyla", "oybirliğiyle")].join("\n\n"), "geçerli olduğu yolundaki çözüme katılmıyorum");
      expect(z.uyari).toContain("karsi_oy_paragrafi");
      expect(not).toEqual([expect.stringMatching(/^atif_1: .*karşı oy olabilir: sözün kimin olduğuna tam metinden bakın$/)]);
    });

    test("parçaları iki ayrı görüşte geçen alıntı: ikisi de anılır", async () => {
      const { not } = await sor([COGUNLUK, KAPANIS, "KARŞI OY", AZINLIK, "FARKLI GEREKÇE", "Sonuca başka bir gerekçeyle ulaşılması gerektiği kanaatindeyim."].join("\n\n"), "kiracı lehine karine kabul … başka bir gerekçeyle ulaşılması gerektiği");
      expect(not).toEqual(["atif_1: alıntının bir parçası kararın «karşı oy» ya da «farklı gerekçe» bölümünde geçiyor; mahkemenin görüşü değildir"]);
    });

    test("süre: çok sayıda karşı oyu olan uzun kararda metin görüş başına yeniden katlanmaz", async () => {
      const gorus = `KARŞI OY\n\n${"Taahhüdün geçersiz olduğu görüşündeyim. ".repeat(88)}`;
      const metin = [COGUNLUK, KAPANIS, ...Array.from({ length: 99 }, () => gorus), "KARŞI OY", AZINLIK].join("\n\n");
      expect(metin.length).toBeGreaterThan(340_000);
      const t = performance.now();
      const { not } = await sor(metin, "kiracı lehine karine kabul edilmelidir");
      expect(performance.now() - t).toBeLessThan(2500);
      expect(not).toHaveLength(1);
    });
  });

  test("üç noktalı alıntı parçalara bölünür ve sırayla aranır; sıra bozuksa bulunmaz", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { metin: "Birinci cümle kira bedelini düzenler. Ortadaki uzun açıklama. Son cümle tespit davasının açılmasına imkân verir." });
    dunya(d, { yargitay: [k] });
    const z = gecerli(
      await kunyeDogrula(d.ctx, {
        atiflar: [
          atifOf(k, { alinti: "kira bedelini düzenler [...] tespit davasının açılmasına" }),
          atifOf(k, { alinti: "birinci cümle kira … son cümle" }), // üç sözcük bir parçada yeter
          atifOf(k, { alinti: "tespit davasının açılmasına ... kira bedelini düzenler" }), // sıra ters
          atifOf(k, { alinti: "..." }), // aranacak sözcük yok
        ],
      }),
    );
    expect(sonuc(z, 0).alinti_eslesir).toBe(true);
    expect(sonuc(z, 1).alinti_eslesir).toBe(true);
    expect([sonuc(z, 2).alinti_eslesir, sonuc(z, 2).hata_kodu]).toEqual([false, "alinti_yok"]);
    expect([sonuc(z, 3).alinti_eslesir, sonuc(z, 3).hata_kodu]).toEqual(["bilinmiyor", null]);
    expect(z.agent_action_hint).not.toBe("auto_proceed"); // 4. atıfta istenen alıntı denetlenemedi
  });

  test("sayfadan kopyalanan alıntının görünmez karakterleri karşılaştırmaya girmez", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { metin: "Mahkeme bilirkişi incelemesi yaptırmıştır." });
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "bilir\u200ekişi incelemesi yaptır\u{e0041}mıştır" })] }));
    expect([sonuc(z, 0).alinti_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, null]);
  });

  test("alıntı bir sayının ortasından eşleşmez: metindeki «15.000 TL», «5.000 TL» alıntısını doğrulamaz", async () => {
    const METIN =
      "Davacıya 15.000 TL manevi tazminat ile 1.500.000 TL maddi tazminat, eşine 35.000 TL manevi tazminat ödenmesine, 25.10.2019 tarihinden itibaren faize, 2018/1234 sayılı dosyanın saklanmasına, toplam bedelin 2.750.000 TL olduğuna karar verildi.";
    const BEKLENEN: [string, boolean][] = [
      ["5.000 TL manevi tazminat", false], // iki yerde de sayının ortasında kalır
      ["500.000 TL maddi tazminat", false], // binlik ayırıcı da sayının içidir
      ["000 TL maddi tazminat", false],
      ["5.10.2019 tarihinden itibaren", false],
      ["itibaren faize, 2018/123", false],
      ["toplam bedelin 2.75", false],
      ["toplam bedelin 2.750", false],
      ["15.000 TL manevi tazminat", true],
      ["1.500.000 TL maddi tazminat", true],
      ["1 500 000 TL maddi tazminat", true],
      ["25.10.2019 tarihinden itibaren", true],
      ["10.2019 tarihinden itibaren", true], // tarihteki nokta binlik ayırıcı değildir: yazılan kısım metinde aynen geçer
      ["2019 tarihinden itibaren", true],
      ["itibaren faize, 2018/1234", true],
      ["toplam bedelin 2.750.000", true],
    ];
    const d = yeniDuzen();
    const k = kayit(512, { metin: METIN });
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: BEKLENEN.map(([alinti]) => atifOf(k, { alinti })) }));
    expect(BEKLENEN.map(([alinti], i) => [alinti, sonuc(z, i).alinti_eslesir])).toEqual(BEKLENEN);
  });

  test("I-9: alıntı ondalık sayının ya da kesrin ortasından eşleşmez: metindeki «%1,5», «%5» alıntısını doğrulamaz", async () => {
    const METIN =
      "Aylık %1,5 oranında gecikme faizi yürütülmesine, zararın 2,5 katı tutarında tazminata, 12.345,67 TL faize, taşınmazın 1/2 hissesinin davacı adına tesciline, 2018/1234 sayılı dosyanın iadesine, TCK'nın 53, 58,62 ve 63. maddelerinin uygulanmasına, 81,82,83. maddelerin gözetilmesine karar verildi.";
    const BEKLENEN: [string, boolean][] = [
      ["%5 oranında gecikme faizi", false],
      ["5 katı tutarında tazminata", false],
      ["67 TL faize, taşınmazın", false],
      ["345,67 TL faize, taşınmazın", false],
      ["2 hissesinin davacı adına tesciline", false],
      ["gecikme faizi yürütülmesine, zararın 2", false], // sayının ortasında bitiyor
      ["TL faize, taşınmazın 1", false],
      ["%1,5 oranında gecikme faizi", true],
      ["1.5 oranında gecikme faizi", true], // ayırıcının yazımı fark etmez
      ["2,5 katı tutarında tazminata", true],
      ["12.345,67 TL faize", true],
      ["1/2 hissesinin davacı adına", true],
      ["1234 sayılı dosyanın iadesine", true], // yıl ile sıra iki ayrı sayıdır
      ["58,62 ve 63. maddelerinin uygulanmasına", true],
      ["63. maddelerinin uygulanmasına, 81", true],
      ["82,83. maddelerin gözetilmesine", true], // listenin ortasındaki virgül ondalık değildir
      ["TCK'nın 53, 58", false], // boşluksuz liste ondalıktan ayırt edilemez: «58,62» tek sayı sayılır
    ];
    const d = yeniDuzen();
    const k = kayit(512, { metin: METIN });
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: BEKLENEN.map(([alinti]) => atifOf(k, { alinti })) }));
    expect(BEKLENEN.map(([alinti], i) => [alinti, sonuc(z, i).alinti_eslesir])).toEqual(BEKLENEN);
  });

  test("sayının ortasındaki eşleşme atlanır, arama sürer: aynı ifade metinde sonra tam geçiyorsa bulunur; sonraki parça onun ardından aranır", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { metin: "Önce 15.000 TL tazminat istendi, sonra 5.000 TL tazminat ödendi ve dosya kapandı. 75.000 TL tazminat reddedildi." });
    dunya(d, { yargitay: [k] });
    const z = gecerli(
      await kunyeDogrula(d.ctx, {
        atiflar: [atifOf(k, { alinti: "5.000 TL tazminat" }), atifOf(k, { alinti: "5.000 TL tazminat ... dosya kapandı" }), atifOf(k, { alinti: "5.000 TL tazminat ... istendi, sonra 5.000 TL" })],
      }),
    );
    expect([0, 1, 2].map((i) => sonuc(z, i).alinti_eslesir)).toEqual([true, true, false]);
  });

  test("art arda üç sözcüğü olmayan alıntı denetlenmez: bilinmiyor + not kaç sözcük gerektiğini söyler; bunun için karar metni çekilmez", async () => {
    const DUZ = ["a", "1", "ve", "kira bedelinin", "5.000 TL"];
    // Tek tek sözcükler hemen her kararda sırayla geçer: toplamı üçü bulsa da bir parçada art arda üç sözcük gerekir.
    const PARCALI = ["...", "— « » …", "kira ... tespiti", "mahkeme … kira … karar", "kira bedelinin […] karar verdi", "kira bedelinin — « » … 5.000 TL … karar"];
    const KISA = [...DUZ, ...PARCALI];
    const d = yeniDuzen();
    const k = kayit(512, { metin: "Mahkeme a ve 1 dedi; kira bedelinin tespiti ile 5.000 TL ödenmesine karar verdi." });
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: KISA.map((alinti) => atifOf(k, { alinti })) }));
    expect(KISA.map((alinti, i) => [alinti, sonuc(z, i).var, sonuc(z, i).kunye_eslesir, sonuc(z, i).alinti_eslesir, sonuc(z, i).hata_kodu])).toEqual(KISA.map((alinti) => [alinti, true, true, "bilinmiyor", null]));
    for (const i of KISA.keys()) expect(acikNotlar(z)).toContain(`atif_${i + 1}: alıntı denetlenmedi: ${i < DUZ.length ? "en az" : "en az bir parçada art arda"} üç sözcük yazın`);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(d.bekci.sayi("yargitay", "getir")).toBe(0);

    // Aynı kararın yeterince uzun alıntısı metni getirir; kısası yine denetlenmez.
    const iki = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "kira bedelinin" }), atifOf(k, { alinti: "kira bedelinin tespiti" })] }));
    expect([0, 1].map((i) => [sonuc(iki, i).alinti_eslesir, sonuc(iki, i).hata_kodu])).toEqual([["bilinmiyor", null], [true, null]]);
    expect(d.bekci.sayi("yargitay", "getir")).toBe(1);

    // Bir parça yeterince uzunsa bütün parçalar aranır, kısaları da.
    const parcali = gecerli(await kunyeDogrula(d.ctx, { atiflar: ["mahkeme … kira bedelinin tespiti … karar", "mahkeme … kira bedelinin tespiti … tahliye"].map((alinti) => atifOf(k, { alinti })) }));
    expect([0, 1].map((i) => [sonuc(parcali, i).alinti_eslesir, sonuc(parcali, i).hata_kodu])).toEqual([[true, null], [false, "alinti_yok"]]);
  });

  test("yanıtta kısaltılan alıntı geri sorulunca uydurma kısmı gizlemez: ilk yanıt özgün alıntıyı ister, kısaltılmışı yalnız yazılan kısmın denetlendiğini söyler", async () => {
    const GERCEK = "mahkemece kira bedelinin tespitine ilişkin davada bilirkişi raporu alınarak emsal taşınmazların kira bedelleri karşılaştırılmış ve davanın kısmen kabulüne karar verilmiştir";
    const alinti = `${GERCEK}; davalının bütün itirazları da haksız bulunarak reddedilmiştir`;
    const k = kayit(512, { metin: `Dosya incelendi. ${GERCEK}. Hüküm temyiz edildi.` });
    const OZGUN = "yanıtta alıntısı 120 karaktere kısaltılan atıflar: atif_2; yeniden sorarken özgün alıntıyı gönderin";
    const YAZILAN = 'atif_1: alıntı "…" ile kesilmiş: yalnız yazılan kısım denetlendi';
    const d = yeniDuzen();
    dunya(d, { yargitay: [k] });
    const ilk = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "kira bedelinin tespitine" }), atifOf(k, { alinti })] }));
    expect([0, 1].map((i) => [sonuc(ilk, i).alinti_eslesir, sonuc(ilk, i).hata_kodu])).toEqual([[true, null], [false, "alinti_yok"]]);
    expect(ilk.sorgu_yorumu.notlar).toContain(OZGUN);
    // Ajanın elindeki en hazır nesne yanıttaki `atif`tır: yazılan kısım metinde var ama sonuç "otomatik devam" değildir.
    const geri = gecerli(await kunyeDogrula(d.ctx, { atiflar: [sonuc(ilk, 1).atif] }));
    expect([sonuc(geri, 0).alinti_eslesir, geri.agent_action_hint]).toEqual([true, "proceed_with_caveat"]);
    expect(geri.sorgu_yorumu.notlar).toContain(YAZILAN);
    expect(geri.sorgu_yorumu.notlar.join("\n")).not.toContain("özgün alıntıyı"); // 120 karakterlik alıntı yeniden kısalmaz
    // Metin alınamadıysa da ilk yanıt özgün alıntıyı ister (yeniden sorma notu ajanı yanıttaki nesneye götürür).
    d.bekci.yanit("yargitay", "getir", hata("hiz_siniri", "jeton_yok"));
    const dusuk = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(513)), atifOf(k, { alinti })] }));
    expect(sonuc(dusuk, 1).hata_kodu).toBe("metin_erisilemedi");
    expect(dusuk.sorgu_yorumu.notlar).toContain(OZGUN);
    expect(dusuk.sorgu_yorumu.notlar.join("\n")).not.toContain("yalnız yazılan kısım");
  });

  test("«…» ile başlayan ya da biten alıntı yalnız yazılan kısmıyla denetlenir (not + temkinli ipucu); ortadaki «…» bunu gerektirmez", async () => {
    const k = kayit(512, { metin: "Mahkeme kira bedelinin tespiti için bilirkişi incelemesi yaptırmıştır." });
    const sor = async (alinti: string): Promise<[unknown, boolean, string]> => {
      const d = yeniDuzen();
      dunya(d, { yargitay: [k] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti })] }));
      return [sonuc(z, 0).alinti_eslesir, z.sorgu_yorumu.notlar.join("\n").includes("yalnız yazılan kısım denetlendi"), z.agent_action_hint];
    };
    for (const alinti of ["kira bedelinin tespiti…", "kira bedelinin tespiti...", "… kira bedelinin tespiti", "“[...] kira bedelinin tespiti”", "“kira bedelinin tespiti (…)”"]) expect(await sor(alinti), alinti).toEqual([true, true, "proceed_with_caveat"]);
    for (const alinti of ["kira bedelinin tespiti", "kira bedelinin tespiti ... incelemesi yaptırmıştır", "kira bedelinin tespiti."]) expect(await sor(alinti), alinti).toEqual([true, false, "auto_proceed"]);
  });

  test("M-21: kesik alıntının kararında hiçbir metin okunamadıysa «yalnız yazılan kısım denetlendi» denmez (hiçbir kısım denetlenmedi)", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [kayit(1)] });
    d.bekci.yanit("bedesten", "getir", hata("http_404"));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1), { alinti: "kira bedelinin tespiti…" })] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).alinti_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, "bilinmiyor", "metin_erisilemedi"]);
    expect(z.sorgu_yorumu.notlar).toContain("atif_1: karar metni alınamadı; alıntı denetlenemedi");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("yalnız yazılan kısım denetlendi");
  });

  test("tarih: eşleşirse true; farklıysa kunye_uyusmaz; künyede tarih yoksa bilinmiyor", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { tarih: "2025-06-03" });
    const tarihsiz = kayit(513, { tarih: null });
    dunya(d, { yargitay: [k, tarihsiz] });
    const z = gecerli(
      await kunyeDogrula(d.ctx, {
        atiflar: [atifOf(k, { tarih: "2025-06-03" }), atifOf(k, { tarih: "2025-06-04" }), atifOf(tarihsiz, { tarih: "2025-06-03" })],
      }),
    );
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, true, null]);
    expect([sonuc(z, 1).var, sonuc(z, 1).kunye_eslesir, sonuc(z, 1).hata_kodu]).toEqual([true, false, "kunye_uyusmaz"]);
    expect([sonuc(z, 2).var, sonuc(z, 2).kunye_eslesir, sonuc(z, 2).hata_kodu]).toEqual([true, "bilinmiyor", null]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat"); // 3. atıfta künye tam doğrulanamadı
  });

  test("Danıştay: Bedesten'de bulunur; kayıt yoksa bilinmiyor + bulunamadi (kaynak bütün Danıştay kararlarını içermez: E3)", async () => {
    const dk = kayit(1500, { daire: "6. Daire", esas: "2024/1500", karar: "2025/300", metin: "Vergi uyuşmazlığına ilişkin Danıştay kararı." });
    const d = yeniDuzen();
    dunya(d, { danistay: [dk] });
    const bul = { tur: "karar" as const, mahkeme: "Danıştay" as const, daire: "6. Daire", esas_no: "2024/1500", karar_no: "2025/300" };
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ ...bul, alinti: "vergi uyuşmazlığına ilişkin" }] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).alinti_eslesir]).toEqual([true, true, true]);
    expect(d.bekci.sayi("yargitay")).toBe(0); // Danıştay adresi için Yargıtay REST'e gidilmez

    const yok = yeniDuzen();
    dunya(yok, { danistay: [] });
    const z2 = gecerli(await kunyeDogrula(yok.ctx, { atiflar: [bul] }));
    const s = sonuc(z2, 0);
    expect([s.var, s.kunye_eslesir, s.alinti_eslesir, s.hata_kodu]).toEqual(["bilinmiyor", "bilinmiyor", "bilinmiyor", "bulunamadi"]);
    expect(z2.kaynaklar_durumu.every((x) => x.durum === "tamam")).toBe(true);
    expect(z2.uyari).not.toContain("olumsuz_bulgu_var"); // kesin olumsuz bulgu değil
    expect(z2.agent_action_hint).toBe("proceed_with_caveat");
    expect(yok.bekci.sayi("yargitay")).toBe(0);

    // aynı esas başka dairede (Bedesten sunucuda süzer, sağlıklı): bu daire için kayıt yok → bulunamadi; uyuşmazlık sayılmaz
    const baska = yeniDuzen();
    dunya(baska, { danistay: [kayit(1500, { daire: "5. Daire", esas: "2024/1500", karar: "2025/301" })] });
    const z3 = gecerli(await kunyeDogrula(baska.ctx, { atiflar: [bul] }));
    expect([sonuc(z3, 0).var, sonuc(z3, 0).hata_kodu]).toEqual(["bilinmiyor", "bulunamadi"]);
  });

  test("Yargıtay'da kayıt görünmüyorsa var:false DENMEZ: REST numara süzgeci istemcidedir (indeks_yok → bilinmiyor)", async () => {
    const d = yeniDuzen();
    dunya(d, { yargitay: [], bedesten: [] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512))] }));
    const s = sonuc(z, 0);
    expect(s.var).toBe("bilinmiyor");
    expect(s.var).not.toBe(false);
    expect(s.hata_kodu).toBe("kaynak_erisilemedi");
    expect(kaynakDurumu(z, "yargitay")).toMatchObject({ durum: "erisilemedi", sebep: "indeks_yok" });
    expect(kaynakDurumu(z, "bedesten")?.durum).toBe("tamam");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("birden fazla eşleşme: var bilinmiyor, eslesme_belirsiz; metin çekilmez", async () => {
    const d = yeniDuzen();
    const a = kayit(512, { uuid: "UA" });
    const b = kayit(512, { uuid: "UB", tarih: "2025-07-10" });
    dunya(d, { yargitay: [a, b] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(a)] }));
    const s = sonuc(z, 0);
    expect([s.var, s.kunye_eslesir, s.alinti_eslesir]).toEqual(["bilinmiyor", "bilinmiyor", "bilinmiyor"]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(d.bekci.sayi("yargitay", "getir")).toBe(0);
  });

  test("hiçbir kaynak hatasında var:false üretilmez (bütün sebepler)", async () => {
    const sebepler: Sebep[] = [
      "insan_dogrulamasi",
      "zaman_asimi",
      "baglanti_kesildi",
      "ayristirma",
      "ayristirma_kaymasi",
      "tls",
      "hiz_siniri",
      "indeks_yok",
      "tr_isci_cevrimdisi",
      "izin_bekliyor",
      "kaynak_aktif_degil",
      "http_404",
      "http_403",
      "http_500",
    ];
    const k = kayit(512);
    await Promise.all(
      sebepler.flatMap((sebep) => [true, false].map((alintili) => ({ sebep, alintili }))).map(async ({ sebep, alintili }) => {
        // alıntılı atıf tam metin yolunu (kararGetir), alıntısız atıf yalnız künye çözümünü kullanır: ikisi de "yok" üretmemeli
        const atif = atifOf(k, alintili ? { alinti: "kira bedelinin tespiti" } : {});
        // 1) her arama hatalı
        const a = yeniDuzen();
        a.bekci.yanit("yargitay", "ara", hata(sebep)).yanit("bedesten", "ara", hata(sebep));
        // 2) Yargıtay hatalı, Bedesten sağlıklı-boş
        const b = yeniDuzen();
        b.bekci.yanit("yargitay", "ara", hata(sebep)).yanit("bedesten", "ara", arama([]));
        // 3) Bedesten hatalı, Yargıtay'da kayıt yok
        const c = yeniDuzen();
        c.bekci.yanit("yargitay", "ara", arama([], 0, ["istemci_tarafi_suzme"])).yanit("bedesten", "ara", hata(sebep));
        // 4) kayıt bulunur ama metin hatalı
        const dd = yeniDuzen();
        dunya(dd, { yargitay: [k] });
        dd.bekci.yanit("yargitay", "getir", hata(sebep));
        for (const duz of [a, b, c, dd]) {
          const z = gecerli(await kunyeDogrula(duz.ctx, { atiflar: [atif] }));
          const s = sonuc(z, 0);
          expect([sebep, s.var === false], `${sebep}`).toEqual([sebep, false]);
          expect([sebep, s.kunye_eslesir === false, s.alinti_eslesir === false], `${sebep}`).toEqual([sebep, false, false]);
          // alıntısız atıfta metin hiç istenmez: metin hatası (4. durum) künyeyi etkilemez, künye çözüldüğü için ipucu temkinli olmak zorunda değildir
          if (duz === dd && !alintili) expect([s.var, s.kunye_eslesir]).toEqual([true, true]);
          else expect(z.agent_action_hint, sebep).not.toBe("auto_proceed");
        }
      }),
    );
  });

  test("bekçi RPC'si reddedilirse bile istisna fırlamaz: var bilinmiyor, kaynak_erisilemedi", async () => {
    const d = yeniDuzen();
    d.bekci.cagirHatasi = true;
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512)), { tur: "kanun", no: "6698", madde: "5" }] }));
    for (const i of [0, 1]) {
      expect([i, sonuc(z, i).var, sonuc(z, i).hata_kodu]).toEqual([i, "bilinmiyor", "kaynak_erisilemedi"]);
    }
  });

  test("aktif olmayan kaynak: kaynak_aktif_degil → bilinmiyor + kaynak_erisilemedi; bekçiye gidilmez", async () => {
    const d = yeniDuzen({
      manifestler: manifestler((m) => {
        for (const k of Object.values(m.kaynaklar)) k.durum = "olculecek";
      }),
    });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512)), { tur: "kanun", no: "6698", madde: "5" }] }));
    for (const i of [0, 1]) expect([i, sonuc(z, i).var, sonuc(z, i).hata_kodu]).toEqual([i, "bilinmiyor", "kaynak_erisilemedi"]);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("M3: alıntı noktalama ve ASCII yazım farkına duyarsızdır; gerçekten farklı alıntı yine alinti_yok", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { metin: "Davacı, kira bedelinin; tespiti için (bilirkişi) incelemesi yaptırılmıştır. İçtihat: 'ŞÜPHE' YOKTUR." });
    dunya(d, { yargitay: [k] });
    const dogrular = [
      "davaci kira bedelinin tespiti icin bilirkisi incelemesi yaptirilmistir", // ASCII yazım, noktalamasız
      "kira bedelinin, tespiti için bilirkişi incelemesi", // fazladan virgül, parantezsiz
      "ictihat suphe yoktur", // ASCII + büyük harfli ŞÜPHE + tırnak
      "Davacı kira bedelinin ... incelemesi yaptırılmıştır", // üç nokta + noktalama farkı
    ];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [...dogrular, "kira bedelinin tespiti için bilirkişi tazminat"].map((a) => atifOf(k, { alinti: a })) }));
    for (let i = 0; i < dogrular.length; i++) expect([i, sonuc(z, i).alinti_eslesir, sonuc(z, i).hata_kodu]).toEqual([i, true, null]);
    expect([sonuc(z, 4).alinti_eslesir, sonuc(z, 4).hata_kodu]).toEqual([false, "alinti_yok"]);
  });

  test("I4: öğe dönen ama hiçbiri eşleşmeyen Bedesten parçası, kanarya bozukken 'yok' kanıtı değildir", async () => {
    const baska = kayit(1500, { daire: "5. Hukuk Dairesi", esas: "2024/1500", karar: "2025/301" });
    const bul = atifOf(baska, { daire: "6. Hukuk Dairesi", karar_no: "2025/300" });
    const saglikli = yeniDuzen(restKapali());
    dunya(saglikli, { bedesten: [baska] });
    const zs = gecerli(await kunyeDogrula(saglikli.ctx, { atiflar: [bul] }));
    expect([sonuc(zs, 0).var, sonuc(zs, 0).hata_kodu]).toEqual([false, "bulunamadi"]); // sağlıklı kaynak: kesin

    const bozuk = yeniDuzen(restKapali());
    dunya(bozuk, { bedesten: [baska] });
    bozuk.bekci.durumlar["bedesten"] = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(bozuk.saat.now), durum: "bozuk", toplam: null } } };
    const zb = gecerli(await kunyeDogrula(bozuk.ctx, { atiflar: [bul] }));
    expect([sonuc(zb, 0).var, sonuc(zb, 0).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    expect(kaynakDurumu(zb, "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "ayristirma_kaymasi" });
    expect(zb.agent_action_hint).toBe("proceed_with_caveat");
  });

  describe("alıntılı ve alıntısız atıf aynı hükmü alır", () => {
    const gercek = kayit(512, { daire: "6. Daire", esas: "2015/512", karar: "2016/111", tarih: "2016-02-03" });
    const obur = kayit(513, { daire: "10. Daire", esas: "2015/512", karar: "2016/880", tarih: "2016-03-04" });
    const atif: KararAtfi = { tur: "karar", mahkeme: "Danıştay", daire: "6. Daire", esas_no: "2015/512", karar_no: "2016/880" };
    const bozuk = (d: Duzen): void => void (d.bekci.durumlar["bedesten"] = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(d.saat.now), durum: "bozuk", toplam: 0 } } });
    const engelli = (d: Duzen): void => void (d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 30_000), son_kanarya: {} });
    /** Tam künye aramasının (karar numarası da süzülür) yanıtı; yalnız esasla aramada `esastan` gelir, kaynak `toplam` kayıt saydığını söyler. */
    const kur = (tam: CagriSonucu, esastan: Kayit[], toplam = esastan.length) => (d: Duzen): void =>
      void d.bekci.yanit("bedesten", "ara", (i) => ((i.govde as Sayilar).karar_sira === undefined ? arama(esastan.map(danistayKunyesi), toplam) : tam));
    const EKSIK = "kaynağın yanıtı eksik olabilir, atıftaki karar görülmemiş olabilir";
    test.each<[string, (d: Duzen) => void, ((d: Duzen) => void) | null, unknown[], boolean?]>([
      ["sağlıklı kaynak", kur(arama([]), [gercek]), null, [true, false, "kunye_uyusmaz"]],
      ["kanarya bozuk", kur(arama([]), [gercek]), bozuk, [true, false, "kunye_uyusmaz"], true],
      ["30 saniye önce engel", kur(arama([]), [gercek]), engelli, [true, false, "kunye_uyusmaz"], true],
      ["tam aramada okunamayan kayıt", kur(arama([], 1, ["ayristirma_kaymasi_olasi"]), [gercek], 2), null, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"]],
      ["tam aramada başka dairenin kaydı, liste eksik", kur(arama([danistayKunyesi(obur)], 2), [gercek, obur], 3), null, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"]],
      ["tam aramada başka dairenin kaydı, kanarya bozuk", kur(arama([danistayKunyesi(obur)]), [gercek]), bozuk, [true, false, "kunye_uyusmaz"], true],
      ["esasta da kayıt yok, kanarya bozuk", kur(arama([]), []), bozuk, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"]],
      ["kaynak yanıt vermedi", (d) => void d.bekci.yanit("bedesten", "ara", hata("http_503")), null, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"]],
    ])("%s", async (_ad, yanitla, durumla, beklenen, eksik = false) => {
      const hukum = async (o: Partial<KararAtfi>) => {
        const d = yeniDuzen(restKapali());
        yanitla(d);
        durumla?.(d);
        const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ ...atif, ...o }] }));
        const s = sonuc(z, 0);
        const not = acikNotlar(z).filter((n) => n.startsWith("atif_1: ") && !/alıntı/iu.test(n));
        return { hukum: [s.var, s.kunye_eslesir, s.hata_kodu], ipucu: z.agent_action_hint, kaynak: kaynakDurumu(z, "bedesten"), not };
      };
      const alintisiz = await hukum({});
      expect(alintisiz).toMatchObject({ hukum: beklenen });
      expect(alintisiz.not.some((n) => n.includes(EKSIK))).toBe(eksik);
      expect(await hukum({ alinti: "dava konusu işlem iptal edilmiştir" })).toEqual(alintisiz);
    });

    // Yargıtay 9. HD, E. 2015/512, K. 2016/880 gerçek karardır: kaynak onu sayar, satırı okunamaz. Aynı esasta okunan öbür kayıt atfı yanlışlamaz.
    const okunan = bedestenKunyesi(kayit(514, { daire: "9. Hukuk Dairesi", esas: "2015/512", karar: "2018/111", tarih: "2018-02-03" }));
    const araKarar = { ...okunan, karar_no: "-", tr_uri: null };
    test.each<[string, Kunye, number, unknown[], string[], string[]]>([
      ["esasta başka karar okunuyor", okunan, 1, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"], ["kaynak erişilemedi (ayristirma)"], ["uyuşmuyor"]],
      ["esasta yalnız numarasız ara karar okunuyor", araKarar, 1, ["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"], ["kaynak erişilemedi (ayristirma)"], ["kayıt yok"]],
      ["kaynak bu numarayla kayıt saymadı: gerçek uyuşmazlık", okunan, 0, [true, false, "kunye_uyusmaz"], ["künye uyuşmuyor (atıf karar_no 2016/880; kayıtlı karar_no: 2018/111 (2018-02-03))"], ["erişilemedi"]],
    ])("satırı okunamayan karar: %s", async (_ad, esastaki, tamToplam, beklenen, var_, yok) => {
      for (const alinti of [undefined, "feshin geçersizliğine karar verilmiştir"]) {
        const d = yeniDuzen(restKapali());
        d.bekci.yanit("bedesten", "ara", (i) => ((i.govde as Sayilar).karar_sira === undefined ? arama([esastaki], 2) : arama([], tamToplam)));
        const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "karar", mahkeme: "Yargıtay", daire: "9. Hukuk Dairesi", esas_no: "2015/512", karar_no: "2016/880", alinti }] }));
        const s = sonuc(z, 0);
        expect([s.var, s.kunye_eslesir, s.hata_kodu]).toEqual(beklenen);
        const notlar = z.sorgu_yorumu.notlar.join("\n");
        for (const n of var_) expect(notlar).toContain(n);
        for (const n of yok) expect(notlar).not.toContain(n);
        expect(d.bekci.sayi("bedesten", "ara")).toBe(2);
        expect(kaynakDurumu(z, "bedesten")).toMatchObject(tamToplam === 0 ? { durum: "tamam" } : { durum: "erisilemedi", sebep: "ayristirma" });
      }
    });
  });

  test("M3: boş parçada sebep önceliği zarf.ts degerlendir ile aynı: istemci süzmesi, yakın engelden ve bozuk kanaryadan önce gelir", async () => {
    const d = yeniDuzen();
    dunya(d, { yargitay: [], bedesten: [] });
    d.bekci.durumlar["yargitay"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 10_000), son_kanarya: { yargitay: { kaynak: "yargitay", zaman: istanbulZamani(d.saat.now), durum: "bozuk", toplam: null } } };
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512))] }));
    expect(sonuc(z, 0).var).toBe("bilinmiyor");
    expect(kaynakDurumu(z, "yargitay")).toMatchObject({ durum: "erisilemedi", sebep: "indeks_yok" }); // süzme > engel > kanarya
  });

  test("Yargıtay REST'te aynı esas ve daire ile kayıt varsa (karar no farklı) kunye_uyusmaz; başka dairenin kaydı sayılmaz", async () => {
    const gercek = kayit(512, { karar: "2025/880", uuid: "UG" });
    const d = yeniDuzen();
    dunya(d, { yargitay: [gercek] }); // Bedesten'de kayıt yok
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek, { karar_no: "2025/881" })] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, false, "kunye_uyusmaz"]);
    expect(sonuc(z, 0).resmi_link).toBe("https://karararama.invalid/UG");

    // aynı esas başka dairede: bu daire için kayıt kanıtı değil → var true DENMEZ, uyuşmazlık da değil
    const baska = yeniDuzen();
    dunya(baska, { yargitay: [kayit(512, { daire: "3. Hukuk Dairesi", karar: "2025/880" })] });
    const zb = gecerli(await kunyeDogrula(baska.ctx, { atiflar: [atifOf(gercek, { karar_no: "2025/881" })] }));
    expect(sonuc(zb, 0).var).toBe("bilinmiyor");
    expect(sonuc(zb, 0).hata_kodu).toBe("kaynak_erisilemedi");
  });
});

// ===========================================================================================================================
// doğrulama — kapalı kaynak ve kaynağa giden arama sayısı (şerit E: E1, E2)
// ===========================================================================================================================

/** Üretimdeki gibi: Yargıtay REST bilerek kapalı, Bedesten açık (`sources/*.yaml`). */
const restKapali = () => ({ manifestler: manifestler((m) => void (m.kaynaklar["yargitay"]!.durum = "kapali")) });
const kvKimlikleri = (d: Duzen): string[] => [...d.kv.depo.keys()].filter((a) => a.startsWith("k:")).sort();

describe("E1: kapalı kaynak kanıt zincirine girmez", () => {
  test("Yargıtay REST kapalıyken uydurma atıf hüküm alır: yalnız Bedesten sorulur ve kesin boş yanıtı yeter (alıntılı ve alıntısız)", async () => {
    for (const ek of [{}, { alinti: "kira bedelinin tespiti" }]) {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [kayit(1)] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512), ek)] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).hata_kodu], JSON.stringify(ek)).toEqual([false, "bulunamadi"]);
      expect(z.kaynaklar_durumu, JSON.stringify(ek)).toEqual([{ kaynak: "bedesten", durum: "tamam", sebep: null, toplam: null }]);
      expect(z.uyari).toContain("olumsuz_bulgu_var");
      expect(d.bekci.sayi("yargitay")).toBe(0);
    }
  });

  test("Yargıtay REST açılırsa bugünkü kural sürer: istemcide süzülen boş yanıt kanıt değildir (aynı atıf bilinmiyor)", async () => {
    const d = yeniDuzen();
    dunya(d, { bedesten: [kayit(1)] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512))] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    expect(kaynakDurumu(z, "yargitay")).toMatchObject({ durum: "erisilemedi", sebep: "indeks_yok" });
  });

  test("bütün kaynaklar kapalıysa kaynak_aktif_degil: bekçiye gidilmez, 'yok' denmez", async () => {
    const d = yeniDuzen({
      manifestler: manifestler((m) => {
        for (const k of Object.values(m.kaynaklar)) k.durum = "kapali";
      }),
    });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512)), atifOf(kayit(513), { alinti: "kira bedelinin tespiti" })] }));
    for (const i of [0, 1]) expect([sonuc(z, i).var, sonuc(z, i).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    expect(kaynakDurumu(z, "yargitay")).toMatchObject({ durum: "erisilemedi", sebep: "kaynak_aktif_degil" });
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

describe("E2: karar başına tek arama", () => {
  const GENIS = { turler: ["YARGITAYKARARI", "KYB"], esas_yil: 2024, esas_sira: 512, sayfa: 1, boyut: 100 };
  const DAR = { ...GENIS, karar_yil: 2025, karar_sira: 1512 };
  const gercek = kayit(512);
  /** Aynı esas numarası başka dairelerde de vardır (canlıda 8–48 kayıt görüldü). */
  const baskaDaireler = (n: number): Kayit[] => Array.from({ length: n }, (_, i) => kayit(512, { uuid: `D${i}`, daire: `${i + 10}. Hukuk Dairesi`, karar: `2025/${i + 1}` }));
  const aramalar = (d: Duzen) => d.bekci.govdeler("bedesten", "ara");
  /** Bedesten'in sayfası dolar: esas araması yalnız ilk `sayfa` kaydı döner, `toplam` büyüktür; dar arama ayrı yanıtlanır. */
  const kesikSayfa = (d: Duzen, sayfa: Kayit[], toplam: number, dar: CagriSonucu): void => {
    d.bekci.yanit("bedesten", "ara", (istek) => ((istek.govde as Sayilar).karar_yil === undefined ? arama(sayfa.map((k) => bedestenKunyesi(k)), toplam) : dar));
  };

  test("tam eşleşme yalnız esas numarasıyla yapılan TEK aramadan gelir; dar arama yapılmaz", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [...baskaDaireler(39), gercek] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, true, null]);
    expect(sonuc(z, 0).resmi_link).toBe("https://bedesten.invalid/ictihat/BU512");
    expect(aramalar(d)).toEqual([GENIS]);
    expect(z.agent_action_hint).toBe("auto_proceed");
  });

  test("«aynı esas, başka karar no» da aynı aramadan gelir: kunye_uyusmaz, kayıttaki karar numarası ve tarih notta", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [...baskaDaireler(12), gercek] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek, { karar_no: "2025/9999" })] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, false, "kunye_uyusmaz"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("kayıtlı karar_no: 2025/1512 (2025-06-03)");
    expect(aramalar(d)).toEqual([GENIS]);
  });

  test("tur 6: kayıttaki karar numarası atıftakine bir yazım hatası kadar yakınsa «uyuşmuyor» notu bunu söyler; hüküm, bağlantı ve uyarı değişmez", async () => {
    const UZAK_KAYIT = kayit(512, { uuid: "UEK", karar: "2025/700" });
    for (const [karar_no, tarih, yakin] of [
      ["2025/1521", undefined, true], // kayıt 2025/1512: yan yana iki basamak yer değiştirmiş
      ["2022/1512", undefined, true], // yılın bir basamağı
      ["2025/152", undefined, true], // eksik basamak
      ["2025/15120", undefined, true], // fazla basamak
      ["2025/1521", "2025-06-03", true],
      ["2025/1521", "2025-01-15", false], // tarih de farklı: iki uyuşmazlık tek yazım hatası değildir
      ["2025/9999", undefined, false],
    ] as const) {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [UZAK_KAYIT, gercek] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek, { karar_no, tarih })] }));
      const ad = `${karar_no} ${tarih ?? ""}`;
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu, sonuc(z, 0).resmi_link, z.uyari], ad).toEqual([true, false, "kunye_uyusmaz", "https://bedesten.invalid/ictihat/BUEK", ["olumsuz_bulgu_var"]]);
      const not = z.sorgu_yorumu.notlar.find((n) => n.includes("künye uyuşmuyor"));
      expect(not, ad).toContain("kayıtlı karar_no: 2025/700 (2025-06-03), 2025/1512 (2025-06-03))");
      expect(not!.split("kayıtlı karar_no: 2025/700 (2025-06-03), 2025/1512 (2025-06-03))")[1], ad).toBe(yakin ? "; 2025/1512 atıftakine bir yazım hatası kadar yakın: karar numarası yanlış yazılmış olabilir, ama verilen bağlantı başka bir kaydındır" : karar_no === "2025/9999" ? "; kaynak bu kararı hiç taşımıyor olabilir, kayıttaki öbür karar odur sanılmasın" : "");
    }
  });

  test("künye önbelleğine yalnız atıfla aynı esas VE dairedeki kayıtlar yazılır; ikinci çağrı önbellekten çözülür", async () => {
    const d = yeniDuzen(restKapali());
    const ayniDaire = kayit(512, { uuid: "UEK", karar: "2025/700" });
    dunya(d, { bedesten: [...baskaDaireler(40), gercek, ayniDaire] });
    await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] });
    await Promise.all(d.arkaPlan);
    expect(kvKimlikleri(d)).toEqual(["k:bedesten:BU512", "k:bedesten:BUEK"]);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
    expect(sonuc(z, 0).var).toBe(true);
    expect(aramalar(d)).toHaveLength(1);
  });

  test("önbellekten gelen hüküm kaynağını söyler: künye en çok 30 gün önce kaynaktan alındı, canlıya yeniden sorulmadı; canlı bulgu bu notu taşımaz", async () => {
    const NOT = "künyesi önbellekten gelen atıflar: atif_1 (kaynaktan en çok 30 gün önce alındı, canlıya yeniden sorulmadı)";
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [gercek] });
    const ilk = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
    expect(ilk.sorgu_yorumu.notlar).not.toContain(NOT);
    await Promise.all(d.arkaPlan);
    const ikinci = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek), atifOf(gercek, { karar_no: "2025/9999" }), atifOf(gercek)] }));
    expect(ikinci.sorgu_yorumu.notlar.filter((n) => n.includes("önbellekten"))).toEqual([NOT.replace("atif_1", "atif_1, atif_3")]); // atif_2 canlıya soruldu
    expect([sonuc(ikinci, 0).var, sonuc(ikinci, 0).kunye_eslesir]).toEqual([true, true]);
    // Hız sınırı dolunca alıntılı atfın önbellekten verilen künyesi de söylenir.
    const h = yeniDuzen(restKapali());
    dunya(h, { bedesten: [gercek, kayit(2)] });
    await kunyeDogrula(h.ctx, { atiflar: [atifOf(gercek), atifOf(kayit(2))] });
    await Promise.all(h.arkaPlan);
    h.bekci.yanit("bedesten", "ara", hata("hiz_siniri", "jeton_yok"));
    const dolu = gecerli(await kunyeDogrula(h.ctx, { atiflar: [atifOf(kayit(1)), atifOf(gercek, { alinti: "kira bedelinin tespiti" }), atifOf(kayit(2))] }));
    expect(sonuc(dolu, 1)).toMatchObject({ var: true, hata_kodu: "metin_erisilemedi" });
    expect(dolu.sorgu_yorumu.notlar).toContain(NOT.replace("atif_1", "atif_2, atif_3")); // alıntılı atıf sonra işlenir, liste numara sırasındadır
    // Künye önbellekten çözülüp metin alınamadıysa da; metin alındıysa kayıt canlıda görülmüştür, not yazılmaz.
    h.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
    const metinsiz = gecerli(await kunyeDogrula(h.ctx, { atiflar: [atifOf(gercek, { alinti: "kira bedelinin tespiti" })] }));
    expect(sonuc(metinsiz, 0)).toMatchObject({ var: true, hata_kodu: "metin_erisilemedi" });
    expect(metinsiz.sorgu_yorumu.notlar).toContain(NOT);
    const c = yeniDuzen(restKapali()); // önbellek boş: künye bu çağrıda canlıda görüldü
    dunya(c, { bedesten: [gercek] });
    c.bekci.yanit("bedesten", "getir", hata("http_404", "belge_servisi"));
    const gorulen = gecerli(await kunyeDogrula(c.ctx, { atiflar: [atifOf(gercek, { alinti: "kira bedelinin tespiti" })] }));
    expect(sonuc(gorulen, 0)).toMatchObject({ var: true, hata_kodu: "metin_erisilemedi" });
    expect(gorulen.sorgu_yorumu.notlar.join("\n")).not.toContain("önbellekten");
    dunya(h, { bedesten: [gercek] });
    const metinli = gecerli(await kunyeDogrula(h.ctx, { atiflar: [atifOf(gercek, { alinti: "kira bedelinin tespiti" })] }));
    expect(sonuc(metinli, 0).alinti_eslesir).toBe(true);
    expect(metinli.sorgu_yorumu.notlar.join("\n")).not.toContain("önbellekten");
  });

  test("aynı künyeli, tarihleri farklı iki kayıt: sonuç belirsizdir ve önbelleğe yazılmaz; ikinci çağrı aynı hükmü verir (alıntılı ve alıntısız)", async () => {
    const cift = [gercek, kayit(512, { uuid: "UIKI", tarih: "2025-07-10" })];
    for (const o of [{}, { tarih: "2025-06-03" }, { alinti: "kira bedelinin tespiti" }]) {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: cift });
      for (const cagri of [1, 2]) {
        const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek, o)] }));
        expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu], `${JSON.stringify(o)} ${cagri}`).toEqual(["bilinmiyor", "bilinmiyor", null]);
        expect(z.uyari).toContain("eslesme_belirsiz");
        await Promise.all(d.arkaPlan);
        expect(kvKimlikleri(d)).toEqual([]);
      }
    }
  });

  test("kaynak aynı kararı iki kez taşıyorsa (aynı künye, aynı tarih) karar vardır; ikinci çağrı önbellekten çözülür", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [gercek, kayit(512, { uuid: "UIKI" })] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, z.uyari, z.agent_action_hint]).toEqual([true, true, [], "auto_proceed"]);
    await Promise.all(d.arkaPlan);
    expect(sonuc(gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] })), 0).var).toBe(true);
    expect(aramalar(d)).toEqual([GENIS]);
  });

  test("M-17: karar kaynakta iki kez kayıtlıysa «alıntı yok» ya da «metin alınamadı» demeden öbür kaydın metnine de bakılır; ilk metin yetiyorsa istenmez; ikinci çağrı aynı hükmü verir", async () => {
    const iki = kayit(512, { uuid: "UIKI", metin: "Sentetik ikinci kayıt: tahliye taahhüdünün geçerliliği incelenmiştir." });
    const [BIRDE, IKIDE, YOKTA] = ["kira bedelinin tespiti", "tahliye taahhüdünün geçerliliği", "kıdem tazminatına hak kazanır"];
    const kur = (alinamayan: Record<string, CagriSonucu> = {}): Duzen => {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [gercek, iki, kayit(1)] });
      d.bekci.yanit("bedesten", "getir", async (istek) => {
        const id = (istek.govde as { document_id: string }).document_id;
        return alinamayan[id] ?? belgeYaniti(await belgeUret([gercek, iki, kayit(1)].find((k) => `B${k.uuid}` === id)!.metin));
      });
      return d;
    };
    /** Alıntıları (yalnız metinse `gercek`e ait) sorar: hükümler ve metni istenen kayıtlar. */
    const sor = async (d: Duzen, ...alintilar: (string | KararAtfi)[]) => {
      d.bekci.cagrilar.length = 0;
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: alintilar.map((a) => (typeof a === "string" ? atifOf(gercek, { alinti: a }) : a)) }));
      await Promise.all(d.arkaPlan);
      return { hukum: alintilar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).alinti_eslesir, sonuc(z, i).hata_kodu]), metinler: d.bekci.govdeler("bedesten", "getir").map((g) => (g as { document_id: string }).document_id), notlar: z.sorgu_yorumu.notlar };
    };
    const [VAR, YOK, ALINAMADI] = [[true, true, null], [true, false, "alinti_yok"], [true, "bilinmiyor", "metin_erisilemedi"]];
    const OBURUNDE = (kimlik: string) => `alıntı kararın kaynaktaki öbür kaydının metninde bulundu (${kimlik}); bağlantı o kaydın değildir`;

    expect(await sor(kur(), BIRDE)).toMatchObject({ hukum: [VAR], metinler: ["BU512"] });
    const d = kur();
    const ilk = await sor(d, IKIDE, BIRDE, YOKTA, YOKTA); // kayıt başına tek istek, okunan metni bütün atıflar paylaşır
    expect(ilk).toMatchObject({ hukum: [VAR, VAR, YOK, YOK], metinler: ["BU512", "BUIKI"] });
    expect(ilk.notlar.filter((n) => n.includes("öbür kaydının"))).toEqual([`atif_1: ${OBURUNDE("bedesten:BUIKI")}`]);
    const sonra = await sor(d, IKIDE, BIRDE, YOKTA);
    expect([aramalar(d), sonra.hukum, sonra.metinler.sort()]).toEqual([[], [VAR, VAR, YOK], ["BU512", "BUIKI"]]);

    // Bir kaydın metni alınamadıysa alıntı öbüründe yine bulunur; bulunmazsa "alıntı yok" denmez.
    const YOK404 = hata("http_404", "belge_servisi");
    expect(await sor(kur({ BU512: YOK404 }), IKIDE, YOKTA)).toMatchObject({ hukum: [VAR, ALINAMADI], metinler: ["BU512", "BUIKI"], notlar: expect.arrayContaining([`atif_1: ${OBURUNDE("bedesten:BUIKI")}`]) });
    const eksik = await sor(kur({ BUIKI: YOK404 }), BIRDE, YOKTA);
    expect(eksik.hukum).toEqual([VAR, ALINAMADI]);
    expect(eksik.notlar).toContain('atif_2: alıntı kararın okunan metninde yok ama kaynaktaki öbür kaydının metni alınamadı: "alıntı yok" denmedi');
    expect((await sor(kur({ BU512: YOK404, BUIKI: YOK404 }), YOKTA)).notlar).toContain("atif_1: karar metni alınamadı; alıntı denetlenemedi");

    // Hız sınırı: yalnız hükmü eksik kalan atıflar yeniden sorulur; sınır başka kararda dolduysa öbür kaydın metni istenmez.
    const YENIDEN = (atiflar: string) => `yanıt alınamayan atıflar: ${atiflar} (kaynağın hız sınırı doldu); bir dakika sonra yalnız bunları yeniden sorun`;
    const DOLU = hata("hiz_siniri", "jeton_yok");
    expect(await sor(kur({ BUIKI: DOLU }), BIRDE, YOKTA, YOKTA)).toMatchObject({ hukum: [VAR, ALINAMADI, ALINAMADI], metinler: ["BU512", "BUIKI"], notlar: expect.arrayContaining([YENIDEN("atif_2, atif_3")]) });
    const baskasi = await sor(kur({ BU1: DOLU }), BIRDE, atifOf(kayit(1), { alinti: YOKTA }), YOKTA);
    expect(baskasi).toMatchObject({ hukum: [VAR, ALINAMADI, ALINAMADI], metinler: ["BU512", "BU1"], notlar: expect.arrayContaining([YENIDEN("atif_2, atif_3")]) });

    // Metni canlıdan istenemeyen eş kimlikler (arşivin `korpus:` kaydı, kapalı kaynak, biçimsiz kimlik) "alıntı yok"u engellemez.
    const k = kur();
    await kunyeKaydet(k.ctx.env, [bedestenKunyesi(gercek, { es_kimlikler: ["korpus:yargitay:9", "yargitay:U9", "bedesten:biçimsiz kimlik"] })]);
    expect(await sor(k, YOKTA)).toMatchObject({ hukum: [YOK], metinler: ["BU512"] });
    // Künyenin kendi metni hiç istenemediyse (kimliği biçimsiz) öbür kayda bakıp "alıntı yok" denmez.
    const b = yeniDuzen(restKapali());
    dunya(b, { bedesten: [kayit(512, { uuid: "biçimsiz kimlik" }), iki] });
    expect(await sor(b, YOKTA)).toMatchObject({ hukum: [ALINAMADI], metinler: [] });
  });

  test("daire etiketi atıftakinden farklı yazılmış iki kayıt da tarihleri ayrıysa belirsizdir; uyuşmayan karar numarasında iki tarih de notta görünür", async () => {
    const etiketli = (uuid: string, tarih: string) => kayit(5440, { uuid, daire: "15. Daire Başkanlığı", esas: "2013/5440", karar: "2014/300", tarih });
    const d = yeniDuzen(restKapali());
    dunya(d, { danistay: [etiketli("U1", "2025-06-03"), etiketli("U2", "2025-09-09")] });
    const atif = (o: Partial<KararAtfi>) => atifOf(etiketli("U2", "2025-09-09"), { mahkeme: "Danıştay", daire: "15. Daire", ...o });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atif({ tarih: "2025-09-09" }), atif({ karar_no: "2014/301" })] }));
    expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).kunye_eslesir, sonuc(z, i).hata_kodu])).toEqual([["bilinmiyor", "bilinmiyor", null], [true, false, "kunye_uyusmaz"]]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("kayıtlı karar_no: 2014/300 (2025-06-03), 2014/300 (2025-09-09)");
  });

  test("iki kaynaktan biri düşse de öbürünün bulduğu künye geçerlidir (Yargıtay REST açılıp düşerse)", async () => {
    for (const [dusen, bulan] of [["yargitay", "bedesten"], ["bedesten", "yargitay"]] as const) {
      const d = yeniDuzen(); // Yargıtay REST açık
      dunya(d, { [bulan]: [gercek] });
      d.bekci.yanit(dusen, "ara", hata("tr_isci_cevrimdisi"));
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu], dusen).toEqual([true, true, null]);
      expect(kaynakDurumu(z, dusen)?.durum, dusen).toBe("erisilemedi");
    }
  });

  test("alıntılı atıfta tam künye araması düştüyse esas aramasındaki başka karar uyuşmazlık kanıtı değildir (düşen aramanın sebebi http_404 ya da indeks_yok olsa da)", async () => {
    for (const sebep of ["http_404", "indeks_yok", "zaman_asimi"] as const) {
      const d = yeniDuzen(restKapali());
      const baska = bedestenKunyesi(kayit(512, { uuid: "UEK", karar: "2025/700" }));
      d.bekci.yanit("bedesten", "ara", (istek) => ((istek.govde as Sayilar).karar_yil === undefined ? arama([baska]) : hata(sebep)));
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek, { alinti: "kira bedelinin tespiti" })] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu], sebep).toEqual(["bilinmiyor", "bilinmiyor", "kaynak_erisilemedi"]);
      expect(z.uyari, sebep).not.toContain("olumsuz_bulgu_var");
    }
  });

  test("toplam > dönen öğe: dar arama (esas + karar) eklenir ve sayfaya sığmayan kaydı bulur", async () => {
    const d = yeniDuzen(restKapali());
    kesikSayfa(d, baskaDaireler(50), 140, arama([bedestenKunyesi(gercek)]));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir]).toEqual([true, true]);
    expect(aramalar(d)).toHaveLength(2);
    expect(aramalar(d)).toEqual(expect.arrayContaining([GENIS, DAR]));
    await Promise.all(d.arkaPlan);
    expect(kvKimlikleri(d)).toEqual(["k:bedesten:BU512"]);
  });

  test("sayfa doluyken (toplam > dönen öğe) dar arama kesin boş olsa bile 'yok' DENMEZ", async () => {
    const d = yeniDuzen(restKapali());
    kesikSayfa(d, baskaDaireler(50), 140, arama([]));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "indeks_yok" });
  });

  test("sayfa doluyken künye uyuşmazlığı ancak dar arama yanıt verirse söylenir (kayıt görülmeyen sayfada olabilir)", async () => {
    const baskaKarar = kayit(512, { uuid: "UEK", karar: "2025/700" });
    const bos = yeniDuzen(restKapali());
    kesikSayfa(bos, [baskaKarar], 140, arama([]));
    expect(sonuc(gecerli(await kunyeDogrula(bos.ctx, { atiflar: [atifOf(gercek)] })), 0)).toMatchObject({ var: true, kunye_eslesir: false, hata_kodu: "kunye_uyusmaz" });
    const hatali = yeniDuzen(restKapali());
    kesikSayfa(hatali, [baskaKarar], 140, hata("zaman_asimi"));
    expect(sonuc(gecerli(await kunyeDogrula(hatali.ctx, { atiflar: [atifOf(gercek)] })), 0)).toMatchObject({ var: "bilinmiyor", kunye_eslesir: "bilinmiyor", hata_kodu: "kaynak_erisilemedi" });
  });

  test("aynı esas numaralı atıflar (başka karar no, başka daire) tek aramayı paylaşır; her biri kendi hükmünü alır", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [...baskaDaireler(3), gercek] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek), atifOf(gercek, { karar_no: "2025/9999" }), atifOf(gercek, { daire: "3. Hukuk Dairesi", karar_no: "2025/9998" })] }));
    expect([0, 1, 2].map((i) => sonuc(z, i).hata_kodu)).toEqual([null, "kunye_uyusmaz", "bulunamadi"]);
    expect(aramalar(d)).toEqual([GENIS]);
  });

  test("alıntılı atıf: kararGetir'in dar araması + en çok BİR esas araması; aynı karar tekrar aranmaz", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: baskaDaireler(3) });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek, { alinti: "kira bedelinin tespiti" }), atifOf(gercek, { alinti: "bedelinin tespiti uyuşmazlığı" }), atifOf(gercek)] }));
    expect([0, 1, 2].map((i) => sonuc(z, i).hata_kodu)).toEqual(["bulunamadi", "bulunamadi", "bulunamadi"]);
    expect(aramalar(d)).toHaveLength(2);
    expect(aramalar(d)).toEqual(expect.arrayContaining([GENIS, DAR]));

    // sayfa doluysa da dar arama yinelenmez: kararGetir onu zaten yaptı
    const dolu = yeniDuzen(restKapali());
    kesikSayfa(dolu, baskaDaireler(50), 140, arama([]));
    expect(sonuc(gecerli(await kunyeDogrula(dolu.ctx, { atiflar: [atifOf(gercek, { alinti: "kira bedelinin tespiti" })] })), 0)).toMatchObject({ var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi" });
    expect(aramalar(dolu)).toHaveLength(2);
  });

  test("kaynağın daire etiketi farklı yazılmışsa da aynı daire sayılır: «İdari …» = «İdare Dava Daireleri Kurulu», «Danıştay 15. Daire Başkanlığı» = «15. Daire»", async () => {
    for (const [etiket, daire] of [
      ["İdari Dava Daireleri Kurulu", "İDDK"],
      ["İdari Dava Daireleri Kurulu", "İdare Dava Daireleri Kurulu"],
      ["Danıştay 15. Daire Başkanlığı", "15. Daire"],
      ["Danıştay 15. Daire Başkanlığı", "Danıştay 15. Daire Başkanlığı"],
    ] as const) {
      const d = yeniDuzen(restKapali());
      const k = kayit(5440, { daire: etiket, esas: "2013/5440", karar: "2014/300" });
      dunya(d, { danistay: [k] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { mahkeme: "Danıştay", daire }), atifOf(k, { mahkeme: "Danıştay", daire, karar_no: "2014/301" })] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir], `${etiket} / ${daire}`).toEqual([true, true]);
      expect([sonuc(z, 1).var, sonuc(z, 1).hata_kodu], `${etiket} / ${daire}`).toEqual([true, "kunye_uyusmaz"]);
      expect(aramalar(d)).toHaveLength(1);
      // Alıntılı atıfta metin de bu kayıttan gelir (`uriyeUyar` aynı kuralı kullanır): tek arama, tek metin.
      const a = yeniDuzen(restKapali());
      dunya(a, { danistay: [k] });
      const alintili = gecerli(await kunyeDogrula(a.ctx, { atiflar: [atifOf(k, { mahkeme: "Danıştay", daire, alinti: k.metin.slice(0, 40) })] }));
      expect([sonuc(alintili, 0).alinti_eslesir, sonuc(alintili, 0).hata_kodu, a.bekci.sayi("bedesten")], `${etiket} / ${daire}`).toEqual([true, null, 2]);
    }
  });

  test("kayıttaki karar numarası okunamıyorsa (kaynakta «-» ya da boş) ne varlık ne uyuşmazlık KANITLANMIŞ sayılır: var ve kunye_eslesir bilinmiyor, eslesme_belirsiz", async () => {
    for (const karar_no of ["-", null]) {
      const d = yeniDuzen(restKapali());
      const k = kayit(5440, { daire: "15. Daire", esas: "2013/5440", karar: "2014/300", tarih: "2014-02-10" });
      d.bekci.yanit("bedesten", "ara", arama([{ ...danistayKunyesi(k), karar_no, tr_uri: null }]));
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { mahkeme: "Danıştay" })] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu], String(karar_no)).toEqual(["bilinmiyor", "bilinmiyor", null]);
      expect(z.uyari).toEqual(["eslesme_belirsiz"]);
      expect(z.agent_action_hint).toBe("proceed_with_caveat");
    }
  });

  test("dönen kayıt aranan esası taşımıyorsa (süzgeç uygulanmamış ya da numara okunamıyor) yanıt yokluk kanıtı değildir", async () => {
    for (const esas_no of ["2024/513", "2024 512 sayılı"]) {
      const d = yeniDuzen(restKapali());
      d.bekci.yanit("bedesten", "ara", arama([{ ...bedestenKunyesi(gercek), esas_no, tr_uri: null }]));
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(gercek)] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).hata_kodu], esas_no).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
      expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "ayristirma_kaymasi" });
    }
  });
});

describe("K1 (tur 4): karar numarası okunamayan kayıt atıftaki kararın yerine geçmez", () => {
  // Canlıdaki hâl: 15. Dairenin 2017/609 esasında iki kayıt var; ilki numarasız («-», 2017-09-25), öbürünün numarası 2018/6467 (tarihi burada temsilîdir).
  const asil = kayit(609, { uuid: "UASIL", daire: "15. Daire", esas: "2017/609", karar: "2018/6467", tarih: "2018-10-16" });
  const ALINTI = asil.metin.slice(0, 40);
  const numarasiz = (tarih: string | null, uuid = "UARA"): Kunye => ({ ...danistayKunyesi({ ...asil, uuid, tarih }), karar_no: "-", tr_uri: null });
  const uydurma = (o: Partial<KararAtfi> = {}): KararAtfi => atifOf(asil, { mahkeme: "Danıştay", karar_no: "2018/6468", ...o });
  const link = (uuid: string): string => `https://bedesten.invalid/ictihat/B${uuid}`;
  const [YANIT_YOK, UYUSMAZ, BELIRSIZ] = [
    ["bilinmiyor", "bilinmiyor", "bulunamadi", null],
    [true, false, "kunye_uyusmaz", link("UASIL")],
    (uuid: string, hata_kodu: string | null = null) => ["bilinmiyor", "bilinmiyor", hata_kodu, link(uuid)],
  ] as const;
  /** Bedesten gibi: karar numarası da sorulduysa yalnız onu taşıyan kayıt döner. */
  const sor = async (kayitlar: Kunye[], ...atiflar: KararAtfi[]) => {
    const d = yeniDuzen(restKapali());
    d.bekci.yanit("bedesten", "ara", (istek) => {
      const g = istek.govde as Sayilar;
      return arama(kayitlar.filter((k) => g.karar_yil === undefined || (k.tip === "karar" && k.karar_no === `${g.karar_yil}/${g.karar_sira}`)));
    });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar }));
    return { z, d, notlar: z.sorgu_yorumu.notlar.join("\n"), hukum: atiflar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).kunye_eslesir, sonuc(z, i).hata_kodu, sonuc(z, i).resmi_link]) };
  };

  test("numarasız kaydın tarihi atıftaki karar yılında değilse numarası okunan kayıt esastır: uydurma numara kunye_uyusmaz, bağlantı ve not doğru kaydı gösterir (alıntılı ve alıntısız)", async () => {
    for (const kayitlar of [[numarasiz("2017-09-25"), danistayKunyesi(asil)], [danistayKunyesi(asil), numarasiz("2017-09-25")]]) {
      for (const alinti of [undefined, ALINTI]) {
        const { z, hukum, notlar } = await sor(kayitlar, uydurma({ alinti }));
        expect(hukum).toEqual([UYUSMAZ]);
        expect(notlar).toContain("künye uyuşmuyor (atıf karar_no 2018/6468; kayıtlı karar_no: 2018/6467 (2018-10-16), numarası okunamayan kayıt (2017-09-25))");
        expect(z.uyari).toContain("olumsuz_bulgu_var");
      }
    }
    expect((await sor([numarasiz("2017-09-25"), danistayKunyesi(asil)], uydurma({ karar_no: "2018/6467" }))).hukum).toEqual([[true, true, null, link("UASIL")]]);
  });

  test("tarihi atıftaki karar yılında olan ya da tarihi de okunamayan numarasız kayıt aday kalır ama varlık kanıtı değildir: bilinmiyor + eslesme_belirsiz; not okunamayan alanı söyler, bağlantıyı atıftaki karar diye sunmaz", async () => {
    const DOGRULANMADI = "atıftaki karar olduğu doğrulanmadı, bağlantı başka bir karara (ör. ara karara) ait olabilir";
    for (const [tarih, okunamayan] of [["2018-03-01", "karar numarası okunamıyor (kayıt tarihi 2018-03-01)"], [null, "karar numarası ve tarihi okunamıyor"]] as const) {
      const tek = await sor([numarasiz(tarih)], uydurma());
      expect(tek.hukum, okunamayan).toEqual([BELIRSIZ("UARA")]);
      expect(tek.notlar).toContain(`atif_1: aynı esas no ve daireyle bulunan kaydın ${okunamayan}: ${DOGRULANMADI}`);
      expect(tek.notlar).not.toContain("aynı esasta kayıtlı");
      expect([tek.z.agent_action_hint, tek.z.uyari]).toEqual(["proceed_with_caveat", ["eslesme_belirsiz"]]);
      // Numarası okunan öbür kayıt da söylenir: uydurma numaranın doğrusu o olabilir.
      const iki = await sor([danistayKunyesi(asil), numarasiz("2017-09-25", "UESKI"), numarasiz(tarih)], uydurma());
      expect(iki.hukum, okunamayan).toEqual([BELIRSIZ("UARA")]);
      const [KAYITLI, SECKI] = ["aynı esasta kayıtlı karar_no: 2018/6467 (2018-10-16), numarası okunamayan kayıt (2017-09-25)", "kaynak Danıştay kararlarının yalnız küçük bir bölümünü içeriyor"];
      expect(iki.notlar).toContain(`${DOGRULANMADI}; ${KAYITLI}; 2018/6467 atıftakine bir yazım hatası kadar yakın: karar numarası yanlış yazılmış olabilir, ama verilen bağlantı başka bir kaydındır; ${SECKI}`);
      const uzak = await sor([danistayKunyesi(asil), numarasiz("2017-09-25", "UESKI"), numarasiz(tarih)], uydurma({ karar_no: "2018/9999" }));
      expect(uzak.notlar).toContain(`${DOGRULANMADI}; ${KAYITLI}; ${SECKI}`);
      // Adayın metni istenmez: alıntı denetlenmedi, «alıntı yok» denmez.
      const alintili = await sor([numarasiz(tarih)], uydurma({ alinti: ALINTI }));
      expect([alintili.hukum, alintili.d.bekci.sayi("bedesten", "getir")]).toEqual([[BELIRSIZ("UARA", "metin_erisilemedi")], 0]);
      expect(alintili.notlar).toContain("alıntı denetlenmedi: karar numarası okunamayan kaydın metni istenmedi");
    }
  });

  test("yalnız başka yılın numarasız kaydı varsa ne «uyuşmuyor» ne «yok» denir: bilinmiyor + bulunamadi, bağlantı verilmez (Yargıtay'da da)", async () => {
    for (const alinti of [undefined, ALINTI]) {
      const { z, hukum, notlar } = await sor([numarasiz("2017-09-25")], uydurma({ alinti }));
      expect(hukum).toEqual([YANIT_YOK]);
      expect(notlar).toContain("aynı esasta yalnız karar numarası okunamayan ve tarihi atıfla uyuşmayan kayıt var (2017-09-25): başka bir karar (ör. ara karar) olabilir, bu yüzden \"yok\" da \"uyuşmuyor\" da denmedi");
      expect([z.agent_action_hint, z.uyari.includes("olumsuz_bulgu_var")]).toEqual(["proceed_with_caveat", false]);
    }
    const yargitay = kayit(512, { uuid: "UYIL", tarih: "2024-06-03" });
    expect((await sor([{ ...bedestenKunyesi(yargitay), karar_no: "-", tr_uri: null }], atifOf(yargitay))).hukum).toEqual([YANIT_YOK]);
  });

  test("atıf tarih veriyorsa numarasız kayıt o günle karşılaştırılır; aynı karara tarihi farklı iki atıf kendi hükmünü alır", async () => {
    const atiflar = [uydurma({ tarih: "2018-10-16" }), uydurma({ tarih: "2018-03-01" }), uydurma()];
    expect((await sor([numarasiz("2018-03-01")], ...atiflar)).hukum).toEqual([YANIT_YOK, BELIRSIZ("UARA"), BELIRSIZ("UARA")]);
    expect((await sor([numarasiz("2018-03-01"), danistayKunyesi(asil)], ...atiflar)).hukum).toEqual([UYUSMAZ, BELIRSIZ("UARA"), BELIRSIZ("UARA")]);
    // Atıftaki gün kayıttakiyle aynıysa numaranın yılı aranmaz: gün daha kesin bir eşleşmedir.
    expect((await sor([numarasiz("2017-12-28")], uydurma({ tarih: "2017-12-28" }))).hukum).toEqual([BELIRSIZ("UARA")]);
    // Tarihi tutan aday, kaynağın önce verdiği tarihsiz adaydan öndedir (gün de yıl da).
    expect((await sor([numarasiz(null, "UTARIHSIZ"), numarasiz("2018-03-01")], uydurma({ tarih: "2018-03-01" }), uydurma())).hukum).toEqual([BELIRSIZ("UARA"), BELIRSIZ("UARA")]);
  });
});

describe("E3: olumsuz hüküm kaynağın kapsamına bağlıdır", () => {
  const UYARI = "yayımlanmamış karar olabilir; kaynağını göstermeden kullanmayın";
  /** Kaynakta karşılığı olmayan atıf; Bedesten sağlıklı ve kesin boş. `bugun`: çağrının günü (varsayılan 2026-12-19). */
  const uydurma = async (o: Partial<KararAtfi>, kayitlar: { bedesten?: Kayit[]; danistay?: Kayit[] } = {}, bugun?: string) => {
    const d = yeniDuzen(restKapali());
    if (bugun !== undefined) d.saat.now = Date.parse(bugun.includes("T") ? bugun : `${bugun}T12:00:00+03:00`);
    dunya(d, kayitlar);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(512), o)] }));
    return { z, s: sonuc(z, 0), notlar: z.sorgu_yorumu.notlar.join("\n") };
  };

  test("eşikler: Yargıtay 2013 (2010 ve 2011 kararlarının yedide biri, 2012'nin %3'ü kaynakta yok), Danıştay hiçbir yıl", () => {
    expect(cekirdek.KAPSAM_YILI).toEqual({ Yargıtay: 2013, Danıştay: null });
  });

  test("Yargıtay, karar yılı ≥ 2013: sağlıklı kaynağın kesin boş yanıtı yokluk kanıtıdır → var:false + bulunamadi", async () => {
    for (const karar_no of ["2013/1", "2019/331", "2025/8666"]) {
      const { z, s, notlar } = await uydurma({ karar_no });
      expect([s.var, s.kunye_eslesir, s.hata_kodu], karar_no).toEqual([false, "bilinmiyor", "bulunamadi"]);
      expect(notlar, karar_no).toContain(UYARI);
      expect(z.uyari, karar_no).toContain("olumsuz_bulgu_var");
      expect(z.agent_action_hint, karar_no).toBe("proceed_with_caveat");
    }
  });

  test("Yargıtay, karar yılı < 2013 (1981 esaslı Genel Kurul kararı dahil): kaynağa bakıldı, kayıt yok, ama 'yok' denmez → bilinmiyor + bulunamadi", async () => {
    for (const o of [
      { karar_no: "2012/9999" },
      { daire: "4. Hukuk Dairesi", esas_no: "2010/1234", karar_no: "2011/5678" }, // I-6
      { karar_no: "2010/428" },
      { karar_no: "2009/9999" },
      { daire: "Hukuk Genel Kurulu", esas_no: "1981/533", karar_no: "1983/803" },
    ]) {
      const { z, s, notlar } = await uydurma(o);
      expect([s.var, s.kunye_eslesir, s.hata_kodu], o.karar_no).toEqual(["bilinmiyor", "bilinmiyor", "bulunamadi"]);
      expect(notlar, o.karar_no).toContain("2013 öncesi Yargıtay kararlarını tam içermiyor");
      expect(notlar, o.karar_no).toContain(UYARI);
      // kaynak erişilemedi DEĞİL: kaynak yanıt verdi, durumu sağlıklı, kesin olumsuz bulgu uyarısı yok; ipucu yine temkinli
      expect(notlar, o.karar_no).not.toMatch(/erişilemedi/);
      expect(kaynakDurumu(z, "bedesten")?.durum, o.karar_no).toBe("tamam");
      expect(z.uyari, o.karar_no).not.toContain("olumsuz_bulgu_var");
      expect(z.agent_action_hint, o.karar_no).toBe("proceed_with_caveat");
    }
  });

  test("Yargıtay'ın yeni kararı: kaynak son altı ayı eksik taşır, 180 günden yeni karara 'yok' denmez → bilinmiyor + bulunamadi", async () => {
    expect(cekirdek.YAYIM_GECIKMESI_GUN).toBe(180);
    const NOT = "kaynak yeni kararları aylar sonra tamamlıyor (180 günden yeni karar eksik olabilir)";
    const BUGUN = "2026-12-19"; // 180 gün öncesi 2026-06-22
    for (const [o, bugun, beklenen] of [
      [{ karar_no: "2026/10989" }, BUGUN, "bilinmiyor"], // tarih yok: karar yılının son günü sayılır
      [{ karar_no: "2026/10989", tarih: "2026-12-01" }, BUGUN, "bilinmiyor"],
      [{ karar_no: "2026/10989", tarih: "2026-06-23" }, BUGUN, "bilinmiyor"],
      [{ karar_no: "2026/10989", tarih: "2026-06-22" }, BUGUN, false],
      [{ karar_no: "2026/10989", tarih: "2026-06-22" }, "2026-12-18T23:59:59+03:00", "bilinmiyor"], // gün İstanbul saatiyle sayılır
      [{ karar_no: "2026/10989", tarih: "2026-06-22" }, "2026-12-19T00:00:00+03:00", false],
      [{ karar_no: "2026/10989", tarih: "2026-01-15" }, BUGUN, false],
      [{ karar_no: "2026/10989", tarih: "2019-05-05" }, BUGUN, "bilinmiyor"], // tarih numaranın yılına uymuyor: karar 2026'nın herhangi bir gününden olabilir
      [{ karar_no: "2025/8666", tarih: "2026-11-01" }, BUGUN, false],
      [{ karar_no: "2025/8666" }, "2026-06-28", "bilinmiyor"], // 2025'in son günü 179 gün önce
      [{ karar_no: "2025/8666" }, "2026-06-29", false],
      [{ karar_no: "2027/15" }, BUGUN, false], // yılı henüz gelmedi: yayım beklemez, böyle bir karar olamaz
    ] as const) {
      const { z, s, notlar } = await uydurma(o, {}, bugun);
      const ad = `${JSON.stringify(o)} ${bugun}`;
      expect([s.var, s.kunye_eslesir, s.hata_kodu], ad).toEqual([beklenen, "bilinmiyor", "bulunamadi"]);
      expect(notlar.includes(NOT), ad).toBe(beklenen === "bilinmiyor");
      expect(notlar, ad).toContain(UYARI);
      expect(z.uyari.includes("olumsuz_bulgu_var"), ad).toBe(beklenen === false);
      expect(z.agent_action_hint, ad).toBe("proceed_with_caveat");
    }
    // Kaynakta olan yeni karar her zamanki hükmü alır.
    const yeni = kayit(6327, { esas: "2026/6327", karar: "2026/10989", tarih: "2026-11-12" });
    expect((await uydurma({ esas_no: yeni.esas, karar_no: yeni.karar }, { bedesten: [yeni] })).s).toMatchObject({ var: true, kunye_eslesir: true, hata_kodu: null });
  });

  test("«uyuşmuyor» notu atıftaki kararın kaynakta olmayabileceğini, kaynağın eksiği biliniyorsa nedeniyle söyler (ajan numarayı kayıttakiyle düzeltmesin); hüküm değişmez", async () => {
    const HIC = "; kaynak bu kararı hiç taşımıyor olabilir, kayıttaki öbür karar odur sanılmasın";
    const YENI = "kaynak yeni kararları aylar sonra tamamlıyor (180 günden yeni karar eksik olabilir)";
    const SECKI = "kaynak Danıştay kararlarının yalnız küçük bir bölümünü içeriyor";
    const DANISTAY = { mahkeme: "Danıştay", daire: "6. Daire" } as const;
    // Aynı esasta bozmadan önceki ve sonraki iki karar olabilir; kaynak yalnız ilkini taşıyor.
    const KAYITLI = { esas: "2005/6327", karar: "2008/700", tarih: "2008-06-03" };
    const kayitlar = { bedesten: [kayit(6327, KAYITLI)], danistay: [kayit(6328, { ...KAYITLI, daire: "6. Daire" })] };
    const YAKIN = "; 2008/700 atıftakine bir yazım hatası kadar yakın: karar numarası yanlış yazılmış olabilir";
    for (const [o, neden, yakin = ""] of [
      [{ karar_no: "2012/9999" }, "kaynak 2013 öncesi Yargıtay kararlarını tam içermiyor"],
      [{ karar_no: "2013/1" }, null, HIC],
      [{ karar_no: "2025/701" }, null, HIC],
      [{ karar_no: "2026/10989", tarih: "2026-06-22" }, null, HIC], // 180 gün doldu
      [{ karar_no: "2025/701", tarih: KAYITLI.tarih }, null], // günü tutuyor: yanlış yazılan karar numarasıdır
      [{ karar_no: "2026/10989", tarih: "2026-06-23" }, YENI],
      [{ karar_no: "2026/10989" }, YENI], // tarih yok: 2026'nın son günü sayılır
      [{ karar_no: "2027/15" }, null], // yılı henüz gelmedi: böyle bir karar olamaz
      [{ ...DANISTAY, karar_no: "2009/474" }, SECKI],
      [{ ...DANISTAY, karar_no: "2018/7936" }, SECKI],
      [{ ...DANISTAY, karar_no: "2026/10989" }, SECKI],
      // Karar numarası kayıttakine yakınsa iki söz de yazılır: biri öbürünü susturmaz.
      [{ ...DANISTAY, karar_no: "2008/701" }, SECKI, YAKIN],
      [{ karar_no: "2008/70" }, "kaynak 2013 öncesi Yargıtay kararlarını tam içermiyor", YAKIN],
    ] as [Partial<KararAtfi>, string | null, string?][]) {
      const { z, s, notlar } = await uydurma({ esas_no: KAYITLI.esas, ...o }, kayitlar, "2026-12-19");
      const ad = JSON.stringify(o);
      expect([s.var, s.kunye_eslesir, s.hata_kodu, z.uyari], ad).toEqual([true, false, "kunye_uyusmaz", ["olumsuz_bulgu_var"]]);
      expect(notlar, ad).toContain(`kayıtlı karar_no: 2008/700 (2008-06-03))${yakin}${neden === null ? "" : `; ${neden}: atıftaki karar kaynakta olmayabilir, kayıttaki öbür karar odur sanılmasın`}\n`);
    }
  });

  test("Danıştay: kaynak küçük bir seçkidir, hiçbir yılda 'yok' denmez (gerçek 14 atfın 12'si kaynakta yok)", async () => {
    for (const karar_no of ["2006/474", "2018/7936", "2025/300"]) {
      const { z, s, notlar } = await uydurma({ mahkeme: "Danıştay", daire: "13. Daire", karar_no });
      expect([s.var, s.hata_kodu], karar_no).toEqual(["bilinmiyor", "bulunamadi"]);
      expect(notlar, karar_no).toContain("Danıştay kararlarının yalnız küçük bir bölümünü içeriyor");
      expect(notlar, karar_no).toContain(UYARI);
      expect(z.uyari, karar_no).not.toContain("olumsuz_bulgu_var");
    }
  });

  test("I-7: mahkemenin bilinen dairesi ya da kurulu olmayan adla «yok» denmez (BAM kararını soran «Yargıtay» yazmak zorunda) → bilinmiyor + eslesme_belirsiz", async () => {
    const DANISTAY = { mahkeme: "Danıştay" } as const;
    for (const o of [
      { daire: "İdare Dava Daireleri Kurulu", esas_no: "2019/857", karar_no: "2019/6576" }, // gerçek karar, Danıştay'ın kurulu
      { daire: "Ankara BAM 9. Hukuk Dairesi", esas_no: "2022/100", karar_no: "2023/200" },
      { daire: "45. Hukuk Dairesi", karar_no: "2023/200" }, // Yargıtay'da en yüksek daire 23'tü; BAM'larda 59'a kadar çıkıyor
      { daire: "24. Ceza Dairesi", karar_no: "2023/200" },
      { daire: "9. Daire", karar_no: "2023/200" }, // hukuk mu ceza mı yazmıyor
      { daire: "İçtihadı Birleştirme Büyük Genel Kurulu", esas_no: "2021/2", karar_no: "2023/1" },
      { daire: "Ceza Daireleri Başkanlar Kurulu", karar_no: "2023/1" }, // kaynakta karar döndürdüğü görülmedi
      { ...DANISTAY, daire: "9. Hukuk Dairesi", karar_no: "2023/200" },
      { ...DANISTAY, daire: "18. Daire", karar_no: "2023/200" },
    ]) {
      const { z, s, notlar } = await uydurma(o);
      expect([s.var, s.kunye_eslesir, s.hata_kodu, z.uyari], o.daire).toEqual(["bilinmiyor", "bilinmiyor", null, ["eslesme_belirsiz"]]);
      expect(notlar, o.daire).toContain(`atif_1: kaynağa bakıldı, kayıt yok; ama daire adı tanınmadı ya da bu mahkemenin değil ("${o.daire}"; BAM kararları aranmaz): "yok" denmedi, mahkemeyi ve daireyi denetleyin`);
      expect(z.agent_action_hint, o.daire).toBe("proceed_with_caveat");
    }
    for (const daire of ["9. HD", "Yargıtay 23. Hukuk Dairesi", "23. Ceza Dairesi", "HGK", "Ceza Genel Kurulu"]) {
      expect((await uydurma({ daire })).s, daire).toMatchObject({ var: false, hata_kodu: "bulunamadi" });
    }
    for (const daire of ["17. Daire", "İDDK", "Vergi Dava Daireleri Kurulu", "Danıştay 15. Daire Başkanlığı"]) { // sonuncusu kaynağın kendi etiketi
      expect((await uydurma({ ...DANISTAY, daire })).s, daire).toMatchObject({ var: "bilinmiyor", hata_kodu: "bulunamadi" });
    }
    // Kaynak kaydı bu adla taşıyorsa hüküm her zamanki gibidir.
    const kurul = kayit(2, { daire: "İçtihadı Birleştirme Büyük Genel Kurulu", esas: "2021/2", karar: "2023/1", tarih: "2023-02-10" });
    const [ayni, baska] = [atifOf(kurul), atifOf(kurul, { karar_no: "2023/7" })];
    expect((await uydurma(ayni, { bedesten: [kurul] })).s).toMatchObject({ var: true, kunye_eslesir: true, hata_kodu: null });
    expect((await uydurma(baska, { bedesten: [kurul] })).s).toMatchObject({ var: true, kunye_eslesir: false, hata_kodu: "kunye_uyusmaz" });
  });

  test("araç açıklaması kuralı söyler: Yargıtay eşiği ve yayım gecikmesi sabitlerden, Danıştay'da 'yok' denmez", () => {
    expect(KUNYE_DOGRULA_TANIMI.description).toContain(
      `Yargıtay kararı 2013 ya da sonrasına ait ve en az ${cekirdek.YAYIM_GECIKMESI_GUN} günlükse var=false; daha eskisinde, daha yenisinde ve Danıştay'da kaynak eksik olduğundan var="bilinmiyor"`,
    );
  });

  // Açıklama 2.048 karaktere sığar (Kit Görev 5): ayrıntının bir kısmı alan açıklamalarındadır. Önbellek yaşını (M-7) ve arşive bakılamadığını (I-8) yalnız yanıtın notu söyler.
  test("araç ve alan açıklamaları tur 2 ve 3'ün kurallarını söyler, uzunluk bütçesini aşmaz", () => {
    const a = String(KUNYE_DOGRULA_TANIMI.description);
    const alinti = String(KararAtfi.shape.alinti.description);
    expect(alinti).toContain("Sonuç alıntının metinde geçtiğini gösterir, bağlamını göstermez."); // I-3
    expect(a).toContain("Anayasa Mahkemesi iptali"); // I-2
    expect(a).toContain("hangi atıfların ne zaman yeniden sorulacağını"); // M-6: süre sabit değildir (bir ya da iki dakika), notta yazar
    expect(a).not.toMatch(/bir dakika sonra/);
    expect(a).toContain('Ek, geçici ve mükerrer madde adıyla sorulur: "geçici 3". '); // M-9
    expect(a).toContain('harfli, ek ya da geçici madde ve kaynakta olmayan kanun "bilinmiyor"dur'); // Tur 5 H1: bulunmayan önekli maddeye «yok» denmez
    expect(cekirdek.KunyeDogrulaGirdisi.shape.atiflar.description).toContain('tanınmayan adla (BAM, İBK) "yok" denmez'); // I-7
    expect(cekirdek.KunyeDogrulaGirdisi.shape.atiflar.description).toContain("Kanun atfının sonucunda alinti, bulunan maddenin ya da fıkranın sözüdür (en çok 300 karakter)");
    expect(a).not.toContain("Arşiv hatası sonucu bozmaz");
    expect(a).toContain("Metinden ayıklanan atıfta atif.metindeki çıkarıldığı sözü gösterir; söz başka bir kanunu ya da mahkemeyi anlatıyorsa sonuca güvenmeyin.");
    // Bu cümleye yer açmak için çıkan ayrıntı alanın kendi açıklamasında durur (ajan ikisini birlikte okur).
    expect(alinti).toMatch(/sırayla aranır; büyük-küçük harf, Türkçe harf .* noktalama, boşluk ve tırnak biçimi yok sayılır\. .* art arda üç sözcük/);
    expect([...a].length).toBeLessThanOrEqual(2_048); // eski istemci sonrasını keser, açıklama her oturumda bağlama girer: uzatan başka yerden kısaltır
  });

  test("ölçüt KARAR yılıdır, esas yılı değil", async () => {
    expect((await uydurma({ esas_no: "2011/9158", karar_no: "2013/428" })).s).toMatchObject({ var: false, hata_kodu: "bulunamadi" });
    expect((await uydurma({ esas_no: "2011/9158", karar_no: "2012/428" })).s).toMatchObject({ var: "bilinmiyor", hata_kodu: "bulunamadi" });
  });

  test("kapsam yalnız yokluğu etkiler: kayıt varsa eski yılda ve Danıştay'da da bulunur ya da kunye_uyusmaz olur", async () => {
    const eski = kayit(9158, { esas: "2008/9158", karar: "2009/428", tarih: "2009-02-10" });
    expect((await uydurma({ esas_no: eski.esas, karar_no: eski.karar }, { bedesten: [eski] })).s).toMatchObject({ var: true, kunye_eslesir: true });
    const farkli = await uydurma({ esas_no: eski.esas, karar_no: "2009/429" }, { bedesten: [eski] });
    expect(farkli.s).toMatchObject({ var: true, kunye_eslesir: false, hata_kodu: "kunye_uyusmaz" });
    expect(farkli.notlar).toContain("2009/428 (2009-02-10)");
    const dk = kayit(75, { daire: "13. Daire", esas: "2005/75", karar: "2006/474" });
    expect((await uydurma({ mahkeme: "Danıştay", daire: dk.daire, esas_no: dk.esas, karar_no: "2006/475" }, { danistay: [dk] })).s).toMatchObject({ var: true, hata_kodu: "kunye_uyusmaz" });
  });
});

// ===========================================================================================================================
// doğrulama — bütçe
// ===========================================================================================================================

describe("bütçe", () => {
  test("zaman bütçesi dolunca kalan atıflar butce_asildi olur ve kaynağa gidilmez", async () => {
    const d = yeniDuzen();
    const kayitlar = Array.from({ length: 6 }, (_, i) => kayit(200 + i));
    dunya(d, { yargitay: kayitlar });
    d.bekci.kovaSuresi = { yargitay: 40_000 }; // her Yargıtay çağrısı sanal saati 40 sn ilerletir (alıntısız atıf: tek künye araması)
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: kayitlar.map((k) => atifOf(k)) }));
    expect(z.sonuclar).toHaveLength(6);
    expect(sonuc(z, 0).var).toBe(true);
    const hatalar = z.sonuclar.map((_, i) => sonuc(z, i).hata_kodu);
    expect(hatalar.slice(2)).toEqual(["butce_asildi", "butce_asildi", "butce_asildi", "butce_asildi"]);
    expect(sonuc(z, 5).var).toBe("bilinmiyor");
    // kalan atıflar için bekçiye hiç gidilmedi
    expect(d.bekci.govdeler("yargitay", "ara").some((g) => (g["esas_sira"] as number) >= 203)).toBe(false);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("takılan kaynak 50 sn bütçesini doldurur: butce_asildi; zamanlayıcı sızmaz", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("yargitay", "ara", () => askida()).yanit("bedesten", "ara", () => askida());
    d.bekci.yanit("bedesten", "mevzuat_ara", () => askida());
    const bekleyen = kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1)), atifOf(kayit(2)), { tur: "kanun", no: "6698", madde: "5" }] });
    await gercekBekle(20);
    await d.saat.ilerle(50_001);
    const z = gecerli(await bekleyen);
    expect(z.sonuclar).toHaveLength(3);
    for (let i = 0; i < 3; i++) expect([i, sonuc(z, i).var, sonuc(z, i).hata_kodu]).toEqual([i, "bilinmiyor", "butce_asildi"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(d.saat.bekleyen).toBe(0);
  });

  test("süre dolduğunda yanıtı beklenen kaynak erişilemedi yazılır; not nedeni süre olarak söyler", async () => {
    const d = yeniDuzen(restKapali());
    d.bekci.yanit("bedesten", "ara", () => askida()).yanit("bedesten", "mevzuat_ara", () => askida());
    const bekleyen = kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1)), atifOf(kayit(2))] });
    await gercekBekle(20);
    await d.saat.ilerle(50_001);
    const z = gecerli(await bekleyen);
    expect(z.kaynaklar_durumu).toEqual([{ kaynak: "bedesten", durum: "erisilemedi", sebep: "zaman_asimi", toplam: null }]);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("yeniden sorun"))).toEqual(["yanıt alınamayan atıflar: atif_1, atif_2 (butce_asildi: çağrının 50 sn süresi doldu); bir dakika sonra yalnız bunları yeniden sorun"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("süre bitince işlenemeyen atıflar tek notta numarasıyla sayılır; işlenenler listeye girmez", async () => {
    const d = yeniDuzen(restKapali());
    const kayitlar = Array.from({ length: 5 }, (_, i) => kayit(200 + i));
    dunya(d, { bedesten: kayitlar });
    d.bekci.kovaSuresi = { bedesten: 24_000 };
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: kayitlar.map((k) => atifOf(k)) }));
    expect(z.sonuclar.map((_, i) => sonuc(z, i).hata_kodu)).toEqual([null, null, null, "butce_asildi", "butce_asildi"]);
    const yeniden = z.sorgu_yorumu.notlar.filter((n) => n.includes("yeniden sorun"));
    expect(yeniden).toEqual(["yanıt alınamayan atıflar: atif_4, atif_5 (butce_asildi: çağrının 50 sn süresi doldu); bir dakika sonra yalnız bunları yeniden sorun"]);
  });

  test("süre dolarken kaynak hatasıyla dönen atıf butce_asildi alır ve yeniden sorulacaklar listesine girer; süre dolarken tamamlanan hüküm kalır", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [kayit(1)] });
    const normal = d.bekci.yanitlar.get("bedesten/ara")!;
    d.bekci.yanit("bedesten", "ara", (istek, kova) => {
      d.saat.now += 50_001; // araç süresi bu çağrı sürerken dolar
      return (istek.govde as Sayilar).esas_sira === 1 ? normal(istek, kova) : hata("zaman_asimi");
    });
    const dusen = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(2))] }));
    expect([sonuc(dusen, 0).var, sonuc(dusen, 0).hata_kodu]).toEqual(["bilinmiyor", "butce_asildi"]);
    expect(dusen.sorgu_yorumu.notlar.filter((n) => n.includes("yeniden sorun"))).toEqual([expect.stringContaining("yanıt alınamayan atıflar: atif_1 (butce_asildi")]);
    const tamamlanan = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1))] }));
    expect([sonuc(tamamlanan, 0).var, sonuc(tamamlanan, 0).hata_kodu]).toEqual([true, null]);
  });

  test("I2: bütçe kaybedilince terk edilen kararGetir zinciri yanıttan SONRA bekçiye yeni RPC göndermez", async () => {
    const d = yeniDuzen();
    const k1 = kayit(1);
    const k2 = kayit(2);
    dunya(d, { yargitay: [k1, k2], bedesten: [k1, k2] });
    const normal = d.bekci.yanitlar.get("yargitay/ara")!;
    let kapiyiAc: () => void = () => undefined;
    const kapi = new Promise<void>((coz) => (kapiyiAc = coz));
    d.bekci.yanit("yargitay", "ara", async (istek, kova) => {
      const sira = (istek.govde as { esas_sira?: number }).esas_sira;
      if (sira === 1) d.saat.now += 40_000; // 1. atıf 40 sn sürer: 2. atfın kendi 50 sn'lik kararGetir bütçesi t=40'ta başlar (t=90'da biter)
      if (sira === 2) await kapi; // 2. atfın Yargıtay araması takılır
      return normal(istek, kova);
    });
    const bekleyen = kunyeDogrula(d.ctx, { atiflar: [atifOf(k1, { alinti: "kira bedelinin tespiti" }), atifOf(k2, { alinti: "kira bedelinin tespiti" })] });
    for (let i = 0; i < 200 && !d.bekci.govdeler("yargitay", "ara").some((g) => g["esas_sira"] === 2); i++) await gercekBekle(5); // 2. atıf takıldı
    await d.saat.ilerle(10_001); // t=50,001: paylaşılan 50 sn'lik bütçe doldu, kararGetir'in kendi bütçesi (t=90) hâlâ açık
    const z = gecerli(await bekleyen);
    expect([sonuc(z, 0).var, sonuc(z, 0).alinti_eslesir]).toEqual([true, true]);
    expect([sonuc(z, 1).var, sonuc(z, 1).hata_kodu]).toEqual(["bilinmiyor", "butce_asildi"]);

    const yanitSonrasi = d.bekci.cagrilar.length;
    kapiyiAc(); // takılan çağrı yanıttan sonra döner: zincir devam etmek ister
    await gercekBekle(60);
    expect(d.bekci.cagrilar.length).toBe(yanitSonrasi); // yanıt sonrası hiçbir bekçi RPC'si gitmedi
    expect(d.bekci.govdeler("yargitay", "getir").map((g) => g["uuid"])).toEqual(["U1"]); // 2. karar için metin çekimi YOK
    expect(d.bekci.govdeler("bedesten", "getir")).toEqual([]);
    expect(d.saat.bekleyen).toBe(0);
  });

  test("atıf yoksa bütçe zamanlayıcısı hiç kurulmaz", async () => {
    const d = yeniDuzen();
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Bu metinde hiçbir atıf yok." }));
    expect(d.saat.kurulan).toBe(0);
    expect(d.bekci.cagrilar).toEqual([]);
    expect([z.durum, z.toplam, z.sonuclar]).toEqual(["sonuc_yok", 0, []]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("tanınan biçimler metin alanının açıklamasındadır"); // yazım örnekleri orada
  });
});

// ===========================================================================================================================
// doğrulama — işleme sırası ve kaynağın hız sınırı (şerit E: E5)
// ===========================================================================================================================

describe("E5: ucuz iş önce", () => {
  const JETON_YOK = hata("hiz_siniri", "jeton_yok");
  /** Kaynağa giden işlemlerin sırası. Atıflar tek tek işlenir (bir atfın parçaları eşzamanlıdır); burada tek kaynak açık olduğundan sıra belirlidir. */
  const islemler = (d: Duzen): string[] => d.bekci.cagrilar.map((c) => c.istek.islem);
  const aranan = (d: Duzen): unknown[] => d.bekci.govdeler("bedesten", "ara").map((g) => g["esas_sira"]);
  const kanunlar = (d: Duzen) =>
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => arama([bedestenMevzuat(`M${(istek.govde as { mevzuat_no: string }).mevzuat_no}`, (istek.govde as { mevzuat_no: string }).mevzuat_no, "Kanun")]))
      .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret("MADDE 5 – Sentetik hüküm.")));
  /** İlk `n` karar isteği yanıtlanır, sonrakiler bekçiden `yanit` alır. */
  const nSonraDolu = (d: Duzen, n: number, islem: "ara" | "getir", yanit: CagriSonucu): void => {
    const normal = d.bekci.yanitlar.get(`bedesten/${islem}`)!;
    let sayac = 0;
    d.bekci.yanit("bedesten", islem, (istek, kova) => (++sayac > n ? yanit : normal(istek, kova)));
  };
  const yenidenNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("yeniden sorun"));

  test("6 karar + 6 kanun karışık: sonuçlar girdi sırasında; bütün mevzuat işlemleri ilk karar aramasından önce", async () => {
    const d = yeniDuzen(restKapali());
    const kayitlar = Array.from({ length: 6 }, (_, i) => kayit(300 + i));
    dunya(d, { bedesten: kayitlar });
    kanunlar(d);
    const nolar = ["6098", "4721", "6102", "6100", "5271", "5237"];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: kayitlar.flatMap((k, i) => [atifOf(k), { tur: "kanun" as const, no: nolar[i]!, madde: "5" }]) }));
    expect(z.sonuclar.map((_, i) => (sonuc(z, i).atif as { esas_no?: string; no?: string }).esas_no ?? (sonuc(z, i).atif as { no?: string }).no)).toEqual(kayitlar.flatMap((k, i) => [k.esas, nolar[i]]));
    expect(z.sonuclar.every((_, i) => sonuc(z, i).var === true)).toBe(true);
    expect(islemler(d)).toEqual([...Array.from({ length: 6 }, () => ["mevzuat_ara", "mevzuat_metni"]).flat(), ...Array(6).fill("ara")]);
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(yenidenNotlari(z)).toEqual([]);
  });

  test("alıntısız karar alıntılıdan önce aranır (metin ve arama aynı sınırı harcar); aynı karar hem alıntılı hem alıntısızsa bir kez aranır, metin bir kez çekilir", async () => {
    const d = yeniDuzen(restKapali());
    const [a, b] = [kayit(1), kayit(2)];
    dunya(d, { bedesten: [a, b] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(a), atifOf(a, { alinti: "kira bedelinin tespiti" }), atifOf(b)] }));
    expect([0, 1, 2].map((i) => [sonuc(z, i).var, sonuc(z, i).alinti_eslesir])).toEqual([[true, "bilinmiyor"], [true, true], [true, "bilinmiyor"]]);
    expect(aranan(d)).toEqual([2, 1]);
    expect(islemler(d)).toEqual(["ara", "ara", "getir"]);
  });

  test("bekçi hiz_siniri dönünce kalan karar aramaları HİÇ gönderilmez; kalanlar bugünkü kodu alır, tek not hangilerinin yeniden sorulacağını söyler", async () => {
    // Bekçinin kendi reddinde yer bir dakikada açılır; kaynağın 429'u devreyi en az iki dakika açık tutar.
    for (const [yanit, sure] of [[JETON_YOK, "bir"], [hata("hiz_siniri", "kuyruk_dolu"), "bir"], [hata("hiz_siniri"), "iki"], [hata("hiz_siniri", "http_429"), "iki"]] as const) {
      const d = yeniDuzen(restKapali());
      const kayitlar = Array.from({ length: 6 }, (_, i) => kayit(300 + i));
      dunya(d, { bedesten: kayitlar });
      nSonraDolu(d, 3, "ara", yanit);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: kayitlar.map((k) => atifOf(k)) }));
      expect(z.sonuclar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu])).toEqual([[true, null], [true, null], [true, null], ...Array(3).fill(["bilinmiyor", "kaynak_erisilemedi"])]);
      expect(aranan(d)).toEqual([300, 301, 302, 303]); // 304 ve 305 bekçiye gitmedi
      expect(yenidenNotlari(z)).toEqual([`yanıt alınamayan atıflar: atif_4, atif_5, atif_6 (kaynağın hız sınırı doldu); ${sure} dakika sonra yalnız bunları yeniden sorun`]);
      expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "hiz_siniri" });
      expect(z.agent_action_hint).toBe("proceed_with_caveat");
    }
  });

  test("hız sınırından sonra kaynağa gitmeden çözülebilen atıf yine hüküm alır: aynı esasın paylaşılan araması, önbellekteki künye", async () => {
    const d = yeniDuzen(restKapali());
    const [a, b, onbellekte] = [kayit(1), kayit(2), kayit(3)];
    dunya(d, { bedesten: [a, b, onbellekte] });
    await kunyeDogrula(d.ctx, { atiflar: [atifOf(onbellekte)] });
    await Promise.all(d.arkaPlan);
    d.bekci.cagrilar = [];
    nSonraDolu(d, 1, "ara", JETON_YOK);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(a), atifOf(b), atifOf(a, { karar_no: "2025/9999" }), atifOf(onbellekte)] }));
    expect(z.sonuclar.map((_, i) => sonuc(z, i).hata_kodu)).toEqual([null, "kaynak_erisilemedi", "kunye_uyusmaz", null]);
    expect(aranan(d)).toEqual([1, 2]);
    expect(yenidenNotlari(z)).toEqual([expect.stringContaining("yanıt alınamayan atıflar: atif_2 (")]);
  });

  test("alıntılı atıfta metin hız sınırına takılırsa künye hükmü kalır, alıntı yeniden sorulur; sonraki alıntılı atıf için kaynağa gidilmez", async () => {
    const d = yeniDuzen(restKapali());
    const [a, b] = [kayit(1), kayit(2)];
    dunya(d, { bedesten: [a, b] });
    nSonraDolu(d, 0, "getir", JETON_YOK);
    const atiflar = [atifOf(a, { alinti: "kira bedelinin tespiti" }), atifOf(b, { alinti: "kira bedelinin tespiti" }), atifOf(a), atifOf(a, { alinti: "kira bedeli" })];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar }));
    expect(z.sonuclar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu])).toEqual([[true, "metin_erisilemedi"], ["bilinmiyor", "kaynak_erisilemedi"], [true, null], [true, null]]);
    expect(islemler(d)).toEqual(["ara", "getir"]);
    // atif_3 alıntısız, atif_4'ün alıntısı denetlenemeyecek kadar kısa: künyeleri doğrulandı, yeniden sormak bir şey kazandırmaz.
    expect(yenidenNotlari(z)).toEqual([expect.stringContaining("yanıt alınamayan atıflar: atif_1, atif_2 (")]);

    // künyesi önbellekte olan alıntılı atıf: metin istenmez ama künye hükmü verilir
    const o = yeniDuzen(restKapali());
    dunya(o, { bedesten: [a, b] });
    await kunyeDogrula(o.ctx, { atiflar: [atifOf(b)] });
    await Promise.all(o.arkaPlan);
    nSonraDolu(o, 0, "ara", JETON_YOK);
    const z2 = gecerli(await kunyeDogrula(o.ctx, { atiflar: [atifOf(a), atifOf(b, { alinti: "kira bedelinin tespiti" })] }));
    expect(z2.sonuclar.map((_, i) => [sonuc(z2, i).var, sonuc(z2, i).hata_kodu])).toEqual([["bilinmiyor", "kaynak_erisilemedi"], [true, "metin_erisilemedi"]]);
    expect(o.bekci.sayi("bedesten", "getir")).toBe(0);
    expect(yenidenNotlari(z2)).toEqual([expect.stringContaining("atif_1, atif_2 (")]);
  });

  test("kanun atfı hız sınırına takılırsa listeye girer ama karar aramalarını durdurmaz", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [kayit(1)] });
    d.bekci.yanit("bedesten", "mevzuat_ara", hata("hiz_siniri", "kuyruk_dolu"));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1)), { tur: "kanun", no: "6098", madde: "5" }] }));
    expect([sonuc(z, 0).var, sonuc(z, 1).hata_kodu]).toEqual([true, "kaynak_erisilemedi"]);
    expect(yenidenNotlari(z)).toEqual([expect.stringContaining("yanıt alınamayan atıflar: atif_2 (kaynağın hız sınırı doldu)")]);
  });

  test("yakın engel (devre ≤ 120 sn önce açılmış) yüzünden kesinleşmeyen kanun atfı da yeniden sorulacaklar arasındadır; süre iki dakikadır; 121. saniyede ikisi de hüküm alır", async () => {
    const sor = async (oncekiSn: number, o: { atif?: Atif; mevzuat?: CagriSonucu; yalnizKanun?: true } = {}): Promise<Zarf> => {
      const d = yeniDuzen(restKapali());
      dunya(d, {});
      kanunlar(d);
      d.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("m5", "5", "Madde No: 5")]));
      if (o.mevzuat !== undefined) d.bekci.yanit("bedesten", "mevzuat_ara", o.mevzuat);
      d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - oncekiSn * 1000), son_kanarya: {} };
      return gecerli(await kunyeDogrula(d.ctx, { atiflar: [...(o.yalnizKanun === true ? [] : [atifOf(kayit(1))]), o.atif ?? { tur: "kanun", no: "6098", madde: "99" }] }));
    };
    const LISTE = "yanıt alınamayan atıflar: atif_1, atif_2 (kaynağın hız sınırı doldu); iki dakika sonra yalnız bunları yeniden sorun";
    for (const sn of [30, 119]) {
      const z = await sor(sn);
      expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu]), String(sn)).toEqual(Array(2).fill(["bilinmiyor", "kaynak_erisilemedi"]));
      expect(yenidenNotlari(z), String(sn)).toEqual([LISTE]);
    }
    const acik = await sor(121);
    expect([0, 1].map((i) => [sonuc(acik, i).var, sonuc(acik, i).hata_kodu])).toEqual(Array(2).fill([false, "bulunamadi"]));
    expect(yenidenNotlari(acik)).toEqual([]);
    // Kanunun kendi aramasında engel: Kanun türünde kayıt dönmemesi kanıt değildir, yeniden sorulur.
    const yonetmelik = arama([bedestenMevzuat("Y1", "6098", "Bir Yönetmelik", { tur: "Yönetmelik", tr_uri: null })]);
    expect(yenidenNotlari(await sor(30, { mevzuat: yonetmelik }))).toEqual([LISTE]);
    // Bulunan madde engelden etkilenmez: yeniden sorulmaz.
    expect(yenidenNotlari(await sor(30, { atif: { tur: "kanun", no: "6098", madde: "5" } }))).toEqual([LISTE.replace(", atif_2", "")]);
    // Karar atfı olmadan da süre aynıdır; başında sıfırla yazılan numara listeden düşmez.
    for (const no of ["6098", "06098"]) expect(yenidenNotlari(await sor(30, { yalnizKanun: true, atif: { tur: "kanun", no, madde: "99" } })), no).toEqual([LISTE.replace(", atif_2", "")]);
  });

  test("kaynağın kendi 429'u kanun metninde, madde ağacında ya da karar metninde alınırsa da süre iki dakikadır; yerel ret bir dakikadır", async () => {
    for (const [ayrinti, sure] of [["http_429", "iki"], ["jeton_yok", "bir"]] as const) {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [kayit(1)] });
      kanunlar(d);
      d.bekci.yanit("bedesten", "mevzuat_metni", hata("hiz_siniri", ayrinti)).yanit("bedesten", "madde_agaci", arama([maddeDugumu("m5", "5", "Madde No: 5")]));
      const kanunlu = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "6098", madde: "99" }] }));
      const NOT = `yanıt alınamayan atıflar: atif_1 (kaynağın hız sınırı doldu); ${sure} dakika sonra yalnız bunları yeniden sorun`;
      expect(yenidenNotlari(kanunlu), ayrinti).toEqual([NOT]);
      const a = yeniDuzen(restKapali());
      kanunlar(a);
      a.bekci.yanit("bedesten", "madde_agaci", hata("hiz_siniri", ayrinti)); // metin okundu, 99 metinde yok
      const agacsiz = gecerli(await kunyeDogrula(a.ctx, { atiflar: [{ tur: "kanun", no: "6098", madde: "99" }] }));
      expect(sonuc(agacsiz, 0)).toMatchObject({ var: "bilinmiyor", hata_kodu: "kaynak_erisilemedi" });
      expect(yenidenNotlari(agacsiz), ayrinti).toEqual([NOT]);
      d.bekci.yanit("bedesten", "getir", hata("hiz_siniri", ayrinti));
      const kararli = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1), { alinti: "kira bedelinin tespiti" })] }));
      expect(sonuc(kararli, 0).hata_kodu).toBe("metin_erisilemedi");
      expect(yenidenNotlari(kararli), ayrinti).toEqual([expect.stringContaining(`; ${sure} dakika sonra`)]);
    }
  });

  test("M-14: açık devrede not devreyi açan sebebi ve kapanmasına kalan süreyi söyler (`BekciDurumu`); karar atfı da listededir", async () => {
    const acikDevre = (d: Duzen, sebep: Sebep, onceSn: number, kalanMs: number): void => {
      d.bekci.durumlar["bedesten"] = { devre: "acik", acik_kadar: istanbulZamani(d.saat.now + kalanMs), acan_sebep: sebep, son_engel_zamani: istanbulZamani(d.saat.now - onceSn * 1000), son_kanarya: {} };
    };
    for (const [sebep, onceSn, kalanMs, neden, sure] of [
      ["baglanti_kesildi", 30, 1_770_000, "kaynak engelledi: baglanti_kesildi", "30 dakika"],
      ["insan_dogrulamasi", 30, 90_000, "kaynak engelledi: insan_dogrulamasi", "iki dakika"],
      ["http_403", 300, 3_300_000, "kaynak engelledi: http_403", "55 dakika"], // son 120 sn'de açılmadı ama hâlâ açık
      ["hiz_siniri", 300, 21_000_000, "kaynağın hız sınırı doldu", "6 saat"], // kaynağın istediği süre
    ] as const) {
      const d = yeniDuzen(restKapali());
      d.bekci.yanit("bedesten", "ara", hata(sebep)).yanit("bedesten", "mevzuat_ara", hata(sebep));
      acikDevre(d, sebep, onceSn, kalanMs);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1)), { tur: "kanun", no: "5237", madde: "141" }] }));
      expect([0, 1].map((i) => sonuc(z, i).hata_kodu), sebep).toEqual(["kaynak_erisilemedi", "kaynak_erisilemedi"]);
      expect(yenidenNotlari(z), sebep).toEqual([`yanıt alınamayan atıflar: atif_1, atif_2 (${neden}); ${sure} sonra yalnız bunları yeniden sorun`]);
    }
    // İki kovada birden açıksa geç kapananın süresi yazılır.
    for (const [uzun, kisa] of [["bedesten", "yargitay"], ["yargitay", "bedesten"]] as const) {
      const d = yeniDuzen(); // Yargıtay REST açık
      for (const [kova, dk] of [[uzun, 30], [kisa, 5]] as const) {
        d.bekci.yanit(kova, "ara", hata("baglanti_kesildi"));
        d.bekci.durumlar[kova] = { devre: "acik", acik_kadar: istanbulZamani(d.saat.now + dk * 60_000), acan_sebep: "baglanti_kesildi", son_engel_zamani: istanbulZamani(d.saat.now - 300_000), son_kanarya: {} };
      }
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1))] }));
      expect(yenidenNotlari(z), uzun).toEqual(["yanıt alınamayan atıflar: atif_1 (kaynak engelledi: baglanti_kesildi); 30 dakika sonra yalnız bunları yeniden sorun"]);
    }
    // Karar metni bu engelle alınamadıysa alıntılı atıf da yeniden sorulur; devre kapalıysa aynı hata yalnız o karara aittir.
    for (const acik of [true, false]) {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [kayit(1)] });
      d.bekci.yanit("bedesten", "getir", hata("http_403"));
      if (acik) acikDevre(d, "http_403", 0, 120_000);
      else d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "http_403", son_engel_zamani: istanbulZamani(d.saat.now - 600_000), son_kanarya: {} }; // kapanınca sebep kalır, süre kalmaz
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1), { alinti: "kira bedelinin tespiti" })] }));
      expect(sonuc(z, 0)).toMatchObject({ var: true, hata_kodu: "metin_erisilemedi" });
      expect(yenidenNotlari(z)).toEqual(acik ? ["yanıt alınamayan atıflar: atif_1 (kaynak engelledi: http_403); iki dakika sonra yalnız bunları yeniden sorun"] : []);
    }
  });

  test("M-20: çağrının süresi dolduktan sonra da açık devre okunur: not «bir dakika» değil devrenin sebebini ve kalan süresini söyler; okuma en çok 1 sn bekler, zamanlayıcı sızmaz", async () => {
    // Her istek 26 sn sürer; ikincisinde bağlantı kesilir, devre 30 dakika açılır ve 50 sn dolar.
    const kur = (): Duzen => {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [kayit(1)] });
      d.bekci.kovaSuresi = { bedesten: 26_000 };
      const normal = d.bekci.yanitlar.get("bedesten/ara")!;
      d.bekci.yanit("bedesten", "ara", (istek, kova) => {
        if ((istek.govde as Sayilar).esas_sira === 1) return normal(istek, kova);
        d.bekci.durumlar["bedesten"] = { devre: "acik", acik_kadar: istanbulZamani(d.saat.now + 1_800_000), acan_sebep: "baglanti_kesildi", son_engel_zamani: istanbulZamani(d.saat.now), son_kanarya: {} };
        return hata("baglanti_kesildi");
      });
      return d;
    };
    const atiflar = [1, 2, 3, 4].map((i) => atifOf(kayit(i)));
    const LISTE = "yanıt alınamayan atıflar: atif_2, atif_3, atif_4 (";
    const BUTCE = "butce_asildi: çağrının 50 sn süresi doldu";

    const d = kur();
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar }));
    expect(z.sonuclar.map((_, i) => sonuc(z, i).hata_kodu)).toEqual([null, "butce_asildi", "butce_asildi", "butce_asildi"]);
    expect(yenidenNotlari(z)).toEqual([`${LISTE}kaynak engelledi: baglanti_kesildi; ${BUTCE}); 30 dakika sonra yalnız bunları yeniden sorun`]);
    expect(d.bekci.sayi("bedesten")).toBe(2); // devreyi okumak kaynağa istek değildir
    expect(d.saat.bekleyen).toBe(0);

    // Süre dolduktan sonra durumunu söylemeyen, reddeden ya da eşzamanlı fırlatan bekçi: bilinen kadarı yazılır, çağrı takılmaz ve düşmez.
    for (const cevap of ["askıda", "ret", "fırlatır"] as const) {
      const o = kur();
      const bitis = o.saat.now + 50_000;
      let soruldu = 0;
      const ctx: FederasyonBaglami = {
        ...o.ctx,
        bekci: (kova) => {
          const ucu = o.bekci.ucu(kova);
          const durum = (): Promise<BekciDurumu> => {
            if (o.saat.now < bitis) return ucu.durum();
            soruldu++;
            if (cevap === "fırlatır") throw new Error("bağlama yok");
            return cevap === "ret" ? Promise.reject(new Error("rpc reddedildi")) : new Promise(() => undefined);
          };
          return { ...ucu, durum };
        },
      };
      let bitti = false;
      const bekleyen = kunyeDogrula(ctx, { atiflar }).finally(() => (bitti = true));
      if (cevap === "askıda") {
        await vi.waitFor(() => expect(soruldu).toBe(1));
        await o.saat.ilerle(999);
        expect(bitti).toBe(false);
        await o.saat.ilerle(1);
        expect(bitti).toBe(true);
      }
      expect(yenidenNotlari(gecerli(await bekleyen)), cevap).toEqual([`${LISTE}${BUTCE}); bir dakika sonra yalnız bunları yeniden sorun`]);
      expect([soruldu, o.saat.bekleyen], cevap).toEqual([1, 0]);
    }
  });

  test("M-21: devre açıkken hatası devreyi açan sebep olmayan atıf listeye girmez: metni 404 olan kararı yarım saat sonra yeniden sormak bir şey değiştirmez", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [kayit(1)] });
    const normal = d.bekci.yanitlar.get("bedesten/ara")!;
    d.bekci.yanit("bedesten", "ara", (istek, kova) => ((istek.govde as Sayilar).esas_sira === 1 ? normal(istek, kova) : hata("baglanti_kesildi"))).yanit("bedesten", "getir", hata("http_404"));
    d.bekci.durumlar["bedesten"] = { devre: "acik", acik_kadar: istanbulZamani(d.saat.now + 1_800_000), acan_sebep: "baglanti_kesildi", son_engel_zamani: istanbulZamani(d.saat.now), son_kanarya: {} };
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1), { alinti: "kira bedelinin tespiti" }), atifOf(kayit(2))] }));
    expect([0, 1].map((i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu])).toEqual([[true, "metin_erisilemedi"], ["bilinmiyor", "kaynak_erisilemedi"]]);
    expect(yenidenNotlari(z)).toEqual(["yanıt alınamayan atıflar: atif_2 (kaynak engelledi: baglanti_kesildi); 30 dakika sonra yalnız bunları yeniden sorun"]);
  });

  test("M-21: kapanmasına saniyeler kalan devre bekleme tabanını düşürmez: son 120 sn'de açıldıysa iki dakika, daha önce açıldıysa bir dakika", async () => {
    for (const [onceSn, kalanMs, sure] of [[60, 5_000, "iki"], [300, 5_000, "bir"], [300, 0, "bir"]] as const) {
      const d = yeniDuzen(restKapali());
      d.bekci.yanit("bedesten", "ara", hata("baglanti_kesildi"));
      d.bekci.durumlar["bedesten"] = { devre: "acik", acik_kadar: istanbulZamani(d.saat.now + kalanMs), acan_sebep: "baglanti_kesildi", son_engel_zamani: istanbulZamani(d.saat.now - onceSn * 1000), son_kanarya: {} };
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1))] }));
      expect(yenidenNotlari(z), `${onceSn}/${kalanMs}`).toEqual([`yanıt alınamayan atıflar: atif_1 (kaynak engelledi: baglanti_kesildi); ${sure} dakika sonra yalnız bunları yeniden sorun`]);
    }
  });

  test("M-15: kanun metni okunamayıp madde ağaçta bulunursa not, kalkmanın ya da iptalin görülemediğini söyler; hız sınırındaysa atıf yeniden sorulur", async () => {
    const LISTE = "yanıt alınamayan atıflar: atif_1 (kaynağın hız sınırı doldu); bir dakika sonra yalnız bunları yeniden sorun";
    for (const [yanit, liste] of [[hata("http_404"), []], [hata("zaman_asimi"), []], [JETON_YOK, [LISTE]]] as const) {
      const d = yeniDuzen(restKapali());
      kanunlar(d);
      d.bekci.yanit("bedesten", "mevzuat_metni", yanit).yanit("bedesten", "madde_agaci", arama([maddeDugumu("m9", "9", "Madde No: 9")]));
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "5651", madde: "9" }] }));
      const sebep = (yanit as { sebep: string }).sebep;
      expect(sonuc(z, 0), sebep).toMatchObject({ var: true, kunye_eslesir: true, yururlukte: "bilinmiyor", hata_kodu: null });
      expect(z.sorgu_yorumu.notlar, sebep).toContain(`atif_1: kanun metni okunamadı (${sebep}): maddenin kalkıp kalkmadığı ya da iptal edilip edilmediği görülemedi`);
      expect(z.agent_action_hint, sebep).toBe("proceed_with_caveat");
      expect(yenidenNotlari(z), sebep).toEqual(liste);
    }
    // Bütünü kaldırılmış kanunun maddesi zaten `mulga` alır: ne not ne yeniden sorma gerekir.
    const d = yeniDuzen(restKapali());
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("765765", "765", "TÜRK CEZA KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", { tur: "MULGA", tr_uri: null })]));
    d.bekci.yanit("bedesten", "mevzuat_metni", JETON_YOK).yanit("bedesten", "madde_agaci", arama([maddeDugumu("m9", "9", "Madde No: 9")]));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "765", madde: "9" }] }));
    expect(sonuc(z, 0)).toMatchObject({ var: true, yururlukte: "mulga" });
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("kanun metni okunamadı");
    expect(yenidenNotlari(z)).toEqual([]);
  });

  test("atıf notları atıf numarasına göre sıralıdır (işleme sırası karışık olsa da)", async () => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [kayit(1), kayit(2)] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1), { alinti: "yok böyle bir cümle" }), atifOf(kayit(2), { karar_no: "2025/9999" }), { tur: "kanun", no: "6098", madde: "5" }] }));
    const nolar = z.sorgu_yorumu.notlar.flatMap((n) => /^atif_(\d+): /.exec(n)?.[1] ?? []);
    expect(nolar).toEqual([...nolar].sort());
    expect(new Set(nolar)).toEqual(new Set(["1", "2", "3"]));
  });

  test("20 belgenin dışında kalan atıflar da aynı tek notta sayılır; sınırın dışındaki kararın alıntısı için metin çekilmez", async () => {
    const d = yeniDuzen(restKapali());
    const kayitlar = Array.from({ length: 21 }, (_, i) => kayit(100 + i));
    dunya(d, { bedesten: kayitlar });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [...kayitlar.map((k) => atifOf(k)), atifOf(kayitlar[20]!, { alinti: "kira bedelinin tespiti" })] }));
    expect(yenidenNotlari(z)).toEqual(["yanıt alınamayan atıflar: atif_21, atif_22 (butce_asildi: çağrı başına en çok 20 ayrı kanun ya da karar); bir dakika sonra yalnız bunları yeniden sorun"]);
    expect(d.bekci.sayi("bedesten", "getir")).toBe(0);
  });
});

describe("Yanıt boyu (tur 5): aynı sözü taşıyan atıf notları tek notta toplanır", () => {
  test("notlariTopla: not ilk atfının yerinde durur, numaralar artan sıradadır; genel not ve sözü farklı not olduğu gibi kalır", () => {
    expect(cekirdek.notlariTopla(["genel", "atif_1: a", "atif_2: b", "atif_3: a", "atif_12: a\nb: c", "atif_13: genel", "atif_14: a\nb: c", "sonda genel"])).toEqual([
      "genel",
      "atif_1, atif_3: a",
      "atif_2: b",
      "atif_12, atif_14: a\nb: c",
      "atif_13: genel",
      "sonda genel",
    ]);
    expect(cekirdek.notlariTopla([])).toEqual([]);
  });

  test("hiçbir atıf numarası, not ve uyarı kaybolmaz, sonuç alanları değişmez: atıflar tek tek sorulduğundaki gibidir", async () => {
    const [a, b] = [kayit(100), kayit(101)];
    const kur = (): Duzen => {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [a, b] });
      return d;
    };
    const atiflar: Atif[] = [
      atifOf(a, { alinti: "bu cümle kararda geçmiyor" }),
      atifOf(kayit(300)), // kaynakta yok
      atifOf(b, { alinti: "bu cümle de kararda geçmiyor" }),
      atifOf(kayit(301)),
      atifOf(a, { alinti: "iki sözcük" }), // denetlenmeyecek kadar kısa
      atifOf(b, { alinti: "hiçbir yerde yazmayan üçüncü cümle" }),
      atifOf(b, { alinti: "kısa söz" }),
    ];
    const birlikte = gecerli(await kunyeDogrula(kur().ctx, { atiflar }));
    const ayri: Zarf[] = [];
    for (const atif of atiflar) ayri.push(gecerli(await kunyeDogrula(kur().ctx, { atiflar: [atif] })));

    expect(birlikte.sonuclar).toEqual(ayri.map((z) => z.sonuclar[0]));
    expect(new Set(birlikte.uyari)).toEqual(new Set(ayri.flatMap((z) => z.uyari)));
    const atifNotlari = (z: Zarf): string[] => acikNotlar(z).filter((n) => n.startsWith("atif_"));
    expect(atifNotlari(birlikte).sort()).toEqual(ayri.flatMap((z, i) => atifNotlari(z).map((n) => n.replace(/^atif_1:/, `atif_${i + 1}:`))).sort());
    expect(birlikte.sorgu_yorumu.notlar.filter((n) => n.startsWith("atif_")).map((n) => n.slice(0, n.indexOf(":")))).toEqual(["atif_1, atif_3, atif_6", "atif_2, atif_4", "atif_5, atif_7"]);
  });
});

describe("E1 (tur 5): esas numarası atıftakine yakın mı", () => {
  test.each([
    ["yan yana iki basamak yer değiştirmiş", "2021/6964", "2021/6946", true],
    ["yılda yer değişmiş", "2012/6946", "2021/6946", true],
    ["tek basamak farklı", "2021/6943", "2021/6946", true],
    ["yılın tek basamağı farklı", "2020/6946", "2021/6946", true],
    ["ilk basamak farklı", "2021/1946", "2021/6946", true],
    ["son basamak eksik", "2021/694", "2021/6946", true],
    ["ortadaki basamak eksik", "2021/646", "2021/6946", true],
    ["bir basamak fazla", "2021/69946", "2021/6946", true],
    ["aynı numara", "2021/6946", "2021/6946", false],
    ["iki basamak farklı", "2021/6913", "2021/6946", false],
    ["biri yılda biri sırada iki basamak farklı", "2020/6943", "2021/6946", false],
    ["yan yana olmayan iki basamak yer değiştirmiş", "2021/4966", "2021/6946", false],
    ["iki ayrı yer değiştirme", "2012/9646", "2021/6946", false],
    ["iki basamak eksik", "2021/69", "2021/6946", false],
    ["bir basamak eksik, biri farklı", "2021/693", "2021/6946", false],
    ["çizgi yerinden oynamış sayılmaz", "2016/946", "2021/6946", false],
  ])("%s: %s ↔ %s", (_ad, a, b, beklenen) => {
    expect([cekirdek.esasYakinMi(a, b), cekirdek.esasYakinMi(b, a)]).toEqual([beklenen, beklenen]);
  });
});

describe("E2 (tur 5): sınır atıfları değil ayrı kanun ve kararları sayar", () => {
  const kanunAtfi = (no: number | string, madde: number): Atif => ({ tur: "kanun", no: String(no), madde: String(madde) });
  /** Kaynakta sorulan her kanunun 1–120. maddeleri ve `kararlar` vardır. */
  const kur = (kararlar: Kayit[] = []): Duzen => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: kararlar });
    const metin = Array.from({ length: 120 }, (_, i) => `MADDE ${i + 1} – Sentetik hüküm.`).join("\n\n");
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => arama([bedestenMevzuat(`M${(istek.govde as { mevzuat_no: string }).mevzuat_no}`, (istek.govde as { mevzuat_no: string }).mevzuat_no, "Kanun")]))
      .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(metin)));
    return d;
  };
  const kodlar = (z: Zarf) => z.sonuclar.map((_, i) => sonuc(z, i).hata_kodu);
  const yenidenNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.includes("yeniden sorun"));

  test("bir kanunun 25 (ve 100) maddesi tek metin okumasıyla yanıtlanır, hiçbiri butce_asildi almaz", async () => {
    for (const adet of [25, 100]) {
      const d = kur();
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: Array.from({ length: adet }, (_, i) => kanunAtfi(6098, i + 1)) }));
      expect(z.sonuclar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu])).toEqual(Array(adet).fill([true, null]));
      expect(d.bekci.cagrilar.map((c) => c.istek.islem)).toEqual(["mevzuat_ara", "mevzuat_metni"]);
      expect(yenidenNotlari(z)).toEqual([]);
    }
  });

  test("belge ilk kez 20. atıftan sonra anılsa da işlenir: bir kanunun 25 maddesinden sonra gelen 19 kanun yanıt alır, yalnız 21. belge almaz", async () => {
    const atiflar = [...Array.from({ length: 25 }, (_, i) => kanunAtfi(6098, i + 1)), ...Array.from({ length: 20 }, (_, i) => kanunAtfi(5001 + i, 1))];
    expect(kodlar(gecerli(await kunyeDogrula(kur().ctx, { atiflar })))).toEqual([...Array(25 + 19).fill(null), "butce_asildi"]);
  });

  test("ilk 20 belgenin bütün atıfları işlenir, girdide sonradan gelseler de; 21. ve sonraki belgelerin hiçbir atfı işlenmez, tek not onları sayar", async () => {
    const kararlar = Array.from({ length: 11 }, (_, i) => kayit(100 + i));
    const d = kur(kararlar);
    const atiflar = [
      ...Array.from({ length: 10 }, (_, i) => [kanunAtfi(5000 + i, 1), atifOf(kararlar[i]!)]).flat(), // 20 belge
      kanunAtfi(6000, 1), // 21. belge
      atifOf(kararlar[10]!), // 22. belge
      kanunAtfi(6000, 2),
      kanunAtfi(5009, 2), // 19. belgenin ikinci atfı
      atifOf(kararlar[9]!, { alinti: "kira bedelinin tespiti" }), // 20. belgenin ikinci atfı
    ];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar }));
    expect(kodlar(z)).toEqual([...Array(20).fill(null), "butce_asildi", "butce_asildi", "butce_asildi", null, null]);
    expect([20, 21, 22].map((i) => sonuc(z, i).var)).toEqual(Array(3).fill("bilinmiyor"));
    expect([sonuc(z, 23).var, sonuc(z, 24).alinti_eslesir]).toEqual([true, true]);
    expect(yenidenNotlari(z)).toEqual(["yanıt alınamayan atıflar: atif_21, atif_22, atif_23 (butce_asildi: çağrı başına en çok 20 ayrı kanun ya da karar); bir dakika sonra yalnız bunları yeniden sorun"]);
    expect(d.bekci.govdeler("bedesten", "mevzuat_ara").map((g) => g["mevzuat_no"])).not.toContain("6000");
    expect(d.bekci.govdeler("bedesten", "ara").map((g) => g["esas_sira"])).not.toContain(110);
  });

  test("aynı belge yazımına, tarihine ve alıntısına bakılmadan bir kez sayılır", async () => {
    const kararlar = Array.from({ length: 19 }, (_, i) => kayit(100 + i));
    const [k] = kararlar as [Kayit];
    const d = kur(kararlar);
    const atiflar = [
      ...kararlar.map((x) => atifOf(x)),
      kanunAtfi(6098, 1), // 20. belge
      ...[{ daire: "9. HD" }, { esas_no: "2024/0100" }, { tarih: k.tarih! }, { alinti: "kira bedelinin tespiti" }].map((o) => atifOf(k, o)),
      kanunAtfi("06098", 2),
      kanunAtfi(4721, 1), // 21. belge
    ];
    expect(kodlar(gecerli(await kunyeDogrula(d.ctx, { atiflar })))).toEqual([...Array(25).fill(null), "butce_asildi"]);
  });

  test("adresi kurulamayan atıf kaynağa gitmez, sınıra da girmez: 20 belge dolmuşken de nedeni söylenir", async () => {
    const adressiz = atifOf(kayit(1), { daire: "???" });
    const d = kur();
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [adressiz, ...Array.from({ length: 21 }, (_, i) => kanunAtfi(5000 + i, 1)), adressiz] }));
    expect(kodlar(z)).toEqual([null, ...Array(20).fill(null), "butce_asildi", null]);
    for (const i of [0, 22]) {
      expect(sonuc(z, i).var).toBe("bilinmiyor");
      expect(acikNotlar(z)).toContain(`atif_${i + 1}: atıf tr:// adresine çevrilemedi (daire adı ya da numara geçersiz); doğrulanamadı`);
    }
  });
});

// ===========================================================================================================================
// doğrulama — kanun atfı
// ===========================================================================================================================

describe("kanun atfı", () => {
  /** Kaynağın ölçülen ağaç biçimi (docs/olcum/2026-12-22-bedesten-madde-agaci.md): bölümler numarasız, sonda çocuksuz «Diğer Bilgiler». */
  const agac = (...nolar: string[]): Sonuc[] => [maddeDugumu("B1", null, "Birinci Bölüm", nolar.map((no, i) => maddeDugumu(`m${i}`, no, `Madde No: ${no}`))), maddeDugumu("B9", null, "Diğer Bilgiler")];
  /** Kanunun tam metni: harfli maddeler yalnız burada görünür, ağaçta düğümleri yoktur. */
  const metniVer = (d: Duzen, ...maddeler: string[]): void =>
    void d.bekci.yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(maddeler.map((no) => `MADDE ${no} – (1) Sentetik hüküm: a) birinci bent, B) ikinci bent.`).join("\n\n"))));
  function kanunDunyasi(d: Duzen, agacOgeleri: Sonuc[] = agac("4", "5", "Madde 6")): void {
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("104383", "6698", "Kişisel Verilerin Korunması Kanunu")])).yanit("bedesten", "madde_agaci", arama(agacOgeleri));
    metniVer(d, "4", "5", "5/A", "6");
  }
  const kanun = (madde: string, no = "6698") => ({ tur: "kanun" as const, no, madde });
  const hukumler = (z: Zarf): unknown[] => z.sonuclar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).hata_kodu]);
  const yurutme = (z: Zarf): unknown[] => z.sonuclar.map((_, i) => sonuc(z, i).yururlukte);

  /** Kaldırılmış hükümleri taşıyan kayıt: kaynakta tür kodu `MULGA`dır, `tr://` adresi yoktur, Resmî Gazete tarihi çoğunda boştur. */
  const mulgaKaydi = (id: string, no: string, ad: string, o: Partial<MevzuatKunye> = {}): MevzuatKunye => bedestenMevzuat(id, no, ad, { tur: "MULGA", tertip: "3", rg_tarihi: null, tr_uri: null, ...o });
  /** Aynı numarayı taşıyan kayıtlar, her biri kendi ağacı ve metniyle. */
  function kayitlarDunyasi(d: Duzen, ...belgeler: { kunye: MevzuatKunye; agac: string[] | CagriSonucu; metin: string | CagriSonucu }[]): void {
    const belge = (istek: CagriIstegi) => belgeler.find((b) => b.kunye.kimlik === `bedesten_mevzuat:${(istek.govde as { mevzuat_id: string }).mevzuat_id}`)!;
    d.bekci
      .yanit("bedesten", "mevzuat_ara", arama(belgeler.map((b) => b.kunye)))
      .yanit("bedesten", "madde_agaci", (istek) => {
        const a = belge(istek).agac;
        return Array.isArray(a) ? arama(agac(...a)) : a;
      })
      .yanit("bedesten", "mevzuat_metni", async (istek) => {
        const m = belge(istek).metin;
        return typeof m === "string" ? belgeYaniti(await belgeUret(m)) : m;
      });
  }
  const BK = mulgaKaydi("335335", "818", "BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
  /** Mülga belgenin gerçek kuruluşu: önce değişen hükümlerin eski metinleri (kısmî başlıklar dahil), sonra kanunun tam metni. 71. maddenin numarası kaynakta bozuktur. */
  const METIN_818 = [
    "BORÇLAR KANUNUNUN YÜRÜRLÜKTEN\nKALDIRILMIŞ HÜKÜMLERİ",
    "1 – 29/6/1956 tarih ve 6763 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri: (Madde numaraları: 126)",
    "Madde 126 bent (3) – (22/4/1926 tarih ve 818 sayılı Kanunun hükmüdür.)\nSentetik eski bent.",
    "2 – 11/1/2011 tarih ve 6098 sayılı Kanun ile yürürlükten kaldırılan Borçlar Kanununun tam metni",
    "Madde 24/A – (Ek: 4/5/1988 - 3444/1 md.)\nSentetik hüküm.",
    "Madde 41 – Sentetik hüküm.",
    "Madde 70 – Sentetik hüküm.",
    "Madde – 1 Sentetik hüküm.",
    "Madde 72 – Sentetik hüküm.",
    "Madde 126 – Sentetik hüküm.",
    "Madde 544 – Sentetik hüküm.",
  ].join("\n");
  const IIK = bedestenMevzuat("102993", "2004", "İcra ve İflas Kanunu", { tertip: "3", tr_uri: null });
  const IIK_MULGA = mulgaKaydi("335307", "2004", "İCRA VE İFLAS KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
  const METIN_2004 = "Madde 5 – Birinci hüküm.\nMadde 150/d – (Ek: 18/2/1965-538/72 md.; Değişik: 9/11/1988-3494/23 md.) Yeni hâli.\nMadde 179 – İkinci hüküm.\nMadde 370 – Son hüküm.";
  const METIN_2004_MULGA =
    "1 – 9/11/1988 tarih ve 3494 sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri: (Madde numaraları: 150/d, 179/b)\n" +
    "Madde 150/d – (18/2/1965 tarih ve 538 sayılı Kanunun hükmüdür.)\nEski hâli.\nMadde 179/b- (17/7/2003 tarihli ve 4949 sayılı Kanunun hükmüdür.)\nKaldırılmış hüküm.";

  test("madde var: var true; numaralı maddede olmayan fıkra künyeyi uyuşmaz yapar (I1); yururlukte bilinmiyor; resmi_link kanun bağlantısı", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d); // maddelerin tek fıkrası var
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5", fikra: 2 }, { tur: "kanun", no: "6698", madde: "5/A" }, { tur: "kanun", no: "6698", madde: "6", fikra: 1 }] }));
    for (let i = 0; i < 3; i++) {
      const s = sonuc(z, i);
      expect([i, s.var, s.kunye_eslesir, s.alinti_eslesir, s.yururlukte, s.hata_kodu]).toEqual([i, true, i !== 0, "bilinmiyor", "bilinmiyor", i === 0 ? "kunye_uyusmaz" : null]);
      expect(s.resmi_link).toBe("https://mevzuat.invalid/mevzuat/104383");
    }
    expect(z.uyari).toEqual(["olumsuz_bulgu_var"]);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("fıkra"))).toEqual(["atif_1: madde 5 var, fıkra 2 yok: kanunun tam metninde maddenin son fıkrası 1; son günlerde eklenen fıkra kaynağa işlenmemiş olabilir"]);
    expect(d.bekci.govdeler("bedesten", "mevzuat_ara")).toEqual([{ mevzuat_no: "6698", sayfa: 1, boyut: 20 }]); // aynı kanun için tek arama
    expect(d.bekci.govdeler("bedesten", "mevzuat_metni")).toEqual([{ mevzuat_id: "104383" }]); // tek metin
    expect(d.bekci.sayi("yargitay")).toBe(0);
    expect(z.agent_action_hint).toBe("proceed_with_caveat"); // 1. atıfta fıkra yok
    expect(z.kaynak).toBe("bedesten");

    // fıkrasız maddeler: künye true ve otomatik devam
    const d2 = yeniDuzen();
    kanunDunyasi(d2);
    const z2 = gecerli(await kunyeDogrula(d2.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5" }, { tur: "kanun", no: "6698", madde: "6" }] }));
    expect([sonuc(z2, 0).kunye_eslesir, sonuc(z2, 1).kunye_eslesir]).toEqual([true, true]);
    expect(z2.agent_action_hint).toBe("auto_proceed");
    // uydurma fıkra → asla "künye eşleşir" + otomatik devam
    const d3 = yeniDuzen();
    kanunDunyasi(d3);
    const z3 = gecerli(await kunyeDogrula(d3.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5", fikra: 99 }] }));
    expect([sonuc(z3, 0).var, sonuc(z3, 0).kunye_eslesir]).toEqual([true, false]);
    expect(z3.agent_action_hint).toBe("proceed_with_caveat");
  });

  /** 9999 sayılı kanunun metnine sorulan fıkralar: `kunye_eslesir` ve atfın notları. */
  const fikraSor = async (metin: string, ...atiflar: [madde: string, fikra: number][]): Promise<{ z: Zarf; kunye: unknown[]; notlar: string }> => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: bedestenMevzuat("9999", "9999", "SENTETİK KANUN"), agac: ["1", "2", "3"], metin });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: atiflar.map(([madde, fikra]) => ({ ...kanun(madde, "9999"), fikra })) }));
    return { z, kunye: z.sonuclar.map((_, i) => sonuc(z, i).kunye_eslesir), notlar: z.sorgu_yorumu.notlar.join("\n") };
  };

  test("fıkra: numaralı maddede varsa künye eşleşir ve otomatik devam edilir; mülga fıkra var sayılır, not hükmünün kalmadığını söyler", async () => {
    const METIN = "Madde 1 – (1) Bir.\n(2) Aşağıdakiler:\na) Şu,\nb) Bu.\n(3) (Mülga: 1/2/2020-7000/1 md.)\n(4) Dört.\nMadde 2 – (1) İki.\nGeçici Madde 1 – (1) Geçici bir.\n(2) Geçici iki.\nMadde 3 – (1) Üç.";
    const temiz = await fikraSor(METIN, ["1", 2], ["1", 4], ["geçici 1", 2]);
    expect([temiz.kunye, temiz.z.uyari, temiz.z.agent_action_hint]).toEqual([[true, true, true], [], "auto_proceed"]);
    expect(temiz.notlar).not.toContain("fıkra");
    const mulga = await fikraSor(METIN, ["1", 3]);
    expect([mulga.kunye, sonuc(mulga.z, 0).yururlukte, mulga.z.agent_action_hint]).toEqual([[true], "bilinmiyor", "proceed_with_caveat"]);
    expect(mulga.notlar).toContain("atif_1: fıkra 3 numarasıyla duruyor ama yerinde yalnız değişiklik notu var: kaldırılmış ya da iptal edilmiş olabilir, metni okuyun (mevzuat_getir)");
    const yok = await fikraSor(METIN, ["1", 5], ["geçici 1", 3]);
    expect([yok.kunye, yok.z.sonuclar.map((_, i) => sonuc(yok.z, i).hata_kodu)]).toEqual([[false, false], ["kunye_uyusmaz", "kunye_uyusmaz"]]);
    expect(yok.notlar).toContain("atif_2: madde geçici 1 var, fıkra 3 yok: kanunun tam metninde maddenin son fıkrası 2");
  });

  test("fıkra: satır sonlarını yitirmiş maddede yapışık fıkra bulunur, sonuncusundan sonrası yoktur (6100 m. 133, 164)", async () => {
    const { kunye, notlar } = await fikraSor("Madde 1 – (1) Karşı dava, cevap dilekçesiyle açılır.(2) Süresinden sonra açılırsa mahkeme davaları ayırır. Asıl davanın sona ermesi\nMadde 2 – (1) İki.\nMadde 3 – (1) Üç.", ["1", 2], ["1", 3]);
    expect(kunye).toEqual([true, false]);
    expect(notlar).toContain("atif_2: madde 1 var, fıkra 3 yok: kanunun tam metninde maddenin son fıkrası 2");
  });

  describe("alinti: doğrulanan maddenin ya da fıkranın metni", () => {
    const UZUN = "Kurum başvuruyu inceler ve sonucunu ilgilisine yazıyla bildirir. ".repeat(20).trim();
    const METIN = `Madde 1 – (1) Bir.\n(2) Şunlar:\na) Şu,\nb) Bu.\n(3) (Mülga: 1/2/2020-7000/1 md.)\nİkinci başlık\nMadde 2 – ${UZUN}\nÜçüncü başlık\nMadde 3 – (Mülga: 1/2/2020-7000/2 md.)\nMadde 4 – Dört.\nİki.`;
    const alintilar = async (atiflar: readonly object[], metin = METIN): Promise<{ z: Zarf; alintilar: (string | null | undefined)[] }> => {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: bedestenMevzuat("9999", "9999", "SENTETİK KANUN"), agac: ["1", "2", "3", "4"], metin });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar }));
      return { z, alintilar: z.sonuclar.map((_, i) => sonuc(z, i).alinti) };
    };
    const atif = (madde: string, fikra?: number) => ({ ...kanun(madde, "9999"), ...(fikra === undefined ? {} : { fikra }) });

    test("fıkra sorulduysa fıkranın, sorulmadıysa maddenin sözü; satır sonları boşluk olur, sonraki maddenin başlığı girmez", async () => {
      const { z, alintilar: a } = await alintilar([atif("1"), atif("1", 2), atif("1", 3)]);
      expect(a).toEqual(["Madde 1 – (1) Bir. (2) Şunlar: a) Şu, b) Bu. (3) (Mülga: 1/2/2020-7000/1 md.)", "(2) Şunlar: a) Şu, b) Bu.", "(3) (Mülga: 1/2/2020-7000/1 md.)"]);
      expect(z.sonuclar.map((_, i) => sonuc(z, i).alinti_eslesir)).toEqual(Array(3).fill("bilinmiyor")); // alıntı kaynağın sözüdür, atıftaki bir sözü doğrulamaz
    });

    test("en çok 300 karakterdir, sözcük ortasından kesilmez ve kırpıldığını yazar; çok atıfta pay küçülür", async () => {
      const [uzun] = (await alintilar([atif("2")])).alintilar;
      expect(uzun!.length).toBeLessThanOrEqual(300);
      expect(uzun!.length).toBeGreaterThan(270);
      expect(uzun).toMatch(/^Madde 2 – Kurum başvuruyu .*\p{L}\.? … \(kırpıldı\)$/u);
      expect(`Madde 2 – ${UZUN} `).toContain(`${uzun!.replace(/ … \(kırpıldı\)$/u, "")} `);
      const cok = (await alintilar(Array.from({ length: 100 }, () => atif("2")))).alintilar;
      expect(cok).toHaveLength(100);
      expect(cok.join("").length).toBeLessThanOrEqual(9_000);
      expect(cok[99]).toMatch(/ … \(kırpıldı\)$/u);
    });

    test("kesim yeri iki kod birimli harfin ortasına düşerse harf yarım kalmaz", async () => {
      for (const bas of ["X", "XX"]) {
        const [a] = (await alintilar([atif("1", 1)], `Madde 1 – (1)${bas}${"😀".repeat(300)}\nMadde 2 – İki.\nMadde 3 – Üç.\nMadde 4 – Dört.`)).alintilar;
        expect([/\p{Cs}/u.test(a!), a!.length <= 300, a!.length > 270]).toEqual([false, true, true]); // `Cs`: eşi olmayan vekil
      }
    });

    test("boşluksuz uzun metin de sınırı aşmaz", async () => {
      const [a] = (await alintilar([atif("1", 1)], `Madde 1 – (1) ${"X".repeat(500)}\nMadde 2 – İki.\nMadde 3 – Üç.\nMadde 4 – Dört.`)).alintilar;
      expect(a!.length).toBeLessThanOrEqual(300);
      const [b] = (await alintilar([atif("1", 1)], `Madde 1 – (1)${"X".repeat(500)}\nMadde 2 – İki.\nMadde 3 – Üç.\nMadde 4 – Dört.`)).alintilar;
      expect(b).toHaveLength(300);
    });

    test("kesin ayrılamayan fıkrada maddenin sözüdür; olmayan fıkrada, olmayan ya da kaldırılmış maddede ve kaynak düşükken alıntı yoktur", async () => {
      const { z, alintilar: a } = await alintilar([atif("4", 2), atif("1", 9), atif("9"), atif("3")]);
      expect(a).toEqual(["Madde 4 – Dört. İki.", undefined, undefined, undefined]);
      expect(sonuc(z, 0).kunye_eslesir).toBe("bilinmiyor");
      const dusuk = yeniDuzen();
      dusuk.bekci.yanit("bedesten", "mevzuat_ara", hata("http_503"));
      const dusukten = gecerli(await kunyeDogrula(dusuk.ctx, { atiflar: [atif("1")] }));
      expect("alinti" in sonuc(dusukten, 0)).toBe(false);
    });

    test("hangi başlığın kanunun olduğu bilinmiyorsa ve yalnız kaldırılmış hükümlerin belgesi varsa alıntı verilmez", async () => {
      const iki = await alintilar([atif("geçici 1")], "Madde 1 – Bir.\nGeçici Madde 1 – İlki.\nGeçici Madde 1 – İkincisi.\nMadde 4 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.");
      expect([sonuc(iki.z, 0).var, iki.alintilar[0]]).toEqual([true, undefined]);
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: BK, agac: ["41"], metin: METIN_818 });
      const mulga = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("41", "818")] }));
      expect([sonuc(mulga, 0).yururlukte, sonuc(mulga, 0).alinti]).toEqual(["mulga", undefined]);
    });
  });

  // Kaynak kenar başlığını `Madde N` satırının üstüne yazar: maddenin ayıklanan metni sonrakinin başlığıyla biter (5271 m. 275/2).
  test("fıkra: son fıkra mülgaysa ardındaki kenar başlığı notu düşürmez; başlığın üstündeki not numarasız fıkra sanılmaz", async () => {
    const METIN = "Madde 1 – (1) Bir.\n(2) (Mülga: 1/2/2020-7000/1 md.)\nİkinci başlık\nMadde 2 – (1) İki.\n(Ek: 1/2/2020-7000/2 md.)\nÜçüncü başlık\nMadde 3 – (1) Üç.";
    const mulga = await fikraSor(METIN, ["1", 2]);
    expect([mulga.kunye, mulga.z.agent_action_hint]).toEqual([[true], "proceed_with_caveat"]);
    expect(mulga.notlar).toContain("atif_1: fıkra 2 numarasıyla duruyor ama yerinde yalnız değişiklik notu var");
    const yok = await fikraSor(METIN, ["1", 3], ["3", 1]);
    expect(yok.kunye).toEqual([false, true]);
  });

  test.each([
    ["numarasız madde", "Madde 1 – Bir.\nİki.", "maddenin fıkraları numaralı değil"],
    ["(1)'siz ilk fıkra", "Madde 1 – Şunlar:\n(1) Bir.\n(2) İki.", "ilk fıkra (1) ile başlamıyor"],
    ["bent içinde numara", "Madde 1 – (1) Şunlar:\na) Bir:\n(1) Alt.\n(2) Alt iki.", "fıkra numaraları sırayla gitmiyor: (1) numaradan sonra (1) geliyor"],
    ["alıntının içinde numara", "Madde 1 – (1) Şöyle değiştirilmiştir.\n“Yeni bir.\n(2) Yeni iki.”", "numaralı bir satır tırnak içinde"],
  ])("fıkra: %s → künye bilinmiyor, ne «var» ne «yok» denir", async (_ad, madde, neden) => {
    const { z, kunye, notlar } = await fikraSor(`${madde}\nMadde 2 – İki.\nMadde 3 – Üç.`, ["1", 2], ["1", 7]);
    expect([kunye, z.uyari, z.agent_action_hint]).toEqual([["bilinmiyor", "bilinmiyor"], ["fikra_duzeyi_desteklenmiyor"], "proceed_with_caveat"]);
    expect(notlar).toContain(`atif_1, atif_2: fıkra düzeyi doğrulanamaz: yalnız madde kanunun tam metninde bulundu, fıkra denetlenmedi (${neden}); künye eşleşmesi bilinmiyor`);
  });

  test("fıkra: metni eksik okunan kanunda (gövdesi resim) fıkra denetlenmez", async () => {
    const d = yeniDuzen();
    const belge = { ...(await belgeUret("Madde 1 – (1) Bir.\nMadde 2 – (1) İki.\nMadde 3 – (1) Üç.")), uyarilar: [GOVDE_RESIM_UYARISI] };
    kayitlarDunyasi(d, { kunye: bedestenMevzuat("9999", "9999", "SENTETİK KANUN"), agac: ["1", "2", "3"], metin: belgeYaniti(belge) });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ ...kanun("1", "9999"), fikra: 2 }] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, "bilinmiyor", null]);
    expect(z.uyari).toContain("fikra_duzeyi_desteklenmiyor");
  });

  test("fıkra: numarayı iki kanun taşıyorsa ya da madde kanuna metinden çıkarılarak bağlandıysa «fıkra yok» denmez; bulunan fıkra yine vardır", async () => {
    const iki = yeniDuzen();
    const metin = (son: string) => `Madde 1 – (1) Bir.\n${son}\nMadde 2 – (1) İki.\nMadde 3 – (1) Üç.`;
    kayitlarDunyasi(iki, { kunye: bedestenMevzuat("102924", "657", "DEVLET MEMURLARI KANUNU"), agac: ["1"], metin: metin("(2) Bir iki.") }, { kunye: bedestenMevzuat("105418", "657", "HARİTA KANUNU", { tr_uri: null }), agac: ["1"], metin: metin("(2) x.\n(3) y.") });
    const z = gecerli(await kunyeDogrula(iki.ctx, { atiflar: [{ ...kanun("1", "657"), fikra: 2 }, { ...kanun("1", "657"), fikra: 3 }] }));
    expect([0, 1].map((i) => sonuc(z, i).kunye_eslesir)).toEqual([true, "bilinmiyor"]);
    expect(z.uyari).toEqual(["eslesme_belirsiz"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("atif_2: maddenin son fıkrası 2, fıkra 3 onda yok; ama atfın başka bir kanunun maddesi olabileceğinden \"yok\" denmedi");
    const zincir = yeniDuzen();
    kanunDunyasi(zincir);
    const m = gecerli(await kunyeDogrula(zincir.ctx, { metin: "6698 sayılı Kanun'un 4. maddesinin 1. fıkrası, 5. maddesinin 3. fıkrası" }));
    expect(m.sonuclar.map((_, i) => sonuc(m, i).kunye_eslesir)).toEqual([true, "bilinmiyor"]);
  });

  test("E7: kanunun son maddesi vardır, ondan büyük madde yoktur → var:false + bulunamadi, not sınırı söyler (son madde + 1 dahil)", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d); // son madde 6; sonda boş «Diğer Bilgiler»
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("6"), kanun("7"), kanun("63"), kanun("7/A")] }));
    expect(hukumler(z)).toEqual([[true, null], [false, "bulunamadi"], [false, "bulunamadi"], [false, "bulunamadi"]]);
    expect(sonuc(z, 1).kunye_eslesir).toBe("bilinmiyor");
    expect(sonuc(z, 1).resmi_link).toBe("https://mevzuat.invalid/mevzuat/104383");
    for (const [i, madde] of [[2, "7"], [3, "63"], [4, "7/A"]]) expect(z.sorgu_yorumu.notlar).toContain(`atif_${i}: madde ${madde} yok: kanunun son maddesi 6 (Kişisel Verilerin Korunması Kanunu; madde ağacına ve tam metne bakıldı)`);
    expect(z.uyari).toEqual(["olumsuz_bulgu_var"]);
    expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "tamam", sebep: null });
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(d.bekci.sayi("bedesten")).toBe(3); // bir arama, bir metin, «yok» demeden önce bir ağaç: üç atıf paylaşır
  });

  /** 1479'un kaynaktaki gerçek biçimi: maddelerin çoğu toplu başlıkta; ağaçta bunların yalnız ilki var. "Ek Madde 90" sentetiktir: önekli başlık son maddeyi büyütmemeli. */
  const METIN_1479 = [
    "Madde 1 ilâ 23 - (Mülga: 16/5/2006-5502/43 md.)",
    "Madde 24 ilâ 59 - (Mülga: 31/5/2006-5510/106 md.)",
    "Madde 60 – (Mülga: 20/6/1987 - 3396/17 md.)",
    "Madde 61 ilâ 82 - (Mülga: 31/5/2006-5510/106 md.)",
    "Ek Madde 90 – (Ek: 19/4/1979 - 2229/31 md.; Mülga: 31/5/2006-5510/106 md.)",
    "Madde 83 – Bu Kanun yayımı tarihinden itibaren altı ay sonra yürürlüğe girer.",
    "Madde 84 – Bu Kanunu Bakanlar Kurulu yürütür.",
  ].join("\n");

  test("E7: ağaç eksik olabilir (1479'un 84 maddesinden yalnız 1'i ağaçta): madde tam metinde aranır; «yok» iki kaynağa da bakılınca denir ve son madde ikisinin büyüğüdür", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("1"));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(METIN_1479)));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: ["1", "24", "45", "60", "84", "85", "90"].map((m) => kanun(m)) }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], [true, null], [true, null], [true, null], [false, "bulunamadi"], [false, "bulunamadi"]]);
    expect(sonuc(z, 1).kunye_eslesir).toBe(true);
    expect(z.sorgu_yorumu.notlar).toContain("atif_6: madde 85 yok: kanunun son maddesi 84 (Kişisel Verilerin Korunması Kanunu; madde ağacına ve tam metne bakıldı)");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/son madde(?:si)? 1(?!\d)/); // ağaçtaki tek madde "son madde" diye sunulmaz
    expect(d.bekci.sayi("bedesten")).toBe(3); // bir arama, bir metin, bir ağaç: yedi atıf paylaşır
  });

  test("E7: aralık içi boşluk da tam metinde aranır (506 m. 26); aynı kanuna üç boşluk atfı tek metin isteğidir; metinde de yoksa bilinmiyor", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("1", "97", "98", "141", "142", "143"));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("Madde 1 ilâ 96 – (Mülga: 31/5/2006-5510/106 md.)\nMadde 97 – (Mülga: 25/8/1999 - 4447/62 md.)\nMadde 98 ilâ 139 - (Mülga: 31/5/2006-5510/106 md.)\nMadde 141 – Birinci hüküm.\nMadde 142 – İkinci hüküm.\nMadde 143 – Üçüncü hüküm.")));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("26"), kanun("79"), kanun("108"), kanun("140")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], [true, null], ["bilinmiyor", null]]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/atif_4: madde 140 ağaçta ve kanunun tam metninde bulunamadı ama numara kanunun son maddesinden \(143\) büyük değil: .*adıyla sorun: "ek 140", "geçici 140".*"yok" denmedi/);
    expect(d.bekci.sayi("bedesten", "mevzuat_metni")).toBe(1);
  });

  test("E7: yürürlükteki kanunda da önce tam metne bakılır: metinde bulunan madde için ağaç istenmez; ağaçta duran ama metninde yalnız «(Mülga: …)» notu kalan madde (506 m. 97) mulga alır", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("97", "141"));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("Madde 97 – (Mülga: 25/8/1999 - 4447/62 md.)\nMadde 141 – Birinci hüküm.")));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("97"), kanun("141")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null]]);
    expect(yurutme(z)).toEqual(["mulga", "bilinmiyor"]);
    expect(z.sorgu_yorumu.notlar).toContain('atif_1: madde 97 yürürlükten kaldırılmış: kanun metninde yerinde yalnız "(Mülga: …)" notu var');
    expect([d.bekci.sayi("bedesten", "madde_agaci"), d.bekci.sayi("bedesten")]).toEqual([0, 2]); // bir arama, bir metin
  });

  test("E7: iki kanunlu numarada madde birinde kalkmış, öbüründe yürürlükteyse «mulga» denmez (3201 m. 11, 657 m. 4); kaldırıldı demek için hepsinin metni okunmuş olmalı", async () => {
    const NOT = "(Mülga: 1/1/2000-4500/1 md.)";
    const yurtDisi = { kunye: bedestenMevzuat("3201005", "3201", "Yurt Dışında Bulunan Türk Vatandaşları Kanunu"), agac: ["11", "14"], metin: `Madde 11 – ${NOT}\nMadde 14 – ${NOT}` };
    const emniyet = { kunye: bedestenMevzuat("3201003", "3201", "Emniyet Teşkilat Kanunu", { tertip: "3", tr_uri: null }), agac: ["11", "14"], metin: `Madde 11 – Sentetik hüküm.\nMadde 14 – ${NOT}` };
    const d = yeniDuzen();
    kayitlarDunyasi(d, yurtDisi, emniyet);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("11", "3201"), kanun("14", "3201")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null]]);
    expect(yurutme(z)).toEqual(["bilinmiyor", "mulga"]);
    // Hükmün durduğu kayıt; ikisinde de kalkmışsa yürürlükteki serinin (tr:// adresli) kaydı.
    expect([sonuc(z, 0).resmi_link, sonuc(z, 1).resmi_link]).toEqual(["https://mevzuat.invalid/mevzuat/3201003", "https://mevzuat.invalid/mevzuat/3201005"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/atif_1: .*yürürlükten kaldırılmış/);
    // Öbür kanunun metni okunamadıysa madde vardır ama kalktığı söylenemez.
    const d2 = yeniDuzen();
    kayitlarDunyasi(d2, yurtDisi, { ...emniyet, metin: hata("http_404", "belge_servisi") });
    const z2 = gecerli(await kunyeDogrula(d2.ctx, { atiflar: [kanun("14", "3201")] }));
    expect([hukumler(z2), yurutme(z2)]).toEqual([[[true, null]], ["bilinmiyor"]]);
    expect(z2.sorgu_yorumu.notlar).toContain('atif_1: madde 14: kanun metninde yerinde yalnız "(Mülga: …)" notu var; aynı numaralı başka bir kanunun metni okunamadığından (http_404) hüküm verilmedi');
  });

  test("E7: ağaç son maddeyi kaçırabilir (213: kaynak «Madde 4l7» yazmış, ağaç 416'da biter): 417 vardır, 418 yoktur", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("415", "416"));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("Madde 415 – Kaldırılan hükümler.\nMadde 416 – Bu kanun 1 Ocak 1961 tarihinde yürürlüğe girer.\nYürütmeye memur olanlar:\nMadde 4l7 – Bu kanun hükümlerini Bakanlar Kurulu yürütür.")));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("417"), kanun("418")] }));
    expect(hukumler(z)).toEqual([[true, null], [false, "bulunamadi"]]);
    expect(z.sorgu_yorumu.notlar).toContain("atif_2: madde 418 yok: kanunun son maddesi 417 (Kişisel Verilerin Korunması Kanunu; madde ağacına ve tam metne bakıldı)");
  });

  test("E7: son madde iki kaynağın büyüğüdür: ağaç metinden ileri gidiyorsa aradaki madde «yok» sayılmaz; son maddenin bulunmayan harflisi de", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("1", "10"));
    metniVer(d, "1", "8"); // 9 ve 10'un başlığı metinde okunamamış
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("9"), kanun("10/A"), kanun("11")] }));
    expect(hukumler(z)).toEqual([["bilinmiyor", null], ["bilinmiyor", null], [false, "bulunamadi"]]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/atif_2: madde 10\/A .* ama madde 10 var: "A" bent olabilir/); // harfsizi yalnız ağaçta görülse de
    expect(z.sorgu_yorumu.notlar).toContain("atif_3: madde 11 yok: kanunun son maddesi 10 (Kişisel Verilerin Korunması Kanunu; madde ağacına ve tam metne bakıldı)");
  });

  test("E7: tam metin alınamaz ya da okunamazsa ağaca bakılır: ağaçtaki madde vardır (yururlukte bilinmiyor), olmayana «yok» denmez → kaynak_erisilemedi, neden notta; hız sınırındaysa atıf yeniden sorulacaklarda", async () => {
    for (const [yanit, neden] of [
      [hata("hiz_siniri", "jeton_yok"), "hiz_siniri"],
      [hata("http_404", "belge_servisi"), "http_404"],
      [arama([]), "ayristirma"], // belge biçiminde olmayan yanıt
      [belgeYaniti(await belgeUret("MADDE 1 –\n".repeat(100_001))), "ayristirma"], // başlık taraması bitmedi
      [belgeYaniti(await belgeUret("Sayfa şu anda görüntülenemiyor.")), "ayristirma"], // hiç madde başlığı yok: kanun metni değil
    ] as const) {
      const d = yeniDuzen();
      dunya(d, { bedesten: [kayit(1)] });
      kanunDunyasi(d, agac("1", "5"));
      d.bekci.yanit("bedesten", "mevzuat_metni", yanit);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("24"), kanun("3"), kanun("5/A"), kanun("5"), atifOf(kayit(1))] }));
      const erisilemedi = ["bilinmiyor", "kaynak_erisilemedi"];
      expect(hukumler(z), neden).toEqual([erisilemedi, erisilemedi, erisilemedi, [true, null], [true, null]]);
      expect([sonuc(z, 3).yururlukte, d.bekci.sayi("bedesten", "madde_agaci")], neden).toEqual(["bilinmiyor", 1]);
      expect(z.uyari, neden).not.toContain("olumsuz_bulgu_var");
      const notlar = z.sorgu_yorumu.notlar.join("\n");
      expect(notlar, neden).toContain(`atif_1: madde 24 ağaçta yok, kanunun tam metni okunamadı (${neden}); ağaç her maddeyi taşımaz, atıf "yok" sayılmadı`);
      expect(sonuc(z, 0).resmi_link, neden).toBe("https://mevzuat.invalid/mevzuat/104383");
      expect(d.bekci.sayi("bedesten", "mevzuat_metni"), neden).toBe(1); // başarısız istek de yinelenmez
      // atif_4 ağaçta bulundu ama metni okunamadı: yeniden sormak maddenin kalkıp kalkmadığını gösterir (M-15).
      expect(notlar, neden).toContain(`atif_4: kanun metni okunamadı (${neden}): maddenin kalkıp kalkmadığı ya da iptal edilip edilmediği görülemedi`);
      expect(/yanıt alınamayan atıflar: atif_1, atif_2, atif_3, atif_4 \(kaynağın hız sınırı doldu\)/.test(notlar), neden).toBe(neden === "hiz_siniri");
      expect(kaynakDurumu(z, "bedesten"), neden).toMatchObject({ durum: "erisilemedi", sebep: neden });
    }
  });

  test("E7: kanunun kaynakta ne yürürlükteki ne mülga kaydı varsa (3182, 4389; 34 sayılı kararname ve mülga KHK kanun değildir) 'yok' denmez → bilinmiyor + bulunamadi", async () => {
    // Boş yanıt ya da aynı numaralı yalnız Kanun-dışı kayıt: hepsi sağlıklı kaynağın «bu numarada kanun yok» yanıtıdır. Kaynak 34 sayılı Cumhurbaşkanlığı Kararnamesini de MULGA türüyle yazar.
    for (const [no, kayitlar] of [
      ["3182", []],
      ["4389", [bedestenMevzuat("Y1", "4389", "Bir Yönetmelik", { tur: "YONETMELIK", tr_uri: null })]],
      ["551", [mulgaKaydi("336283", "551", "PATENT HAKLARININ KORUNMASI HAKKINDA KANUN HÜKMÜNDE KARARNAME", { tur: "MULGA_KHK" })]],
      ["136", [mulgaKaydi("336500", "136", "BAZI DÜZENLEMELER HAKKINDA KANUN SAYILMAYAN KARARNAME", { tur: "MULGA_CBK" })]],
      ["34", [mulgaKaydi("340696", "34", "TÜRKİYE ADALET AKADEMİSİ HAKKINDA CUMHURBAŞKANLIĞI KARARNAMESİ (KARARNAME NUMARASI: 34)")]],
    ] as [string, Sonuc[]][]) {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", arama(kayitlar));
      metniVer(d, "1", "5"); // kaydın metni istenseydi madde "var" çıkardı
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("5", no), kanun("1", no)] }));
      expect(hukumler(z), no).toEqual([["bilinmiyor", "bulunamadi"], ["bilinmiyor", "bulunamadi"]]);
      expect(acikNotlar(z), no).toContain(`atif_1: ${no} numaralı kanunun kaynakta ne yürürlükteki ne mülga kaydı var; kaynak bütün kanunları taşımaz (3182 ve 4389 da yok), bu yüzden "yok" denmedi`);
      expect(z.uyari, no).toEqual([]);
      expect(kaynakDurumu(z, "bedesten"), no).toMatchObject({ durum: "tamam" });
      expect(z.agent_action_hint, no).toBe("proceed_with_caveat");
      expect(d.bekci.sayi("bedesten"), no).toBe(1); // ağaç ve metin istenmez; iki atıf tek aramayı paylaşır
    }
  });

  // --- yürürlükten kaldırılmış kanun ve madde (kaynakta ayrı kayıt: tür kodu MULGA; canlıda ölçüldü, 22 Aralık 2026) ---

  test("E7: yürürlükten kaldırılmış kanunun maddesi vardır (818) → var:true + yururlukte mulga; önce tam metne bakılır, iki istek yeter", async () => {
    const d = yeniDuzen();
    const karar = bedestenMevzuat("1", "818", "818 SAYILI CUMHURBAŞKANI KARARI", { tur: "CB_KARAR", tr_uri: null }); // aynı numaralı karar Kanun değildir
    kayitlarDunyasi(d, { kunye: karar, agac: [], metin: "" }, { kunye: BK, agac: ["41", "544"], metin: METIN_818 });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("41", "818"), { ...kanun("126", "818"), fikra: 2 }, kanun("24/A", "818")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], [true, null]]);
    expect(yurutme(z)).toEqual(["mulga", "mulga", "mulga"]);
    expect([0, 1, 2].map((i) => sonuc(z, i).kunye_eslesir)).toEqual([true, "bilinmiyor", true]);
    expect(sonuc(z, 0).resmi_link).toBe("https://mevzuat.invalid/mevzuat/335335");
    // Geçiş hükümleri kaldırılmış kanunu uygulatabilir (1086 m. 427–444, 1412 m. 305–326): araç «dayanak gösterilemez» demez.
    expect(z.sorgu_yorumu.notlar).toContain("kanun 818: yürürlükten kaldırılmış kanun (BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ); geçiş hükümleri bazı maddelerini uygulatmayı sürdürebilir (ör. HMK geçici m.3, 5320 m.8), bu denetlenmedi");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("dayanak");
    expect(z.uyari).toEqual(["fikra_duzeyi_desteklenmiyor"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect([d.bekci.sayi("bedesten", "mevzuat_ara"), d.bekci.sayi("bedesten", "mevzuat_metni"), d.bekci.sayi("bedesten", "madde_agaci")]).toEqual([1, 1, 0]);
    // Kaldırılmış kanunun atfı tek başına da "otomatik devam" ettirmez.
    const t = yeniDuzen();
    kayitlarDunyasi(t, { kunye: BK, agac: ["41"], metin: METIN_818 });
    expect(gecerli(await kunyeDogrula(t.ctx, { atiflar: [kanun("41", "818")] })).agent_action_hint).toBe("proceed_with_caveat");
  });

  // Kanun numaraları 1960'ta ve 1961'de baştan başladı: bir numara iki kanunu gösterebilir ve kaynak ikisini birden taşımayabilir.
  test("E7: kaynaktaki mülga kaydı anılan kanun değilse (6763: kaynakta 1956'nın, kararlarda 2016'nın kanunu) ne «mülga» ne «yok» denir", async () => {
    for (const [no, tarih] of [["6763", "24/11/2016"], ["7163", "18/1/2019"]] as const) {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: mulgaKaydi("335472", no, "ESKİ KANUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ"), agac: ["1", "30"], metin: "Madde 1 – Birinci hüküm.\nMadde 30 – Son hüküm." });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("34", no), kanun("30", no)] }));
      expect(hukumler(z), no).toEqual([["bilinmiyor", null], ["bilinmiyor", null]]);
      expect(yurutme(z), no).toEqual(["bilinmiyor", "bilinmiyor"]);
      expect(z.uyari, no).toEqual(["eslesme_belirsiz"]);
      expect(acikNotlar(z), no).toContain(`atif_1: kanun ${no}: kaynakta yalnız aynı numaralı eski bir kanunun kaldırılmış hükümleri var (ESKİ KANUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ); aynı numarayı taşıyan ${tarih} tarihli kanun kaynakta yok, atıf denetlenemedi`);
      expect(d.bekci.sayi("bedesten"), no).toBe(1); // yanlış kanunun metni ve ağacı istenmez
    }
  });

  test("E7: numarasını kaynakta olmayan bir kanunla paylaşan kanunda son madde aşılınca «yok» denmez (5602 m. 27: kaynakta yalnız 2007'nin kanunu var, 1950'nin Tapulama Kanunu yok)", async () => {
    for (const [no, tarih] of [
      ["210", "4/1/1961"], ["2566", "4/7/1934"], ["2587", "21/1/1982"], ["3284", "7/5/1986"], ["4358", "13/1/1943"], ["4784", "6/7/1945"],
      ["5602", "16/3/1950"], ["6304", "9/5/2012"], ["6326", "7/3/1954"], ["6772", "9/2/2017"], ["7338", "14/10/2021"], ["7471", "7/11/2023"],
    ] as const) {
      const d = yeniDuzen();
      const kaynaktaki = { kunye: bedestenMevzuat("1", no, "KAYNAKTAKİ KANUN", { tr_uri: null }), agac: ["1", "3"], metin: "Madde 1 – İlk hüküm.\nMadde 3 – Son hüküm." };
      kayitlarDunyasi(d, kaynaktaki);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("27", no), kanun("3", no)] }));
      expect(hukumler(z), no).toEqual([["bilinmiyor", null], [true, null]]);
      expect(z.uyari, no).toEqual(["eslesme_belirsiz"]);
      expect(z.sorgu_yorumu.notlar, no).toContain(`kanun ${no}: aynı numarayı taşıyan ${tarih} tarihli başka bir kanun kaynakta yok; sonuç yalnız kaynaktaki kanun (KAYNAKTAKİ KANUN) içindir, bulunmayan maddeye "yok" denmez`);
      expect(z.sorgu_yorumu.notlar, no).toContain('atif_1: madde 27 bulunan kanunda yok (son madde 3) ama aynı numaralı kanunların tamamı görülemedi (sayfa dışında kalan, okunamayan ya da kaynakta olmayan kanun var); "yok" denmedi');
      // Bulunan madde de öbür kanunun olabilir: tek başına sorulunca da uyarı gelir.
      const t = yeniDuzen();
      kayitlarDunyasi(t, kaynaktaki);
      expect(gecerli(await kunyeDogrula(t.ctx, { atiflar: [kanun("3", no)] })).uyari, no).toEqual(["eslesme_belirsiz"]);
    }
  });

  test("E7: numarasını kaynakta olmayan bir kanunla paylaşan kanunda kalkmış madde «mülga» sayılmaz (7338 m. 15: öbür kanunda yürürlükte olabilir); ikisi de kaynaktaysa kurallar olağandır", async () => {
    const VERASET = bedestenMevzuat("7338", "7338", "VERASET VE İNTİKAL VERGİSİ KANUNU", { tertip: "3", tr_uri: null });
    const veraset = { kunye: VERASET, agac: ["1", "26"], metin: "Madde 1 – İlk hüküm.\nMadde 15 – (Mülga: 11/7/1972 - 1599/9 md.)\nMadde 26 – Son hüküm." };
    const kaldirilmis = { kunye: mulgaKaydi("335246", "7338", "VERASET VE İNTİKAL VERGİSİ KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"), agac: [], metin: "Madde 30 – (8/6/1959 tarih ve 7338 sayılı Kanunun hükmüdür.)\nEski hüküm." };
    const d = yeniDuzen();
    kayitlarDunyasi(d, veraset, kaldirilmis);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("15", "7338"), kanun("30", "7338"), kanun("31", "7338")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], ["bilinmiyor", null]]);
    expect(yurutme(z)).toEqual(["bilinmiyor", "bilinmiyor", "bilinmiyor"]);
    expect(z.sorgu_yorumu.notlar).toContain("atif_2: madde 30 kanunun kaldırılmış ya da değiştirilmiş hükümleri arasında bulundu; yürürlükteki bütün hükümler görülemediği için bugün yürürlükte olup olmadığı bilinmiyor");
    expect(z.sorgu_yorumu.notlar).toContain('atif_1: madde 15: kanun metninde yerinde yalnız "(Mülga: …)" notu var; kanunun kayıt listesi eksik olabileceğinden hüküm verilmedi');
    const t = yeniDuzen();
    kayitlarDunyasi(t, veraset, kaldirilmis, { kunye: bedestenMevzuat("73380", "7338", "VERGİ USUL KANUNU İLE BAZI KANUNLARDA DEĞİŞİKLİK YAPILMASINA DAİR KANUN", { tr_uri: null }), agac: ["1", "63"], metin: "MADDE 1- İlk hüküm.\nMADDE 63- Son hüküm." });
    const y = gecerli(await kunyeDogrula(t.ctx, { atiflar: [kanun("15", "7338"), kanun("63", "7338"), kanun("64", "7338")] }));
    expect(hukumler(y)).toEqual([[true, null], [true, null], [false, "bulunamadi"]]);
    expect(yurutme(y)[0]).toBe("mulga");
  });

  test("E7: son madde kuralı mülga kanunda da geçerlidir; ağacı boş gelen kanunda (1086) okunan metin yeter; numarası kaynakta bozuk madde (818 m. 71) «yok» sayılmaz", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: BK, agac: ["41", "72", "544"], metin: METIN_818 });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("71", "818"), kanun("545", "818"), kanun("41/B", "818")] }));
    expect(hukumler(z)).toEqual([["bilinmiyor", null], [false, "bulunamadi"], ["bilinmiyor", null]]);
    const notlar = z.sorgu_yorumu.notlar.join("\n");
    expect(notlar).toMatch(/atif_1: madde 71 ağaçta ve kanunun tam metninde bulunamadı ama numara kanunun son maddesinden \(544\) büyük değil: .*numarası kaynakta bozuk.*"yok" denmedi/);
    expect(z.sorgu_yorumu.notlar).toContain("atif_2: madde 545 yok: kanunun son maddesi 544 (BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ; madde ağacına ve tam metne bakıldı)");
    expect(notlar).toMatch(/atif_3: madde 41\/B .*"B" bent olabilir/);
    expect(d.bekci.sayi("bedesten")).toBe(3); // arama, metin, metinde olmayan madde için ağaç: üç atıf paylaşır

    const HUMK = mulgaKaydi("347820", "1086", "HUKUK USULÜ MUHAKEMELERİ KANUNU");
    for (const bosAgac of [arama([]), hata("ayristirma", "data_yok"), hata("ayristirma_kaymasi", "madde_agaci")]) {
      const h = yeniDuzen();
      kayitlarDunyasi(h, { kunye: HUMK, agac: bosAgac, metin: "MADDE 1 – Birinci hüküm.\nMADDE 427 – İkinci hüküm.\nMADDE 582 – Son hüküm." });
      const y = gecerli(await kunyeDogrula(h.ctx, { atiflar: [kanun("427", "1086"), kanun("583", "1086"), kanun("300", "1086")] }));
      expect(hukumler(y)).toEqual([[true, null], [false, "bulunamadi"], ["bilinmiyor", null]]);
      expect(kaynakDurumu(y, "bedesten")).toMatchObject({ durum: "tamam" }); // boş ağaç kaynak arızası gibi gösterilmez
    }
  });

  test("E7: mülga kanunun boş ağacı yalnız kaynak temiz yanıt verdiyse eksiklik sayılmaz: atlanan düğüm, kesik yanıt ya da aramadan sonra oluşan engel varsa «yok» denmez", async () => {
    const HUMK = mulgaKaydi("347820", "1086", "HUKUK USULÜ MUHAKEMELERİ KANUNU");
    const metin = "MADDE 1 – Birinci hüküm.\nMADDE 582 – Son hüküm.";
    for (const [ad, bosAgac, engel] of [["atlanan düğüm", arama([], 0, ["ayristirma_kaymasi_olasi"]), false], ["kesik yanıt", arama([], 5), false], ["yakın engel", arama([]), true]] as const) {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: HUMK, agac: bosAgac, metin });
      d.bekci.yanit("bedesten", "mevzuat_metni", async () => {
        if (engel) d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now), son_kanarya: {} };
        return belgeYaniti(await belgeUret(metin));
      });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("583", "1086"), kanun("582", "1086")] }));
      expect(hukumler(z), ad).toEqual([["bilinmiyor", "kaynak_erisilemedi"], [true, null]]);
      expect(kaynakDurumu(z, "bedesten"), ad).toMatchObject({ durum: "erisilemedi" });
    }
    // Yürürlükteki kanunun ağacı her zaman doludur: boş gelmesi eksiklik belirtisidir.
    for (const bosAgac of [arama([]), hata("ayristirma", "data_yok")]) {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: IIK, agac: bosAgac, metin: METIN_2004 });
      expect(hukumler(gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("371", "2004")] })))).toEqual([["bilinmiyor", "kaynak_erisilemedi"]]);
    }
  });

  test("E7: mülga kanunun metni okunamadıysa ağacındaki madde yine vardır, ağacında olmayana «yok» denmez; metinde olmayan madde için ağaç alınamadıysa da", async () => {
    for (const [metin, neden] of [[hata("http_404", "belge_servisi"), "http_404"], [hata("hiz_siniri"), "hiz_siniri"], ["Sayfa şu anda görüntülenemiyor.", "ayristirma"]] as const) {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: BK, agac: ["41", "544"], metin });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("41", "818"), kanun("72", "818"), kanun("545", "818")] }));
      expect(hukumler(z), neden).toEqual([[true, null], ["bilinmiyor", "kaynak_erisilemedi"], ["bilinmiyor", "kaynak_erisilemedi"]]);
      expect(yurutme(z)[0], neden).toBe("mulga");
      expect(z.uyari, neden).not.toContain("olumsuz_bulgu_var");
      expect(/yanıt alınamayan atıflar: atif_2, atif_3/.test(z.sorgu_yorumu.notlar.join("\n")), neden).toBe(neden === "hiz_siniri");
    }
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: BK, agac: hata("zaman_asimi"), metin: METIN_818 });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("545", "818"), kanun("41", "818")] }));
    expect(hukumler(z)).toEqual([["bilinmiyor", "kaynak_erisilemedi"], [true, null]]);
  });

  test("metindeki «2004 m. 5» İcra ve İflas Kanunu'dur; önünde tarih sözü varsa atıf sayılmaz, okunamayan madde diye bildirilir", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: IIK, agac: ["5", "179", "370"], metin: METIN_2004 });
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "İtiraz üzerine alacaklı tetkik merciine başvurdu (2004 m. 5)." }));
    expect(hukumler(z)).toEqual([[true, null]]);
    expect(sonuc(z, 0).atif).toMatchObject({ tur: "kanun", no: "2004", madde: "5" });
    const y = gecerli(await kunyeDogrula(yeniDuzen().ctx, { metin: "Kira sözleşmesi Mart 2004 m. 5." }));
    expect(y.sonuclar).toEqual([]);
    expect(y.uyari).toEqual(gecerli(await kunyeDogrula(yeniDuzen().ctx, { metin: "Kira sözleşmesi 5434 md.53 uyarınca." })).uyari);
  });

  test("E7: yürürlükteki kanunda bulunmayan madde kaldırılmış hükümlerinde aranır (2004 m. 179/b, 1475 m. 13/A) → var:true + yururlukte mulga; uydurma maddeye «yok» demeden önceki son duraktır", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: IIK_MULGA, agac: ["179"], metin: METIN_2004_MULGA }, { kunye: IIK, agac: ["5", "179", "370"], metin: METIN_2004 });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("179/b", "2004"), kanun("179/c", "2004"), kanun("371", "2004"), kanun("5", "2004"), kanun("150/d", "2004")] }));
    expect(hukumler(z)).toEqual([[true, null], ["bilinmiyor", null], [false, "bulunamadi"], [true, null], [true, null]]);
    const fikrali = yeniDuzen();
    kayitlarDunyasi(fikrali, { kunye: IIK_MULGA, agac: ["179"], metin: METIN_2004_MULGA }, { kunye: IIK, agac: ["5", "179", "370"], metin: METIN_2004 });
    expect(gecerli(await kunyeDogrula(fikrali.ctx, { atiflar: [{ ...kanun("179/b", "2004"), fikra: 1 }] })).sorgu_yorumu.notlar).toContain("atif_1: fıkra düzeyi doğrulanamaz: yalnız madde kanunun kaldırılmış hükümlerinde bulundu, fıkra denetlenmedi; künye eşleşmesi bilinmiyor");
    expect(yurutme(z)).toEqual(["mulga", "bilinmiyor", "bilinmiyor", "bilinmiyor", "bilinmiyor"]); // 150/d'nin mülga belgede yalnız eski hâli var: madde yürürlüktedir
    expect(sonuc(z, 0).resmi_link).toBe("https://mevzuat.invalid/mevzuat/335307");
    expect([1, 2, 4].map((i) => sonuc(z, i).resmi_link)).toEqual(Array(3).fill("https://mevzuat.invalid/mevzuat/102993")); // bulunamayan maddede bağlantı yürürlükteki kanundur
    expect(z.sorgu_yorumu.notlar).toContain("atif_1: madde 179/b yürürlükten kaldırılmış: yürürlükteki metinde yok, kanunun kaldırılmış hükümleri arasında var");
    expect(z.sorgu_yorumu.notlar).toContain("atif_3: madde 371 yok: kanunun son maddesi 370 (İcra ve İflas Kanunu; madde ağacına, tam metne ve kaldırılmış hükümlerine bakıldı)");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toMatch(/ayrı kanun|yürürlükten kaldırılmış kanun/); // mülga belge ikinci bir kanun değildir, kanun yürürlüktedir
    expect([d.bekci.sayi("bedesten", "madde_agaci"), d.bekci.sayi("bedesten", "mevzuat_metni")]).toEqual([1, 2]);
    // Kanunun sonundaki maddeler kaldırılmış olabilir: "yok" ancak iki belgenin de son maddesi aşılınca denir. Kayıtların tamamı görülemediyse bulunan madde kaldırılmış sayılmaz.
    for (const [toplam, beklenen, yururluk] of [[2, [[true, null], ["bilinmiyor", null], [false, "bulunamadi"]], "mulga"], [25, [[true, null], ["bilinmiyor", null], ["bilinmiyor", null]], "bilinmiyor"]] as const) {
      const s = yeniDuzen();
      kayitlarDunyasi(s, { kunye: IIK, agac: ["5", "179", "370"], metin: METIN_2004 }, { kunye: IIK_MULGA, agac: [], metin: "Madde 380 – (18/2/1965 tarih ve 538 sayılı Kanunun hükmüdür.)\nEski hâli." });
      s.bekci.yanit("bedesten", "mevzuat_ara", arama([IIK, IIK_MULGA], toplam));
      const y = gecerli(await kunyeDogrula(s.ctx, { atiflar: [kanun("380", "2004"), kanun("375", "2004"), kanun("381", "2004")] }));
      expect(hukumler(y)).toEqual(beklenen);
      expect(yurutme(y)[0]).toBe(yururluk);
    }
    // Yürürlükteki ağaçta bulunan madde için ne metin ne mülga belge istenir.
    const t = yeniDuzen();
    kayitlarDunyasi(t, { kunye: IIK_MULGA, agac: ["179"], metin: METIN_2004_MULGA }, { kunye: IIK, agac: ["5", "179", "370"], metin: METIN_2004 });
    expect(yurutme(gecerli(await kunyeDogrula(t.ctx, { atiflar: [kanun("179", "2004")] })))).toEqual(["bilinmiyor"]);
    expect(t.bekci.sayi("bedesten")).toBe(2);
  });

  test("E7: mülga belge başka bir kanunun olabilir (6570: bugün İstanbul Tahkim Merkezi, eskiden Gayrimenkul Kiraları Kanunu) → belirsizlik söylenir, ikisine de bakılır", async () => {
    const TAHKIM = bedestenMevzuat("6570", "6570", "İSTANBUL TAHKİM MERKEZİ KANUNU");
    const KIRA = mulgaKaydi("335400", "6570", "GAYRİMENKUL KİRALARI HAKKINDA KANUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: KIRA, agac: ["7"], metin: "Madde 7 – Tahliye sebepleri.\nMadde 16/A – Ek hüküm.\nMadde 17 – Son hüküm." }, { kunye: TAHKIM, agac: ["1", "7", "18"], metin: "MADDE 1- İlk hüküm.\nMADDE 7- Kurullar.\nMADDE 18- Yürütme." });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("7", "6570"), kanun("16/A", "6570"), kanun("19", "6570")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], [false, "bulunamadi"]]);
    expect(yurutme(z)).toEqual(["bilinmiyor", "mulga", "bilinmiyor"]);
    expect(z.uyari).toEqual(["eslesme_belirsiz", "olumsuz_bulgu_var"]);
    expect(z.sorgu_yorumu.notlar).toContain("kanun 6570: kaynakta bu numarayı taşıyan 2 ayrı kanun var (İSTANBUL TAHKİM MERKEZİ KANUNU; GAYRİMENKUL KİRALARI HAKKINDA KANUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ); hangisinin kastedildiği belirsiz, resmi_link maddenin bulunduğu kayıttır");
  });

  test("E7: Anayasa'nın kaldırılmış hükümleri de son duraktır: kaydının adında «Kanun» geçmez (2709)", async () => {
    const d = yeniDuzen();
    const ANAYASA = bedestenMevzuat("2709", "2709", "TÜRKİYE CUMHURİYETİ ANAYASASI", { tr_uri: null });
    const KALDIRILMIS = mulgaKaydi("270900", "2709", "TÜRKİYE CUMHURİYETİ ANAYASASI´NIN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", { tertip: "5" });
    kayitlarDunyasi(d, { kunye: ANAYASA, agac: ["1", "177"], metin: "MADDE 1 – İlk hüküm.\nMADDE 177 – Son hüküm." }, { kunye: KALDIRILMIS, agac: [], metin: "Madde 151 – (12/9/2010 tarih ve 5982 sayılı Kanunun hükmüdür.)\nEski hâli." });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("151", "2709"), kanun("178", "2709")] }));
    expect(hukumler(z)).toEqual([[true, null], [false, "bulunamadi"]]);
    expect(yurutme(z)[0]).toBe("mulga");
    expect(z.sorgu_yorumu.notlar).toContain("atif_2: madde 178 yok: kanunun son maddesi 177 (TÜRKİYE CUMHURİYETİ ANAYASASI; madde ağacına, tam metne ve kaldırılmış hükümlerine bakıldı)");
  });

  test("E7: yürürlükteki metin okunamadıysa mülga belgede bulunan madde vardır ama kaldırılmış sayılmaz (belge değişen maddelerin eski hâlini de taşır); mülga belge okunamadıysa «yok» denmez", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: IIK, agac: ["5", "370"], metin: hata("http_404") }, { kunye: IIK_MULGA, agac: [], metin: METIN_2004_MULGA });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("150/d", "2004"), kanun("371", "2004")] }));
    expect(hukumler(z)).toEqual([[true, null], ["bilinmiyor", "kaynak_erisilemedi"]]);
    expect(yurutme(z)[0]).toBe("bilinmiyor");
    expect(z.sorgu_yorumu.notlar).toContain("atif_1: madde 150/d kanunun kaldırılmış ya da değiştirilmiş hükümleri arasında bulundu; yürürlükteki bütün hükümler görülemediği için bugün yürürlükte olup olmadığı bilinmiyor");

    const m = yeniDuzen();
    kayitlarDunyasi(m, { kunye: IIK, agac: ["5", "370"], metin: METIN_2004 }, { kunye: IIK_MULGA, agac: [], metin: hata("hiz_siniri") });
    const y = gecerli(await kunyeDogrula(m.ctx, { atiflar: [kanun("371", "2004"), kanun("179/b", "2004")] }));
    expect(hukumler(y)).toEqual([["bilinmiyor", "kaynak_erisilemedi"], ["bilinmiyor", "kaynak_erisilemedi"]]);
    expect(y.sorgu_yorumu.notlar).toContain('atif_1: madde 371 yürürlükteki kanunda yok, kaldırılmış hükümlerinin metni okunamadı (hiz_siniri); atıf "yok" sayılmadı');
    expect(y.sorgu_yorumu.notlar.join("\n")).toMatch(/yanıt alınamayan atıflar: atif_1, atif_2 /);
  });

  test("E7: metni yalnız «(Mülga: …)» notu olan madde yürürlükten kalkmıştır (toplu başlık, ardından gelen bölüm başlığı dahil); yeniden düzenlenen ya da bir bölümü kalan madde kalkmış sayılmaz", async () => {
    const KALKMIS: Record<string, string> = {
      "5": "Madde 1 ilâ 23 - (Mülga: 16/5/2006-5502/43 md.)",
      "24": "Madde 24 – (Mülga: 29/7/1970-1319/41 md.)\nİKİNCİ BÖLÜM\nGenel Hükümler[118]\nMemurun başka sınıfta ve derecesinin altında çalıştırılması:",
      "25": "Madde 25- (Ek:5/12/2019-7194/31 md.) (Mülga:14/2/2020-7221/17 md.)",
      "26": "Madde 26 – (Yeniden düzenleme : 2/5/2001 - 4667/17 md.; Mülga: 28/11/2006-5558/1 md.)[13]\nSınava gireceklerin tespiti",
      "27/A": "MADDE 27/A – (Mülga: 25/7/2016-KHK-669/32 md.; Aynen kabul: 9/11/2016-6756/32 md.)",
      "28": "Madde 28, 29 ve 30 – (6/1/1982 tarihli ve 2577 sayılı Kanunun 63 üncü maddesi gereğince mülgadır.)",
      "29": "",
      "40": "Madde 40 ila 42 - (Mülga – 17/4/2013-6460/13 md.)",
      "43": "Madde 43 – (Değişik : 22/5/1987 - 3373/12 md.¸ Mülga 21/2/2001-4629/1 md.)13\nDÖRDÜNCÜ BÖLÜM\n(Mülga Bölüm Başlığı: 21/2/2001 - 4629/6 md.)",
    };
    const DURAN: Record<string, string> = {
      "31": "Madde 31 – (Mülga: 2/7/2012-6352/105 md.) (Başlığı ile Birlikte Yeniden Düzenleme:17/10/2019-7188/23 md.)\n(1) Sentetik hüküm.",
      "32": "Madde 32 – (Mülga: 23/12/1972 - KHK-2/5 md.; Yeniden düzenleme: 12/6/1997 4275/1 md.)\nSentetik hüküm başlığı",
      "33": "Madde 33 – (Mülga birinci fıkra: 2/7/2018-KHK-703/12 md.)",
      "34": "Madde 34 – 1 - (Mülga : 25/10/1963-353/259 md.)\n2 - Bu fıkra yürürlüktedir.",
      "35": "Madde 35 – Sentetik hüküm (Mülga: 14/10/2021-7338/17 md.)",
      "36": "Madde 36 – (Mülga: 5/2/1951- 5713/1 md.; ihya: 16/7/1964- 502/1 md.)",
      "37": "Madde 37 – A) (Mülga: 14/7/2004-5219/5 md.)\nB) Bu bent yürürlüktedir.",
      "38": "Madde 38 – Bu Kanuna aykırı hükümler mülgadır.",
      "39": "Madde 39 – (Mülga: 2/7/2012-6352/105 md.)\nKalan hüküm yürürlüktedir.[12]",
      "44": "Madde 44 – (Mülga: 2/7/2012-6352/105 md.)\nKalan hüküm yürürlüktedir.\nSonraki maddenin kenar başlığı", // yalnız son satıra bakılsa kalkmış sayılırdı
    };
    const maddeler = [...Object.keys(KALKMIS), ...Object.keys(DURAN)];
    const sirali = Object.entries({ ...KALKMIS, ...DURAN }).sort(([a], [b]) => Number.parseInt(a) - Number.parseInt(b)); // kanunda maddeler numara sırasıyla durur
    const d = yeniDuzen();
    kanunDunyasi(d, agac("99"));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret([...sirali.map(([, metin]) => metin), "Madde 99 – Son hüküm."].join("\n"))));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: maddeler.map((m) => kanun(m)) }));
    expect(z.sonuclar.map((_, i) => [maddeler[i], sonuc(z, i).var, sonuc(z, i).yururlukte])).toEqual([...Object.keys(KALKMIS).map((m) => [m, true, "mulga"]), ...Object.keys(DURAN).map((m) => [m, true, "bilinmiyor"])]);
    expect(z.sorgu_yorumu.notlar).toContain('atif_2: madde 24 yürürlükten kaldırılmış: kanun metninde yerinde yalnız "(Mülga: …)" notu var');
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  // --- Anayasa Mahkemesi iptali ---

  /** Tek belgeli dünyada (numaralı son madde 999) atıfları sorar. */
  const metindeSor = async (metin: string, ...maddeler: string[]): Promise<{ d: Duzen; z: Zarf }> => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("999"));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(metin)));
    return { d, z: gecerli(await kunyeDogrula(d.ctx, { atiflar: maddeler.map((m) => kanun(m)) })) };
  };
  const AYM = "Anayasa Mahkemesinin 11/10/2023 tarihli ve E.: 2020/76; K.: 2023/172 sayılı Kararı ile";

  test("AYM iptali: yerinde yalnız değişiklik notları ve iptal kalan madde (5651 m. 9, 4721 m. 187) vardır ama not kararı yazar, ipucu temkinlidir; yururlukte bilinmiyor", async () => {
    const UZUN = `İptal: ${Array(4).fill(AYM).join(", ")}`; // kaynaktaki en uzunu 129 karakter; daha uzunu yanıtı şişirmesin
    const IPTAL: Record<string, [madde: string, not: string]> = {
      "3": ["MADDE 3 – (İptal: Anayasa Mahkemesi’nin 16/2/2012 tarihli ve E.: 2011/35, K.: 2012/23 sayılı Kararı ile.)\nSentetik kenar başlığı", "İptal: Anayasa Mahkemesi’nin 16/2/2012 tarihli ve E.: 2011/35, K.: 2012/23 sayılı Kararı ile."],
      "9": [`MADDE 9- (Değişik: 6/2/2014-6518/93 md.) (İptal:${AYM})`, `İptal:${AYM}`],
      "13": [`MADDE 13 – (1) (İptal: ${AYM}.)`, `İptal: ${AYM}.`],
      "30": [`MADDE 30 – (İptal: Anayasa Mahkemesinin 1/2/2020 tarihli ve E.:2019/1; K.:2020/2 sayılı Kararı ile) (Yeniden Düzenleme:4/7/2021-7524/1 md.) (İptal: ${AYM}.)`, `İptal: ${AYM}.`],
      "40": [`Madde 40 – (İptal birinci fıkra: ${AYM})\n(İptal ikinci fıkra: ${AYM})`, `İptal ikinci fıkra: ${AYM}`],
      "167": [`Madde 167 – (Değişik : 2/5/2001 - 4667/80 md. ; İptal: ${AYM}.)\nSentetik kenar başlığı:`, `İptal: ${AYM}.`],
      "187": [`MADDE 187.- (İptal cümleler: ${AYM}.)`, `İptal cümleler: ${AYM}.`],
      "188": [`MADDE 188 – (${UZUN})`, `${UZUN.slice(0, 199)}…`],
    };
    const maddeler = Object.keys(IPTAL);
    const { d, z } = await metindeSor([...Object.values(IPTAL).map(([m]) => m), "Madde 999 – Son hüküm."].join("\n"), ...maddeler);
    expect(z.sonuclar.map((_, i) => [maddeler[i], sonuc(z, i).var, sonuc(z, i).kunye_eslesir, sonuc(z, i).yururlukte, sonuc(z, i).hata_kodu])).toEqual(maddeler.map((m) => [m, true, true, "bilinmiyor", null]));
    for (const [i, m] of maddeler.entries()) {
      expect(z.sorgu_yorumu.notlar).toContain(`atif_${i + 1}: madde ${m}: kanun metninde yerinde yalnız iptal notu var (${IPTAL[m]![1]}); iptalin yürürlüğe girişi ertelenmiş olabilir, bu denetlenmedi`);
    }
    expect(d.bekci.sayi("bedesten")).toBe(2); // arama + metin: ek istek yok
    // Uyarı kodu yoktur; ipucunu tek başına bu madde yükseltir.
    const { z: tek } = await metindeSor(`${IPTAL["9"]![0]}\nMadde 999 – Son hüküm.`, "9");
    expect([tek.uyari, tek.agent_action_hint]).toEqual([[], "proceed_with_caveat"]);
    // Notun kendisi «mülgadır.» diye bitse de not iptal notudur: ipucu düşmez (M-25).
    const { z: ikili } = await metindeSor("Madde 3 – (İptal: Anayasa Mahkemesinin 1/2/2023 tarihli ve E.: 2022/1, K.: 2023/2 sayılı Kararı ile madde mülgadır.)\nMadde 999 – Son hüküm.", "3");
    expect([ikili.uyari, ikili.agent_action_hint]).toEqual([[], "proceed_with_caveat"]);
  });

  test("AYM iptali: iptalden sonra yeniden düzenlenen, bir bölümü kalan ya da «iptal» sözünü başka anlamda taşıyan madde iptal sayılmaz; iptalden sonra kaldırılan madde mülgadır", async () => {
    const DURAN = {
      "31": `MADDE 31 – (İptal: ${AYM}; Yeniden düzenleme: 2/7/2024-7520/1 md.)\nSentetik kenar başlığı`,
      "32": `MADDE 32 – (İptal birinci fıkra: ${AYM})\nKalan fıkra yürürlüktedir.`,
      "33": "MADDE 33 – (1) Aşağıdaki hâllerde izin iptal edilir:\na) sentetik bent,",
      "34": `MADDE 34 – (İptal: ${AYM}; Değişik:16/7/2024-7521/17 md.)`,
    };
    const { z } = await metindeSor([...Object.values(DURAN), "Madde 999 – Son hüküm."].join("\n"), ...Object.keys(DURAN));
    expect(hukumler(z)).toEqual(Object.keys(DURAN).map(() => [true, null]));
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("iptal");
    expect(z.agent_action_hint).toBe("auto_proceed");
    const { z: mulga } = await metindeSor(`Madde 5 – (Değişik: 24/11/1994 - 4049/5 md.; İptal: ${AYM}; Mülga: 27/1/2024-7505/6 md.)\nMadde 999 – Son hüküm.`, "5");
    expect(yurutme(mulga)).toEqual(["mulga"]);
    expect(mulga.sorgu_yorumu.notlar.join("\n")).not.toContain("iptal notu");
  });

  test("AYM iptali: aynı numaralı iki kanunda madde birinde iptal edilmiş, öbüründe duruyorsa duran bulunur; öbüründe yoksa iptal notu yazılır (5661 m. 2)", async () => {
    const iki = async (ikinci: string): Promise<Zarf> => {
      const d = yeniDuzen();
      const yeniKayit = bedestenMevzuat("102924", "657", "DEVLET MEMURLARI KANUNU");
      const eskiKayit = bedestenMevzuat("105418", "657", "HARİTA KANUNU", { tr_uri: null });
      kayitlarDunyasi(d, { kunye: yeniKayit, agac: ["9"], metin: `Madde 2 – (İptal: ${AYM})\nMadde 9 – Son hüküm.` }, { kunye: eskiKayit, agac: ["9"], metin: ikinci });
      return gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("2", "657")] }));
    };
    const duran = await iki("Madde 2 – Sentetik hüküm.\nMadde 9 – Son hüküm.");
    expect([sonuc(duran, 0).var, sonuc(duran, 0).resmi_link]).toEqual([true, "https://mevzuat.invalid/mevzuat/105418"]);
    expect(duran.sorgu_yorumu.notlar.join("\n")).not.toContain("iptal notu");
    const iptal = await iki("Madde 1 – Sentetik hüküm.\nMadde 9 – Son hüküm.");
    expect([sonuc(iptal, 0).var, sonuc(iptal, 0).resmi_link]).toEqual([true, "https://mevzuat.invalid/mevzuat/102924"]);
    expect(iptal.sorgu_yorumu.notlar.join("\n")).toContain(`atif_1: madde 2: kanun metninde yerinde yalnız iptal notu var (İptal: ${AYM})`);
  });

  test("AYM iptali: kaldırılmış kanunun iptal edilmiş maddesi mülga kalır; iptal notu yine yazılır", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: BK, agac: ["9"], metin: `Madde 2 – (İptal: ${AYM})\nMadde 9 – Son hüküm.` });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("2", "818")] }));
    expect(yurutme(z)).toEqual(["mulga"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("madde 2: kanun metninde yerinde yalnız iptal notu var");
  });

  test("M-13: maddeden geriye yalnız değişiklik notları kalmış ama kalktığı notun yazımından kesin okunmuyorsa not «kalkmış olabilir, metni okuyun» der, ipucu temkinlidir; `mulga` denmez", async () => {
    // Kaynaktaki gerçek yazımlar; parantezdeki, görüldüğü maddedir.
    const KALMAYAN = [
      ["3", "MADDE 3 – ((Mülga:2/7/2018-KHK-703/92 md.)"], // ayraç dengesiz (6083 m. 3)
      ["5", "Madde 5 – (Değişik: 26/8/1993 - KHK - 519/2 md.) İptal: Anayasa Mahkemesinin 25/11/1993 tarihli ve E.1993/51, K.1993/53 sayılı Kararı ile.)"], // (2876 m. 5)
      ["6", "Madde 6 – (Mülga:31/12/1989 tarih itibarı ile; 25/3/1987 - 3332/Geçici 1 md.)"], // (3332 m. 6)
      ["11", "Madde 11 – (Mülga birinci fıkra:2/7/2018-KHK-703/95 md.)\n(Ek fıkra: 21/3/2018-7103/64 md.) (Mülga ikinci fıkra: 29/5/2025-7549/25 md.)"], // bütün fıkralar tek tek (4865 m. 15)
      ["32", "Madde 32 – (Mülga: 22/2/2018-7100/6 md.)\n(…)[26]"], // (2547 m. 32)
      ["34/C", "Madde 34/C – (Ek:2/6/2004 – 5183/9 md.; (Mülga: 9/2/2011-6110/14 md.)\nSentetik kenar başlığı"], // (2575 m. 34/C)
      ["83", "Madde 83 – (Mülga: 16/6/1964-477/49 md. delaletiyle 64 md. ile) (22/3/2000-4551/38)"], // (1632 m. 83)
      ["173", "Madde 173 – (Mülga: 31/7/1970 – 1323/19 md.)."], // nottan sonra yalnız nokta (926 m. 173)
    ] as const;
    const DURAN = [
      ["185", "Madde 185 – Sentetik hüküm olamaz.45\n(Mülga ikinci fıkra: 8/4/2010-5980/32 md.)"], // cümle eski düz dipnot numarasıyla bitiyor (298 m. 85)
      ["186", "Madde 186 – (Mülga birinci fıkra: 8/4/2010-5980/32 md.)\nSentetik görevler şunlardır:\na) Planlamak"], // hüküm sayılan bentlerdir
      ["187", `Madde 187 – (İptal: ${AYM}; (Yeniden düzenleme: 2/7/2024-7520/1 md.)\nSentetik kenar başlığı`], // son olay maddeyi yeniden kuruyor
      ["188", "Madde 188 – (Mülga birinci fıkra: 8/4/2010-5980/32 md.)\nSentetik hüküm sürer.[46]"],
    ] as const;
    const maddeler = [...KALMAYAN, ...DURAN].map(([no]) => no);
    const { z } = await metindeSor([...[...KALMAYAN, ...DURAN].map(([, metin]) => metin), "Madde 999 – Son hüküm."].join("\n"), ...maddeler);
    expect(z.sonuclar.map((_, i) => [maddeler[i], sonuc(z, i).var, sonuc(z, i).kunye_eslesir, sonuc(z, i).yururlukte, sonuc(z, i).hata_kodu])).toEqual(maddeler.map((m) => [m, true, true, "bilinmiyor", null]));
    const NOT = "kanun metninde yerinde yalnız değişiklik notları var: yürürlükten kalkmış ya da iptal edilmiş olabilir, metni okuyun (mevzuat_getir)";
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("kalkmış"))).toEqual(KALMAYAN.map(([m], i) => `atif_${i + 1}: madde ${m}: ${NOT}`));
    const [UC, DUR] = [KALMAYAN[0][1], DURAN[0][1]];
    expect([(await metindeSor(`${UC}\nMadde 999 – Son hüküm.`, "3")).z.agent_action_hint, (await metindeSor(`${DUR}\nMadde 999 – Son hüküm.`, "185")).z.agent_action_hint]).toEqual(["proceed_with_caveat", "auto_proceed"]);

    // Aynı numaralı öbür kanunda madde duruyorsa o bulunur; birinde kesin kalkmış, öbüründe belirsizse kesin "mulga" denmez. Bütünü kaldırılmış kanunda not gerekmez.
    const iki = async (...metinler: string[]): Promise<Zarf> => {
      const d = yeniDuzen();
      kayitlarDunyasi(d, ...metinler.map((metin, i) => ({ kunye: bedestenMevzuat(`657${i}`, "657", `SENTETİK KANUN ${i}`), agac: ["9"], metin: `${metin}\nMadde 9 – Son hüküm.` })));
      return gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("3", "657")] }));
    };
    const duran = await iki(UC, "Madde 3 – Sentetik hüküm.");
    expect([sonuc(duran, 0).resmi_link, duran.sorgu_yorumu.notlar.join("\n").includes(NOT)]).toEqual(["https://mevzuat.invalid/mevzuat/6571", false]);
    for (const obur of [UC, `Madde 3 – (İptal: ${AYM})\nSentetik kenar başlığı:`]) {
      const belirsiz = await iki("Madde 3 – (Mülga: 2/7/2018-KHK-703/92 md.)", obur);
      expect([yurutme(belirsiz), belirsiz.sorgu_yorumu.notlar.join("\n").includes(NOT)], obur).toEqual([["bilinmiyor"], true]);
    }
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: BK, agac: ["9"], metin: `${UC}\nMadde 9 – Son hüküm.` });
    const kalkmis = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("3", "818")] }));
    expect([yurutme(kalkmis), kalkmis.sorgu_yorumu.notlar.join("\n").includes(NOT)]).toEqual([["mulga"], false]);
  });

  // Kaynak olayları kimi önekli maddede noktalı virgülle değil noktayla ayırır (506 geçici m. 71–74, 5434 geçici m. 134 ve 135, 1479 ek m. 2, 3291 ek m. 4 …: tohumda 13 madde).
  test("H1 (I-2): aynı ayraçta önceki nottan noktayla ayrılmış kaldırma ve iptal notu da görülür; noktadan sonraki «ek» sözü olay sayılmaz, noktadan sonra yeniden düzenlenen madde kalkmış sayılmaz", async () => {
    const GELEN = "4/4/1997 - 4277/1 md. ile gelen Geçici 5 inci md. hükmü olup, 1/2/1999 tarih ve 4520 sayılı Kanun ile madde numarası teselsül ettirilmiştir.";
    const KARAR = "İptal: An. Mah. 6/6/2002 – E. 2001/44, K. 2002/29 sayılı Kararı ile.";
    const MULGA = 'yürürlükten kaldırılmış: kanun metninde yerinde yalnız "(Mülga: …)" notu var';
    const IPTAL = `: kanun metninde yerinde yalnız iptal notu var (${KARAR}); iptalin yürürlüğe girişi ertelenmiş olabilir, bu denetlenmedi`;
    const OLABILIR = ": kanun metninde yerinde yalnız değişiklik notları var: yürürlükten kalkmış ya da iptal edilmiş olabilir, metni okuyun (mevzuat_getir)";
    const MADDELER: [ad: string, metin: string, yururlukte: string, not: string | null][] = [
      ["1", "Madde 1 – (Ek: 19/4/1999 - 4529/33 md. Mülga: 31/5/2006-5510/106 md.)", "mulga", ` ${MULGA}`],
      ["geçici 71", `Geçici Madde 71 – (${GELEN} Mülga: 9/5/2000 - 4642/1 md.)`, "mulga", ` ${MULGA}`],
      ["geçici 72", `Geçici Madde 72 – (${GELEN} Mülga 9/5/2000 - 4642/1 md.)`, "mulga", ` ${MULGA}`], // iki noktasız
      ["geçici 134", `Geçici Madde 134 – (${GELEN} ${KARAR})`, "bilinmiyor", IPTAL],
      ["ek 4", `Ek Madde 4 – (Ek: 13/8/2003-4933/1 md.; Aynen Kabul: 22/2/2004 - 5074/1 md. ${KARAR})`, "bilinmiyor", IPTAL],
      ["ek 5", "Ek Madde 5 – ((Ek: 2/7/2008-5703/92 md. Mülga: 4/7/2019-7180/3 md.)", "bilinmiyor", OLABILIR], // ayraç dengesiz
      ["ek 6", "Ek Madde 6 – (Ek: 1/1/2000 - 4500/1 md.; Mülga: 2/2/2002 - 4700/7 md. Ek 3 üncü madde hükmüdür.)", "mulga", ` ${MULGA}`],
      ["ek 7", "Ek Madde 7 – (Mülga: 1/1/2000 - 4500/1 md. Yeniden düzenleme: 2/2/2002 - 4700/3 md.)", "bilinmiyor", null],
      ["ek 8", `Ek Madde 8 – (${KARAR} Değişik: 1/1/2003 - 4800/1 md.)`, "bilinmiyor", null],
    ];
    const adlar = MADDELER.map(([ad]) => ad);
    const { z } = await metindeSor([...MADDELER.map(([, metin]) => metin), "Madde 999 – Son hüküm."].join("\n"), ...adlar);
    expect(z.sonuclar.map((_, i) => [adlar[i], sonuc(z, i).var, sonuc(z, i).yururlukte])).toEqual(MADDELER.map(([ad, , yururlukte]) => [ad, true, yururlukte]));
    expect(adlar.map((_, i) => z.sorgu_yorumu.notlar.filter((n) => n.startsWith(`atif_${i + 1}: `)))).toEqual(MADDELER.map(([ad, , , not], i) => (not === null ? [] : [`atif_${i + 1}: madde ${ad}${not}`])));
    const ipucu = async (i: number): Promise<string> => (await metindeSor(`${MADDELER[i]![1]}\nMadde 999 – Son hüküm.`, adlar[i]!)).z.agent_action_hint;
    expect([await ipucu(1), await ipucu(3), await ipucu(7)]).toEqual(["proceed_with_caveat", "proceed_with_caveat", "auto_proceed"]);
  });

  test("AYM iptali yalnız dipnotta yazıyorsa (HMK m. 326) not dipnotun numarasını verir, ipucu temkinlidir; başka dipnot sayılmaz, başlıktaki dipnot kendi maddesinindir; ek istek yok", async () => {
    const METIN = [
      "MADDE 326- (1) Sentetik kural.\n(2) Sentetik ikinci kural.[39]\n(3) Sentetik üçüncü kural.[40]",
      "MADDE 340- (1) Sentetik hüküm.\nİstinaf yoluna başvurulabilen kararlar[44]", // sonraki maddenin kenar başlığı metnin sonunda kalır
      "MADDE 341- (1) Sentetik hüküm.[45] (2) Sentetik fıkra.[46]",
      "MADDE 342- (1) Sentetik hüküm.[47]",
      "MADDE 343- Sentetik başlık gibi biten tek satır[48]",
      "MADDE 999- (1) Son hüküm.\na) son bent[49]",
      "[39] Anayasa Mahkemesinin 1/2/2023 tarihli ve E.: 2022/1, K.: 2023/2 sayılı Kararı ile bu fıkranın bir bölümü iptal edilmiştir.",
      `[40] ${AYM} bu fıkra iptal edilmiştir.`,
      `[44] ${AYM} bu başlıktan sonraki fıkra iptal edilmiştir.`,
      `[45] ${AYM} birinci fıkra iptal edilmiştir.`,
      "[46] 2/3/2024 tarihli ve 7499 sayılı Kanunla bu fıkra değiştirilmiştir.",
      "[47] 2/3/2024 tarihli ve 7499 sayılı Kanunla bu fıkra değiştirilmiştir.",
      `[48] ${AYM} bu madde iptal edilmiştir.`,
      `[49] ${AYM} bu bent iptal edilmiştir.`,
    ].join("\n");
    const { d, z } = await metindeSor(METIN, "326", "340", "341", "342", "343", "999");
    expect(hukumler(z)).toEqual(Array(6).fill([true, null]));
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("dipnot"))).toEqual([
      "atif_1: maddenin [39], [40] numaralı dipnotları Anayasa Mahkemesi iptal kararlarını anıyor: iptal edilen bu bölümler ya da onları değiştiren hükümler olabilir, dipnotları okuyun (mevzuat_getir)",
      "atif_3: maddenin [44], [45] numaralı dipnotları Anayasa Mahkemesi iptal kararlarını anıyor: iptal edilen bu bölümler ya da onları değiştiren hükümler olabilir, dipnotları okuyun (mevzuat_getir)",
      ...["[48]", "[49]"].map((no, i) => `atif_${[5, 6][i]}: maddenin ${no} numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun (mevzuat_getir)`),
    ]);
    expect([z.uyari, z.agent_action_hint]).toEqual([[], "proceed_with_caveat"]);
    expect(d.bekci.sayi("bedesten")).toBe(2);
    expect((await metindeSor(METIN, "340", "342")).z.agent_action_hint).toBe("auto_proceed");
    // Bütünü kaldırılmış kanunun dipnotlu maddesi de kalkmıştır: iki not birden.
    const mulga = yeniDuzen();
    kayitlarDunyasi(mulga, { kunye: BK, agac: ["41"], metin: `Madde 41 – Sentetik hüküm.[5]\nMadde 544 – Son hüküm.\n[5] ${AYM} bu madde iptal edilmiştir.` });
    const kalkmis = gecerli(await kunyeDogrula(mulga.ctx, { atiflar: [kanun("41", "818")] }));
    expect([yurutme(kalkmis), kalkmis.sorgu_yorumu.notlar.some((n) => n.startsWith("atif_1: maddenin [5] numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor"))]).toEqual([["mulga"], true]);
  });

  test("iptal dipnotu `mevzuat_getir`dekiyle aynı kuralla maddesine bağlanır: ayraçsız yinelenen numara (1136 m. 29) ve kaldırma notunun dipnotu da sayılır, komşu maddenin ve bölümün başlığındaki sayılmaz", async () => {
    const METIN = [
      "Madde 28 – (Yeniden düzenleme: 2/5/2001 - 4667/17 md.; Mülga: 28/11/2006-5558/1 md.)[13]\nSentetik kenar başlığı",
      "Madde 29 – (Yeniden düzenleme: 2/5/2001 - 4667/18 md.; Mülga: 28/11/2006-5558/1 md.)13", // kaynak dipnotu ilk yerinde ayraçla, sonrakilerde ayraçsız yazar
      "Madde 30 – Sentetik hüküm olamaz.14\nII. Sentetik başlık13[15]", // 14'ün ayraçlısı önce geçmiyor: dipnot numarası değildir. Başlık m. 31'indir (TBK m. 343 ve 344)
      "Madde 31 – Sentetik hüküm.[14]\nÜÇÜNCÜ BÖLÜM[16]\nSentetik bölüm adı", // bölümün dipnotu hiçbir maddenin değildir (1136 m. 78)
      "Madde 32 – Sentetik hüküm.\nIII. Sentetik (…)[17] Kurulu", // im başlığın ortasında (Anayasa m. 158 ve 159)
      "Madde 33 – Sentetik hüküm.",
      "Madde 999 – Son hüküm.",
      `[13] 28/11/2006 tarihli ve 5558 sayılı Kanunun 1 inci maddesiyle düzenlenen bu hüküm, ${AYM} iptal edilmiştir.`,
      ...["14", "15", "16", "17"].map((no) => `[${no}] ${AYM} sentetik hüküm ${no} iptal edilmiştir.`),
    ].join("\n");
    const { z } = await metindeSor(METIN, "28", "29", "30", "31", "32", "33");
    const dipnotlar = (n: string): string[] => (n.includes("numaralı dipnot") ? [`${n.split(":")[0]} ${(n.match(/\[[0-9]+\]/g) ?? []).join("")}`] : []);
    expect(acikNotlar(z).flatMap(dipnotlar)).toEqual(["atif_1 [13]", "atif_2 [13]", "atif_4 [13][15][14]", "atif_6 [17]"]);
    // Maddeyi kaldıran hüküm iptal edilmiş olabilir: kaynağın metni «Mülga» dediği için hüküm kalır, not dipnotu ayrıca söyler.
    expect(yurutme(z)).toEqual(["mulga", "mulga", ...Array(4).fill("bilinmiyor")]);
    expect(acikNotlar(z).filter((n) => n.startsWith("atif_2: "))).toEqual([
      "atif_2: maddenin [13] numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun (mevzuat_getir)", // atif_1 ile ortak not
      'atif_2: madde 29 yürürlükten kaldırılmış: kanun metninde yerinde yalnız "(Mülga: …)" notu var',
    ]);
    expect((await metindeSor(METIN, "30", "32")).z.agent_action_hint).toBe("auto_proceed");

    // Yürütme maddesinin ardına eklenmiş metin (3160) zaten ayrılmıştır: onun başlığı aranırken maddenin kendi satırı atılmaz.
    const eklenmis = await metindeSor(["Madde 1 – Sentetik hüküm.", "Madde 17 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.[7]", "EK CETVEL", "Sentetik kenar başlığı[8]", "MADDE 50- (1) Sentetik.", `[7] ${AYM} bu madde iptal edilmiştir.`, "[8] Sentetik açıklama."].join("\n"), "17");
    expect(eklenmis.z.sorgu_yorumu.notlar.flatMap(dipnotlar)).toEqual(["atif_1 [7]"]);
  });

  // --- ek, geçici, muvakkat ve mükerrer madde (Tur 5 H1) ---

  /** Kaynağın kuruluşu: ek ve geçici maddeler yürürlük ve yürütme maddelerinden önce, kanuna işlenemeyen hükümler onlardan sonra gelir. */
  const METIN_ONEKLI = [
    "Madde 1 – Birinci hüküm.",
    "Madde 2 – İkinci hüküm.",
    "Mükerrer Madde 2 – Mükerrer hüküm.",
    "Ek Madde 1 – Ek hüküm.",
    "Ek Madde 2 – (Mülga: 1/2/2026-9998/3 md.)",
    "Ek Geçici Madde 1 – Ek geçici hüküm.",
    "Geçici Madde 1 – Geçici hüküm.",
    `Geçici Madde 2 – (İptal: ${AYM})`,
    "Geçici Madde 3 – Süren hüküm.[1]",
    "Muvakkat Madde 5 – Muvakkat hüküm.",
    "Madde 3 – Bu Kanun yayımı tarihinde yürürlüğe girer.",
    "Madde 4 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.",
    "1/2/2026 TARİHLİ VE 9998 SAYILI KANUNUN İŞLENEMEYEN HÜKÜMLERİ",
    "Geçici Madde 1 – Başka kanunun geçici hükmü.",
    "Geçici Madde 9 – Başka kanunun geçici hükmü.",
    `[1] ${AYM} bu maddenin ikinci cümlesi iptal edilmiştir.`,
  ].join("\n");
  const K9999 = bedestenMevzuat("9999", "9999", "SENTETİK ÖNEKLİ KANUN");
  const maddeAdlari = (z: Zarf): unknown[] => z.sonuclar.map((_, i) => (sonuc(z, i).atif as { madde: string }).madde);
  /** Aynı söz birkaç atfın notuysa tek satırda toplanmış olabilir: `atif_1, atif_2: …`. */
  const atifNotlari = (z: Zarf, no: number): string[] =>
    z.sorgu_yorumu.notlar.flatMap((n) => {
      const [, atiflar, soz] = /^(atif_\d+(?:, atif_\d+)*): ([\s\S]+)$/.exec(n) ?? [];
      return atiflar !== undefined && soz !== undefined && atiflar.split(", ").includes(`atif_${no}`) ? [soz] : [];
    });
  const onekliSor = async (...maddeler: string[]): Promise<{ d: Duzen; z: Zarf }> => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1", "2", "3", "4"], metin: METIN_ONEKLI });
    return { d, z: gecerli(await kunyeDogrula(d.ctx, { atiflar: maddeler.map((m) => kanun(m, "9999")) })) };
  };

  test("H1: önekli madde tam metinde kendi adıyla doğrulanır; yanıt kanonik adı taşır, madde ağacı sorulmaz, düz madde ile karışmaz", async () => {
    const { d, z } = await onekliSor("ek 1", "Geçici Madde 3", "mük. 2", "2 mükerrer", "Ek Geçici Madde 1", "2");
    expect(hukumler(z)).toEqual(Array(6).fill([true, null]));
    expect(maddeAdlari(z)).toEqual(["ek 1", "geçici 3", "mükerrer 2", "mükerrer 2", "ek geçici 1", "2"]);
    expect([z.sonuclar.map((_, i) => sonuc(z, i).kunye_eslesir), z.uyari]).toEqual([Array(6).fill(true), []]);
    expect(sonuc(z, 0).resmi_link).toBe("https://mevzuat.invalid/mevzuat/9999");
    expect([d.bekci.sayi("bedesten", "madde_agaci"), d.bekci.sayi("bedesten", "mevzuat_metni")]).toEqual([0, 1]);
    // Düz numara önekli maddeyi, önekli ad düz maddeyi getirmez: «ek 3» kanunda yok, 3. madde var; 5. madde yok, muvakkat 5 var.
    const karisik = (await onekliSor("ek 3", "5")).z;
    expect(hukumler(karisik)).toEqual([["bilinmiyor", "bulunamadi"], [false, "bulunamadi"]]);
  });

  test("H2: metinden ayıklanan önekli madde kendi adıyla doğrulanır: aynı numaralı düz madde ayrı sonuçtur, açık atıfla birleşir, bulunmayana «yok» denmez", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1", "2", "3", "4"], metin: METIN_ONEKLI });
    const metin = "9999 sayılı Kanun'un 1. ve geçici 1. maddeleri, ek 1 ve 2. maddeleri ile geçici 99. maddesi";
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("Geçici Madde 1", "9999")], metin }));
    expect(maddeAdlari(z)).toEqual(["geçici 1", "1", "ek 1", "ek 2", "geçici 99"]);
    expect(hukumler(z)).toEqual([...Array(4).fill([true, null]), ["bilinmiyor", "bulunamadi"]]);
    expect([z.uyari, z.sorgu_yorumu.notlar[0]]).toEqual([[], "metinden ayıklanan atıf: 5"]);
    expect((sonuc(z, 4).atif as { metindeki?: string }).metindeki).toBe(metin);
  });

  test("H1: fıkraları numarasız önekli maddede fıkra denetlenemez; sonucun atfı kanonik adı ve fıkrayı taşır", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1"], metin: METIN_ONEKLI });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ ...kanun("GEÇİCİ MADDE 1", "9999"), fikra: 2 }] }));
    expect([hukumler(z), sonuc(z, 0).kunye_eslesir, maddeAdlari(z)]).toEqual([[[true, null]], "bilinmiyor", ["geçici 1"]]);
    expect(z.uyari).toContain("fikra_duzeyi_desteklenmiyor");
    expect((sonuc(z, 0).atif as { fikra?: number }).fikra).toBe(2);
    expect(atifNotlari(z, 1)).toContain("fıkra düzeyi doğrulanamaz: yalnız madde kanunun tam metninde bulundu, fıkra denetlenmedi (maddenin fıkraları numaralı değil); künye eşleşmesi bilinmiyor");
  });

  test("tur 6: fıkralı maddelerin notları ortak sözle tek notta toplanır; madde ve fıkra numarası sonucun atfındadır, hiçbir atıf numarası ve uyarı kaybolmaz", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1", "2", "3", "4", "5"], metin: METIN_ONEKLI });
    const FIKRALI = [["1", 2], ["2", 11], ["geçici 1", 3], ["5", 1]] as const; // 5 metinde yok, yalnız ağaçta: notu ayrı kalır
    const atiflar = [...FIKRALI.map(([madde, fikra]) => ({ ...kanun(madde, "9999"), fikra })), kanun("3", "9999")];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar, metin: "9999 sayılı Kanun'un 4. maddesinin son fıkrası" }));
    expect(z.sonuclar.map((_, i) => [sonuc(z, i).var, sonuc(z, i).kunye_eslesir])).toEqual([...Array(4).fill([true, "bilinmiyor"]), [true, true], [true, "bilinmiyor"]]);
    expect(FIKRALI.map((_, i) => sonuc(z, i).atif)).toEqual(FIKRALI.map(([madde, fikra]) => expect.objectContaining({ no: "9999", madde, fikra })));
    expect(z.uyari).toEqual(["fikra_duzeyi_desteklenmiyor"]);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.includes("fıkra"))).toEqual([
      "atif_1, atif_2, atif_3: fıkra düzeyi doğrulanamaz: yalnız madde kanunun tam metninde bulundu, fıkra denetlenmedi (maddenin fıkraları numaralı değil); künye eşleşmesi bilinmiyor",
      "atif_4: fıkra düzeyi doğrulanamaz: yalnız madde ağaçta bulundu, fıkra denetlenmedi; künye eşleşmesi bilinmiyor",
      expect.stringMatching(/^atif_6: fıkra numarası geçersiz ya da tanınamadı \(.*\) ve doğrulanamaz: yalnız madde kanunun tam metninde bulundu; künye eşleşmesi bilinmiyor$/),
    ]);
  });

  test("H1: kaldırma notu, iptal notu ve iptali anan dipnot önekli maddede de okunur", async () => {
    const { z } = await onekliSor("ek 2", "geçici 2", "geçici 3");
    expect(hukumler(z)).toEqual(Array(3).fill([true, null]));
    expect(yurutme(z)).toEqual(["mulga", "bilinmiyor", "bilinmiyor"]);
    expect(atifNotlari(z, 1)).toEqual(['madde ek 2 yürürlükten kaldırılmış: kanun metninde yerinde yalnız "(Mülga: …)" notu var']);
    expect(atifNotlari(z, 2)).toEqual([`madde geçici 2: kanun metninde yerinde yalnız iptal notu var (İptal: ${AYM}); iptalin yürürlüğe girişi ertelenmiş olabilir, bu denetlenmedi`]);
    expect(atifNotlari(z, 3)).toEqual(["maddenin [1] numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun (mevzuat_getir)"]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("H1: bulunmayan önekli maddeye «yok» denmez (bilinmiyor + bulunamadi): not o önekli son maddeyi ve metindeki son değişikliği söyler; ağaç sorulmaz", async () => {
    const { d, z } = await onekliSor("Geçici Madde 99", "ek 7", "1 mükerrer", "mük. 7/a");
    expect(hukumler(z)).toEqual(Array(4).fill(["bilinmiyor", "bulunamadi"]));
    expect(maddeAdlari(z)).toEqual(["geçici 99", "ek 7", "mükerrer 1", "mükerrer 7/A"]); // bulunmasa da kanonik ad
    const kalan = (ad: string): string => `metin 1/2/2026 değişikliğini içeriyor: madde ${ad} sonradan eklenmiş, kaldırılıp metinden çıkarılmış ya da başlığı tanınmamış olabilir, olmadığı söylenemez`;
    // Son geçici madde 5'tir: yürütme maddesinden sonraki 9 başka kanunundur, muvakkat 5 ile geçici 5 aynı maddenin iki yazımıdır.
    expect(atifNotlari(z, 1)).toEqual([`kanunun metninde son muvakkat madde 5; ${kalan("geçici 99")}`]);
    expect(atifNotlari(z, 2)).toEqual([`kanunun metninde son ek madde 2; ${kalan("ek 7")}`]);
    expect(atifNotlari(z, 3)).toEqual([`kanunun metninde son mükerrer madde 2; ${kalan("mükerrer 1")}`]);
    expect(atifNotlari(z, 4)).toEqual([`kanunun metninde son mükerrer madde 2; ${kalan("mükerrer 7/A")}`]);
    expect(z.uyari).toEqual([]);
    expect([z.agent_action_hint, d.bekci.sayi("bedesten", "madde_agaci")]).toEqual(["proceed_with_caveat", 0]);
  });

  test("H1: iki sözlü önekte (Ek Geçici Madde) de kaldırma ve iptal notu okunur", async () => {
    const d = yeniDuzen();
    const METIN = ["Madde 1 – Hüküm.", "Ek Geçici Madde 1 – (Ek: 1/1/2000 - 4500/1 md.; Mülga: 2/2/2002 - 4700/7 md.)", `Ek Geçici Madde 2 – (İptal: ${AYM})`, "Madde 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür."].join("\n");
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1", "2"], metin: METIN });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("ek geçici 1", "9999"), kanun("ek geçici 2", "9999")] }));
    expect([hukumler(z), yurutme(z)]).toEqual([[[true, null], [true, null]], ["mulga", "bilinmiyor"]]);
    expect(atifNotlari(z, 1)).toEqual(['madde ek geçici 1 yürürlükten kaldırılmış: kanun metninde yerinde yalnız "(Mülga: …)" notu var']);
    expect(atifNotlari(z, 2)).toEqual([`madde ek geçici 2: kanun metninde yerinde yalnız iptal notu var (İptal: ${AYM}); iptalin yürürlüğe girişi ertelenmiş olabilir, bu denetlenmedi`]);
  });

  test("H1: madde ağacında önekli düğüm bulunsa da düz madde sayılmaz: ne aynı numaralı düz maddeyi var eder ne kanunun son maddesini büyütür", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1", "2", "Geçici Madde 40", "ek 41"], metin: "Madde 1 – Hüküm.\nMadde 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür." });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("40", "9999"), kanun("41", "9999"), kanun("30", "9999")] }));
    expect(hukumler(z)).toEqual(Array(3).fill([false, "bulunamadi"]));
    expect(atifNotlari(z, 1)).toEqual(["madde 40 yok: kanunun son maddesi 2 (SENTETİK ÖNEKLİ KANUN; madde ağacına ve tam metne bakıldı)"]);
  });

  test("H1: metin kesikse (ağaç daha çok madde taşıyor) «mükerrer N»nin notu önekli maddenin yokluk notudur, bent önermez", async () => {
    const maddeler = (son: number): string[] => Array.from({ length: son }, (_, i) => String(i + 1));
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: maddeler(60), metin: maddeler(30).map((n) => `Madde ${n} – Hüküm.`).join("\n") });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("mükerrer 40", "9999")] }));
    expect([hukumler(z), z.uyari]).toEqual([[["bilinmiyor", null]], ["eslesme_belirsiz"]]);
    expect(atifNotlari(z, 1)).toEqual([
      "kanunun metninde kendi mükerrer maddesi görülmedi; metnin sonu görülmedi (yürütme maddesi tanınmadı), eksik olabilir: madde mükerrer 40 sonradan eklenmiş, kaldırılıp metinden çıkarılmış ya da başlığı tanınmamış olabilir, olmadığı söylenemez",
    ]);
  });

  test("H1: yalnız «mükerrer N»de ve N kanunun kanıtlanmış son maddesinden büyükse düz maddenin kuralı geçer (var:false); ağaç güvenilmezse ya da metin okunamadıysa geçmez", async () => {
    const { d, z } = await onekliSor("mükerrer 5", "mükerrer 4");
    expect(hukumler(z)).toEqual([[false, "bulunamadi"], ["bilinmiyor", "bulunamadi"]]);
    expect(atifNotlari(z, 1)).toEqual(["madde mükerrer 5 yok: kanunun son maddesi 4 (SENTETİK ÖNEKLİ KANUN; madde ağacına ve tam metne bakıldı)"]);
    expect(d.bekci.sayi("bedesten", "madde_agaci")).toBe(1);
    const kesik = yeniDuzen();
    kayitlarDunyasi(kesik, { kunye: K9999, agac: arama(agac("1", "2", "3", "4"), 50), metin: METIN_ONEKLI });
    expect(hukumler(gecerli(await kunyeDogrula(kesik.ctx, { atiflar: [kanun("mükerrer 5", "9999")] })))).toEqual([["bilinmiyor", "kaynak_erisilemedi"]]);
  });

  test("H1: yürütme maddesinden sonraki önekli madde kanunun sayılmaz (bilinmiyor + eslesme_belirsiz); kendi maddesi de varsa o doğrulanır, not öbür başlığı söyler", async () => {
    const { d, z } = await onekliSor("geçici 9", "geçici 1");
    expect(hukumler(z)).toEqual([["bilinmiyor", null], [true, null]]);
    expect(atifNotlari(z, 1)).toEqual(['madde geçici 9 kanunun yürütme maddesinden sonra duruyor: metne eklenmiş başka bir düzenlemeye ait olabilir; "var" da "yok" da denmedi']);
    expect(atifNotlari(z, 2)).toEqual(["geçici 1 adını taşıyan 1 başlık daha var, kanunun yürütme maddesinden sonra (eklenmiş başka düzenlemenin olabilir): kanunun kendi maddesi alındı"]);
    expect([z.uyari, d.bekci.sayi("bedesten", "madde_agaci")]).toEqual([["eslesme_belirsiz"], 0]);
    expect((await onekliSor("geçici 1")).z.uyari).toEqual([]); // kanunun kendi maddesi bellidir: kuşku yok
  });

  test("H1: aynı ad yürütme maddesinden önce iki kez geçiyorsa hangisinin kastedildiği bilinmez: var + eslesme_belirsiz, not öbürünü söyler", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1"], metin: "Madde 1 – Hüküm.\nGeçici Madde 4 – İlki.\nGeçici Madde 4 – İkincisi.\nMadde 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür." });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("geçici 4", "9999")] }));
    expect([hukumler(z), z.uyari, z.agent_action_hint]).toEqual([[[true, null]], ["eslesme_belirsiz"], "proceed_with_caveat"]);
    const OBURU = "geçici 4 adını taşıyan 1 başlık daha var, hangisinin kanunun kendi maddesi olduğu anlaşılmıyor: ilki alındı; öbürleri için madde vermeden bütün metni isteyin";
    expect(atifNotlari(z, 1)).toEqual([OBURU]);
    // İlkinin yerinde yalnız kaldırma notu varsa öbürü yürürlükte olabilir: «mülga» denmez.
    const mulgali = yeniDuzen();
    kayitlarDunyasi(mulgali, { kunye: K9999, agac: ["1"], metin: "Madde 1 – Hüküm.\nGeçici Madde 4 – (Mülga: 1/2/2026-9998/3 md.)\nGeçici Madde 4 – İkincisi.\nMadde 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür." });
    const y = gecerli(await kunyeDogrula(mulgali.ctx, { atiflar: [kanun("geçici 4", "9999")] }));
    expect([hukumler(y), yurutme(y), y.uyari]).toEqual([[[true, null]], ["bilinmiyor"], ["eslesme_belirsiz"]]);
    expect(atifNotlari(y, 1)).toEqual(["madde geçici 4: kanun metninde yerinde yalnız değişiklik notları var: yürürlükten kalkmış ya da iptal edilmiş olabilir, metni okuyun (mevzuat_getir)", OBURU]);
  });

  test("H1: kanunda yalnız «Muvakkat Madde 5» varsa muvakkat 5 de geçici 5 de onu bulur ve yanıtta geçici 5 olur; ikisi de varsa her ad kendi maddesinindir (6831)", async () => {
    const { z } = await onekliSor("muvakkat 5", "geçici 5");
    expect([hukumler(z), maddeAdlari(z)]).toEqual([Array(2).fill([true, null]), ["geçici 5", "geçici 5"]]);
    for (const no of [1, 2]) expect(atifNotlari(z, no)).toEqual(["madde geçici 5 kanunda muvakkat 5 olarak yazılı"]);
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1"], metin: "Madde 1 – Hüküm.\nMuvakkat Madde 1 – Eski.\nGeçici Madde 1 – Yeni.\nMadde 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür." });
    const y = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("muvakkat 1", "9999"), kanun("geçici 1", "9999")] }));
    expect([hukumler(y), maddeAdlari(y), y.uyari]).toEqual([Array(2).fill([true, null]), ["muvakkat 1", "geçici 1"], []]);
    expect([atifNotlari(y, 1), atifNotlari(y, 2)]).toEqual([["kanunda geçici 1 de var: ayrı maddedir, o adla isteyin"], ["kanunda muvakkat 1 de var: ayrı maddedir, o adla isteyin"]]);
  });

  test("H1: yürütme maddesinden sonraki önekli maddede de not aynı adlı öbür başlığı ve muvakkat eşini söyler; yanıt kanundaki yazımı taşır (6831 geçici m.1)", async () => {
    const SONRA = (ad: string): string => `madde ${ad} kanunun yürütme maddesinden sonra duruyor: metne eklenmiş başka bir düzenlemeye ait olabilir; "var" da "yok" da denmedi`;
    const metin = ["Madde 1 – Hüküm.", "Muvakkat Madde 1 – Kendi maddesi.", "Madde 2 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür.", "Geçici Madde 1 – İlk ek.", "Geçici Madde 1 – İkinci ek.", "Geçici Madde 3 – Tek ek."].join("\n");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1"], metin });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: ["geçici 1", "muvakkat 1", "muvakkat 3"].map((madde) => kanun(madde, "9999")) }));
    expect([hukumler(z), maddeAdlari(z), z.uyari]).toEqual([[["bilinmiyor", null], [true, null], ["bilinmiyor", null]], ["geçici 1", "muvakkat 1", "geçici 3"], ["eslesme_belirsiz"]]);
    expect(atifNotlari(z, 1)).toEqual([
      SONRA("geçici 1"),
      "geçici 1 adını taşıyan 1 başlık daha var, hangisinin kanunun kendi maddesi olduğu anlaşılmıyor: ilki alındı; öbürleri için madde vermeden bütün metni isteyin",
      "kanunda muvakkat 1 de var: ayrı maddedir, o adla isteyin",
    ]);
    expect(atifNotlari(z, 2)).toEqual(["kanunda geçici 1 de var: ayrı maddedir, o adla isteyin"]);
    expect(atifNotlari(z, 3)).toEqual([SONRA("geçici 3"), "madde muvakkat 3 kanunda geçici 3 olarak yazılı"]);
  });

  test("H1: tam metin okunamadıysa önekli madde hakkında hüküm verilmez (kaynak_erisilemedi): ağaç onu taşımaz, sorulmaz", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1", "2"], metin: hata("zaman_asimi") });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("geçici 1", "9999"), kanun("mükerrer 50", "9999")] }));
    expect(hukumler(z)).toEqual(Array(2).fill(["bilinmiyor", "kaynak_erisilemedi"]));
    expect(atifNotlari(z, 1)).toEqual(['madde geçici 1 denetlenemedi: kanunun tam metni okunamadı (zaman_asimi), madde ağacı önekli maddeleri taşımaz; atıf "yok" sayılmadı']);
    expect(d.bekci.sayi("bedesten", "madde_agaci")).toBe(0);
  });

  test("H1: yürürlükten kaldırılmış kanunun önekli maddesi kaldırılmış hükümlerinin belgesinden doğrulanır (mulga); belgedeki eski hâller kuşku sayılmaz", async () => {
    const ESKI = mulgaKaydi("9999", "9999", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
    const METIN = ["Ek Madde 1 – Eski hâl.", "Madde 1 – Birinci hüküm.", "Ek Madde 1 – Son hâl.", "Madde 2 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "Geçici Madde 8 – Başka düzenleme."].join("\n");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: ESKI, agac: ["1", "2"], metin: METIN });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("ek 1", "9999"), kanun("ek 2", "9999"), kanun("geçici 8", "9999")] }));
    expect(hukumler(z)).toEqual([[true, null], ["bilinmiyor", "bulunamadi"], ["bilinmiyor", null]]);
    expect([yurutme(z), atifNotlari(z, 1)]).toEqual([["mulga", "bilinmiyor", "bilinmiyor"], []]);
    expect(d.bekci.sayi("bedesten", "madde_agaci")).toBe(0);
  });

  // Kaldırılmış hükümlerin belgesi bölüm bölümdür, başka kanunların maddelerini de taşır: önekli madde orada `mevzuat_getir`in okuduğu gibi aranır (`araclar/mulga-metin.ts`).
  const BOLUM = (sira: number, tarih: string, kanunNo: number, maddeler: string): string => `${sira} – ${tarih} tarih ve ${kanunNo} sayılı Kanun ile yürürlükten kaldırılmış veya değiştirilmiş olan hükümlerin metinleri (Madde numaraları: ${maddeler})`;
  const HUKMU = (tarih: string, kanunNo: number): string => `(${tarih} tarih ve ${kanunNo} sayılı Kanunun hükmüdür.)`;
  const YABANCI = "10/6/1949 TARİHLİ VE 5435 SAYILI KANUNUN MÜSTAKİL HÜKÜMLERİ:";

  test("H1 (I-1): kaldırılmış kanunun belgesinde başka kanunun maddeleri arasında duran önekli madde kanunun sayılmaz (765 geçici m.2, 818 geçici m.1), son maddesi diye de gösterilmez; kendi maddesi mulga kalır (765 geçici m.1)", async () => {
    const METIN = [
      BOLUM(1, "10/6/1949", 5435, "5"),
      `Madde 5 – ${HUKMU("1/3/1926", 9999)}`,
      "Eski beşinci hüküm.",
      YABANCI,
      "Geçici Madde 2 – Başka kanunun hükmü.",
      BOLUM(2, "26/9/2004", 5237, "1, 2, geçici 1"),
      "Madde 1 – Birinci hüküm.",
      "Geçici Madde 1 – (Ek: 4/3/2004-5106/1 md.) Kendi hükmü.",
      "Madde 2 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.",
    ].join("\n");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: mulgaKaydi("9999", "9999", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"), agac: ["1", "2"], metin: METIN });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("geçici 2", "9999"), kanun("geçici 1", "9999"), kanun("geçici 9", "9999")] }));
    expect([hukumler(z), yurutme(z), z.uyari]).toEqual([[["bilinmiyor", null], [true, null], ["bilinmiyor", "bulunamadi"]], ["bilinmiyor", "mulga", "bilinmiyor"], ["eslesme_belirsiz"]]);
    expect(atifNotlari(z, 1)).toEqual(['madde geçici 2 kaldırılmış hükümlerin belgesinde madde sırasına oturmuyor ya da başka bir kanunun maddeleri arasında duruyor: istenen madde olmayabilir; "var" da "yok" da denmedi']);
    expect(atifNotlari(z, 2)).toEqual([]);
    expect(atifNotlari(z, 3)).toEqual(["madde geçici 9 kaldırılmış hükümlerin belgesinde bulunamadı: belge yalnız değiştirilen ya da kaldırılan hükümleri taşıyor olabilir, maddenin olmadığı söylenemez"]);
  });

  test("H1 (I-1): belgenin bir bölümünde yürütme maddesinin eski hâli varsa sonraki bölümlerdeki önekli maddeler düşmez", async () => {
    const METIN = [BOLUM(1, "1/1/1950", 5500, "2"), `Madde 2 – ${HUKMU("1/3/1926", 9999)}`, "Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", BOLUM(2, "2/2/1960", 7400, "ek 1"), `Ek Madde 1 – ${HUKMU("3/3/1955", 6500)}`, "Kendi ek hükmü."].join("\n");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: mulgaKaydi("9999", "9999", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"), agac: ["1", "2"], metin: METIN });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("ek 1", "9999")] }));
    expect([hukumler(z), yurutme(z), z.uyari]).toEqual([[[true, null]], ["mulga"], []]);
  });

  test("H1 (I-1): bölümünün parantezi başka bir düzenlemeyi anıp maddeyi saymayan önekli madde onundur, hüküm verilmez; kanunun kendi numarası başka düzenleme değildir; belgedeki iptal dipnotu söylenir", async () => {
    const METIN = [
      BOLUM(1, "1/1/1950", 5500, "9999 sayılı Kanunun 3"),
      `Ek Madde 1 – ${HUKMU("3/3/1940", 4500)}`,
      "Kendi ek hükmü.[7]",
      BOLUM(2, "2/2/1960", 7400, "243 sayılı KHK'nin 2"),
      `Ek Madde 5 – ${HUKMU("4/4/1955", 6500)}`,
      "Başka düzenlemenin ek hükmü.",
      `[7] ${AYM} bu madde iptal edilmiştir.`,
    ].join("\n");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: mulgaKaydi("9999", "9999", "SENTETİK KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"), agac: ["1", "2"], metin: METIN });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("ek 1", "9999"), kanun("ek 5", "9999")] }));
    expect([hukumler(z), yurutme(z), z.uyari]).toEqual([[[true, null], ["bilinmiyor", null]], ["mulga", "bilinmiyor"], ["eslesme_belirsiz"]]);
    expect(atifNotlari(z, 1)).toEqual(["maddenin [7] numaralı dipnotu bir Anayasa Mahkemesi iptal kararını anıyor: iptal edilen bu bölüm ya da onu değiştiren hüküm olabilir, dipnotu okuyun (mevzuat_getir)"]);
    expect(atifNotlari(z, 2)).toEqual([
      'madde ek 5 kaldırılmış hükümlerin belgesinde yalnız kanuna işlenemeyen başka bir düzenlemenin bölümünde duruyor («2 – 2/2/1960 tarih ve 7400 sayılı Kanun»): istenen madde olmayabilir; "var" da "yok" da denmedi',
    ]);
  });

  test("H1 (I-1): yürürlükteki metinde olmayan önekli maddenin belgedeki kısmî ya da ters yazılmış başlığı da görülür (657 geçici m.32): «yok» denmez, not belgenin adresini verir; başka kanunun maddesi olabileceği söylenir", async () => {
    const BELGE = [
      BOLUM(1, "12/5/1989", 368, "7, geçici 32, mükerrer 30, mükerrer 33"),
      `Madde 7 – ${HUKMU("14/7/1965", 9999)}`,
      "Eski yedinci hüküm.",
      "Geçici Madde 32 (1) – (12/5/1989 tarihli ve 368 sayılı KHK'nin hükmüdür.)",
      "Eski geçici hüküm.",
      `Mükerrer Madde 30 fıkra (2) – ${HUKMU("1/2/1985", 3150)}`,
      "Eski fıkra.",
      `Madde Mükerrer 31 – ${HUKMU("1/2/1985", 3150)}`,
      "Eski hüküm.",
      YABANCI,
      "Ek Madde 40 – Başka kanunun hükmü.",
    ].join("\n");
    const d = yeniDuzen();
    kayitlarDunyasi(
      d,
      { kunye: K9999, agac: ["1", "25"], metin: "Madde 1 – Hüküm.\nMadde 25 – Bu Kanun hükümlerini Cumhurbaşkanı yürütür." },
      { kunye: mulgaKaydi("8888", "9999", "SENTETİK ÖNEKLİ KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ"), agac: [], metin: BELGE },
    );
    const adlar = ["geçici 32", "mükerrer 30", "mükerrer 31", "ek 40", "mükerrer 33", "mükerrer 34"];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: adlar.map((madde) => kanun(madde, "9999")) }));
    expect(hukumler(z)).toEqual([...Array(5).fill(["bilinmiyor", null]), [false, "bulunamadi"]]);
    expect(z.uyari).toEqual(["eslesme_belirsiz", "olumsuz_bulgu_var"]); // ikincisi hiçbir yerde olmayan mükerrer 34'ün
    const oku = (madde: string): string => `metni okuyun (mevzuat_getir, tr://mulga/9999, madde: ${madde}); "var" da "yok" da denmedi`;
    const VAR = "yürürlükteki metinde yok, kaldırılmış ya da değiştirilmiş hükümlerin belgesinde bu adla bir madde var: kaldırılmış olabilir,";
    for (const [i, madde] of adlar.slice(0, 3).entries()) expect(atifNotlari(z, i + 1)).toEqual([`madde ${madde} ${VAR} ${oku(madde)}`]);
    expect(atifNotlari(z, 4)).toEqual([`madde ek 40 yürürlükteki metinde yok, kaldırılmış hükümlerin belgesinde madde sırasına oturmuyor ya da başka bir kanunun maddeleri arasında duruyor: istenen madde olmayabilir, ${oku("ek 40")}`]);
    expect(atifNotlari(z, 5)).toEqual([
      `madde mükerrer 33 yürürlükteki metinde yok, kaldırılmış hükümlerin belgesinde bir bölümün listesinde sayılıyor ama başlığı orada bulunamadı («1 – 12/5/1989 tarih ve 368 sayılı Kanun»), ${oku("mükerrer 33")}`,
    ]);
  });

  test("H1: yürürlükteki metinde olmayan önekli madde yalnız kaldırılmış hükümlerin belgesindeyse hüküm verilmez, not belgenin adresini verir", async () => {
    const MULGA = mulgaKaydi("8888", "9999", "SENTETİK ÖNEKLİ KANUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1"], metin: METIN_ONEKLI }, { kunye: MULGA, agac: [], metin: "Madde 2 – (1/2/2003 tarihli ve 4800 sayılı Kanunun hükmüdür.)\nEski hâl.\nEk Madde 6 – (1/2/2003 tarihli ve 4800 sayılı Kanunun hükmüdür.)\nEski hâl." });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("ek 6", "9999"), kanun("ek 8", "9999")] }));
    expect(hukumler(z)).toEqual([["bilinmiyor", null], ["bilinmiyor", "bulunamadi"]]);
    expect(atifNotlari(z, 1)).toEqual(['madde ek 6 yürürlükteki metinde yok, kaldırılmış ya da değiştirilmiş hükümlerin belgesinde bu adla bir madde var: kaldırılmış olabilir, metni okuyun (mevzuat_getir, tr://mulga/9999, madde: ek 6); "var" da "yok" da denmedi']);
    expect([z.uyari, yurutme(z), d.bekci.sayi("bedesten", "madde_agaci")]).toEqual([["eslesme_belirsiz"], ["bilinmiyor", "bilinmiyor"], 0]);
    // Belge okunamadıysa yokluk da söylenmez, kaynak hatası olur.
    const kapali = yeniDuzen();
    kayitlarDunyasi(kapali, { kunye: K9999, agac: ["1"], metin: METIN_ONEKLI }, { kunye: MULGA, agac: [], metin: hata("zaman_asimi") });
    expect(hukumler(gecerli(await kunyeDogrula(kapali.ctx, { atiflar: [kanun("ek 6", "9999"), kanun("ek 1", "9999")] })))).toEqual([["bilinmiyor", "kaynak_erisilemedi"], [true, null]]);
  });

  test("H1: aynı numaralı iki kanunda önekli madde birindeyse vardır; ikisinde de yoksa not her birinin son maddesini adıyla söyler", async () => {
    const OBUR = bedestenMevzuat("7777", "9999", "SENTETİK ÖBÜR KANUN");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K9999, agac: ["1"], metin: METIN_ONEKLI }, { kunye: OBUR, agac: ["1"], metin: "Madde 1 – Hüküm.\nEk Madde 30 – Öbürünün maddesi.\nMadde 2 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür." });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("ek 30", "9999"), kanun("ek 40", "9999")] }));
    expect([hukumler(z), sonuc(z, 0).resmi_link]).toEqual([[[true, null], ["bilinmiyor", "bulunamadi"]], "https://mevzuat.invalid/mevzuat/7777"]);
    expect(atifNotlari(z, 2)).toEqual([
      "SENTETİK ÖNEKLİ KANUN: kanunun metninde son ek madde 2; metin 1/2/2026 değişikliğini içeriyor: madde ek 40 sonradan eklenmiş, kaldırılıp metinden çıkarılmış ya da başlığı tanınmamış olabilir, olmadığı söylenemez",
      "SENTETİK ÖBÜR KANUN: kanunun metninde son ek madde 30: madde ek 40 sonradan eklenmiş, kaldırılıp metinden çıkarılmış ya da başlığı tanınmamış olabilir, olmadığı söylenemez",
    ]);
  });

  test("H1: okunamayan önekli yazım girdi hatasıdır; ileti kabul edilen yazımları bir kez söyler", async () => {
    const d = yeniDuzen();
    for (const madde of ["ek", "geçici 1-3", "ek 1/2", "geçici 3, 4", "bent 5", "ek geçici muvakkat 1"]) {
      const e = await kunyeDogrula(d.ctx, { atiflar: [kanun(madde)] }).catch((x: unknown) => x);
      expect([madde, e instanceof GirdiHatasi, String((e as Error).message).match(/aralık, liste ve fıkra eki yazılmaz/g)?.length]).toEqual([madde, true, 1]);
    }
    expect(d.bekci.cagrilar).toEqual([]);
  });

  // --- metne gömülü başka düzenleme (3160 m. 50) ---

  const METIN_3160 = [
    "Madde 1 – Birinci hüküm.",
    "Madde 2 – İkinci hüküm.",
    "Madde 16 – Bu Kanun yayımı tarihinde yürürlüğe girer.",
    "Madde 17 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.",
    "EK CETVEL",
    "MADDE 50- (1) Sentetik: metne eklenmiş başka bir kanunun maddesi.",
  ].join("\n");
  const K3160 = bedestenMevzuat("3160", "3160", "SENTETİK TAZMİNAT KANUNU", { rg_tarihi: "1985-03-08" });

  test("E7: metne gömülü başka düzenlemenin maddesi «var» sayılmaz (3160 m. 50) → bilinmiyor + eslesme_belirsiz; ağaca sorulmaz; kanunun son maddesini büyütmez", async () => {
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: K3160, agac: ["1", "2", "16", "17"], metin: METIN_3160 });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("50", "3160"), kanun("17", "3160"), kanun("30", "3160")] }));
    expect(hukumler(z)).toEqual([["bilinmiyor", null], [true, null], [false, "bulunamadi"]]);
    expect(z.sorgu_yorumu.notlar).toContain('atif_1: madde 50 kanunun kendi madde sırasına oturmuyor: metne eklenmiş başka bir düzenlemeye ait olabilir; "var" da "yok" da denmedi');
    expect(z.sorgu_yorumu.notlar.find((n) => n.startsWith("atif_3: "))).toMatch(/kanunun son maddesi 17 /);
    expect(z.uyari).toContain("eslesme_belirsiz");
    // Kaynağın ağacında bu maddenin düğümü yoktur (ölçüldü); olsaydı da hüküm değişmezdi: ağaç istenmez.
    const agacli = yeniDuzen();
    kayitlarDunyasi(agacli, { kunye: K3160, agac: ["1", "2", "16", "17", "50"], metin: METIN_3160 });
    const y = gecerli(await kunyeDogrula(agacli.ctx, { atiflar: [kanun("50", "3160")] }));
    expect([hukumler(y), y.agent_action_hint]).toEqual([[["bilinmiyor", null]], "proceed_with_caveat"]);
    expect(agacli.bekci.sayi("bedesten", "madde_agaci")).toBe(0);
  });

  test("E7: aynı numaralı iki kanunda madde birinde gömülü, öbürünün kendi maddesiyse vardır; ikisinde de gömülüyse bağlantı ilk kayda gider", async () => {
    const d = yeniDuzen();
    const OBUR = bedestenMevzuat("9999", "3160", "SENTETİK ÖBÜR KANUN", { rg_tarihi: "2012-05-08" });
    kayitlarDunyasi(d, { kunye: K3160, agac: ["1", "2", "16", "17", "50"], metin: METIN_3160 }, { kunye: OBUR, agac: ["49", "50", "51"], metin: "Madde 49 – Önceki.\nMadde 50 – Kendi maddesi.\nMadde 51 – Son hüküm." });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("50", "3160")] }));
    expect(hukumler(z)).toEqual([[true, null]]);
    expect(sonuc(z, 0).resmi_link).toBe("https://mevzuat.invalid/mevzuat/9999");
    const ikisi = yeniDuzen();
    kayitlarDunyasi(ikisi, { kunye: K3160, agac: ["1", "2", "16", "17"], metin: METIN_3160 }, { kunye: OBUR, agac: ["1", "2", "16", "17"], metin: METIN_3160 });
    const y = gecerli(await kunyeDogrula(ikisi.ctx, { atiflar: [kanun("50", "3160")] }));
    expect([hukumler(y), sonuc(y, 0).resmi_link]).toEqual([[["bilinmiyor", null]], "https://mevzuat.invalid/mevzuat/3160"]);
  });

  test("E7: kaldırılmış hükümlerin belgesinde maddeler sırasızdır (765'in 603 maddesinin 330'u): sıra dışı madde orada kanunundur, mulga kalır", async () => {
    const TCK = mulgaKaydi("765765", "765", "TÜRK CEZA KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ");
    // Belgenin gerçek kuruluşu: başta değişen maddelerin eski hâlleri, ardından kanunun tam metni.
    const METIN = ["Madde 160 – Eski hâl.", "Madde 4 – Eski hâl.", "Madde 1 – Birinci hüküm.", "Madde 2 – İkinci hüküm.", "Madde 3 – Üçüncü hüküm.", "Madde 591 – Son hüküm."].join("\n");
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: TCK, agac: ["1", "2", "3", "591"], metin: METIN });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("160", "765"), kanun("4", "765"), kanun("592", "765")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], [false, "bulunamadi"]]);
    expect(yurutme(z).slice(0, 2)).toEqual(["mulga", "mulga"]);
    expect(z.uyari).not.toContain("eslesme_belirsiz");
    // Belgenin son maddesi de sıra dışı durabilir: yine kanunun son maddesidir, altındaki boşluğa «yok» denmez.
    const basta = yeniDuzen();
    kayitlarDunyasi(basta, { kunye: TCK, agac: ["1", "2", "3"], metin: ["Madde 591 – Eski hâl.", "Madde 1 – Birinci hüküm.", "Madde 2 – İkinci hüküm.", "Madde 3 – Üçüncü hüküm.", "Madde 4 – Dördüncü hüküm."].join("\n") });
    const y = gecerli(await kunyeDogrula(basta.ctx, { atiflar: [kanun("590", "765"), kanun("592", "765")] }));
    expect(hukumler(y)).toEqual([["bilinmiyor", null], [false, "bulunamadi"]]);
  });

  test("E7: bozuk bir kaldırma notundaki uzun boşluk dizisi denetimi yavaşlatmaz (desen doğrusal)", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("99"));
    d.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret(`Madde 5 – (Mülga${" ".repeat(60_000)}x)\nMadde 99 – Son hüküm.`)));
    const t = performance.now();
    expect(yurutme(gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("5")] })))).toEqual(["bilinmiyor"]);
    expect(performance.now() - t).toBeLessThan(2_000);
  });

  test("E7: yalnız mülga kaydı görüldü ama kayıtların tamamı görülemediyse kanun kaldırılmış sayılmaz ve «yok» denmez; bulunan madde yine vardır", async () => {
    for (const yanit of [arama([BK], 25), arama([BK], 1, ["ayristirma_kaymasi_olasi"])]) {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: BK, agac: ["41", "544"], metin: METIN_818 });
      d.bekci.yanit("bedesten", "mevzuat_ara", yanit);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("41", "818"), kanun("545", "818")] }));
      expect(hukumler(z)).toEqual([[true, null], ["bilinmiyor", null]]);
      expect(yurutme(z)).toEqual(["bilinmiyor", "bilinmiyor"]);
      expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("yürürlükten kaldırılmış kanun");
      expect(z.sorgu_yorumu.notlar).toContain("kanun 818: yalnız kaldırılmış hükümlerin kaydı görüldü (BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ) ama kayıtların tamamı görülemedi; yürürlükte olup olmadığı bilinmiyor");
    }
  });

  describe("E7: kayıt listesi eksik olabilirken kaldırılmış görünen hüküm uyarısız doğrulanmaz", () => {
    const TBK = { kunye: bedestenMevzuat("6098", "6098", "Türk Borçlar Kanunu"), agac: ["5", "7", "649"], metin: "Madde 5 – (Mülga: 1/2/2024-7500/3 md.)\nMadde 7 – Sentetik hüküm.\nMadde 649 – Son hüküm." };
    const DURUMLAR: [string, (d: Duzen, kayitlar: MevzuatKunye[]) => void][] = [
      ["kanarya bozuk", (d) => void (d.bekci.durumlar["bedesten"] = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(d.saat.now), durum: "bozuk", toplam: null } } })],
      ["kaynak az önce engelledi", (d) => void (d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 10_000), son_kanarya: {} })],
      ["sayfa kesik", (d, kayitlar) => void d.bekci.yanit("bedesten", "mevzuat_ara", arama(kayitlar, 25))],
    ];
    const HUKUMLER: [string, string, string, Parameters<typeof kayitlarDunyasi>[1][], string][] = [
      ["maddenin yerinde yalnız kaldırma notu", "5", "6098", [TBK], 'atif_1: madde 5: kanun metninde yerinde yalnız "(Mülga: …)" notu var; kanunun kayıt listesi eksik olabileceğinden hüküm verilmedi'],
      ["kanunun yalnız mülga kaydı", "41", "818", [{ kunye: BK, agac: [], metin: METIN_818 }], "kanun 818: yalnız kaldırılmış hükümlerin kaydı görüldü (BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ) ama kayıtların tamamı görülemedi; yürürlükte olup olmadığı bilinmiyor"],
      [
        "madde yalnız kaldırılmış hükümler arasında",
        "179/b",
        "2004",
        [{ kunye: IIK, agac: ["5", "370"], metin: METIN_2004 }, { kunye: IIK_MULGA, agac: [], metin: METIN_2004_MULGA }],
        "atif_1: madde 179/b kanunun kaldırılmış ya da değiştirilmiş hükümleri arasında bulundu; yürürlükteki bütün hükümler görülemediği için bugün yürürlükte olup olmadığı bilinmiyor",
      ],
    ];
    const sor = async (madde: string, no: string, belgeler: Parameters<typeof kayitlarDunyasi>[1][], boz?: (typeof DURUMLAR)[number][1]): Promise<Zarf> => {
      const d = yeniDuzen();
      kayitlarDunyasi(d, ...belgeler);
      boz?.(d, belgeler.map((b) => b.kunye));
      return gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun(madde, no)] }));
    };
    describe.each(DURUMLAR)("%s", (_durum, boz) => {
      test.each(HUKUMLER)("%s", async (_ad, madde, no, belgeler, not) => {
        const saglam = await sor(madde, no, belgeler);
        expect([yurutme(saglam), saglam.uyari]).toEqual([["mulga"], []]);
        const z = await sor(madde, no, belgeler, boz);
        expect([hukumler(z), yurutme(z)]).toEqual([[[true, null]], ["bilinmiyor"]]);
        expect([z.uyari, z.agent_action_hint]).toEqual([["eslesme_belirsiz"], "proceed_with_caveat"]);
        expect(z.sorgu_yorumu.notlar).toContain(not);
      });
      test("yürürlükteki maddenin yanıtı sağlıklı kaynaktakiyle aynıdır", async () => {
        const saglam = await sor("7", "6098", [TBK]);
        expect([saglam.uyari, saglam.agent_action_hint]).toEqual([[], "auto_proceed"]);
        expect(await sor("7", "6098", [TBK], boz)).toEqual(saglam);
      });
    });
  });

  test("E6: numarası başka cümledeki tanımdan gelen atfa «yok» denmez (aynı ad bugün başka bir kanunun: 4077 / 6502) → bilinmiyor + eslesme_belirsiz; not iki kanunu da söyler, ek istek atılmaz", async () => {
    const TANIM = "Sözleşme tarihinde 4077 sayılı Tüketicinin Korunması Hakkında Kanun yürürlükteydi. ";
    const sor = async (girdi: Record<string, unknown>): Promise<{ d: Duzen; z: Zarf }> => {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: mulgaKaydi("335269", "4077", "TÜKETİCİNİN KORUNMASI HAKKINDA KANUN"), agac: ["4", "35"], metin: "Madde 4 – Sentetik hüküm.\nMadde 35 – Sentetik hüküm." });
      return { d, z: gecerli(await kunyeDogrula(d.ctx, girdi)) };
    };
    const { d, z } = await sor({ metin: `${TANIM}TKHK'nın 73. maddesi görevli mahkemeyi, TKHK'nın 4. maddesi ayıbı düzenler.` });
    expect(hukumler(z)).toEqual([["bilinmiyor", null], [true, null]]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.sorgu_yorumu.notlar).toContain(
      'atif_1: madde 73, 4077 sayılı kanunun (TÜKETİCİNİN KORUNMASI HAKKINDA KANUN) son maddesini (35) aşıyor; ama kanunun numarası atıfta yazmıyor, metindeki başka bir cümleden alındı. Bu ad bugün 6502 sayılı kanunun (Tüketicinin Korunması Hakkında Kanun): hangisinin kastedildiği belirsiz, "yok" denmedi; kanun numarasıyla yeniden sorun',
    );
    expect(d.bekci.govdeler("bedesten", "mevzuat_ara")).toEqual([{ mevzuat_no: "4077", sayfa: 1, boyut: 20 }]); // 6502 sorulmaz
    expect(d.bekci.sayi("bedesten")).toBe(3);
    // Numara atfın kendisinde yazıyorsa hüküm kesindir: bitişik, aynı cümlede ya da açık atıfta.
    for (const girdi of [
      { metin: `${TANIM}4077 sayılı TKHK'nın 73. maddesi` },
      { metin: "4077 sayılı TKHK'nın 73. maddesi ile TKHK'nın 4. maddesi" },
      { metin: "4077 sayılı TKHK'nın 35. maddesi ile TKHK'nın 73. maddesi" },
      { metin: `${TANIM}TKHK'nın 73. maddesi`, atiflar: [kanun("73", "4077")] },
    ]) {
      const { z: kesin } = await sor(girdi);
      expect(hukumler(kesin), girdi.metin).toContainEqual([false, "bulunamadi"]);
      expect(kesin.uyari, girdi.metin).toContain("olumsuz_bulgu_var");
    }
  });

  test("E6: maddesi kanunun yanında değil bir listenin ya da zincirin devamında yazılmış atfa «yok» denmez (madde başka kanunun olabilir: 6136 m. 13/1, 62, 53) → bilinmiyor + eslesme_belirsiz", async () => {
    const sor = async (girdi: Record<string, unknown>): Promise<Zarf> => {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: bedestenMevzuat("6136001", "6136", "SENTETİK SİLAHLAR KANUNU"), agac: ["13", "17"], metin: "Madde 13 – Sentetik hüküm.\nMadde 17 – Son hüküm." });
      return gecerli(await kunyeDogrula(d.ctx, girdi));
    };
    const ZINCIR = "6136 sayılı Kanun'un 13. maddesinin 1. fıkrası, 62. maddesi, 53. maddesi uyarınca";
    const z = await sor({ metin: ZINCIR });
    expect(z.sonuclar.map((_, i) => [(sonuc(z, i).atif as { madde: string }).madde, sonuc(z, i).var, sonuc(z, i).hata_kodu])).toEqual([["13", true, null], ["62", "bilinmiyor", null], ["53", "bilinmiyor", null]]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.sorgu_yorumu.notlar).toContain(
      'atif_2: madde 62, 6136 sayılı kanunun (SENTETİK SİLAHLAR KANUNU) son maddesini (17) aşıyor; ama madde metinde kanunun yanında değil, bir listenin devamında yazılı: başka bir kanunun olabilir, "yok" denmedi; kanun numarasıyla yeniden sorun',
    );
    // Madde kanunuyla doğrudan anılmışsa ya da açık atıfta verilmişse hüküm kesindir.
    for (const girdi of [{ metin: "6136 sayılı Kanun'un 62. maddesi uyarınca" }, { metin: `${ZINCIR}. 6136 sayılı Kanun'un 62. maddesi` }, { metin: ZINCIR, atiflar: [kanun("62", "6136")] }]) {
      const kesin = await sor(girdi);
      const i = kesin.sonuclar.findIndex((s) => (s as DogrulamaSonucu).atif.tur === "kanun" && ((s as DogrulamaSonucu).atif as { madde: string }).madde === "62");
      expect([sonuc(kesin, i).var, sonuc(kesin, i).hata_kodu], JSON.stringify(girdi)).toEqual([false, "bulunamadi"]);
      expect(kesin.uyari).toContain("olumsuz_bulgu_var");
    }
  });

  test("bakılan kanunların adı tek notta, kanun başına bir kez yazılır (5327 «TCK» değildir); adı kendi notunda geçen kanun yinelenmez", async () => {
    const KANUNLAR: Record<string, MevzuatKunye[]> = {
      "5237": [bedestenMevzuat("5237001", "5237", "TÜRK CEZA KANUNU")],
      "5327": [bedestenMevzuat("5327001", "5327", "SENTETİK DEPREM BÖLGESİ KANUNU")],
      "6100": [bedestenMevzuat("6100001", "6100", "HUKUK MUHAKEMELERİ KANUNU")],
      "6102": [bedestenMevzuat("6102001", "6102", "TÜRK TİCARET KANUNU")],
      "6762": [mulgaKaydi("335473", "6762", "TÜRK TİCARET KANUNUNUN YÜRÜRLÜKTEN KALDIRILAN HÜKÜMLERİ")],
      "657": [bedestenMevzuat("102924", "657", "DEVLET MEMURLARI KANUNU"), bedestenMevzuat("105418", "657", "HARİTA KANUNU", { tr_uri: null })],
      "5602": [bedestenMevzuat("5602001", "5602", "ŞANS OYUNLARI VERGİSİ KANUNU")],
    };
    const sor = async (...atiflar: Atif[]): Promise<string[]> => {
      const d = yeniDuzen();
      d.bekci.yanit("bedesten", "mevzuat_ara", (istek) => arama(KANUNLAR[(istek.govde as { mevzuat_no: string }).mevzuat_no]!)).yanit("bedesten", "madde_agaci", arama(agac("1", "5", "9")));
      metniVer(d, "1", "5", "9");
      return gecerli(await kunyeDogrula(d.ctx, { atiflar })).sorgu_yorumu.notlar.filter((n) => n.startsWith("Bakılan kanunlar"));
    };
    expect(await sor(kanun("5", "5237"), kanun("1", "5327"), kanun("1", "5237"), kanun("7", "6100"))).toEqual(["Bakılan kanunlar: 5237 TÜRK CEZA KANUNU; 5327 SENTETİK DEPREM BÖLGESİ KANUNU; 6100 HUKUK MUHAKEMELERİ KANUNU"]);
    // Adı kendi notunda yazanlar: 6100 («yok»), 6762 (kaldırılmış kanun), 657 (iki kanun), 5602 (adaşı kaynakta yok). 6102'nin adı 6762'ninkinin parçası olsa da yazılır.
    expect(await sor(kanun("99", "6100"), kanun("5", "6100"), kanun("5", "6762"), kanun("5", "657"), kanun("5", "5602"), kanun("5", "6102"))).toEqual(["Bakılan kanunlar: 6102 TÜRK TİCARET KANUNU"]);
    expect(await sor(kanun("99", "6100"))).toEqual([]);
  });

  test("E7: «yururlukte» notu yalnız değeri bilinmiyor kalan sonuç varsa yazılır", async () => {
    const YURURLUK_NOTU = 'yururlukte "bilinmiyor": yürürlük Aşama 1\'de doğrulanmaz, "yürürlükte" demek değildir';
    const d = yeniDuzen();
    kayitlarDunyasi(d, { kunye: BK, agac: ["41"], metin: METIN_818 });
    expect(gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("41", "818")] })).sorgu_yorumu.notlar).not.toContain(YURURLUK_NOTU);
    expect(gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("41", "818"), kanun("71", "818")] })).sorgu_yorumu.notlar).toContain(YURURLUK_NOTU);
    const y = yeniDuzen();
    kanunDunyasi(y);
    expect(gecerli(await kunyeDogrula(y.ctx, { atiflar: [kanun("5")] })).sorgu_yorumu.notlar).toContain(YURURLUK_NOTU);
  });

  test("E7: araç açıklaması kanun hükümlerini söyler: son maddeden büyük numara var=false; kaynakta olmayan kanun 'yok' değildir", () => {
    expect(KUNYE_DOGRULA_TANIMI.description).toContain("Madde yoksa yalnız kanunun son maddesinden büyük numara var=false + bulunamadi"); // koşulsuz yazılırsa var olan madde de "bilinmiyor" sanılır
    expect(KUNYE_DOGRULA_TANIMI.description).toContain('Yürürlükten kaldırılmış kanun (818, 765) ve madde var=true + yururlukte="mulga" alır');
    expect(KUNYE_DOGRULA_TANIMI.description).toContain('kaynakta olmayan kanun "bilinmiyor"dur');
    expect(KUNYE_DOGRULA_TANIMI.description).not.toMatch(/yururlukte Aşama 1'de hep/);
  });

  test("E7: aynı numara iki ayrı kanuna ait olabilir (657, 3201, 4483 …): madde hepsinde aranır, 'yok' ancak hepsinin son maddesi aşılınca denir", async () => {
    const harita = bedestenMevzuat("105418", "657", "Harita Genel Müdürlüğü ile İlgili Bazı Düzenlemeler Hakkında Kanun", { tertip: "3", tr_uri: null });
    const memurlar = bedestenMevzuat("102924", "657", "Devlet Memurları Kanunu", { tertip: "5" });
    const belge = (kunye: MevzuatKunye, ...nolar: string[]) => ({ kunye, agac: nolar, metin: nolar.map((no) => `Madde ${no} – Sentetik hüküm.`).join("\n") });
    const haritaBelgesi = belge(harita, "1", "11");
    const memurlarBelgesi = belge(memurlar, "1", "125", "239");
    for (const belgeler of [[haritaBelgesi, memurlarBelgesi], [memurlarBelgesi, haritaBelgesi]]) {
      const d = yeniDuzen();
      kayitlarDunyasi(d, ...belgeler);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("125", "657"), kanun("11", "657"), kanun("240", "657"), kanun("12", "657")] }));
      expect(hukumler(z)).toEqual([[true, null], [true, null], [false, "bulunamadi"], ["bilinmiyor", null]]);
      expect(sonuc(z, 0).resmi_link).toBe("https://mevzuat.invalid/mevzuat/102924"); // maddeyi taşıyan kaydın bağlantısı
      expect(sonuc(z, 1).resmi_link).toBe("https://mevzuat.invalid/mevzuat/105418");
      expect(z.sorgu_yorumu.notlar).toContain("atif_3: madde 240 yok: bu numaralı kanunların son maddesi en çok 239 (Devlet Memurları Kanunu: 239; Harita Genel Müdürlüğü ile İlgili Bazı Düzenlemeler Hakkında Kanun: 11; madde ağacına ve tam metne bakıldı)");
      expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/kanun 657: .*2 ayrı kanun.*Devlet Memurları Kanunu.*Harita Genel Müdürlüğü/); // yürürlükteki seri (tr:// adresi olan) önce
      expect(z.uyari).toEqual(["eslesme_belirsiz", "olumsuz_bulgu_var"]);
      expect(d.bekci.sayi("bedesten", "madde_agaci")).toBe(2);
    }
    // İlk kayıtta bulunan madde için ikinci kaydın metni istenmez.
    const t = yeniDuzen();
    kayitlarDunyasi(t, haritaBelgesi, memurlarBelgesi);
    expect(hukumler(gecerli(await kunyeDogrula(t.ctx, { atiflar: [kanun("125", "657")] })))).toEqual([[true, null]]);
    expect(t.bekci.govdeler("bedesten", "mevzuat_metni")).toEqual([{ mevzuat_id: "102924" }]);
    // Kayıtlardan biri okunamazsa öbürünün son maddesi kanıt değildir; bulunan madde yine vardır.
    const h = yeniDuzen();
    kayitlarDunyasi(h, haritaBelgesi, { kunye: memurlar, agac: hata("http_404"), metin: hata("http_404") });
    const yarim = gecerli(await kunyeDogrula(h.ctx, { atiflar: [kanun("125", "657"), kanun("11", "657")] }));
    expect(hukumler(yarim)).toEqual([["bilinmiyor", "kaynak_erisilemedi"], [true, null]]);
    expect(yarim.uyari).not.toContain("olumsuz_bulgu_var");
    // Aynı kayıt iki kez dönerse tek kanundur: belirsizlik yok, tek ağaç isteği.
    const c = yeniDuzen();
    kayitlarDunyasi(c, memurlarBelgesi, memurlarBelgesi);
    const tekrar = gecerli(await kunyeDogrula(c.ctx, { atiflar: [kanun("240", "657")] }));
    expect(tekrar.uyari).toEqual(["olumsuz_bulgu_var"]);
    expect(tekrar.sorgu_yorumu.notlar).toContain("atif_1: madde 240 yok: kanunun son maddesi 239 (Devlet Memurları Kanunu; madde ağacına ve tam metne bakıldı)");
    expect(c.bekci.sayi("bedesten", "madde_agaci")).toBe(1);
  });

  test("K4 (tur 4): madde ağacı boş dönen kanunda (657'nin Harita kanunu) son maddeyi, yürütme maddesiyle biten tam metin tek başına kanıtlar; öbür belirsizlikler «yok» dedirtmez", async () => {
    const harita = bedestenMevzuat("105418", "657", "Harita Kanunu", { tertip: "3", tr_uri: null });
    const memurlar = bedestenMevzuat("102924", "657", "Devlet Memurları Kanunu", { tertip: "5" });
    const metin = (son: string, ...nolar: string[]) => [...nolar.map((no) => `Madde ${no} – Sentetik hüküm.`), `Madde ${son}`].join("\n");
    const [BITEN, YARIM] = [metin("11 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "1", "5"), metin("11 – Sentetik hüküm.", "1", "5")];
    // Yürütme maddesinden sonra daha büyük düz numara: sonradan eklenmiş madde, ya da gömülü bir yürütme cümlesinin ardından süren (burada 20'de kesilen) kanun. Son madde bilinmez.
    const EKLI = `${BITEN}\nMadde 14 – (Ek: 1/1/2020-1234/1 md.) Sentetik hüküm.`;
    const SUREN = ["Madde 1 – Sentetik hüküm.", "Madde 5 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "Madde 7 – Sentetik hüküm.", "Madde 20 – Sentetik hüküm."].join("\n");
    const sor = async (agac: CagriSonucu, haritaMetni: string, maddeler: string[], kur: (d: Duzen) => void = () => undefined) => {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: harita, agac, metin: haritaMetni }, { kunye: memurlar, agac: ["1", "125", "239"], metin: metin("239 – Bu Kanun hükümlerini Bakanlar Kurulu yürütür.", "1", "125") });
      kur(d);
      return gecerli(await kunyeDogrula(d.ctx, { atiflar: maddeler.map((m) => kanun(m, "657")) }));
    };
    const ERISILEMEDI = ["bilinmiyor", "kaynak_erisilemedi"];
    for (const bos of [arama([]), arama([maddeDugumu("b1", null, "Diğer Bilgiler")])]) {
      const z = await sor(bos, BITEN, ["240", "125", "5", "130"]);
      expect(hukumler(z)).toEqual([[false, "bulunamadi"], [true, null], [true, null], ["bilinmiyor", null]]); // 130 Haritada yok, ama Devlet Memurları Kanunu'nun son maddesinden küçük
      expect(z.sorgu_yorumu.notlar).toContain(
        "atif_1: madde 240 yok: bu numaralı kanunların son maddesi en çok 239 (Devlet Memurları Kanunu: 239; Harita Kanunu: 11 (yalnız tam metninden: madde ağacı boş, metin yürütme maddesiyle bitiyor); madde ağacına ve tam metne bakıldı)",
      );
      expect(kaynakDurumu(z, "bedesten")?.durum).toBe("tamam"); // kaynak yanıt verdi, erişilemedi denmez
      // İçerideki ve harfli numara ile yürütme maddesi görülmeyen metin kanıt değildir; ağaç yine güvenilmezdir.
      for (const [haritaMetni, madde] of [[BITEN, "7"], [BITEN, "240/A"], [YARIM, "240"], [EKLI, "240"], [SUREN, "240"]] as const) {
        const y = await sor(bos, haritaMetni, [madde]);
        expect(hukumler(y), madde).toEqual([ERISILEMEDI]);
        expect(kaynakDurumu(y, "bedesten"), madde).toMatchObject({ durum: "erisilemedi", sebep: "ayristirma" });
      }
      // Sonra gelen küçük numara (metne eklenmiş başka düzenleme) kanunun son maddesini değiştirmez.
      expect(hukumler(await sor(bos, `${BITEN}\nMadde 3 – Başka düzenlemenin hükmü.`, ["240"]))).toEqual([[false, "bulunamadi"]]);
    }
    // Ağaç yalnız boş değil, eksik ya da kaymış olabilir: metin yetmez.
    const engelli = (d: Duzen): void => void (d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 10_000), son_kanarya: {} });
    for (const [ad, agac, kur] of [
      ["hata", hata("zaman_asimi"), undefined],
      ["biçim kayması", arama([], 0, ["ayristirma_kaymasi_olasi"]), undefined],
      ["kesik yanıt", arama([], 3), undefined],
      ["tavan", arama([], 0, ["sonuc_tavani_kesildi"]), undefined],
      ["yakın engel", arama([]), engelli],
    ] as const) {
      const z = await sor(agac, BITEN, ["240"], kur);
      expect(hukumler(z), ad).toEqual([ERISILEMEDI]);
      expect(kaynakDurumu(z, "bedesten")?.durum, ad).toBe("erisilemedi");
    }
    // Tek kanunda da böyledir.
    const t = yeniDuzen();
    kayitlarDunyasi(t, { kunye: bedestenMevzuat("104383", "6698", "Kişisel Verilerin Korunması Kanunu"), agac: [], metin: BITEN });
    const tek = gecerli(await kunyeDogrula(t.ctx, { atiflar: [kanun("12")] }));
    expect(hukumler(tek)).toEqual([[false, "bulunamadi"]]);
    expect(tek.sorgu_yorumu.notlar).toContain("atif_1: madde 12 yok: kanunun son maddesi 11 (Kişisel Verilerin Korunması Kanunu (yalnız tam metninden: madde ağacı boş, metin yürütme maddesiyle bitiyor); madde ağacına ve tam metne bakıldı)");
  });

  test("E7: kayıtların tamamı görülmediyse (sayfa dışı kayıt, atlanan öğe) aralık dışı madde 'yok' sayılmaz; bulunan madde yine vardır", async () => {
    const kayit6698 = bedestenMevzuat("104383", "6698", "Kişisel Verilerin Korunması Kanunu");
    for (const yanit of [arama([kayit6698], 25), arama([kayit6698], 1, ["sonuc_tavani_kesildi"]), arama([kayit6698], 1, ["ayristirma_kaymasi_olasi"])]) {
      const d = yeniDuzen();
      kanunDunyasi(d);
      d.bekci.yanit("bedesten", "mevzuat_ara", yanit);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("99"), kanun("5")] }));
      expect(hukumler(z)).toEqual([["bilinmiyor", null], [true, null]]);
      expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/atif_1: madde 99 bulunan kanunda yok \(son madde 6\) ama aynı numaralı kanunların tamamı görülemedi.*"yok" denmedi/);
      expect(z.uyari).toContain("eslesme_belirsiz");
      expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    }
  });

  test("E7: harfli maddenin ağaçta düğümü yoktur, kanunun tam metninde aranır: 8/A var; aynı kanunun bütün harfli atıfları tek metin isteğini paylaşır", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("7", "8", "9"));
    metniVer(d, "7", "8", "8/A", "9", "9/A");
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("8/A"), kanun("9/A"), kanun("8-a"), kanun("8")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], [true, null], [true, null]]);
    expect(sonuc(z, 0).kunye_eslesir).toBe(true);
    expect(sonuc(z, 0).resmi_link).toBe("https://mevzuat.invalid/mevzuat/104383");
    expect(z.uyari).toEqual([]);
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(d.bekci.govdeler("bedesten", "mevzuat_metni")).toEqual([{ mevzuat_id: "104383" }]);
  });

  test("E7: Türkçe harfli madde açık atıfta da metinde de aranır (53/Ç, 53/ç, 150/ı, 8/İ, ayrık yazılmış 53/Ç); Ç ile C ayrı maddedir", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, agac("8", "53", "150", "370"));
    metniVer(d, "8", "8/İ", "53", "53/C", "53/Ç", "150", "150/ı", "370");
    const maddeler = ["53/Ç", "53/ç", "53/C\u0327", "150/ı", "8/İ"];
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: maddeler.map((m) => kanun(m)) }));
    expect(hukumler(z)).toEqual(maddeler.map(() => [true, null]));
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(d.bekci.sayi("bedesten", "mevzuat_metni")).toBe(1);
    // metinden ayıklanan 53/Ç, açık verilen 53/ç ile aynı maddedir: tek sonuç
    const m = gecerli(await kunyeDogrula(d.ctx, { metin: "6698 sayılı Kanun'un 53/Ç maddesi uyarınca", atiflar: [kanun("53/ç")] }));
    expect(hukumler(m)).toEqual([[true, null]]);
    const yalnizMetin = gecerli(await kunyeDogrula(d.ctx, { metin: "6698 sayılı Kanun'un 53/Ç maddesi uyarınca" }));
    expect(hukumler(yalnizMetin)).toEqual([[true, null]]);
    // kanunda yalnız 53/C varsa 53/Ç bulunmuş sayılmaz
    const t = yeniDuzen();
    kanunDunyasi(t, agac("53", "60"));
    metniVer(t, "53", "53/C", "60");
    const yok = gecerli(await kunyeDogrula(t.ctx, { atiflar: [kanun("53/Ç"), kanun("53/C")] }));
    expect(hukumler(yok)).toEqual([["bilinmiyor", null], [true, null]]);
    expect(yok.sorgu_yorumu.notlar.join("\n")).toMatch(/atif_1: madde 53\/Ç ağaçta ve kanunun tam metninde yok ama madde 53 var: "Ç" bent olabilir/);
  });

  test("E7: harfli maddenin fıkrası da denetlenir: tek fıkralı 5/A'da 5/A-2 → var:true, künye uyuşmaz + not", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "6698 sayılı Kanun'un 5/A-2 maddesi" }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, false, "kunye_uyusmaz"]);
    expect(z.uyari).toEqual(["olumsuz_bulgu_var"]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/atif_1: madde 5\/A var, fıkra 2 yok: kanunun tam metninde maddenin son fıkrası 1/);
    expect(sonuc(z, 0).atif).toMatchObject({ madde: "5/A", fikra: 2 });
  });

  test("E7: harfli madde tam metinde de yoksa bilinmiyor + bent notu (uydurma 347/A, bent olan 6831 m. 2/B, yürürlükten kalkmış 2004 m. 179/b): \"yok\" denmez", async () => {
    for (const [no, madde] of [["6098", "347/A"], ["6831", "2/B"], ["2004", "179/B"]] as const) {
      const d = yeniDuzen();
      const sayi = madde.split("/")[0]!;
      d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("104", no, "Bir Kanun")])).yanit("bedesten", "madde_agaci", arama(agac("1", sayi, "400")));
      metniVer(d, "1", sayi, "400");
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun(madde, no)] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual(["bilinmiyor", "bilinmiyor", null]);
      expect(z.uyari).toEqual(["eslesme_belirsiz"]);
      expect(z.sorgu_yorumu.notlar).toContain(`atif_1: madde ${madde} ağaçta ve kanunun tam metninde yok ama madde ${sayi} var: "${madde.split("/")[1]}" bent olabilir (bent düzeyi doğrulanmaz; maddeyi harfsiz sorun) ya da harfli madde yürürlükten kalkmış olabilir; "yok" denmedi`);
      expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "tamam" });
    }
    // Harfsizi ağaçta yok ama tam metinde varsa da bent hatırlatılır (506 m. 60/G: m. 60 toplu başlıkta).
    const e = yeniDuzen();
    kanunDunyasi(e, agac("1", "143"));
    e.bekci.yanit("bedesten", "mevzuat_metni", belgeYaniti(await belgeUret("Madde 1 ilâ 96 – (Mülga: 31/5/2006-5510/106 md.)\nMadde 143 – Yürütme.")));
    expect(gecerli(await kunyeDogrula(e.ctx, { atiflar: [kanun("60/G")] })).sorgu_yorumu.notlar.join("\n")).toMatch(/atif_1: madde 60\/G ağaçta ve kanunun tam metninde yok ama madde 60 var: "G" bent olabilir/);
    // Harfsizi de yoksa aralık içi boşluk notu kalır.
    const d = yeniDuzen();
    kanunDunyasi(d);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("3/B")] }));
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/atif_1: madde 3\/B ağaçta ve kanunun tam metninde bulunamadı ama/);
  });

  test("E7: güvenilmez ağaçta (kayma uyarısı) maddeyi tam metin yine kanıtlar; metinde de yoksa «yok» denmez (iki kaynaktan biri güvenilmez)", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d);
    d.bekci.yanit("bedesten", "madde_agaci", arama(agac("4", "5"), 2, ["ayristirma_kaymasi_olasi"]));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("5/A"), kanun("5/B"), kanun("99"), kanun("6")] }));
    expect(hukumler(z)).toEqual([[true, null], ["bilinmiyor", "kaynak_erisilemedi"], ["bilinmiyor", "kaynak_erisilemedi"], [true, null]]);
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/atif_3: madde 99 kanunun tam metninde yok ama madde ağacı güvenilmez .*"yok" sayılmadı/);
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
  });

  test("E7: iki kanunlu numarada harfli madde ikisinin de metninde aranır (657 m. 48/A): hangi kayıttaysa bağlantısı onundur", async () => {
    const harita = bedestenMevzuat("105418", "657", "Harita Kanunu", { tr_uri: null });
    const memurlar = bedestenMevzuat("102924", "657", "Devlet Memurları Kanunu", { tr_uri: null });
    for (const [haritaMetni, memurlarMetni, bulunan] of [
      ["Madde 1 – Hüküm.\nMadde 11 – Yürütme.", "Madde 48 – Hüküm.\nMadde 48/A – Hüküm.\nMadde 239 – Yürütme.", "102924"],
      ["Madde 48/A – Hüküm.\nMadde 60 – Yürütme.", "Madde 48 – Hüküm.\nMadde 239 – Yürütme.", "105418"],
    ] as const) {
      const d = yeniDuzen();
      kayitlarDunyasi(d, { kunye: harita, agac: ["1", "11"], metin: haritaMetni }, { kunye: memurlar, agac: ["48", "239"], metin: memurlarMetni });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("48/A", "657")] }));
      expect([hukumler(z), sonuc(z, 0).resmi_link]).toEqual([[[true, null]], `https://mevzuat.invalid/mevzuat/${bulunan}`]);
      expect(d.bekci.sayi("bedesten", "madde_agaci")).toBe(0);
    }
  });

  test("E7: numarasız ve çocuksuz bölüm kaynakta olağandır («Diğer Bilgiler», «EK MADDELER»); aynı numara birden çok düğümde olabilir: ağaç yine kanıttır", async () => {
    const d = yeniDuzen();
    // 7201 gibi: aynı madde eski ve yeni sürümüyle birden çok kez, arada boş bölümler
    kanunDunyasi(d, [maddeDugumu("B1", null, "Birinci Bölüm", [maddeDugumu("a", "1", ""), maddeDugumu("b", "1", ""), maddeDugumu("c", "2", ""), maddeDugumu("e", "2", "")]), maddeDugumu("B2", null, "EK MADDELER"), maddeDugumu("B3", null, "Diğer Bilgiler")]);
    metniVer(d, "1", "2");
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("1"), kanun("2"), kanun("3")] }));
    expect(hukumler(z)).toEqual([[true, null], [true, null], [false, "bulunamadi"]]);
    expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "tamam", sebep: null });
  });

  test("kaynak hatası ya da belirsizlik: var:false DENMEZ", async () => {
    // mevzuat_ara hatalı
    const a = yeniDuzen();
    a.bekci.yanit("bedesten", "mevzuat_ara", hata("tr_isci_cevrimdisi"));
    const za = gecerli(await kunyeDogrula(a.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5" }] }));
    expect([sonuc(za, 0).var, sonuc(za, 0).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    expect(kaynakDurumu(za, "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "tr_isci_cevrimdisi" });
    // madde_agaci hatalı: metinde olmayan maddeye "yok" denmez, metindeki madde etkilenmez
    const b = yeniDuzen();
    kanunDunyasi(b);
    b.bekci.yanit("bedesten", "madde_agaci", hata("zaman_asimi"));
    const zb = gecerli(await kunyeDogrula(b.ctx, { atiflar: [kanun("99"), kanun("5")] }));
    expect(hukumler(zb)).toEqual([["bilinmiyor", "kaynak_erisilemedi"], [true, null]]);
    expect(zb.sorgu_yorumu.notlar).toContain('atif_1: madde ağacı alınamadı (zaman_asimi); atıf "yok" sayılmadı');
    // ağaçta hiç numaralı madde yok (yalnız bölüm düğümleri): ağaç okunamamış olabilir
    const c = yeniDuzen();
    kanunDunyasi(c, [maddeDugumu("B1", null, "Birinci Bölüm"), maddeDugumu("B2", null, "İkinci Bölüm")]);
    const zc = gecerli(await kunyeDogrula(c.ctx, { atiflar: [kanun("9"), kanun("5")] }));
    expect(hukumler(zc)).toEqual([["bilinmiyor", "kaynak_erisilemedi"], [true, null]]); // m. 5'i tam metin kanıtlar
    // ağaç ayrıştırma kayması uyarısı taşıyor
    const e = yeniDuzen();
    kanunDunyasi(e);
    e.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("m4", "4", "Madde 4")], 1, ["ayristirma_kaymasi_olasi"]));
    const ze = gecerli(await kunyeDogrula(e.ctx, { atiflar: [kanun("9")] }));
    expect(sonuc(ze, 0).var).toBe("bilinmiyor");
    // numara filtresi yok sayılmış gibi: dönenlerin hiçbiri bu numarayı taşımıyor
    const f = yeniDuzen();
    f.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("1", "1111", "Başka Kanun"), bedestenMevzuat("2", "2222", "Bir Diğer Kanun")]));
    const zf = gecerli(await kunyeDogrula(f.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5" }] }));
    expect(sonuc(zf, 0).var).toBe("bilinmiyor");
    // devre yeni açıldı: boş yanıt kanıt değil
    const g = yeniDuzen();
    g.bekci.yanit("bedesten", "mevzuat_ara", arama([]));
    g.bekci.durumlar["bedesten"] = { devre: "kapali", son_kanarya: {}, son_engel_zamani: istanbulZamani(g.saat.now - 10_000) };
    const zg = gecerli(await kunyeDogrula(g.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5" }] }));
    expect(sonuc(zg, 0).var).toBe("bilinmiyor");
    for (const z of [za, zb, zc, ze, zf, zg]) expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("I4: ağaç aralığındaki eksik madde numarası var:false DEMEZ (mülga/Ek/Geçici olabilir); aralık dışı kesindir", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d, [maddeDugumu("B1", null, "Bölüm", [maddeDugumu("m1", "1", "Madde 1"), maddeDugumu("m2", "2", "Madde 2"), maddeDugumu("m4", "4", "Madde 4"), maddeDugumu("m6", "6", "Madde 6")])]);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [kanun("3"), kanun("4/B"), kanun("7"), kanun("6")] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).hata_kodu]).toEqual(["bilinmiyor", null]); // 3: aralık içinde eksik
    expect([sonuc(z, 1).var, sonuc(z, 1).hata_kodu]).toEqual(["bilinmiyor", null]); // 4/B: sayısı aralıkta
    expect([sonuc(z, 2).var, sonuc(z, 2).hata_kodu]).toEqual([false, "bulunamadi"]); // 7 > en büyük madde (6)
    expect([sonuc(z, 3).var, sonuc(z, 3).hata_kodu]).toEqual([true, null]);
    expect(z.uyari).toContain("eslesme_belirsiz");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/mülga/);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("I4: ağaç eksik olabilirse madde yok denmez: bozuk kanarya, toplam > öğe, sonuc_tavani_kesildi", async () => {
    const hedef = [{ tur: "kanun" as const, no: "6698", madde: "99" }];
    const bozuk = yeniDuzen();
    kanunDunyasi(bozuk);
    bozuk.bekci.durumlar["bedesten"] = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(bozuk.saat.now), durum: "bozuk", toplam: null } } };
    const kesik = yeniDuzen();
    kanunDunyasi(kesik);
    kesik.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("m4", "4", "Madde 4")], 12)); // 12 düğüm var denildi, 1 geldi
    const tavan = yeniDuzen();
    kanunDunyasi(tavan);
    tavan.bekci.yanit("bedesten", "madde_agaci", arama([maddeDugumu("m4", "4", "Madde 4")], 1, ["sonuc_tavani_kesildi"]));
    for (const [ad, duz] of [["bozuk kanarya", bozuk], ["toplam > öğe", kesik], ["tavan uyarısı", tavan]] as const) {
      const z = gecerli(await kunyeDogrula(duz.ctx, { atiflar: hedef }));
      expect([ad, sonuc(z, 0).var], ad).toEqual([ad, "bilinmiyor"]);
      expect(sonuc(z, 0).var, ad).not.toBe(false);
      expect(z.agent_action_hint, ad).not.toBe("auto_proceed");
    }
  });

  test("Ö1: metindeki geçersiz fıkra (0 / > 99) uydurma fıkra gibi davranır: künye bilinmiyor + fikra_duzeyi_desteklenmiyor + asla auto_proceed", async () => {
    for (const metin of ["6698 sayılı Kanun'un 5/100. maddesi", "6698 sayılı Kanun'un 5. maddesinin 100. fıkrası", "6698 sayılı Kanun'un 5/0. maddesi"]) {
      const d = yeniDuzen();
      kanunDunyasi(d);
      const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
      expect(z.sonuclar, metin).toHaveLength(1);
      const s = sonuc(z, 0);
      expect([metin, s.var, s.kunye_eslesir, s.hata_kodu], metin).toEqual([metin, true, "bilinmiyor", null]);
      const { metindeki, ...atif } = s.atif;
      expect(atif, metin).toStrictEqual({ tur: "kanun", no: "6698", madde: "5" }); // şema dışı fıkra taşınmaz
      expect(metin).toContain(metindeki);
      expect(z.uyari, metin).toContain("fikra_duzeyi_desteklenmiyor");
      expect(z.sorgu_yorumu.notlar.join("\n"), metin).toMatch(/atif_1: .*fıkra numarası geçersiz/);
      expect(z.agent_action_hint, metin).toBe("proceed_with_caveat");
    }
    // karşılaştırma: geçerli fıkra aynı (ya da daha temiz olmayan) sonuç; fıkrasız madde temiz
    const d2 = yeniDuzen();
    kanunDunyasi(d2);
    const temiz = gecerli(await kunyeDogrula(d2.ctx, { metin: "6698 sayılı Kanun'un 5. maddesi" }));
    expect([sonuc(temiz, 0).kunye_eslesir, temiz.agent_action_hint]).toEqual([true, "auto_proceed"]);
  });

  test("Ö2: tanınmayan fıkra ifadesi (1000. / birinci ve ikinci / son fıkrası) auto_proceed ve kunye_eslesir:true ALMAZ", async () => {
    for (const metin of [
      "6698 sayılı Kanun'un 5. maddesinin 1000. fıkrası",
      "6698 sayılı Kanun'un 5. maddesinin birinci ve ikinci fıkraları",
      "6698 sayılı Kanun'un 5. maddesinin son fıkrası",
    ]) {
      const d = yeniDuzen();
      kanunDunyasi(d);
      const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
      const s = sonuc(z, 0);
      expect([metin, s.var, s.kunye_eslesir], metin).toEqual([metin, true, "bilinmiyor"]);
      expect(z.uyari, metin).toContain("fikra_duzeyi_desteklenmiyor");
      expect(z.sorgu_yorumu.notlar.join("\n"), metin).toMatch(/atif_1: .*fıkra/);
      expect(z.agent_action_hint, metin).toBe("proceed_with_caveat");
    }
    // kontrol: geçerli fıkra yine aynı caveat, fıkrasız madde yine temiz
    const d2 = yeniDuzen();
    kanunDunyasi(d2);
    const temiz = gecerli(await kunyeDogrula(d2.ctx, { metin: "6698 sayılı Kanun'un 5. maddesi" }));
    expect([sonuc(temiz, 0).kunye_eslesir, temiz.agent_action_hint]).toEqual([true, "auto_proceed"]);
  });

  test("D1: çoklu/aralıklı fıkra yazımı ('26. maddesinin 1. ve 2. fıkraları') ve 10+ haneli fıkra auto_proceed ve kunye_eslesir:true ALMAZ", async () => {
    const maddeleri26 = [maddeDugumu("B1", null, "Birinci Bölüm", [maddeDugumu("m5", "5", "Madde 5"), maddeDugumu("m26", "26", "Madde 26")])];
    for (const metin of [
      "6698 sayılı Kanun'un 26. maddesinin 1. ve 2. fıkraları",
      "6698 sayılı Kanun'un 26. maddesinin 9999999999. fıkrası",
      "6698 sayılı Kanun'un 26. maddesinin 2.-3. fıkraları",
      "6698 sayılı Kanun'un 26. maddesinin 1., 2. ve 3. fıkraları",
    ]) {
      const d = yeniDuzen();
      kanunDunyasi(d, maddeleri26);
      const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
      expect(z.sonuclar, metin).toHaveLength(1);
      const s = sonuc(z, 0);
      expect([metin, s.var, s.kunye_eslesir, s.hata_kodu], metin).toEqual([metin, true, "bilinmiyor", null]);
      const { metindeki, ...atif } = s.atif;
      expect(atif, metin).toStrictEqual({ tur: "kanun", no: "6698", madde: "26" }); // fıkra uydurulmaz
      expect(metin).toContain(metindeki);
      expect(z.uyari, metin).toContain("fikra_duzeyi_desteklenmiyor");
      expect(z.sorgu_yorumu.notlar.join("\n"), metin).toMatch(/atif_1: .*fıkra/);
      expect(z.agent_action_hint, metin).toBe("proceed_with_caveat");
    }
    // `metin` alanının açıklaması bu yazımları ve yedek kuralın (sezgisel) sınırını anlatır
    const aciklama = String(cekirdek.KunyeDogrulaGirdisi.shape.metin.description);
    expect(aciklama).toMatch(/çoklu fıkra/);
    expect(aciklama).toMatch(/25 karakter/);
    // kontrol: fıkrasız madde yine temiz ve otomatik devam
    const d2 = yeniDuzen();
    kanunDunyasi(d2, maddeleri26);
    const temiz = gecerli(await kunyeDogrula(d2.ctx, { metin: "6698 sayılı Kanun'un 26. maddesi" }));
    expect([sonuc(temiz, 0).kunye_eslesir, temiz.agent_action_hint]).toEqual([true, "auto_proceed"]);
  });

  test("metindeki karar tarihi, aynı karar açık atıfta tarihsiz verilince düşmez: yalnız metin ile metin + atıf aynı hükmü verir", async () => {
    const k = kayit(512); // kayıttaki tarih 2025-06-03
    const sor = async (girdi: Record<string, unknown>): Promise<Zarf> => {
      const d = yeniDuzen();
      dunya(d, { yargitay: [k] });
      return gecerli(await kunyeDogrula(d.ctx, girdi));
    };
    const metin = (tarih: string) => `Yargıtay 9. Hukuk Dairesinin ${tarih} tarihli ve 2024/512 E., 2025/1512 K. sayılı kararı.`;
    for (const atiflar of [undefined, [atifOf(k, { daire: "9. HD" })], [atifOf(k), atifOf(k, { alinti: "kira bedelinin tespiti" })]]) {
      const z = await sor({ metin: metin("01.01.2020"), ...(atiflar === undefined ? {} : { atiflar }) });
      expect(z.sonuclar.map((_, i) => [sonuc(z, i).kunye_eslesir, sonuc(z, i).hata_kodu, (sonuc(z, i).atif as KararAtfi).tarih])).toEqual((atiflar ?? [0]).map(() => [false, "kunye_uyusmaz", "2020-01-01"]));
      expect(acikNotlar(z).filter((n) => n.includes("metindeki aynı atıftan alındı"))).toEqual((atiflar ?? []).map((_, i) => `atif_${i + 1}: karar tarihi (2020-01-01) metindeki aynı atıftan alındı`));
    }
    const dogru = await sor({ metin: metin("03.06.2025"), atiflar: [atifOf(k)] });
    expect([sonuc(dogru, 0).kunye_eslesir, dogru.agent_action_hint]).toEqual([true, "auto_proceed"]);
    // Açık atfın kendi tarihi değişmez; başka kararın tarihi alınmaz.
    const acik = await sor({ metin: metin("01.01.2020"), atiflar: [atifOf(k, { tarih: "2025-06-03" }), atifOf(kayit(513))] });
    expect([0, 1].map((i) => (sonuc(acik, i).atif as KararAtfi).tarih)).toEqual(["2025-06-03", undefined]);
  });

  test("B1: açık atıf ile metindeki aynı madde tekilleştirilse de metindeki geçersiz fıkra işareti korunur (temkinli)", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5" }], metin: "6698 sayılı Kanun'un 5/100. maddesi" }));
    expect(z.sonuclar).toHaveLength(1);
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir]).toEqual([true, "bilinmiyor"]);
    expect(z.uyari).toContain("fikra_duzeyi_desteklenmiyor");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    // metindeki fıkra geçerliyse açık atıf (fıkrasız) ve metin atfı ayrı sonuçlardır (değişmedi)
    const d2 = yeniDuzen();
    kanunDunyasi(d2);
    const z2 = gecerli(await kunyeDogrula(d2.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "5" }], metin: "6698 sayılı Kanun'un 5/2. maddesi" }));
    expect(z2.sonuclar).toHaveLength(2);
    expect([sonuc(z2, 0).kunye_eslesir, sonuc(z2, 1).kunye_eslesir]).toEqual([true, false]); // maddenin tek fıkrası var
  });

  test("E6 eki: kanuna bağlı ama çözülemeyen madde anışı sessiz kalmaz: ayiklanamayan_atif_olasi + sayılı not + caveat", async () => {
    const calistir = async (metin: string): Promise<Zarf> => {
      const d = yeniDuzen();
      kanunDunyasi(d);
      return gecerli(await kunyeDogrula(d.ctx, { metin }));
    };
    for (const [metin, sayi] of [
      ["6698 sayılı Kanun'un 5. maddesi ve aynı Kanun'un 12. maddesi uyarınca", 1],
      ["6698 sayılı Kanun'un 5. maddesi; anılan Kanun m. 12, BK m. 41 ve Bazı Alacakların Yapılandırılması Hakkında Kanun'un 7. maddesi", 3],
      ["6698 sayılı Kanun'un 5. maddesi; 6698 sayılı Kanun'un 12.2. maddesi", 1],
    ] as const) {
      const z = await calistir(metin);
      expect(z.sonuclar, metin).toHaveLength(1);
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir], metin).toEqual([true, true]);
      expect(z.uyari, metin).toEqual(["ayiklanamayan_atif_olasi"]);
      expect(z.sorgu_yorumu.notlar.join("\n"), metin).toContain(`metinde kanunu tanınmayan ya da kanununa bağlanamayan ${sayi} madde anışı var`);
      expect(z.sorgu_yorumu.notlar.join("\n"), metin).not.toMatch(/YYYY\/N/); // iki sayaç karışmaz
      expect(z.agent_action_hint, metin).toBe("proceed_with_caveat");
    }
    // yazıyla sıra rakam gibi okunur (tur 6): madde sayılmaz, kendi adıyla aranır. Sentetik metinde geçici madde yok: "yok" denmez, bilinmiyor kalır
    const yaziyla = await calistir("6698 sayılı Kanun'un 5. maddesi; 6698 sayılı Kanun'un geçici birinci maddesi");
    expect(yaziyla.sonuclar.map((_, i) => (sonuc(yaziyla, i).atif as { madde: string }).madde)).toEqual(["5", "geçici 1"]);
    expect([hukumler(yaziyla), yaziyla.uyari]).toEqual([[[true, null], ["bilinmiyor", "bulunamadi"]], []]);
    // hiç atıf ayıklanmasa da söylenir
    const bos = await calistir("Kanun'un 5. maddesi uyarınca");
    expect(bos.durum).toBe("sonuc_yok");
    expect(bos.uyari).toEqual(["ayiklanamayan_atif_olasi"]);
    expect(bos.sorgu_yorumu.notlar).toContain(
      'metinde kanunu tanınmayan ya da kanununa bağlanamayan 1 madde anışı var, doğrulanmadı ("aynı Kanun\'un 5. maddesi", "BK m. 41" gibi): "5510 sayılı Kanun m. 53" biçiminde ya da atiflar ile (madde "53", "geçici 20") yeniden sorun',
    );
  });

  test("E6 eki: iki sayaç ayrı ayrı yazılır; sözleşme/yönetmelik/şartname maddesi ve çıplak madde uyarı üretmez", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d);
    const iki = gecerli(await kunyeDogrula(d.ctx, { metin: "6698 sayılı Kanun'un 5. maddesi, aynı Kanun'un 12. maddesi ve Ankara 5. İş Mahkemesinin 2018/1234 sayılı dosyası" }));
    expect(iki.uyari).toEqual(["ayiklanamayan_atif_olasi"]);
    expect(iki.sorgu_yorumu.notlar.join("\n")).toMatch(/1 olası atıf numarası ayıklanamadı.*tanınan biçimler metin alanının açıklamasındadır/);
    expect(iki.sorgu_yorumu.notlar.join("\n")).toContain("metinde kanunu tanınmayan ya da kanununa bağlanamayan 1 madde anışı var");

    const t = yeniDuzen();
    kanunDunyasi(t);
    const temiz = gecerli(await kunyeDogrula(t.ctx, { metin: "6698 sayılı Kanun'un 5. ve 6. maddeleri; sözleşmenin 5. maddesi, Yönetmelik m. 7, Teknik Şartname'nin 3. maddesi ve 5. madde" }));
    expect(temiz.sonuclar).toHaveLength(2);
    // Tur 31: adsız «Yönetmelik m. 7» artık sessiz atlanmaz.
    expect(temiz.uyari).toEqual(["ayiklanamayan_atif_olasi"]);
    expect(temiz.sorgu_yorumu.notlar.join("\n")).toContain("«adı okunamayan yönetmelik» m. 7");
    expect(temiz.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("E6 eki: «5. maddesi. Ayrıca … 5. ve 99. maddeleri» iki atıftır; listenin devamındaki 99. maddeye «yok» denmez, kanunuyla anılınca denir", async () => {
    const d = yeniDuzen();
    kanunDunyasi(d);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "6698 sayılı Kanun'un 5. maddesi. Ayrıca 6698 sayılı Kanun'un 5. ve 99. maddeleri." }));
    expect(z.sonuclar.map((_, i) => [(sonuc(z, i).atif as { madde: string }).madde, sonuc(z, i).var])).toEqual([["5", true], ["99", "bilinmiyor"]]);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    const t = yeniDuzen();
    kanunDunyasi(t);
    expect(sonuc(gecerli(await kunyeDogrula(t.ctx, { metin: "6698 sayılı Kanun'un 99. maddesi" })), 0).var).toBe(false);
  });

  test("B3: `metin` alanının açıklaması yeni kuralları anlatır (boşluklu '/', geçersiz/sözcüklü fıkra)", () => {
    const a = String(cekirdek.KunyeDogrulaGirdisi.shape.metin.description);
    expect(a).toMatch(/fıkra numarası geçersiz|geçersiz fıkra/);
    expect(a).toMatch(/sözcükle/);
    expect(a).toMatch(/boşluklu/);
  });

  test("M2: madde ağacı yakın engelde (≤ 120 sn) güvenilmez: madde aralık dışı olsa bile var:false DEĞİL; bulunan madde yine true", async () => {
    const engelli = (): Duzen => {
      const d = yeniDuzen();
      kanunDunyasi(d); // en büyük madde 6
      d.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(d.saat.now - 10_000), son_kanarya: {} };
      return d;
    };
    const z = gecerli(await kunyeDogrula(engelli().ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "99" }, { tur: "kanun", no: "6698", madde: "5" }] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).hata_kodu]).not.toEqual([false, "bulunamadi"]);
    expect(sonuc(z, 0).var).toBe("bilinmiyor");
    expect(kaynakDurumu(z, "bedesten")).toMatchObject({ durum: "erisilemedi", sebep: "hiz_siniri" });
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect([sonuc(z, 1).var, sonuc(z, 1).kunye_eslesir]).toEqual([true, true]); // olumlu kanıt engelden etkilenmez
    // 121 sn önceki engel pencere dışı: eski anlam (aralık dışı madde kesin yok)
    const eski = yeniDuzen();
    kanunDunyasi(eski);
    eski.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(eski.saat.now - 121_000), son_kanarya: {} };
    const ze = gecerli(await kunyeDogrula(eski.ctx, { atiflar: [{ tur: "kanun", no: "6698", madde: "99" }] }));
    expect([sonuc(ze, 0).var, sonuc(ze, 0).hata_kodu]).toEqual([false, "bulunamadi"]);
  });

  test("X2: aynı numaralı Kanun-dışı kayıt dönerken Bedesten kanaryası bozuk / engel varsa 'kanun yok' denmez", async () => {
    const hedef = [{ tur: "kanun" as const, no: "6698", madde: "5" }];
    const yonetmelik = () => arama([bedestenMevzuat("Y1", "6698", "Bir Yönetmelik", { tur: "Yönetmelik", tr_uri: null })]);
    // kontrol: sağlıklı kaynak + yalnız Kanun-dışı kayıt → kaynakta bu kanun yok (bulunamadi; kanun mülga olabilir, var:false değil)
    const saglikli = yeniDuzen();
    saglikli.bekci.yanit("bedesten", "mevzuat_ara", yonetmelik());
    const zs = gecerli(await kunyeDogrula(saglikli.ctx, { atiflar: hedef }));
    expect([sonuc(zs, 0).var, sonuc(zs, 0).hata_kodu]).toEqual(["bilinmiyor", "bulunamadi"]);

    const bozuk = yeniDuzen();
    bozuk.bekci.yanit("bedesten", "mevzuat_ara", yonetmelik());
    bozuk.bekci.durumlar["bedesten"] = { devre: "kapali", son_kanarya: { bedesten: { kaynak: "bedesten", zaman: istanbulZamani(bozuk.saat.now), durum: "bozuk", toplam: null } } };
    const engelli = yeniDuzen();
    engelli.bekci.yanit("bedesten", "mevzuat_ara", yonetmelik());
    engelli.bekci.durumlar["bedesten"] = { devre: "kapali", acan_sebep: "hiz_siniri", son_engel_zamani: istanbulZamani(engelli.saat.now - 10_000), son_kanarya: {} };
    const tavan = yeniDuzen();
    tavan.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("Y1", "6698", "Bir Yönetmelik", { tur: "Yönetmelik", tr_uri: null })], 1, ["sonuc_tavani_kesildi"]));
    for (const [ad, duz] of [["bozuk kanarya", bozuk], ["engel", engelli], ["tavan uyarısı", tavan]] as const) {
      const z = gecerli(await kunyeDogrula(duz.ctx, { atiflar: hedef }));
      expect(sonuc(z, 0).var, ad).toBe("bilinmiyor");
      expect(sonuc(z, 0).hata_kodu, ad).not.toBe("bulunamadi");
      expect(z.uyari, ad).toContain("eslesme_belirsiz");
      expect(z.uyari, ad).not.toContain("olumsuz_bulgu_var");
      expect(z.agent_action_hint, ad).toBe("proceed_with_caveat");
      expect(kaynakDurumu(z, "bedesten")?.durum, ad).toBe("erisilemedi");
    }
  });

  test("farklı iki kanun: her biri için ayrı arama ve tam metin, ağaç yalnız maddesi metinde olmayan kanunun; yalnız Kanun türü ve numara eşleşen kayıt kullanılır", async () => {
    const d = yeniDuzen();
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => {
        const no = (istek.govde as { mevzuat_no: string }).mevzuat_no;
        return no === "6098"
          ? arama([bedestenMevzuat("X1", "6098", "Kanun Dışı", { tur: "Yönetmelik", tr_uri: null }), bedestenMevzuat("104", "6098", "Türk Borçlar Kanunu")])
          : arama([bedestenMevzuat("105", "5237", "Türk Ceza Kanunu")]);
      })
      .yanit("bedesten", "madde_agaci", (istek) => arama([maddeDugumu("a", (istek.govde as { mevzuat_id: string }).mevzuat_id === "104" ? "26" : "53", "Madde")]))
      .yanit("bedesten", "mevzuat_metni", async (istek) => belgeYaniti(await belgeUret(`MADDE ${(istek.govde as { mevzuat_id: string }).mevzuat_id === "104" ? "26" : "53"} – Hüküm.`)));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "6098", madde: "26" }, { tur: "kanun", no: "5237", madde: "53" }, { tur: "kanun", no: "6098", madde: "27" }] }));
    expect([sonuc(z, 0).var, sonuc(z, 1).var, sonuc(z, 2).var]).toEqual([true, true, false]);
    expect(d.bekci.govdeler("bedesten", "mevzuat_metni").map((g) => g["mevzuat_id"]).sort()).toEqual(["104", "105"]);
    expect(d.bekci.govdeler("bedesten", "madde_agaci")).toEqual([{ mevzuat_id: "104" }]);
    expect(sonuc(z, 0).resmi_link).toBe("https://mevzuat.invalid/mevzuat/104");
  });
});

// ===========================================================================================================================
// metinden doğrulama
// ===========================================================================================================================

describe("metin girdisi", () => {
  test("metindeki atıflar ayıklanır ve doğrulanır; açık atıflarla çakışan tek sayılır", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { karar: "2025/880" });
    dunya(d, { yargitay: [k] });
    d.bekci
      .yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("104383", "6698", "KVKK")]))
      .yanit("bedesten", "madde_agaci", arama([maddeDugumu("m5", "5", "Madde 5")]));
    const metin = "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı kararında 6698 sayılı Kanun'un 5. maddesine dayanılmıştır. Yargıtay 9. HD 2024/512 E., 2025/880 K. yinelendi.";
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    expect(z.sonuclar).toHaveLength(2);
    expect(sonuc(z, 0).atif).toMatchObject({ tur: "karar", esas_no: "2024/512" });
    expect(sonuc(z, 1).atif).toMatchObject({ tur: "kanun", no: "6698", madde: "5" });
    expect([sonuc(z, 0).var, sonuc(z, 1).var]).toEqual([true, true]);
    expect(z.sorgu).toEqual({ metin, metin_karakter: metin.length }); // kısa metin olduğu gibi (özet: ilk 250 karakter + uzunluk)

    // metin + açık atıf aynı kararı verirse tek doğrulama; açık atıf (alıntılı) önce
    const d2 = yeniDuzen();
    dunya(d2, { yargitay: [k] });
    const z2 = gecerli(await kunyeDogrula(d2.ctx, { metin: "Yargıtay 9. HD 2024/512 E., 2025/880 K.", atiflar: [atifOf(k, { alinti: "kira bedelinin tespiti" })] }));
    expect(z2.sonuclar).toHaveLength(1);
    expect(sonuc(z2, 0).alinti_eslesir).toBe(true);
  });

  test("metinde tanınan atıf yoksa sonuc_yok; ipucu en az temkinli (atıf biçimi tanınmamış olabilir)", async () => {
    const d = yeniDuzen();
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Yargıtay'ın yerleşik içtihadına göre kira bedeli tespit edilir." }));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.sebep).toBeNull();
    expect(z.sonuclar).toEqual([]);
    expect(z.toplam).toBe(0);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/atıf/);
    // yalnız boş açık atıf listesi ve metin yoksa girdi hatası (aşağıda)
  });

  test("atıf tavanı aşıldıysa sonuc_tavani_kesildi uyarısı; ilk 20'si doğrulanır, kalanı butce_asildi", async () => {
    const d = yeniDuzen();
    const cok = Array.from({ length: 105 }, (_, i) => `Yargıtay 9. HD ${2000 + (i % 40)}/${i + 1} E., ${2001 + (i % 40)}/${i + 1} K.`).join(" ");
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: cok }));
    expect(z.sonuclar).toHaveLength(100);
    expect(z.uyari).toContain("sonuc_tavani_kesildi");
    expect(z.sonuclar.slice(20).every((s) => (s as DogrulamaSonucu).hata_kodu === "butce_asildi")).toBe(true);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });
});

describe("metindeki söz: ajan yanlış bağlamayı kendisi görsün (`atif.metindeki`)", () => {
  const sozler = (z: Zarf): unknown[] => z.sonuclar.map((_, i) => sonuc(z, i).atif["metindeki"]);
  /** Kaynakta 9. HD 2024/1 – 2025/1001 kararı ve sorulan her kanunun 5–7. maddeleri vardır. */
  const kur = (): Duzen => {
    const d = yeniDuzen(restKapali());
    dunya(d, { bedesten: [kayit(1)] });
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => arama([bedestenMevzuat(`M${(istek.govde as { mevzuat_no: string }).mevzuat_no}`, (istek.govde as { mevzuat_no: string }).mevzuat_no, "Kanun")]))
      .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret("MADDE 5 – Hüküm.\n\nMADDE 6 – Hüküm.\n\nMADDE 7 – Hüküm.")));
    return d;
  };

  test("metinden ayıklanan karar ve kanun atfı çıkarıldığı sözü taşır; listeden gelen maddenin sözü kanunun anıldığı yerden başlar; söz günlüğe yazılmaz", async () => {
    const metin = "Yargıtay 9. Hukuk Dairesi'nin 2024/1 E., 2025/1001 K. sayılı kararında TBK m. 5, 6 ve 7 ile 4857 sayılı Kanun'un 5. maddesi tartışılmıştır.";
    const z = gecerli(await kunyeDogrula(kur().ctx, { metin }));
    expect(sozler(z)).toEqual(["Yargıtay 9. Hukuk Dairesi'nin 2024/1 E., 2025/1001 K.", "TBK m. 5", "TBK m. 5, 6", "TBK m. 5, 6 ve 7", "4857 sayılı Kanun'un 5. maddesi"]);
    expect(z.sonuclar.map((_, i) => sonuc(z, i).var)).toEqual(Array(5).fill(true)); // hüküm değişmez
    expect(sonuc(z, 0).atif).toEqual({ ...atifOf(kayit(1)), metindeki: "Yargıtay 9. Hukuk Dairesi'nin 2024/1 E., 2025/1001 K." });
    expect(sonuc(z, 1).atif).toEqual({ tur: "kanun", no: "6098", madde: "5", metindeki: "TBK m. 5" });
    expect(z.agent_action_hint).toBe("auto_proceed");
    expect(JSON.stringify([vi.mocked(console.log).mock.calls, errSpy.mock.calls])).not.toMatch(/TBK|Dairesi|tartış/);
  });

  test("işlenemeyen atıf da sözünü taşır (çağrı başına sınırın ötesi)", async () => {
    const metin = Array.from({ length: cekirdek.BELGE_SINIRI + 1 }, (_, i) => `${5001 + i} sayılı Kanun m. 5`).join("; ");
    const z = gecerli(await kunyeDogrula(kur().ctx, { metin }));
    expect([z.sonuclar.length, sonuc(z, cekirdek.BELGE_SINIRI).hata_kodu, sozler(z).at(-1)]).toEqual([21, "butce_asildi", "5021 sayılı Kanun m. 5"]);
  });

  test("aynı atıf hem metinde hem açık verilince açık olan geçerlidir, sözü yazılmaz; metnin öbür atfında yazılır", async () => {
    const metin = "Yargıtay 9. HD 2024/1 E., 2025/1001 K., 03.06.2025 T.; TBK m. 5; TBK m. 6";
    const z = gecerli(await kunyeDogrula(kur().ctx, { metin, atiflar: [atifOf(kayit(1)), { tur: "kanun", no: "6098", madde: "5" }] }));
    expect(z.sonuclar.map((_, i) => sonuc(z, i).atif)).toEqual([
      { ...atifOf(kayit(1)), tarih: "2025-06-03" }, // metnin tarihi yine alınır
      { tur: "kanun", no: "6098", madde: "5" },
      { tur: "kanun", no: "6098", madde: "6", metindeki: "TBK m. 6" },
    ]);
  });

  test("yanıttaki `atif` olduğu gibi geri sorulabilir: `metindeki` girdide atılır, yanıtta da yazılmaz; tanınmayan başka alan yine reddedilir", async () => {
    const d = kur();
    const ilk = gecerli(await kunyeDogrula(d.ctx, { metin: "Yargıtay 9. HD 2024/1 E., 2025/1001 K. ile TBK m. 5" }));
    const nesneler = [0, 1].map((i) => sonuc(ilk, i).atif);
    expect(nesneler.map((a) => typeof a["metindeki"])).toEqual(["string", "string"]);
    const r = await kunyeDogrulaAraci({ atiflar: nesneler }, d.ctx); // "yeniden sorun" notuna uyan ajan nesneyi böyle gönderir
    expect(r.isError ?? false, JSON.stringify(r.content)).toBe(false);
    const geri = gecerli(JSON.parse((r.content[0] as { text: string }).text) as Zarf);
    expect([0, 1].map((i) => [sonuc(geri, i).var, "metindeki" in sonuc(geri, i).atif])).toEqual([[true, false], [true, false]]);
    expect(JSON.stringify(geri.sorgu)).not.toContain("metindeki");
    await expect(kunyeDogrula(d.ctx, { atiflar: [{ ...nesneler[1], soz: "TBK m. 5" }] })).rejects.toThrow(GirdiHatasi);
  });
});

// ===========================================================================================================================
// girdi doğrulama ve araç yüzü
// ===========================================================================================================================

describe("girdi doğrulama", () => {
  const gecerliKarar = { tur: "karar", mahkeme: "Yargıtay", daire: "9. Hukuk Dairesi", esas_no: "2024/512", karar_no: "2025/880" };

  test("geçersiz girdiler GirdiHatasi fırlatır; bekçiye gidilmez; değer yansıtılmaz", async () => {
    const d = yeniDuzen();
    const gecersizler: unknown[] = [
      undefined,
      null,
      "metin",
      [],
      {},
      { metin: "   " },
      { atiflar: [] },
      { metin: "x".repeat(50_001) },
      { atiflar: Array.from({ length: 101 }, () => gecerliKarar) },
      { metin: "a", bilinmeyen_alan: 1 },
      { atiflar: [{ ...gecerliKarar, esas_no: "2024-512" }] },
      { atiflar: [{ ...gecerliKarar, esas_no: "2024/0" }] },
      { atiflar: [{ ...gecerliKarar, mahkeme: "Sayıştay" }] },
      { atiflar: [{ ...gecerliKarar, tarih: "2025-02-30" }] },
      { atiflar: [{ ...gecerliKarar, tarih: "03.02.2025" }] },
      { atiflar: [{ ...gecerliKarar, alinti: "" }] },
      { atiflar: [{ ...gecerliKarar, alinti: "x".repeat(2001) }] },
      { atiflar: [{ ...gecerliKarar, daire: "" }] },
      { atiflar: [{ ...gecerliKarar, ekstra: 1 }] },
      { atiflar: [{ tur: "kanun", no: "abc", madde: "5" }] },
      { atiflar: [{ tur: "kanun", no: "6698", madde: "beş" }] },
      { atiflar: [{ tur: "kanun", no: "6698", madde: "5", fikra: 0 }] },
      { atiflar: [{ tur: "kanun", no: "6698", madde: "5", fikra: 1.5 }] },
      { atiflar: [{ tur: "yonetmelik", no: "1" }] },
      { atiflar: [{}] },
      { atiflar: ["Yargıtay 9. HD"] },
      { metin: 5 },
      // `sozleriAt` yanlış türe dokunmaz, `metindeki`yi yalnız atıf ögesinden atar (M-24)
      { atiflar: "x" },
      { atiflar: [null] },
      { metin: "TBK m. 5", metindeki: "x" },
      { atiflar: [{ tur: "kanun", no: "6698", madde: "5" }], metindeki: "x" },
    ];
    for (const girdi of gecersizler) {
      await expect(kunyeDogrula(d.ctx, girdi), JSON.stringify(girdi)?.slice(0, 80)).rejects.toBeInstanceOf(GirdiHatasi);
    }
    const hatalar = await Promise.all(gecersizler.slice(0, 11).map((g) => kunyeDogrula(d.ctx, g).catch((e: unknown) => (e as Error).message)));
    for (const h of hatalar) expect(typeof h === "string" ? h : "").toMatch(/[a-zçğıöşü]/i);
    // değer yansıtılmaz
    const sir = await kunyeDogrula(d.ctx, { atiflar: [{ ...gecerliKarar, esas_no: "gizli-esas-değeri" }] }).catch((e: unknown) => (e as Error).message);
    expect(String(sir)).not.toContain("gizli-esas-değeri");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("araç: geçersiz girdi isError + Türkçe ileti; sınır değerleri geçerli", async () => {
    const d = yeniDuzen();
    const hataSonucu = await kunyeDogrulaAraci({}, d.ctx);
    expect(hataSonucu.isError).toBe(true);
    expect((hataSonucu.content[0] as { text: string }).text).toMatch(/^Geçersiz girdi: .*(metin|atiflar)/);
    const bilinmeyen = await kunyeDogrulaAraci({ metin: "a", tarih_bas: "x" }, d.ctx);
    expect(bilinmeyen.isError).toBe(true);
    expect((bilinmeyen.content[0] as { text: string }).text).toContain("tarih_bas");
    // 50.000 karakter ve 100 atıf sınırdadır, geçerlidir
    const d2 = yeniDuzen();
    const sinir = await kunyeDogrulaAraci({ metin: "a".repeat(50_000) }, d2.ctx);
    expect(sinir.isError ?? false).toBe(false);
    const yuz = await kunyeDogrulaAraci({ atiflar: Array.from({ length: 100 }, (_, i) => ({ ...gecerliKarar, esas_no: `2024/${i + 1}` })) }, d2.ctx);
    expect(yuz.isError ?? false).toBe(false);
    expect(errSpy).not.toHaveBeenCalledWith(expect.stringContaining("arac_hatasi"));
  });

  test("araç sonucu: zarf JSON'u ve structuredContent aynı; şemaya uyar", async () => {
    const d = yeniDuzen();
    const k = kayit(512);
    dunya(d, { yargitay: [k] });
    const sonucu: CallToolResult = await kunyeDogrulaAraci({ atiflar: [atifOf(k)] }, d.ctx);
    expect(sonucu.isError ?? false).toBe(false);
    const zarf = JSON.parse((sonucu.content[0] as { text: string }).text) as Zarf;
    expect(sonucu.structuredContent).toEqual(zarf);
    gecerli(zarf);
    expect(zarf.sonuclar[0]).toMatchObject({ tip: "dogrulama", var: true });
  });

  test("atıf işlenirken beklenmeyen istisna tek atfı bilinmiyor yapar; ayrıntı sızmaz", async () => {
    const d = yeniDuzen();
    // kasıtlı bozuk bağlam: manifest yok → atıf işlenirken TypeError
    const bozuk = { ...d.ctx, manifestler: undefined } as unknown as FederasyonBaglami;
    const r = await kunyeDogrulaAraci({ atiflar: [atifOf(kayit(1)), { tur: "kanun", no: "6698", madde: "5" }] }, bozuk);
    expect(r.isError ?? false).toBe(false);
    const zarf = JSON.parse((r.content[0] as { text: string }).text) as Zarf;
    gecerli(zarf);
    for (const i of [0, 1]) expect([i, sonuc(zarf, i).var === false]).toEqual([i, false]);
    expect(zarf.agent_action_hint).not.toBe("auto_proceed");
    const gunluk = errSpy.mock.calls.map((c) => String(c[0])).join("\n");
    expect(gunluk).not.toContain("TypeError");
    expect(gunluk).not.toContain("manifestler");
  });
});

describe("D2: federasyon.ts tek kaynak", () => {
  test("kunye-dogrula.ts Bedesten tür tablosunu, URI eşleştirmesini ve künye arama planını kopyalamaz; federasyon.ts'tekileri kullanır", () => {
    const kaynak = readFileSync(join(KOK, "gateway", "src", "kunye-dogrula.ts"), "utf-8");
    expect(kaynak).not.toMatch(/URI_TURU_BEDESTEN_TURLERI/);
    expect(kaynak).not.toMatch(/function\s+(bedestenTurleri|kararaUyar|eslesenKunyeler|kunyeAra)\b/);
    expect(kaynak).toMatch(/import\s*\{[^}]*\beslesenKunyeler\b[^}]*\bkunyeAramaPlani\b[^}]*\}\s*from\s*"\.\/federasyon"/s);
    // karar araması planını elle kurmaz: kapalı kaynağı eleyen ölçüt tek yerde (`kunyeAramaPlani`) kalır (E1)
    expect(kaynak).not.toMatch(/islem:\s*"ara"/);
  });
});

describe("araç kaydı", () => {
  function sahteSunucu() {
    const kayitlar: { ad: string; cfg: Record<string, any>; islev: (girdi: unknown, extra?: unknown) => Promise<CallToolResult> }[] = [];
    const server = {
      registerTool: (ad: string, cfg: Record<string, any>, islev: (girdi: unknown, extra?: unknown) => Promise<CallToolResult>) => void kayitlar.push({ ad, cfg, islev }),
    } as unknown as McpServer;
    return { server, kayitlar };
  }

  test("kunye_dogrula tek araç olarak kaydedilir: salt okunur, JSON Schema sınırları gerçek şemayla aynı", async () => {
    const d = yeniDuzen();
    const { server, kayitlar } = sahteSunucu();
    kunyeDogrulaKaydet(server, d.ctx as unknown as AracBaglami);
    expect(kayitlar).toHaveLength(1);
    const k = kayitlar[0]!;
    expect(k.ad).toBe("kunye_dogrula");
    expect(k.cfg["annotations"]).toMatchObject({ readOnlyHint: true, idempotentHint: true, openWorldHint: true });
    expect(k.cfg["description"]).toBe(ARAC_ONEKI + KUNYE_DOGRULA_TANIMI.description);
    expect(String(k.cfg["description"])).toContain("en çok 20 ayrı kanun ya da karar ve 50 sn");
    expect(String(k.cfg["description"])).toMatch(/50 sn/);

    const js = z.toJSONSchema(k.cfg["inputSchema"], { target: "draft-7", io: "input", unrepresentable: "any" }) as Record<string, any>;
    expect(js["additionalProperties"]).toBe(false);
    expect(js["properties"]["metin"]).toMatchObject({ type: "string", maxLength: 50_000 });
    expect(js["properties"]["atiflar"]).toMatchObject({ type: "array", maxItems: 100 });
    expect(js["required"] ?? []).toEqual([]); // ikisi de isteğe bağlı (en az biri doğrulamada aranır)
    const alternatifler = (js["properties"]["atiflar"]["items"]["oneOf"] ?? js["properties"]["atiflar"]["items"]["anyOf"]) as Record<string, any>[];
    expect(alternatifler.map((a) => a["properties"]["tur"]["const"]).sort()).toEqual(["kanun", "karar", "mevzuat"]);
    delete js["$schema"]; // Ajv2020 draft-07 üst şemasını tanımaz; istemciler tanır
    const ajvSema = ajv.compile(js);
    expect(ajvSema({ metin: "x" })).toBe(true);
    expect(ajvSema({ atiflar: [{ tur: "kanun", no: "6698", madde: "5" }] })).toBe(true);
    expect(ajvSema({ metin: "x", ekstra: 1 })).toBe(false);
    expect(ajvSema({ metin: "x".repeat(50_001) })).toBe(false);

    // yeni araç ctx'i taşır ve işlevi çalışır
    const k512 = kayit(512);
    dunya(d, { yargitay: [k512] });
    const sonucu = await k.islev({ atiflar: [atifOf(k512)] });
    expect(sonucu.isError ?? false).toBe(false);
    expect(((JSON.parse((sonucu.content[0] as { text: string }).text) as Zarf).sonuclar[0] as DogrulamaSonucu).var).toBe(true);
    // SDK'ya geçiş şeması bilinmeyen alanı SİLMEZ: bizim doğrulamamız Türkçe reddeder
    const reddedilen = await k.islev({ metin: "x", ekstra: 1 });
    expect(reddedilen.isError).toBe(true);
  });
});

// ===========================================================================================================================
// düzeltme turu 1: C1 (daire yazımı), I3 (yanıt boyutu), M1, M5, M6, M8
// ===========================================================================================================================

describe("C1: açık atıftaki daire adı yazımı", () => {
  const dk = kayit(1500, { daire: "6. Daire", esas: "2024/1500", karar: "2025/300", metin: "Vergi uyuşmazlığına ilişkin Danıştay kararı." });
  const danistayAtifi = (daire: string) => ({ tur: "karar" as const, mahkeme: "Danıştay" as const, daire, esas_no: "2024/1500", karar_no: "2025/300" });

  test("Danıştay: yazım biçimleri normalleşir ve kayıt bulunur (asla var:false)", async () => {
    for (const yazim of ["Danıştay 6. Daire", "6. Dairesi", "Danıştay Altıncı Daire", "Danistay 6.Daire", "DANIŞTAY 6. DAİRESİ", "6. D", "Danıştay'ın 6. Dairesi"]) {
      const d = yeniDuzen();
      dunya(d, { danistay: [dk] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [danistayAtifi(yazim)] }));
      const s = sonuc(z, 0);
      expect([yazim, s.var, s.kunye_eslesir, s.hata_kodu], yazim).toEqual([yazim, true, true, null]);
      expect(s.atif, yazim).toMatchObject({ daire: "6. Daire" });
      expect(z.sorgu_yorumu.notlar.join("\n"), yazim).toMatch(/daire adı .* normalleştirildi/); // girdi kanonik "6. Daire"den farklı: not düşülür
    }
  });

  test("Yargıtay: HD / Dairesi / Daire yazımları normalleşir ve kayıt bulunur", async () => {
    const k = kayit(512);
    for (const yazim of ["Yargıtay 9. Hukuk Dairesi", "9. HD", "9. Hukuk Daire", "9.Hukuk Dairesi", "Dokuzuncu Hukuk Dairesi", "YARGITAY 9. HUKUK DAİRESİ", "Yargıtay'ın 9. Hukuk Dairesi"]) {
      const d = yeniDuzen();
      dunya(d, { yargitay: [k], bedesten: [k] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { daire: yazim })] }));
      expect([yazim, sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([yazim, true, true, null]);
    }
  });

  test("tanınmayan daire etiketi: aynı esas+karar başka etiketle kayıtlıysa bilinmiyor + eslesme_belirsiz + daire notu (asla false)", async () => {
    for (const etiket of ["Vergi Dava Daireleri Kurulu", "Altı Numaralı Daire", "Danıştay Altıncı Dava Dairesi Başkanlığı"]) {
      const d = yeniDuzen();
      dunya(d, { danistay: [dk] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [danistayAtifi(etiket)] }));
      const s = sonuc(z, 0);
      expect([etiket, s.var], etiket).toEqual([etiket, "bilinmiyor"]);
      expect(s.var, etiket).not.toBe(false);
      expect(s.hata_kodu, etiket).not.toBe("bulunamadi");
      expect(z.uyari, etiket).toContain("eslesme_belirsiz");
      expect(z.sorgu_yorumu.notlar.join("\n"), etiket).toContain('kayıttaki daire: "6. Daire"');
      expect(z.agent_action_hint, etiket).toBe("proceed_with_caveat");
    }
  });

  test("başka etiketle yalnız FARKLI karar numarası varsa ya da esasta hiç kayıt yoksa sonuç belirsiz eşleşme değil, bulunamadi'dir", async () => {
    const baska = yeniDuzen();
    dunya(baska, { danistay: [kayit(1500, { daire: "5. Daire", esas: "2024/1500", karar: "2025/301" })] });
    const zb = gecerli(await kunyeDogrula(baska.ctx, { atiflar: [danistayAtifi("Danıştay 6. Daire")] }));
    expect([sonuc(zb, 0).var, sonuc(zb, 0).hata_kodu, zb.uyari]).toEqual(["bilinmiyor", "bulunamadi", []]);
    const bos = yeniDuzen();
    dunya(bos, { danistay: [] });
    const zs = gecerli(await kunyeDogrula(bos.ctx, { atiflar: [danistayAtifi("6. Dairesi")] }));
    expect([sonuc(zs, 0).var, sonuc(zs, 0).hata_kodu, zs.uyari]).toEqual(["bilinmiyor", "bulunamadi", []]);
  });

  test("açık atıf ile metinden ayıklanan aynı karar, yazım farkına rağmen tek doğrulanır", async () => {
    const d = yeniDuzen();
    dunya(d, { danistay: [dk] });
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Danıştay 6. Daire 2024/1500 E., 2025/300 K.", atiflar: [danistayAtifi("Danıştay Altıncı Daire")] }));
    expect(z.sonuclar).toHaveLength(1);
    expect(sonuc(z, 0).var).toBe(true);
  });
});

describe("E6: açık atıfta Genel Kurul numarası ve Danıştay kurulları", () => {
  const hgk = kayit(10, { daire: "Hukuk Genel Kurulu", esas: "2017/10", karar: "2019/331", tarih: "2019-03-21" });

  test("«2017/11-10», «2017/(11)11-10» kaynağın künyesindeki «2017/10» ile aranır; dönüşüm notta söylenir", async () => {
    for (const esas_no of ["2017/11-10", "2017/(11)11-10", "2017/(11) 11-10", "2017/11.HD-10"]) {
      const d = yeniDuzen();
      dunya(d, { yargitay: [hgk], bedesten: [hgk] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(hgk, { daire: "YHGK", esas_no })] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir], esas_no).toEqual([true, true]);
      expect(sonuc(z, 0).atif, esas_no).toMatchObject({ daire: "Hukuk Genel Kurulu", esas_no: "2017/10", karar_no: "2019/331" });
      const notlar = z.sorgu_yorumu.notlar.join("\n");
      expect(notlar, esas_no).toContain(`atif_1: Genel Kurul numarası "${esas_no}" → "2017/10"`);
      expect(notlar, esas_no).toContain('atif_1: daire adı "YHGK" → "Hukuk Genel Kurulu"');
    }
  });

  test("metindeki Genel Kurul numarası da çevrilir ve bir kez notta söylenir; açık atıfla tek sayılır", async () => {
    const d = yeniDuzen();
    dunya(d, { yargitay: [hgk], bedesten: [hgk] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(hgk, { esas_no: "2017/11-10" })], metin: "YHGK, E. 2017/11-10, K. 2019/331 ve YHGK E. 2017/11-10, K. 2019/331" }));
    expect(z.sonuclar).toHaveLength(1);
    expect(z.uyari).toEqual([]);
    expect(z.sorgu_yorumu.notlar.filter((n) => n.startsWith("metindeki Genel Kurul numarası"))).toEqual(["metindeki Genel Kurul numarasından ortadaki daire atıldı (2017/11-10 → 2017/10): kaynağın künyesi böyle yazar"]);
    // dönüşüm yoksa not da yok
    const t = yeniDuzen();
    const k = kayit(512);
    dunya(t, { yargitay: [k], bedesten: [k] });
    const temiz = gecerli(await kunyeDogrula(t.ctx, { metin: `Yargıtay 9. HD ${k.esas} E., ${k.karar} K.` }));
    expect(temiz.sorgu_yorumu.notlar.join("\n")).not.toMatch(/Genel Kurul/);
  });

  test("bu yazım yalnız Genel Kurulda geçerlidir: dairede girdi hatası; bozuk biçimler reddedilir", async () => {
    const d = yeniDuzen();
    for (const [daire, esas_no, desen] of [
      ["9. Hukuk Dairesi", "2017/11-10", /yalnız Genel Kurul/],
      ["Hukuk Genel Kurulu", "2017/111-10", /YYYY\/N/],
      ["Hukuk Genel Kurulu", "2017/11-0", /sıra numarası/],
      ["Hukuk Genel Kurulu", "2017/11-", /YYYY\/N/],
      ["Hukuk Genel Kurulu", "2017/-10", /YYYY\/N/],
    ] as const) {
      await expect(kunyeDogrula(d.ctx, { atiflar: [{ tur: "karar", mahkeme: "Yargıtay", daire, esas_no, karar_no: "2019/331" }] }), `${daire} ${esas_no}`).rejects.toThrow(desen);
    }
    await expect(kunyeDogrula(d.ctx, { atiflar: [{ tur: "karar", mahkeme: "Danıştay", daire: "İDDK", esas_no: "2017/11-10", karar_no: "2019/331" }] })).rejects.toThrow(/yalnız Genel Kurul/);
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("Danıştay kurulu: «İDDK» ve «İdari Dava Daireleri Kurulu» kaynaktaki «İdare Dava Daireleri Kurulu» kaydını bulur", async () => {
    const iddk = kayit(2117, { daire: "İdare Dava Daireleri Kurulu", esas: "2015/2117", karar: "2018/710", tarih: "2018-03-01" });
    for (const daire of ["İDDK", "İdari Dava Daireleri Kurulu", "Danıştay İdari Dava Daireleri Kurulu"]) {
      const d = yeniDuzen();
      dunya(d, { danistay: [iddk] });
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(iddk, { mahkeme: "Danıştay", daire })] }));
      expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir], daire).toEqual([true, true]);
    }
  });
});

describe("I3: yanıt boyutu — girdi yansıtılmaz", () => {
  test("50.000 karakterlik metin sorgu'da özetlenir: ilk 250 karakter + uzunluk; zarf küçük", async () => {
    const d = yeniDuzen();
    const metin = "abcdefghij ".repeat(5000).slice(0, 50_000);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    expect(z.sorgu["metin_karakter"]).toBe(50_000);
    const ozet = z.sorgu["metin"] as string;
    expect(ozet.length).toBeLessThanOrEqual(250);
    expect(ozet.endsWith("…")).toBe(true);
    expect(ozet.startsWith("abcdefghij")).toBe(true);
    expect(Object.keys(z.sorgu).sort()).toEqual(["metin", "metin_karakter"]);
    expect(JSON.stringify(z)).not.toContain(metin.slice(0, 400));
    expect(JSON.stringify(z).length).toBeLessThan(5_000);
  });

  test("kısa metin olduğu gibi kalır (… eklenmez); atıflar yalnız sayı + ilk 5", async () => {
    const d = yeniDuzen();
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Hiç atıf yok." }));
    expect(z.sorgu).toEqual({ metin: "Hiç atıf yok.", metin_karakter: 13 });
    const atiflar = Array.from({ length: 8 }, (_, i) => ({ tur: "karar" as const, mahkeme: "Yargıtay" as const, daire: "9. Hukuk Dairesi", esas_no: `2024/${i + 1}`, karar_no: `2025/${i + 1}` }));
    const z2 = gecerli(await kunyeDogrula(d.ctx, { atiflar }));
    expect(z2.sorgu["atif_sayisi"]).toBe(8);
    expect(z2.sorgu["atiflar"]).toEqual(atiflar.slice(0, 5));
    expect(z2.sorgu).not.toHaveProperty("metin");
  });

  test("100 atıf × 2.000 karakterlik alıntı: sonuçtaki alıntı ≤ 120 karakter (… ile); zarf boyutu sınırlı", async () => {
    const d = yeniDuzen();
    dunya(d, {});
    const alinti = "a".repeat(2000);
    const atiflar = Array.from({ length: 100 }, (_, i) => ({ tur: "karar" as const, mahkeme: "Yargıtay" as const, daire: "9. Hukuk Dairesi", esas_no: `2024/${i + 1}`, karar_no: `2025/${i + 1}`, alinti }));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar }));
    expect(z.sonuclar).toHaveLength(100);
    for (let i = 0; i < 100; i++) {
      const a = sonuc(z, i).atif as { alinti?: string };
      expect(a.alinti?.length, `sonuç ${i}`).toBeLessThanOrEqual(120);
      expect(a.alinti?.endsWith("…"), `sonuç ${i}`).toBe(true);
    }
    expect(z.sorgu["atif_sayisi"]).toBe(100);
    const ilk5 = z.sorgu["atiflar"] as { alinti?: string }[];
    expect(ilk5).toHaveLength(5);
    for (const a of ilk5) expect(a.alinti?.length).toBeLessThanOrEqual(120);
    expect(JSON.stringify(z).length).toBeLessThan(60_000); // önceden ≈ 450 KB
  });

  test("kısa alıntı olduğu gibi kalır", async () => {
    const d = yeniDuzen();
    const k = kayit(512);
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "kira bedelinin tespiti" })] }));
    expect(sonuc(z, 0).atif).toMatchObject({ alinti: "kira bedelinin tespiti" });
  });
});

describe("M1: ayıklanamayan olası atıf", () => {
  test("tanınmayan atıf biçimi: sonuc_yok ama ayiklanamayan_atif_olasi + not + caveat", async () => {
    const d = yeniDuzen();
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "AYM'nin 2018/1234 ve 2019/5678 başvuru numaralı kararlarına göre." }));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).toContain("ayiklanamayan_atif_olasi");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("2 Anayasa Mahkemesi kararı"); // Tur 33: tür tanınır, biçim suçlanmaz
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
    expect(d.bekci.cagrilar).toEqual([]);
  });

  test("biri tanınan ikisi tanınmayan: tanınan doğrulanır, ama temiz görünmez (caveat)", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { karar: "2025/880" });
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. ile Ankara 5. İş Mahkemesinin 2018/123 E., 2019/456 K. sayılı kararı." }));
    expect(z.sonuclar).toHaveLength(1);
    expect(sonuc(z, 0)).toMatchObject({ var: true, kunye_eslesir: true });
    expect(z.uyari).toContain("ayiklanamayan_atif_olasi");
    expect(z.sorgu_yorumu.notlar.join("\n")).toMatch(/2 olası atıf numarası ayıklanamadı/);
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("temiz metin: uyarı yok, otomatik devam", async () => {
    const d = yeniDuzen();
    const k = kayit(512, { karar: "2025/880" });
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı karar." }));
    expect(z.uyari).toEqual([]);
    expect(z.agent_action_hint).toBe("auto_proceed");
  });
});

describe("M5/M6/M8: sabitler, birleşik tavan, olumsuz bulgu uyarısı", () => {
  test("M5: çekirdeğin metin tavanı KUNYE_METIN_AZAMI adıyla dışa açılır (federasyon.ts'in METIN_AZAMI_KARAKTER = 250 değeriyle karışmaz)", () => {
    expect(cekirdek.KUNYE_METIN_AZAMI).toBe(50_000);
    expect("METIN_AZAMI_KARAKTER" in cekirdek).toBe(false);
  });

  test("M6: açık + ayıklanan atıf toplamı en çok ATIFLAR_AZAMI (100); fazlası sonuçlara eklenmez ve bildirilir", async () => {
    const d = yeniDuzen();
    const acik = Array.from({ length: 60 }, (_, i) => ({ tur: "karar" as const, mahkeme: "Yargıtay" as const, daire: "9. Hukuk Dairesi", esas_no: `2024/${i + 1}`, karar_no: `2025/${i + 1}` }));
    const metin = Array.from({ length: 60 }, (_, i) => `Yargıtay 3. HD 2023/${i + 1} E., 2024/${i + 1} K.`).join(" ");
    const z = gecerli(await kunyeDogrula(d.ctx, { metin, atiflar: acik }));
    expect(cekirdek.ATIFLAR_AZAMI).toBe(100);
    expect(z.sonuclar).toHaveLength(100);
    expect(z.toplam).toBe(100);
    expect(z.uyari).toContain("sonuc_tavani_kesildi");
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("en çok 20 ayrı kanun ya da karar)");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("M8: olumsuz_bulgu_var yalnız kesin olumsuz bulguda (var:false, kunye:false, alinti:false) ve ipucunu zarf kurulurken caveat yapar", async () => {
    // yeni kodlar caveat kümesinde ve bilinen uyarılarda kayıtlıdır
    for (const kod of ["olumsuz_bulgu_var", "ayiklanamayan_atif_olasi"]) {
      expect(CAVEAT_UYARILARI, kod).toContain(kod);
      expect(BILINEN_UYARILAR as readonly string[], kod).toContain(kod);
    }
    const k = kayit(512, { metin: "Mahkeme kira bedelinin tespitine karar vermiştir." });
    const d = yeniDuzen();
    dunya(d, { yargitay: [k] });
    const olumlu = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k, { alinti: "kira bedelinin tespitine" })] }));
    expect(olumlu.uyari).not.toContain("olumsuz_bulgu_var");
    expect(olumlu.agent_action_hint).toBe("auto_proceed");
    for (const [ad, atif] of [
      ["kunye_eslesir:false", atifOf(k, { karar_no: "2025/999" })],
      ["alinti_eslesir:false", atifOf(k, { alinti: "tazminata hükmedilmesi gerekir" })],
    ] as const) {
      const dd = yeniDuzen();
      dunya(dd, { yargitay: [k] });
      const z = gecerli(await kunyeDogrula(dd.ctx, { atiflar: [atif] }));
      expect(z.uyari, ad).toContain("olumsuz_bulgu_var");
      expect(z.agent_action_hint, ad).toBe("proceed_with_caveat");
    }
  });
});

// ===========================================================================================================================
// doğrulama — toplu çağrının istek payı (`toplu/pay.ts`)
// ===========================================================================================================================

describe("toplu çağrının istek payı", () => {
  const PAY = hata("hiz_siniri", "istek_payi");

  test("istek_payi_kaynak_engeli_sayilmaz: karar araması, karar metni, kanun araması, kanun metni ve madde ağacında", async () => {
    const kanunlu = (d: Duzen) =>
      d.bekci
        .yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("M1", "6098", "Kanun")]))
        .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret("MADDE 5 – Sentetik hüküm.")))
        .yanit("bedesten", "madde_agaci", arama([maddeDugumu("m5", "5", "Madde No: 5")]));
    const kanun: Atif = { tur: "kanun", no: "6098", madde: "99" };
    for (const [islem, atif] of [
      ["ara", atifOf(kayit(1))],
      ["getir", atifOf(kayit(1), { alinti: "kira bedelinin tespiti" })],
      ["mevzuat_ara", kanun],
      ["mevzuat_metni", kanun],
      ["madde_agaci", kanun],
    ] as const) {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [kayit(1)] });
      kanunlu(d).yanit("bedesten", islem, PAY);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atif] }));
      expect(d.bekci.sayi("bedesten", islem), islem).toBe(1);
      expect(sonuc(z, 0).hata_kodu, islem).toBe(islem === "getir" ? "metin_erisilemedi" : "kaynak_erisilemedi");
      if (islem !== "getir") expect(sonuc(z, 0).var, islem).toBe("bilinmiyor"); // bakılamadı, «yok» değil
      const notlar = z.sorgu_yorumu.notlar.join("\n");
      expect(notlar, islem).not.toContain("bütün kullanıcılar için ortaktır");
      expect(notlar, islem).not.toContain("iki dakika"); // devrenin süresi: yalnız kaynağın kendi engelinde
      expect(notlar, islem).not.toContain("bir dakika"); // kovanın süresi: yalnız bekçinin reddinde
      expect(notlar, islem).not.toContain("kaynak engelledi");
      expect(notlar, islem).not.toContain("kaynağın hız sınırı doldu");
      expect(notlar, islem).toContain("(bu toplu çağrının istek payı doldu); yalnız bunları hemen yeniden sorun");
    }
  });
});

describe("toplu çağrının istek payı: yeniden sorma sözü", () => {
  const PAY = hata("hiz_siniri", "istek_payi");
  const kanun: Atif = { tur: "kanun", no: "6098", madde: "5" };
  const yanitsizNotu = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("yanıt alınamayan atıflar"));
  /** Üç karar bulunur; sonrakilere bekçi yerine çağrının payı «dur» der. */
  const payBiter = (d: Duzen): void => {
    dunya(d, { bedesten: [1, 2, 3, 4, 5].map((no) => kayit(no)) });
    const bul = d.bekci.yanitlar.get("bedesten/ara")!;
    let kalan = 3;
    d.bekci.yanit("bedesten", "ara", (istek, kova) => (kalan-- > 0 ? bul(istek, kova) : PAY));
  };
  const KARARLAR = [1, 2, 3, 4, 5].map((no) => atifOf(kayit(no)));

  test("istek_payi_bitince_hemen_sorulur: kaynağın hız sınırı ve bekleme süresi yazılmaz", async () => {
    const d = yeniDuzen(restKapali());
    payBiter(d);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: KARARLAR }));
    expect(z.sonuclar.map((_, i) => sonuc(z, i).var)).toEqual([true, true, true, "bilinmiyor", "bilinmiyor"]);
    expect(yanitsizNotu(z)).toEqual(["yanıt alınamayan atıflar: atif_4, atif_5 (bu toplu çağrının istek payı doldu); yalnız bunları hemen yeniden sorun"]);
  });

  test("istek_payi_bitince_hemen_sorulur: kanun araması, metni ve ağacında; alıntılı kararın metninde", async () => {
    for (const [islem, atif] of [
      ["mevzuat_ara", kanun],
      ["mevzuat_metni", { ...kanun, madde: "99" }],
      ["madde_agaci", { ...kanun, madde: "99" }],
      ["getir", atifOf(kayit(1), { alinti: "kira bedelinin tespiti" })],
    ] as const) {
      const d = yeniDuzen(restKapali());
      dunya(d, { bedesten: [kayit(1)] });
      d.bekci
        .yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("M1", "6098", "Kanun")]))
        .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret("MADDE 5 – Sentetik hüküm.")))
        .yanit("bedesten", "madde_agaci", arama([maddeDugumu("m5", "5", "Madde No: 5")]))
        .yanit("bedesten", islem, PAY);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atif] }));
      expect(yanitsizNotu(z), islem).toEqual(["yanıt alınamayan atıflar: atif_1 (bu toplu çağrının istek payı doldu); yalnız bunları hemen yeniden sorun"]);
    }
  });

  test("başka bir engel de varsa iki neden de yazılır, süre engelindir", async () => {
    for (const [ad, engel, sure] of [["429", hata("hiz_siniri"), "iki dakika"], ["kovada yer yok", hata("hiz_siniri", "jeton_yok"), "bir dakika"], ["sıra dolu", hata("hiz_siniri", "kuyruk_dolu"), "bir dakika"]] as const) {
      const d = yeniDuzen(restKapali());
      payBiter(d);
      d.bekci.yanit("bedesten", "mevzuat_ara", engel);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [...KARARLAR, kanun] }));
      expect(yanitsizNotu(z), ad).toEqual([`yanıt alınamayan atıflar: atif_4, atif_5, atif_6 (kaynağın hız sınırı doldu; bu toplu çağrının istek payı doldu); ${sure} sonra yalnız bunları yeniden sorun`]);
    }
    // Açık devre de böyledir.
    const d = yeniDuzen(restKapali());
    payBiter(d);
    d.bekci.durumlar["bedesten"] = { devre: "acik", acik_kadar: new Date(d.saat.now + 30 * 60_000).toISOString(), acan_sebep: "http_403", son_kanarya: {} } as BekciDurumu;
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: KARARLAR }));
    expect(yanitsizNotu(z)).toEqual(["yanıt alınamayan atıflar: atif_4, atif_5 (kaynak engelledi: http_403; bu toplu çağrının istek payı doldu); 30 dakika sonra yalnız bunları yeniden sorun"]);
  });

  test("süre ya da belge sınırı da dolduysa bugünkü bir dakika kalır", async () => {
    const d = yeniDuzen(restKapali());
    d.bekci.yanit("bedesten", "ara", PAY);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: Array.from({ length: cekirdek.BELGE_SINIRI + 1 }, (_, i) => atifOf(kayit(i + 1))) }));
    expect(yanitsizNotu(z)).toEqual([expect.stringMatching(/atif_21 \(bu toplu çağrının istek payı doldu; butce_asildi: çağrı başına en çok 20 ayrı kanun ya da karar\); bir dakika sonra yalnız bunları yeniden sorun$/)]);
  });

  test("pay hiç devreye girmediyse söz bugünküdür", async () => {
    for (const [engel, sure] of [[hata("hiz_siniri"), "iki dakika"], [hata("hiz_siniri", "jeton_yok"), "bir dakika"]] as const) {
      const d = yeniDuzen(restKapali());
      d.bekci.yanit("bedesten", "ara", engel);
      const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(kayit(1))] }));
      expect(yanitsizNotu(z)).toEqual([`yanıt alınamayan atıflar: atif_1 (kaynağın hız sınırı doldu); ${sure} sonra yalnız bunları yeniden sorun`]);
    }
  });
});

// ===========================================================================================================================
// Tur 31: fıkra yazımları, hüküm metni, yönetmelik ve tebliğ atfı (metinler uydurmadır)
// ===========================================================================================================================

describe("Tur 31: yazıyla ve ekli yazılan tek fıkra çözülür", () => {
  const METIN = "Madde 12 – (1) Uydurma birinci fıkra.\n(2) Uydurma ikinci fıkra.\n(3) Uydurma üçüncü fıkra.\nMadde 13 – Son hüküm.";
  const sor = async (metin: string): Promise<{ z: Zarf; fikra: unknown; kunye: unknown }> => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("9999", "9999", "SENTETİK KANUN")])).yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(METIN)));
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    return { z, fikra: (sonuc(z, 0).atif as { fikra?: number }).fikra, kunye: sonuc(z, 0).kunye_eslesir };
  };

  test.each([
    ["ikinci fıkrası", 2],
    ["2 nci fıkrası", 2],
    ["2'nci fıkrası", 2],
    ["2. fıkrası", 2],
    ["(2) numaralı fıkrası", 2],
    ["II. fıkrası", 2],
    ["üçüncü fıkrasının (a) bendi", 3],
  ])("«%s» fıkra olarak sorulur", async (yazim, n) => {
    const r = await sor(`9999 sayılı Kanunun 12 nci maddesinin ${yazim} uyarınca`);
    expect([r.fikra, r.kunye]).toEqual([n, true]);
    expect(r.z.uyari).not.toContain("fikra_duzeyi_desteklenmiyor");
  });

  test.each(["son fıkrası", "birinci ve ikinci fıkraları", "1. ve 2. fıkraları", "birinci ila üçüncü fıkraları", "ikinci fıkrası ile üçüncü fıkrası", "sondan ikinci fıkrası", "yüzüncü fıkrası"])("«%s» bugünkü gibi çözülmez ve söylenir", async (yazim) => {
    const r = await sor(`9999 sayılı Kanunun 12 nci maddesinin ${yazim} uyarınca`);
    expect([r.fikra, r.kunye]).toEqual([undefined, "bilinmiyor"]);
    expect(r.z.uyari).toContain("fikra_duzeyi_desteklenmiyor");
  });

  test("yazıyla olmayan fıkra yine uyuşmaz: «dokuzuncu fıkrası» künyeyi tutmaz", async () => {
    const r = await sor("9999 sayılı Kanunun 12 nci maddesinin dokuzuncu fıkrası");
    expect([r.fikra, r.kunye]).toEqual([9, false]);
  });
});

describe("Tur 31: hükmün metni yanıtta", () => {
  const UZUN = "Kurum başvuruyu inceler ve sonucunu ilgilisine yazıyla bildirir. ".repeat(30).trim();
  const METIN = `Madde 1 – (1) Bir.\n(2) İki.\nMadde 2 – ${UZUN}\nMadde 3 – (1) Üç.`;
  const hukumOf = (z: Zarf, i: number) => sonuc(z, i).hukum;
  const sor = async (girdi: object, metin = METIN): Promise<Zarf> => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("9999", "9999", "SENTETİK KANUN")])).yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(metin)));
    const z = gecerli(await kunyeDogrula(d.ctx, girdi));
    expect(d.bekci.sayi("bedesten", "mevzuat_metni")).toBe(1); // ek istek yok
    return z;
  };
  const atif = (madde: string, fikra?: number) => ({ tur: "kanun" as const, no: "9999", madde, ...(fikra === undefined ? {} : { fikra }) });
  const genel = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("hukum"));

  test("fıkra ayrıldıysa fıkranın, ayrılamıyorsa ya da sorulmadıysa maddenin metni; tek genel not", async () => {
    const z = await sor({ atiflar: [atif("1", 2), atif("1"), atif("1", 7)] });
    expect([hukumOf(z, 0), hukumOf(z, 1), hukumOf(z, 2)]).toEqual([
      { metin: "(2) İki.", kapsam: "fikra", kesildi: false },
      { metin: "Madde 1 – (1) Bir. (2) İki.", kapsam: "madde", kesildi: false },
      { metin: "Madde 1 – (1) Bir. (2) İki.", kapsam: "madde", kesildi: false },
    ]);
    expect(genel(z)).toEqual(["hukum: bulunan hükmün metnidir; araç iddianın doğru olup olmadığına bakmaz, metni iddiayla karşılaştırın"]);
  });

  test("atıf başına en çok 700 karakter; çağrı toplamı 12.000'i geçmez, kalanlar adıyla söylenir", async () => {
    const [tek] = [await sor({ atiflar: [atif("2")] })];
    expect([hukumOf(tek, 0)!.kesildi, hukumOf(tek, 0)!.metin.length <= 700, hukumOf(tek, 0)!.metin.length > 650]).toEqual([true, true, true]);
    const z = await sor({ atiflar: Array.from({ length: 30 }, () => atif("2")) });
    const verilen = z.sonuclar.flatMap((_, i) => (hukumOf(z, i) === undefined ? [] : [hukumOf(z, i)!.metin.length]));
    expect(verilen.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(12_000);
    expect(verilen.length).toBeGreaterThanOrEqual(17);
    expect(verilen.length).toBeLessThan(30);
    const n = genel(z).find((x) => x.startsWith("hukum metni verilmeyen"))!;
    expect(n).toContain(`atif_${verilen.length + 1}`);
    expect(n).toContain("atif_30");
  });

  test("madde bulunmadıysa alan yazılmaz, genel not da yoktur", async () => {
    const z = await sor({ atiflar: [atif("9")] });
    expect(hukumOf(z, 0)).toBeUndefined();
    expect(genel(z)).toEqual([]);
  });

  test("karar atfında hukum yoktur", async () => {
    const d = yeniDuzen();
    const k = kayit(1);
    dunya(d, { yargitay: [k] });
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [atifOf(k)] }));
    expect(sonuc(z, 0).hukum).toBeUndefined();
  });
});

describe("Tur 31: yönetmelik ve tebliğ atfı", () => {
  const AD = "UYDURMA TİCARİ REKLAM VE HAKSIZ TİCARİ UYGULAMALAR YÖNETMELİĞİ";
  const METNI = "Uydurma Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği m.14/2";
  const yon = (no: string, ad: string, o: Partial<MevzuatKunye> = {}) => bedestenMevzuat(`9${no}`, no, ad, { tur: "KKY", tertip: "5", tr_uri: null, ...o });
  const YMETIN = "MADDE 14 – (1) Uydurma birinci fıkra.\n(2) Uydurma ikinci fıkra reklamı düzenler.\nMADDE 15 – (1) Son hüküm (Değişik:RG-24/5/2025-32909).";
  function dunyaY(d: Duzen, kayitlar: MevzuatKunye[] = [yon("20435", AD)], kanunlar: MevzuatKunye[] = []): void {
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => {
        const g = istek.govde as { ad?: string; mevzuat_no?: string };
        const tum = [...kayitlar, ...kanunlar];
        const uyan = g.ad !== undefined ? tum.filter((k) => k.ad.toLocaleLowerCase("tr").includes(g.ad!.toLocaleLowerCase("tr"))) : tum.filter((k) => k.mevzuat_no === g.mevzuat_no);
        return arama(uyan);
      })
      .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(YMETIN)))
      .yanit("bedesten", "madde_agaci", arama([maddeDugumu("m14", "14", "Madde No: 14"), maddeDugumu("m15", "15", "Madde No: 15")]))
      .yanit("bedesten", "madde_getir", async () => belgeYaniti(await belgeUret("MADDE 14 – (1) Uydurma birinci fıkra.\n(2) Uydurma ikinci fıkra reklamı düzenler.")));
  }
  const yNot = (z: Zarf): string => z.sorgu_yorumu.notlar.filter((n) => n.includes("yönetmelik/tebliğ atfı")).join("\n");

  test("adı tek kayda uyan atıf doğrulanır: madde, fıkra, metin ve bağlantı", async () => {
    const d = yeniDuzen();
    dunyaY(d);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: `${METNI} uyarınca` }));
    expect(z.sonuclar).toHaveLength(1);
    const s = sonuc(z, 0);
    expect([s.var, s.kunye_eslesir, s.hata_kodu]).toEqual([true, true, null]);
    expect(s.atif).toMatchObject({ tur: "mevzuat", tr_uri: "tr://yonetmelik/20435/m14", fikra: 2 });
    expect((s.atif as { metindeki?: string }).metindeki).toBe(METNI);
    expect(s.hukum).toEqual({ metin: "(2) Uydurma ikinci fıkra reklamı düzenler.", kapsam: "fikra", kesildi: false });
    expect(z.sorgu_yorumu.notlar.join("\n")).toContain("son değişiklik");
    expect(z.uyari).not.toContain("ayiklanamayan_atif_olasi");
    expect(z.sorgu_yorumu.notlar.join("\n")).not.toContain("tanınan atıf bulunamadı");
    // kendi çıktısı yeniden sorulabilir
    const z2 = gecerli(await kunyeDogrula(d.ctx, { atiflar: [s.atif] }));
    expect([sonuc(z2, 0).var, sonuc(z2, 0).kunye_eslesir]).toEqual([true, true]);
  });

  test("olmayan fıkra uyuşmaz; kanun atfıyla aynı metinde ikisi de sonuçtadır", async () => {
    const d = yeniDuzen();
    dunyaY(d, [yon("20435", AD)], [bedestenMevzuat("9999", "9999", "SENTETİK KANUN")]);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: `9999 sayılı Kanunun 14. maddesi ile Uydurma Ticari Reklam ve Haksız Ticari Uygulamalar Yönetmeliği'nin 14 üncü maddesinin dokuzuncu fıkrası` }));
    expect(z.sonuclar).toHaveLength(2);
    expect((sonuc(z, 0).atif as { tur: string }).tur).toBe("kanun");
    expect([sonuc(z, 1).var, sonuc(z, 1).kunye_eslesir, sonuc(z, 1).hata_kodu]).toEqual([true, false, "kunye_uyusmaz"]);
    expect(z.uyari).toContain("olumsuz_bulgu_var");
  });

  test("ad hiçbir kayda ya da birden çok kayda uyuyorsa hüküm yok, adıyla ve yoluyla söylenir", async () => {
    const d = yeniDuzen();
    dunyaY(d, []);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: METNI }));
    expect(z.sonuclar).toHaveLength(0);
    expect(z.uyari).toContain("ayiklanamayan_atif_olasi");
    expect(yNot(z)).toContain("Haksız Ticari Uygulamalar Yönetmeliği");
    expect(yNot(z)).toContain("m. 14/2");
    expect(yNot(z)).toContain("tr_uri");

    const e = yeniDuzen();
    dunyaY(e, [yon("111", AD), yon("222", AD)]);
    const z2 = gecerli(await kunyeDogrula(e.ctx, { metin: METNI }));
    expect(z2.sonuclar).toHaveLength(0);
    expect(yNot(z2)).toContain("tr://yonetmelik/111");
    expect(yNot(z2)).toContain("tr://yonetmelik/222");
  });

  test("adsız ve «aynı Yönetmelik» anışı sessiz atlanmaz; en çok beş ad yazılır, gerisi sayıyla", async () => {
    const d = yeniDuzen();
    dunyaY(d, []);
    const adlar = ["Alfa", "Beta", "Gama", "Delta", "Epsilon", "Zeta", "Eta"];
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: `${adlar.map((a) => `Uydurma ${a} Yönetmeliği m. 3.`).join(" ")} Anılan Yönetmeliğin 4. maddesi.` }));
    const n = yNot(z);
    expect(n).toContain("Uydurma Epsilon Yönetmeliği");
    expect(n).not.toContain("Uydurma Zeta Yönetmeliği");
    expect(n).toContain("3 tane daha");
  });

  test("atiflar ile tr_uri verilen madde doğrulanır; yönetmelik olmayan adres girdi hatasıdır", async () => {
    const d = yeniDuzen();
    dunyaY(d);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "mevzuat", tr_uri: "tr://yonetmelik/20435/m14", fikra: 2 }, { tur: "mevzuat", tr_uri: "tr://yonetmelik/20435/m99" }] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir]).toEqual([true, true]);
    // mevzuat.gov.tr metni okunamadığından yokluk doğrulanamadı: «bakamadım».
    expect([sonuc(z, 1).var, sonuc(z, 1).hata_kodu]).toEqual(["bilinmiyor", "kaynak_erisilemedi"]);
    for (const tr_uri of ["tr://kanun/6698/m5", "tr://yonetmelik/20435", "tr://yonetmelik/x"]) {
      await expect(kunyeDogrula(d.ctx, { atiflar: [{ tur: "mevzuat", tr_uri }] })).rejects.toThrow(GirdiHatasi);
    }
  });

  test("çağrı başına en çok 5 ayrı yönetmelik/tebliğ; sonrası butce_asildi", async () => {
    const d = yeniDuzen();
    const nolar = ["101", "102", "103", "104", "105", "106"];
    dunyaY(d, nolar.map((no) => yon(no, `UYDURMA ${no} YÖNETMELİĞİ`)));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: nolar.map((no) => ({ tur: "mevzuat", tr_uri: `tr://yonetmelik/${no}/m14` })) }));
    expect(z.sonuclar.map((_, i) => sonuc(z, i).hata_kodu)).toEqual([null, null, null, null, null, "butce_asildi"]);
  });

  test("tebliğ de aynı yoldan; «tebliğ tarihinden itibaren» tebligat sözü atıf sayılmaz", async () => {
    const d = yeniDuzen();
    dunyaY(d, [yon("30", "UYDURMA DOĞRULAMA TEBLİĞİ", { tur: "TEBLIGLER" })]);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Uydurma Doğrulama Tebliği'nin 14. maddesi" }));
    expect((sonuc(z, 0).atif as { tr_uri: string }).tr_uri).toBe("tr://teblig/30/m14");
    const e = yeniDuzen();
    const z2 = gecerli(await kunyeDogrula(e.ctx, { metin: "Ödeme emrinin tebliğ tarihinden itibaren yedi gün içinde m. 5 uyarınca" }));
    expect(z2.sorgu_yorumu.notlar.join("\n")).not.toContain("yönetmelik/tebliğ");
  });

  test("uzun girdide süre: binlerce yönetmelik anışı", async () => {
    const d = yeniDuzen();
    dunyaY(d, []);
    const t = Date.now();
    await kunyeDogrula(d.ctx, { metin: "Uydurma Yönetmeliği m. 3, ".repeat(1_900) });
    expect(Date.now() - t).toBeLessThan(5_000);
  });
});

// ===========================================================================================================================
// Tur 31 düzeltme turu 1 (metinler uydurmadır)
// ===========================================================================================================================

describe("Tur 31 d1: ikinci bir fıkra anılıyorsa tek fıkra okunmaz (C1)", () => {
  const METIN = "Madde 12 – (1) Bir.\n(2) İki.\n(3) Üç.\nMadde 13 – (1) Bir.\n(2) İki.\n(3) Üç.";
  const sor = async (metin: string): Promise<Zarf> => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("9999", "9999", "SENTETİK KANUN")])).yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(METIN)));
    return gecerli(await kunyeDogrula(d.ctx, { metin }));
  };
  const fikralar = (z: Zarf): unknown[] => z.sonuclar.map((s, i) => [(sonuc(z, i).atif as { madde: string }).madde, (sonuc(z, i).atif as { fikra?: number }).fikra, sonuc(z, i).kunye_eslesir]);

  test.each([
    "ikinci fıkrasının (a) bendi ve dokuzuncu fıkrası",
    "ikinci fıkrası ile (3) numaralı fıkrası",
    "2 nci fıkrası ile (3) numaralı fıkrası",
    "ikinci fıkrası ile dördüncü ve beşinci fıkraları",
    "ikinci fıkrası ile aynı maddenin üçüncü fıkrası",
    "ikinci fıkrası; üçüncü fıkrası",
    "2. fıkrası ile 3. fıkrası",
  ])("«%s»", async (yazim) => {
    const z = await sor(`9999 sayılı Kanunun 12. maddesinin ${yazim}`);
    expect(fikralar(z)).toEqual([["12", undefined, "bilinmiyor"]]);
    expect(z.uyari).toContain("fikra_duzeyi_desteklenmiyor");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("«12/2. maddesi, üçüncü fıkrası» çelişir: çözülmez", async () => {
    const z = await sor("9999 sayılı Kanunun 12/2. maddesi, üçüncü fıkrası");
    expect(fikralar(z)).toEqual([["12", undefined, "bilinmiyor"]]);
  });

  test("ayrı maddelerin fıkraları ayrı atıf olarak çözülmeye devam eder", async () => {
    const z = await sor("9999 sayılı Kanunun 12. maddesinin ikinci fıkrası ile 13. maddesinin üçüncü fıkrası");
    expect(fikralar(z)).toEqual([["12", 2, true], ["13", 3, true]]);
    const z2 = await sor("9999 sayılı Kanunun 12. maddesinin ikinci fıkrası uygulanır. Üçüncü fıkra ise ayrıdır.");
    expect(fikralar(z2)).toEqual([["12", 2, true]]);
  });

  test.each(["l fıkrası", "i fıkrası", "ı fıkrası", "V fıkrası"])("noktasız tek harf Roma rakamı sayılmaz: «%s» (I1)", async (yazim) => {
    const z = await sor(`9999 sayılı Kanunun 12. maddesinin ${yazim}`);
    expect(fikralar(z)).toEqual([["12", undefined, "bilinmiyor"]]);
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
  });
});

test("Tur 31 d1: kaldırılmış kanunda alinti gibi hukum da yazılmaz (I2)", async () => {
  const d = yeniDuzen();
  d.bekci
    .yanit("bedesten", "mevzuat_ara", arama([bedestenMevzuat("335335", "818", "BORÇLAR KANUNUNUN YÜRÜRLÜKTEN KALDIRILMIŞ HÜKÜMLERİ", { tur: "MULGA", tr_uri: null })]))
    .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret("Madde 41 – (Değişik fıkra) Eski parça metni.\nMadde 42 – Sentetik hüküm.")));
  const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "818", madde: "41" }] }));
  expect([sonuc(z, 0).var, sonuc(z, 0).yururlukte, sonuc(z, 0).alinti, sonuc(z, 0).hukum]).toEqual([true, "mulga", undefined, undefined]);
});

describe("Tur 31 d1: yönetmelik atfında kuşkuda hüküm verilmez", () => {
  const yon = (no: string, ad: string, o: Partial<MevzuatKunye> = {}) => bedestenMevzuat(`9${no}`, no, ad, { tur: "KKY", tertip: "5", tr_uri: null, ...o });
  const DISIPLIN = yon("111", "PERSONEL DİSİPLİN YÖNETMELİĞİ");
  const YMETIN = "MADDE 14 – (1) Birinci fıkra.\n(2) İkinci fıkra (Değişik:RG-24/5/2025-32909).\nMADDE 15 – (1) Son hüküm.";
  function dunyaD(d: Duzen, kayitlar: MevzuatKunye[], o: { toplam?: number } = {}): void {
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => {
        const g = istek.govde as { ad?: string; mevzuat_no?: string };
        const uyan = g.ad !== undefined ? kayitlar.filter((k) => k.ad.toLocaleLowerCase("tr").includes(g.ad!.toLocaleLowerCase("tr"))) : kayitlar.filter((k) => k.mevzuat_no === g.mevzuat_no);
        return arama(uyan, g.ad !== undefined ? (o.toplam ?? uyan.length) : uyan.length);
      })
      .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(YMETIN)));
  }
  const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");

  test.each([
    "Uydurma Merkez Bankası'nın Disiplin Yönetmeliği m. 14",
    "Uydurma merkez bankanın Personel Disiplin Yönetmeliği m. 14",
    "Kurumda uygulanan T.C. Personel Disiplin Yönetmeliği m. 14",
  ])("adın başı belirsizse doğrulanmaz (C2a): %s", async (metin) => {
    const d = yeniDuzen();
    dunyaD(d, [DISIPLIN]);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    expect(z.sonuclar).toHaveLength(0);
    expect(notlar(z)).toContain("adın başı belirsiz");
    expect(z.uyari).toContain("ayiklanamayan_atif_olasi");
  });

  test.each([
    "Personel Disiplin Yönetmeliği m. 14",
    "Borçlu hakkında uyarınca Personel Disiplin Yönetmeliği m. 14",
    "9999 sayılı Personel Disiplin Yönetmeliği m. 14",
    "İşlem yapıldı. Personel Disiplin Yönetmeliği m. 14",
  ])("doğal sınırda adın başı bellidir: %s", async (metin) => {
    const d = yeniDuzen();
    dunyaD(d, [DISIPLIN]);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    expect(z.sonuclar).toHaveLength(1);
    expect(sonuc(z, 0).var).toBe(true);
  });

  test.each([
    ["tek eşleşmeli", [DISIPLIN]],
    ["eşleşmesiz", []],
  ])("arama sayfası kesikse «tek» de «bulunamadı» da denmez (C2b): %s", async (_ad, kayitlar) => {
    const d = yeniDuzen();
    dunyaD(d, kayitlar, { toplam: 640 });
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Personel Disiplin Yönetmeliği m. 14" }));
    expect([z.durum, z.sonuclar.length]).toEqual(["kaynak_erisilemedi", 0]);
    expect(notlar(z)).toContain("bakılamadı");
    expect(notlar(z)).not.toContain("tek kayıt bulunamadı");
  });

  test("ad araması hata verirse zarf sonuc_yok demez (Minor 1)", async () => {
    const d = yeniDuzen();
    d.bekci.yanit("bedesten", "mevzuat_ara", hata("http_503"));
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Personel Disiplin Yönetmeliği m. 14" }));
    expect([z.durum, z.sebep]).toEqual(["kaynak_erisilemedi", "http_503"]);
    expect(notlar(z)).toContain("kaynağa bakılamadı");
  });

  test("madde listesinden gelen metinde olmayan fıkraya «yok» denmez (I3)", async () => {
    const d = yeniDuzen();
    d.bekci
      .yanit("bedesten", "mevzuat_ara", arama([DISIPLIN]))
      .yanit("bedesten", "mevzuat_metni", hata("http_503"))
      .yanit("bedesten", "madde_agaci", arama([maddeDugumu("m14", "14", "Madde No: 14")]))
      .yanit("bedesten", "madde_getir", async () => belgeYaniti(await belgeUret("MADDE 14 – (1) Birinci fıkra.\n(2) İkinci fıkra.")));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "mevzuat", tr_uri: "tr://yonetmelik/111/m14", fikra: 3 }] }));
    expect([sonuc(z, 0).var, sonuc(z, 0).kunye_eslesir, sonuc(z, 0).hata_kodu]).toEqual([true, "bilinmiyor", null]);
    expect(z.uyari).not.toContain("olumsuz_bulgu_var");
    expect(notlar(z)).toContain("madde listesinden");
  });

  test("geçersiz fıkra işareti aynı maddenin geçerli anışıyla ezilmez (güvenlik 2)", async () => {
    const d = yeniDuzen();
    dunyaD(d, [DISIPLIN]);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Personel Disiplin Yönetmeliği'nin 14. maddesinin son fıkrası. Personel Disiplin Yönetmeliği m. 14." }));
    expect(z.sonuclar).toHaveLength(1);
    expect([sonuc(z, 0).kunye_eslesir, z.uyari.includes("fikra_duzeyi_desteklenmiyor")]).toEqual(["bilinmiyor", true]);
  });

  test("açık atıfla çakışan metin atfının geçersiz fıkrası açık atfa da işlenir (güvenlik 2)", async () => {
    const d = yeniDuzen();
    dunyaD(d, [DISIPLIN]);
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "mevzuat", tr_uri: "tr://yonetmelik/111/m14" }], metin: "Personel Disiplin Yönetmeliği'nin 14. maddesinin son fıkrası" }));
    expect(z.sonuclar).toHaveLength(1);
    expect([sonuc(z, 0).kunye_eslesir, z.uyari.includes("fikra_duzeyi_desteklenmiyor")]).toEqual(["bilinmiyor", true]);
    expect(notlar(z)).toContain("atif_1: metindeki fıkra");
  });

  test("100'den fazla tekil yönetmelik atfı sessizce kesilmez (güvenlik 3)", async () => {
    const d = yeniDuzen();
    dunyaD(d, []);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: Array.from({ length: 105 }, (_, i) => `Personel Disiplin Yönetmeliği m. ${i + 1}.`).join(" ") }));
    expect(z.uyari).toContain("sonuc_tavani_kesildi");
    expect(notlar(z)).toContain("100'den fazla tekil yönetmelik/tebliğ atfı");
  });

  test("metindeki sözü adın gerçek başından alır (Minor 3)", async () => {
    const d = yeniDuzen();
    dunyaD(d, [yon("222", "TİCARİ İLETİŞİM VE TİCARİ ELEKTRONİK İLETİLER HAKKINDA YÖNETMELİK")]);
    const metin = "Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik m. 14/2";
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    expect((sonuc(z, 0).atif as { metindeki?: string }).metindeki).toBe(metin);
  });
});

describe("Tur 31 d2: aşırı temkin daraltıldı", () => {
  const yon = (no: string, ad: string) => bedestenMevzuat(`9${no}`, no, ad, { tur: "KKY", tertip: "5", tr_uri: null });
  const METIN = "MADDE 14 – (1) Birinci fıkra.\n(2) İkinci fıkra.\n(3) Üçüncü fıkra.";
  function dunya2(d: Duzen, kayitlar: MevzuatKunye[], aranan: string[] = []): void {
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => {
        const g = istek.govde as { ad?: string; mevzuat_no?: string };
        if (g.ad !== undefined) aranan.push(g.ad);
        const uyan = g.ad !== undefined ? kayitlar.filter((k) => k.ad.toLocaleLowerCase("tr").includes(g.ad!.toLocaleLowerCase("tr"))) : kayitlar.filter((k) => k.mevzuat_no === g.mevzuat_no);
        return arama(uyan);
      })
      .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(METIN)));
  }
  const notlar = (z: Zarf): string => z.sorgu_yorumu.notlar.join("\n");
  const YETIKET = yon("222", "FİYAT ETİKETİ YÖNETMELİĞİ");

  test("cümle başı sözü ada yapışınca bir kez daha ilk sözsüz aranır", async () => {
    const d = yeniDuzen();
    const aranan: string[] = [];
    dunya2(d, [YETIKET], aranan);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Mahkemece Fiyat Etiketi Yönetmeliği m. 14 hükmü" }));
    expect(z.sonuclar).toHaveLength(1);
    expect((sonuc(z, 0).atif as { metindeki?: string }).metindeki).toBe("Fiyat Etiketi Yönetmeliği m. 14");
    expect(aranan).toEqual(["Mahkemece Fiyat Etiketi Yönetmeliği", "Fiyat Etiketi Yönetmeliği"]);
    expect(notlar(z)).toContain("ilk söz (“Mahkemece”) ada ait sayılmadı");
  });

  test("adından bulunan yönetmelik resmî adı, adresi ve gazetesiyle söylenir: adaşı kastedilmiş olabilir", async () => {
    const d = yeniDuzen();
    dunya2(d, [YETIKET]);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Somut olayda Fiyat Etiketi Yönetmeliği m. 14" }));
    expect(notlar(z)).toMatch(/atif_1: adından bulundu: «FİYAT ETİKETİ YÖNETMELİĞİ» \(tr:\/\/yonetmelik\/222, RG [^)]+\); başka kurumun ya da eski bir metnin adı da bu olabilir: kastedilen bu değilse tr_uri ile sorun/u);
    expect(z.agent_action_hint).not.toBe("auto_proceed");
    // Adresiyle sorulan atıfta kuşku yoktur
    const acik = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "mevzuat", tr_uri: "tr://yonetmelik/222/m14" }] }));
    expect(notlar(acik)).not.toContain("adından bulundu");
  });

  test("ikinci arama da bulamazsa «bulunamadı» notu kalır; üçüncü arama yapılmaz", async () => {
    const d = yeniDuzen();
    const aranan: string[] = [];
    dunya2(d, [], aranan);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Mahkemece Konut Finansmanı Yönetmeliği m. 14" }));
    expect(z.sonuclar).toHaveLength(0);
    expect(aranan).toHaveLength(2);
    expect(notlar(z)).toContain("bu adla tek kayıt bulunamadı");
  });

  test.each([
    "Disiplin Yönetmeliği m. 14",
    "Uydurma kurum personeli için Disiplin Yönetmeliği m. 14",
    "Uydurma okulda uygulanan Disiplin Yönetmeliği m. 14",
  ])("tek içerik sözlü ad hüküm almaz: %s", async (metin) => {
    const d = yeniDuzen();
    dunya2(d, [yon("111", "DİSİPLİN YÖNETMELİĞİ")]);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    expect(z.sonuclar).toHaveLength(0);
    expect(notlar(z)).toContain("ad çok genel: kurumuyla yazın ya da tr_uri verin");
  });

  test("ilk söz atılınca ad tek içerik sözlü kalıyorsa ikinci arama yapılmaz, hüküm verilmez", async () => {
    const d = yeniDuzen();
    const aranan: string[] = [];
    dunya2(d, [yon("111", "DİSİPLİN YÖNETMELİĞİ")], aranan);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Bakanlığın Disiplin Yönetmeliği m. 14" }));
    expect([z.sonuclar.length, aranan]).toEqual([0, ["Bakanlığın Disiplin Yönetmeliği"]]);
  });

  test.each([
    ["Üniversitenin Lisans Sınav Yönetmeliği m. 14", "Üniversitenin Lisans Sınav Yönetmeliği"],
    ["Bakanlığın Fiyat Etiketi Yönetmeliği m. 14", "Bakanlığın Fiyat Etiketi Yönetmeliği"],
    ["Ayrıca Üniversitenin Lisans Sınav Yönetmeliği m. 14", "Üniversitenin Lisans Sınav Yönetmeliği"],
  ])("cümle başındaki tamlayan atılıp yeniden aranmaz: %s", async (metin, ad) => {
    const d = yeniDuzen();
    const aranan: string[] = [];
    dunya2(d, [YETIKET, yon("333", "LİSANS SINAV YÖNETMELİĞİ")], aranan);
    const z = gecerli(await kunyeDogrula(d.ctx, { metin }));
    expect([z.sonuclar.length, aranan]).toEqual([0, [ad]]);
    expect(notlar(z)).toContain("bu adla tek kayıt bulunamadı");
  });

  test("ad içindeki tamlayan ikinci aramayı engellemez", async () => {
    const d = yeniDuzen();
    const aranan: string[] = [];
    dunya2(d, [], aranan);
    gecerli(await kunyeDogrula(d.ctx, { metin: "Mahkemece Kurumun Teşkilat Yönetmeliği m. 14" }));
    expect(aranan).toEqual(["Mahkemece Kurumun Teşkilat Yönetmeliği", "Kurumun Teşkilat Yönetmeliği"]);
  });

  test("kesik arama sayfası bedesten'i «erisilemedi» göstermez (M1)", async () => {
    const d = yeniDuzen();
    d.bekci
      .yanit("bedesten", "mevzuat_ara", (istek) => ((istek.govde as { ad?: string }).ad !== undefined ? arama([YETIKET], 640) : arama([bedestenMevzuat("1", "9999", "SENTETİK KANUN")])))
      .yanit("bedesten", "mevzuat_metni", async () => belgeYaniti(await belgeUret(METIN.replace("MADDE 14", "Madde 14"))));
    const z = gecerli(await kunyeDogrula(d.ctx, { atiflar: [{ tur: "kanun", no: "9999", madde: "14" }], metin: "Fiyat Etiketi Yönetmeliği m. 14" }));
    expect(z.sonuclar).toHaveLength(1);
    expect(z.kaynaklar_durumu.filter((k) => k.durum !== "tamam")).toEqual([]);
    expect(notlar(z)).toContain("arama sayfası kesik");
  });
});

describe("Tur 33: doğrulanmayan atıf türü söylenir", () => {
  const karisik =
    "Yargıtay 9. Hukuk Dairesi 2024/512 E., 2025/880 K. sayılı karar; Rekabet Kurulunun 26-32/939-397 sayılı kararı, Reklam Kurulunun 345 sayılı toplantı kararı ve AİHM 61496/08 başvurusu.";

  test("karışık metin: tanınan doğrulanır, öbürleri türüyle ve aracıyla sayılır", async () => {
    const d = yeniDuzen();
    dunya(d, { yargitay: [kayit(512, { karar: "2025/880" })] });
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: karisik }));
    expect(z.sonuclar).toHaveLength(1);
    expect(z.uyari).toContain("ayiklanamayan_atif_olasi");
    const n = z.sorgu_yorumu.notlar.join("\n");
    expect(n).toMatch(/en az 3 atıf var/);
    expect(n).toContain("1 Rekabet Kurulu kararı (kurum_karari_ara, kurum: rekabet)");
    expect(n).toContain("1 Reklam Kurulu kararı (kurum_karari_ara, kurum: reklam)");
    expect(n).toContain("1 AİHM kararı");
    expect(n).not.toContain("biçimi tanınmamış");
    expect(z.agent_action_hint).toBe("proceed_with_caveat");
  });

  test("tek başına desteklenmeyen atıf: biçim suçlanmaz, doğru araç söylenir", async () => {
    const d = yeniDuzen();
    const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Anayasa Mahkemesi E. 2023/1, K. 2023/2 sayılı karar" }));
    expect(z.durum).toBe("sonuc_yok");
    expect(z.uyari).toContain("ayiklanamayan_atif_olasi");
    const n = z.sorgu_yorumu.notlar.join("\n");
    expect(n).toContain('1 Anayasa Mahkemesi kararı (karar_ara, mahkeme_duzeyi: ["anayasa"])');
    expect(n).not.toContain("biçimi tanınmamış");
    expect(n).not.toContain("tanınan atıf bulunamadı");
    expect(d.bekci.cagrilar).toEqual([]);
  });
});

test("Tur 33: tanınmayan yazımda uyarı kodu olmadan not düşer", async () => {
  const d = yeniDuzen();
  const z = gecerli(await kunyeDogrula(d.ctx, { metin: "Reklam Kurulu'nun emsal nitelikteki 354 sayılı toplantı kararı" }));
  expect(z.uyari).not.toContain("ayiklanamayan_atif_olasi");
  expect(z.sorgu_yorumu.notlar.join("\n")).toContain("Reklam Kurulu kararı anılıyor olabilir");
});

test("Sayıştay kaynağı kapalıyken daire atfı araca yönlendirilmez (tur 34)", async () => {
  const metin = "Sayıştay 2. Dairesinin 99815 sayılı kararı.";
  const not = async (durum: "aktif" | "olculecek"): Promise<string> => {
    const d = duzen({ manifestler: manifestler((m) => void ((m.kaynaklar as Record<string, unknown>)["sayistay"] = { durum })) });
    return gecerli(await kunyeDogrula(d.ctx, { metin })).sorgu_yorumu.notlar.join("\n");
  };
  expect(await not("aktif")).toContain("kurum_karari_ara, kurum: sayistay");
  expect(await not("olculecek")).toContain("1 Sayıştay kararı (bu araçlarda yok, kurumun kendi sitesinden denetleyin)");
});

describe("aralıklı atıf: aradaki maddelerin denetlenmediği söylenir (tur 44)", () => {
  const sor = async (girdi: unknown): Promise<Zarf> => gecerli(await kunyeDogrula(yeniDuzen().ctx, girdi));
  const aralikNotlari = (z: Zarf): string[] => z.sorgu_yorumu.notlar.filter((n) => n.startsWith("aralik:"));

  test("tek_not_atiflar_ornegiyle", async () => {
    const z = await sor({ metin: "4857 sayılı Kanunun 18 ila 21. maddeleri" });
    const [not, ...fazla] = aralikNotlari(z);
    expect(fazla).toEqual([]);
    expect(not).toContain("4857 m.19, m.20");
    expect(not).toContain("DENETLENMEDİ");
    expect(not).toContain('atiflar:[{tur:"kanun",no:"4857",madde:"19"}');
    expect(z.sonuclar).toHaveLength(2);
    expect(z.agent_action_hint).not.toBe("auto_proceed");
  });

  test("birden_cok_aralik_tek_notta_ve_uzun_aralik_kisaltilir", async () => {
    const notlar = aralikNotlari(await sor({ metin: "TBK m.344-347 ve TCK 141-190" }));
    expect(notlar).toHaveLength(1);
    expect(notlar[0]).toContain("6098 m.345, m.346");
    expect(notlar[0]).toContain("5237 m.142");
    expect(notlar[0]!.length).toBeLessThan(600);
  });

  test("iki_ucu_ayiklanmayan_yazimda_bitis_de_denetlenmedi_sayilir", async () => {
    expect(aralikNotlari(await sor({ metin: "TBK m. 344 ila m. 347" }))[0]).toContain("m.345, m.346, m.347");
  });

  test("aradakiler_atiflar_ile_verildiyse_not_yok", async () => {
    const atiflar = ["345", "346"].map((madde) => ({ tur: "kanun", no: "6098", madde }));
    expect(aralikNotlari(await sor({ metin: "TBK m.344-347", atiflar }))).toEqual([]);
  });
});

describe("aralık notu: onu aşan aralıklar (tur 44, düzeltme turu 1)", () => {
  test("kac_aralik_daha_oldugu_yazilir", async () => {
    const metin = `TBK m. ${Array.from({ length: 12 }, (_, i) => `${i * 10 + 1}-${i * 10 + 3}`).join(", ")}`;
    const z = gecerli(await kunyeDogrula(yeniDuzen().ctx, { metin }));
    expect(z.sorgu_yorumu.notlar.find((n) => n.startsWith("aralik:"))).toContain("ve 2 aralık daha");
  });
});
