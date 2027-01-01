// Belge metni kanaryası (tasarım 2026-12-29 arıza haberi §3): düz Node, sahte bekçi, sahte KV.

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ARIZA_ANAHTARI, arizaBelleginiBosalt, arizaNotu, type ArizaKaydi } from "../src/ariza";
import { arizalariYenile } from "../src/ariza-yenile";
import { kaynakSaglikZarfi } from "../src/araclar/kaynak-saglik";
import type { BekciDurumu, CagriIstegi } from "../src/bekci";
import type { Env } from "../src/env";
import { manifestler as gercek } from "../src/manifestler";
import { METIN_ANAHTARI, metinVerilirMi, type MetinKaydi } from "../src/metin-kaydi";
import { metinTuru } from "../src/metin-kanaryasi";
import type { Saat } from "../src/saat";
import type { CagriSonucu } from "../src/tipler";
import { zamanlanmisKur } from "../src/zamanlanmis";
import etkin from "./etkin-kaynaklar.json";
import { ornekOge } from "./yardimci/kunye-ornek";

class SahteKV {
  depo = new Map<string, string>();
  yazilanlar: string[] = [];
  async get(k: string): Promise<string | null> {
    return this.depo.get(k) ?? null;
  }
  async getWithMetadata(k: string): Promise<{ value: string | null; metadata: null }> {
    return { value: this.depo.get(k) ?? null, metadata: null };
  }
  async put(k: string, v: string): Promise<void> {
    this.yazilanlar.push(k);
    this.depo.set(k, v);
  }
  async delete(k: string): Promise<void> {
    this.depo.delete(k);
  }
}

const GIZLI = "GIZLI-METIN-PARCASI";
const METIN = `${GIZLI} `.repeat(20);
const belge = (metin: string, uyarilar: string[] = []) => ({ kunye: null, mime: "text/plain", metin, ham_sha256: "0".repeat(64), ham_b64: null, uyarilar });
const iyi = (): CagriSonucu => ({ tamam: true, veri: belge(METIN) });

let simdi = Date.parse("2027-01-04T06:17:00Z");
const saat: Saat = { simdi: () => simdi, bekle: (ms, sinyal) => new Promise((coz) => { const t = setTimeout(coz, ms); sinyal?.addEventListener("abort", () => clearTimeout(t)); }) };
const gunSonra = (n: number) => void (simdi += n * 86_400_000);

/** Sahte kaynaklar: hepsi Bedesten biçiminde karar listesi ve `getir` verir. */
const sahte = (adlar: readonly string[]) => ({
  kaynaklar: Object.fromEntries(adlar.map((ad) => [ad, { ...gercek.kaynaklar.bedesten, durum: "aktif", kova: ad }])),
});

/** `bedesten` uyarlayıcısının kimliğiyle tek ögeli liste. */
const liste = (kaynak: string) => ({ ogeler: [{ ...ornekOge(undefined, 1), kaynak, kimlik: `bedesten:${kaynak}` }], toplam: 9, uyarilar: [] });

/** Mevzuat ögeli liste: metin isteği kimlikten bağımsız, kaynağın kendisine gider (uydurma adlı kaynaklar için). */
const mevzuatListesi = (kaynak: string) => ({ ogeler: [{ ...ornekOge("mevzuat_gov", 1), kaynak }], toplam: 9, uyarilar: [] });
const mevzuatKos = (m: { kaynaklar: Record<string, unknown> }) => kos(m, new Map(Object.keys(m.kaynaklar).map((k) => [k, mevzuatListesi(k)] as const)) as never);

let kv: SahteKV;
let istekler: CagriIstegi[];
let cevap: (kaynak: string) => CagriSonucu;

const bekci = () => ({
  cagir: async (istek: CagriIstegi): Promise<CagriSonucu> => {
    istekler.push(istek);
    return cevap(istek.kaynak);
  },
  durum: async (): Promise<BekciDurumu> => ({ devre: "kapali", son_kanarya: {} }),
});

const env = (): Env => ({ KUNYE_KV: kv }) as unknown as Env;
const kayit = (): MetinKaydi => JSON.parse(kv.depo.get(METIN_ANAHTARI) ?? "{}") as MetinKaydi;
const denenen = () => istekler.filter((i) => i.islem === "getir");

/** Tek kaynaklı kurulum: `bedesten` adıyla, ki kimlik önekleri araca uysun. */
const tek = () => sahte(["bedesten"]);
const kos = (manifestler: { kaynaklar: Record<string, unknown> }, listeler = new Map(Object.keys(manifestler.kaynaklar).map((k) => [k, liste(k)] as const))) =>
  metinTuru(env(), { manifestler: manifestler as never, bekci, saat }, listeler);
/** Kaynağın diliminin günü gelene dek ilerler. */
const dilimeGel = async (manifestler: ReturnType<typeof tek>) => {
  for (let i = 0; i < 7; i++, gunSonra(1)) {
    await kos(manifestler);
    if (denenen().length > 0) return;
  }
  throw new Error("dilim gelmedi");
};

beforeEach(() => {
  simdi = Date.parse("2027-01-04T06:17:00Z");
  kv = new SahteKV();
  istekler = [];
  cevap = iyi;
  arizaBelleginiBosalt();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => void vi.restoreAllMocks());

describe("metni denenen kaynaklar", () => {
  /** Etkin her kaynak burada karar ister: `true` metni denenir, `false` yalnız künye. */
  const KARAR: Record<string, boolean> = {
    ab_baskanligi: true, adana_bam: false, ankara_bam: false, ankara_bim: false, ankara_meclis: false, arabuluculuk: true, aym: true, bddk: true, bedesten: true, bedk: false,
    bilirkisilik: true, btk: true, bursabelediye: true, cellar: true, cigm: true, clout: false, csgb: false, cte_istatistik: false, denizlibelediye: true, disisleri_arsiv: false,
    erzurum_bam: false, gaziantepbelediye: true, giresunvalilik: false, hcch: true, higm: true, hsk: true, hudoc: true, izmir_acik_veri: true, kayseribelediye: true, kgk: true,
    kvkk: true, mersinvalilik: false, mevzuat_gov: true, rekabet: true, reklam: true, resmi_gazete: true, rtuk: false, sanliurfavalilik: true, sayistay: false, spk: true,
    tbb: true, tbmm: false, tcmb: true, tihek: true, tufe: false, untc: true, uyusmazlik: true, yuksekogretim: true,
  };

  test("her etkin kaynak için karar yazılıdır ve ölçütle uyuşur", () => {
    expect(Object.keys(KARAR).sort()).toEqual([...etkin].sort());
    for (const [kaynak, m] of Object.entries(gercek.kaynaklar)) if (m.durum === "aktif") expect(metinVerilirMi(kaynak, m), kaynak).toBe(KARAR[kaynak]);
  });

  test("günlük pay en çok 8 kaynaktır", () => {
    expect(Math.ceil(Object.values(KARAR).filter(Boolean).length / 7)).toBeLessThanOrEqual(8);
  });
});

describe("günün payı", () => {
  const ADLAR = Array.from({ length: 17 }, (_, i) => `k${String(i).padStart(2, "0")}`);

  const gunlukler = async (adlar: readonly string[]): Promise<string[]> => {
    istekler = [];
    await mevzuatKos(sahte(adlar));
    gunSonra(1);
    return istekler.map((i) => i.kaynak).sort();
  };

  test("günde en çok ceil(N/7); en uzun süredir denenmeyen önce gelir, herkes sırasını alır", async () => {
    const gunler: string[][] = [];
    for (let gun = 0; gun < 12; gun++) gunler.push(await gunlukler(ADLAR));
    expect(Math.max(...gunler.map((g) => g.length))).toBe(3);
    expect([...new Set(gunler.slice(0, 6).flat())].sort()).toEqual(ADLAR); // 6 günde herkes
    for (const ad of ADLAR) expect(gunler.slice(6).flat(), ad).toContain(ad); // ve sonraki 6 günde yine
  });

  test("liste değişince kimse aç kalmaz", async () => {
    const gorulen = new Map<string, number[]>();
    for (let gun = 0; gun < 30; gun++) for (const ad of await gunlukler(gun % 2 === 0 ? ADLAR : ADLAR.slice(1))) gorulen.set(ad, [...(gorulen.get(ad) ?? []), gun]);
    for (const ad of ADLAR.slice(1)) {
      const g = [-1, ...gorulen.get(ad)!, 30];
      expect(Math.max(...g.slice(1).map((x, i) => x - g[i]!)), ad).toBeLessThanOrEqual(7);
    }
  });

  test("süre dolunca yetişmeyen ölçülmedi sayılır ve ertesi gün başa geçer", async () => {
    const m = sahte(ADLAR);
    for (const k of Object.values(m.kaynaklar)) (k as { kova: string }).kova = "tek";
    const basi = simdi;
    cevap = () => {
      simdi += 5 * 60_000;
      return iyi();
    };
    await mevzuatKos(m);
    expect(istekler.map((i) => i.kaynak)).toEqual(["k00", "k01"]);
    expect(kayit().k02).toEqual({ gun: "2027-01-04", durum: "olculmedi" });
    simdi = basi + 86_400_000;
    cevap = iyi;
    istekler = [];
    await mevzuatKos(m);
    expect(istekler.map((i) => i.kaynak)).toEqual(["k02", "k03", "k04"]);
  });

  test("etkin olmayan ve metni verilmeyen kaynak denenmez, kayıttan düşer", async () => {
    kv.depo.set(METIN_ANAHTARI, JSON.stringify({ kapali: { gun: "2027-01-01", durum: "dustu" } }));
    await kos({ kaynaklar: { kapali: { ...gercek.kaynaklar.bedesten, durum: "olculecek" }, clout: { ...gercek.kaynaklar.clout } } });
    expect(istekler).toEqual([]);
    expect(kayit()).toEqual({});
  });
});

describe("hüküm", () => {
  const hukum = async (yanit: CagriSonucu) => {
    cevap = () => yanit;
    await dilimeGel(tek());
    return kayit().bedesten!.durum;
  };

  test.each<[string, CagriSonucu, string]>([
    ["uzun metin", iyi(), "iyi"],
    ["kısa metin", { tamam: true, veri: belge("kısa") }, "dustu"],
    ["boş metin", { tamam: true, veri: belge("   ") }, "dustu"],
    ["resimli kısa belge", { tamam: true, veri: belge("Başlık", ["govde_resim_olabilir"]) }, "iyi"],
    ["taranmış PDF", { tamam: false, sebep: "pdf_donusturulemedi", ayrinti: "metin_katmani_yok" }, "iyi"],
    ["bozuk PDF", { tamam: false, sebep: "pdf_donusturulemedi", ayrinti: "bozuk" }, "dustu"],
    ["ayrıştırma", { tamam: false, sebep: "ayristirma", ayrinti: "bos_metin" }, "dustu"],
    ["kayma", { tamam: false, sebep: "ayristirma_kaymasi" }, "dustu"],
    ["erişilemedi", { tamam: false, sebep: "http_500" }, "dustu"],
    ["hız sınırı", { tamam: false, sebep: "hiz_siniri" }, "olculmedi"],
    ["bekçinin reddi", { tamam: false, sebep: "hiz_siniri", ayrinti: "jeton_yok" }, "olculmedi"],
    // Kalıcı ret (istek gitmedi ama yarın da gitmeyecek): düşmüştür. «Ölçülmedi» yalnız geçici hâllerdedir.
    ["gövde reddi", { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_govde" }, "dustu"],
    ["adres reddi", { tamam: false, sebep: "ayristirma", ayrinti: "gecersiz_adres" }, "dustu"],
    ["köprü bağlaması yok", { tamam: false, sebep: "ayristirma", ayrinti: "kopru_yok" }, "dustu"],
    ["açık devreden dönen", { tamam: false, sebep: "http_403", ayrinti: "devre_acik" }, "olculmedi"],
  ])("%s", async (_ad, yanit, beklenen) => {
    expect(await hukum(yanit)).toBe(beklenen);
    expect(denenen()).toHaveLength(1); // tek deneme
  });

  test("listedeki kimlik açılamıyorsa düşmüştür; ikinci turda arızaya girer", async () => {
    const bozuk = new Map([["bedesten", { ogeler: [{ ...liste("bedesten").ogeler[0]!, kimlik: "yenibicim-123" }], toplam: 1, uyarilar: [] }]]);
    const yenile = () => arizalariYenile(env(), { manifestler: tek() as never, bekci, saat });
    await kos(tek(), bozuk);
    await yenile();
    expect(istekler).toEqual([]);
    expect(kayit().bedesten!.durum).toBe("dustu");
    gunSonra(1);
    await kos(tek(), bozuk);
    await yenile();
    expect((JSON.parse(kv.depo.get(ARIZA_ANAHTARI)!) as ArizaKaydi).arizalar.map((a) => a.kod)).toContain("metin");
  });

  test("ölçülemeyen kaynağın ilk günü durur", async () => {
    for (let i = 0; i < 3; i++, gunSonra(1)) await kos(tek(), new Map());
    expect(kayit().bedesten).toEqual({ gun: "2027-01-04", durum: "olculmedi", denendi: "2027-01-06" });
  });

  test("aynı kovada düşen en son denenir: açtığı devre öbürlerine denk gelmesin", async () => {
    const m = sahte(["a", "b"]);
    for (const k of Object.values(m.kaynaklar)) (k as { kova: string }).kova = "tek";
    kv.depo.set(METIN_ANAHTARI, JSON.stringify({ a: { gun: "2027-01-03", durum: "dustu", denendi: "2027-01-03" } }));
    await mevzuatKos(m);
    expect(istekler.map((i) => i.kaynak)).toEqual(["b", "a"]);
  });

  test("liste gelmemişse ölçülmedi; kaynağa istek gitmez", async () => {
    for (let i = 0; i < 7; i++, gunSonra(1)) await kos(tek(), new Map());
    expect(istekler).toEqual([]);
    expect(kayit().bedesten!.durum).toBe("olculmedi");
  });

  test("ölçülmedi önceki hükmü silmez", async () => {
    await dilimeGel(tek());
    const eski = kayit().bedesten;
    cevap = () => ({ tamam: false, sebep: "hiz_siniri" });
    gunSonra(7);
    await kos(tek());
    expect(kayit().bedesten).toEqual({ ...eski, denendi: "2027-01-11" });
  });

  test("istisna fırlatan kaynak turu bozmaz", async () => {
    const m = sahte(["a", "b", "c", "d", "e", "f", "g", "h"]);
    cevap = (k) => {
      if (k === "a") throw new Error(GIZLI);
      return iyi();
    };
    for (let i = 0; i < 7; i++, gunSonra(1)) await mevzuatKos(m);
    expect(Object.values(kayit()).map((k) => k.durum).sort()).toEqual(["dustu", ...Array(7).fill("iyi")]);
  });
});

describe("yeniden deneme ve arıza kaydı", () => {
  test("birkaç kaynağın metni tek satırda, adlarıyla söylenir", async () => {
    const dustu = { gun: "2027-01-01", durum: "dustu" };
    kv.depo.set(METIN_ANAHTARI, JSON.stringify({ a: dustu, b: dustu }));
    const yenileIkisi = () => arizalariYenile(env(), { manifestler: sahte(["a", "b"]) as never, bekci, saat });
    await yenileIkisi();
    gunSonra(1);
    kv.depo.set(METIN_ANAHTARI, JSON.stringify({ a: { ...dustu, gun: "2027-01-02" }, b: { ...dustu, gun: "2027-01-02" } }));
    await yenileIkisi();
    expect((JSON.parse(kv.depo.get(ARIZA_ANAHTARI)!) as ArizaKaydi).arizalar.filter((x) => x.kod === "metin")).toMatchObject([{ ne: "2 kaynağın belge metni açılmıyor (a, b)", adlar: ["a", "b"] }]);
  });

  const ariza = () => (JSON.parse(kv.depo.get(ARIZA_ANAHTARI)!) as ArizaKaydi).arizalar.filter((a) => a.kod === "metin");
  const yenile = () => arizalariYenile(env(), { manifestler: tek() as never, bekci, saat });

  test("düşen ertesi gün yinelenir; ikinci düşüşte arızaya girer, düzelince çıkar", async () => {
    cevap = () => ({ tamam: false, sebep: "http_500" });
    await dilimeGel(tek());
    await yenile();
    expect(ariza()).toEqual([]);

    gunSonra(1);
    istekler = [];
    await kos(tek());
    expect(denenen()).toHaveLength(1);
    await yenile();
    expect(ariza()).toMatchObject([{ ne: "bedesten kaynağının belge metni açılmıyor", adlar: ["bedesten"] }]);
    expect(await arizaNotu(kv as unknown as KVNamespace, saat.simdi())).toContain("bedesten kaynağının belge metni açılmıyor");

    gunSonra(1);
    cevap = iyi;
    istekler = [];
    await kos(tek());
    expect(denenen()).toHaveLength(1);
    expect(kayit().bedesten!.durum).toBe("iyi");
    await yenile();
    expect(ariza()).toEqual([]);

  });

  test("kayıt okunamazsa önceki metin arızası durur", async () => {
    cevap = () => ({ tamam: false, sebep: "http_500" });
    await dilimeGel(tek());
    await yenile();
    gunSonra(1);
    await kos(tek());
    await yenile();
    const asil = kv.get.bind(kv);
    kv.get = async (k: string) => (k === METIN_ANAHTARI ? Promise.reject(new Error("x")) : asil(k));
    await yenile();
    expect(ariza()).toHaveLength(1);
  });
});

describe("saklanmayanlar", () => {
  test("metin, kimlik ve başlık ne KV'ye ne günlüğe yazılır", async () => {
    const log = vi.mocked(console.log);
    const hata = vi.mocked(console.error);
    await dilimeGel(tek());
    const yazilan = [...kv.depo.values()].join("\n");
    const gunluk = [...log.mock.calls, ...hata.mock.calls].flat().join("\n");
    for (const soz of [GIZLI, "bedesten:bedesten", (ornekOge(undefined, 1) as { esas_no: string }).esas_no]) {
      expect(yazilan).not.toContain(soz);
      expect(gunluk).not.toContain(soz);
    }
    expect([...new Set(kv.yazilanlar)]).toEqual([METIN_ANAHTARI]);
  });

  test("arıza kaydı metin turundan önce de yenilenir", async () => {
    const bekleyenler: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void bekleyenler.push(p) } as unknown as ExecutionContext;
    cevap = (k) => (istekler.at(-1)!.islem === "kanarya" ? { tamam: true, veri: liste(k) } : iyi());
    await zamanlanmisKur({ manifestler: tek() as never, bekci, saat })({ cron: "17 6 * * *" } as ScheduledController, env(), ctx);
    await Promise.all(bekleyenler);
    const sira = kv.yazilanlar.filter((k) => k === METIN_ANAHTARI || k === ARIZA_ANAHTARI);
    expect(sira).toEqual([ARIZA_ANAHTARI, METIN_ANAHTARI, ARIZA_ANAHTARI]);
  });
});

describe("ham kayıt ve arşiv", () => {
  test("başarılı karar metni ne ham depoya, ne kuyruğa, ne arşive gider", async () => {
    const erisim: string[] = [];
    const casus = (ad: string) => new Proxy({}, { get: (_t, uye) => (erisim.push(`${ad}.${String(uye)}`), () => undefined) });
    const dunya = { KUNYE_KV: kv, ...Object.fromEntries(["HAM", "ARSIV_KUYRUK", "ARSIV_SICAK", "ARSIV_SOGUK", "ARSIV_PAKET"].map((ad) => [ad, casus(ad)])) } as unknown as Env;
    // Gerçek `bedesten` kaydı: ham saklaması açıktır.
    expect(gercek.kaynaklar.bedesten.ham_saklama).toBe(true);
    cevap = () => ({ tamam: true, veri: { ...belge(METIN), ham_b64: btoa("ham"), ham_sha256: "0eccfe263668d171bd19b7d491c3ef5c43559e6d3acf697ef37596181c6fdf4c" } });
    for (let i = 0; i < 2; i++, gunSonra(1)) await metinTuru(dunya, { manifestler: tek() as never, bekci, saat }, new Map([["bedesten", liste("bedesten")]]));
    expect(kayit().bedesten!.durum).toBe("iyi");
    expect(erisim).toEqual([]);
  });
});

describe("zamanlanmış tur", () => {
  test("kanaryanın okuduğu listeden açar: liste için ek istek gitmez", async () => {
    const bekleyenler: Promise<unknown>[] = [];
    const ctx = { waitUntil: (s: Promise<unknown>) => void bekleyenler.push(s) } as unknown as ExecutionContext;
    cevap = (k) => (istekler.at(-1)!.islem === "kanarya" ? { tamam: true, veri: liste(k) } : iyi());
    await zamanlanmisKur({ manifestler: tek() as never, bekci, saat })({ cron: "17 6 * * *" } as ScheduledController, env(), ctx);
    await Promise.all(bekleyenler);
    expect(istekler.filter((i) => i.islem === "ara")).toEqual([]);
    expect(denenen()).toHaveLength(1);
    expect(kayit().bedesten!.durum).toBe("iyi");
  });
});

describe("kaynak_saglik", () => {
  const notlar = async (girdi: object, manifestler: { kaynaklar: Record<string, unknown> }) =>
    (await kaynakSaglikZarfi({ env: env(), manifestler: manifestler as never, bekci, saat }, girdi)).sorgu_yorumu.notlar.filter((n) => n.startsWith("Belge metni"));
  const uc = () => ({ kaynaklar: { ...sahte(["a", "b", "c"]).kaynaklar, clout: gercek.kaynaklar.clout } });

  test("toplu görünüm: okunan, yalnız künye ve okunamayanlar", async () => {
    kv.depo.set(
      METIN_ANAHTARI,
      JSON.stringify({ a: { gun: "2027-01-01", durum: "iyi" }, b: { gun: "2027-01-03", durum: "dustu" }, c: { gun: "2026-12-20", durum: "iyi" } }),
    );
    expect(await notlar({ kaynak: "hepsi" }, uc())).toEqual(["Belge metni: son 8 günde 1/3 kaynakta okundu; yalnız künye olduğu için denenmeyen: 1; okunamayan: b; c belge metni 15 gündür ölçülemedi."]);
  });

  test("tek kaynak: son denemenin günü ve durumu", async () => {
    kv.depo.set(METIN_ANAHTARI, JSON.stringify({ a: { gun: "2027-01-03", durum: "dustu" } }));
    expect(await notlar({ kaynak: "a" }, uc())).toEqual(["Belge metni: 2027-01-03 denemesinde okunamadı."]);
    expect(await notlar({ kaynak: "b" }, uc())).toEqual(["Belge metni: henüz denenmedi."]);
    expect(await notlar({ kaynak: "clout" }, uc())).toEqual(["Belge metni: yalnız künye verilir, denenmez."]);
  });

  test("8 günü aşan süredir ölçülemeyenin adı yazar; arıza kaydına girmez", async () => {
    kv.depo.set(METIN_ANAHTARI, JSON.stringify({ a: { gun: "2026-12-26", durum: "olculmedi" }, b: { gun: "2026-12-20", durum: "iyi" }, c: { gun: "2026-12-27", durum: "olculmedi" } }));
    expect(await notlar({ kaynak: "hepsi" }, uc())).toEqual(["Belge metni: son 8 günde 0/3 kaynakta okundu; yalnız künye olduğu için denenmeyen: 1; a belge metni 9 gündür ölçülemedi; b belge metni 15 gündür ölçülemedi."]);
    expect(await notlar({ kaynak: "a" }, uc())).toEqual(["Belge metni 9 gündür ölçülemedi."]);
    expect(await notlar({ kaynak: "b" }, uc())).toEqual(["Belge metni 15 gündür ölçülemedi (son okuma 2026-12-20)."]);
    await arizalariYenile(env(), { manifestler: uc() as never, bekci, saat });
    expect((JSON.parse(kv.depo.get(ARIZA_ANAHTARI)!) as ArizaKaydi).arizalar.filter((a) => a.kod === "metin")).toEqual([]);
  });

  test("kayıt okunamazsa söylenir", async () => {
    kv.get = () => Promise.reject(new Error("x"));
    expect(await notlar({ kaynak: "a" }, uc())).toEqual(["Belge metni: deneme kaydı okunamadı."]);
  });
});

/** Gerçek manifestlerle: her metni denenen kaynağın listesinden, araç yolu kendi kaynağına TEK metin isteği atar; listeyi yeniden istemez. */
describe("gerçek araç yolları", () => {
  const NUMARA: Record<string, string> = {
    reklam: "374", rekabet: "26-32-939-397", spk: "2026-92", tbb: "2026-907", cigm: "5-2", higm: "5-2", arabuluculuk: "2026", bilirkisilik: "5-2", tihek: "2026-12",
    bursabelediye: "A002.Y.001", sanliurfavalilik: "2026-4", btk: "2026-dk-yed-289",
  };
  const kimligi: Record<string, string> = {
    aym: "aym:BireyselBasvuru:abc-123", bedesten: "bedesten:123456", hudoc: "hudoc:001-123456", kvkk: "kvkk:2026-92", uyusmazlik: "uyusmazlik:2026-12",
  };
  const oge = (ad: string): Record<string, unknown> => {
    const m = gercek.kaynaklar[ad as keyof typeof gercek.kaynaklar] as unknown as { izinli_hostlar: string[]; veri?: { ornek: string; tur: string } | null; genel_adaptor?: { tip: string; kurum: string; belge_turu?: string } | null };
    const resmi_link = `https://${m.izinli_hostlar[0]}/belge.pdf`;
    if (m.veri != null) return { tip: "resmi_veri", kaynak: ad, kimlik: m.veri.ornek, kurum: "K", veri_turu: m.veri.tur, tarih: null, baslik: GIZLI, metin_durumu: "acilabilir", resmi_link, bilgi: {} };
    if (ad === "resmi_gazete") return ornekOge(ad, 1);
    if (ad === "mevzuat_gov") return ornekOge(ad, 1);
    if (ad in kimligi) return { ...ornekOge(undefined, 1), kaynak: ad, kimlik: kimligi[ad]! };
    const no = NUMARA[ad];
    return { tip: "kurum_belgesi", kaynak: ad, kimlik: `${ad}:${no ?? "b0123456789abc"}`, kurum: m.genel_adaptor!.kurum, tur: m.genel_adaptor!.belge_turu ?? "karar", sayi: no ?? null, tarih: null, baslik: GIZLI, metin_durumu: "acilabilir", resmi_link, tr_uri: null };
  };
  const ADLAR = Object.entries(gercek.kaynaklar).filter(([ad, m]) => m.durum === "aktif" && metinVerilirMi(ad, m)).map(([ad]) => ad);

  test.each(ADLAR)("%s", async (ad) => {
    const manifestler = { ...gercek, kaynaklar: Object.fromEntries([[ad, gercek.kaynaklar[ad as keyof typeof gercek.kaynaklar]]]) };
    const listeler = new Map([[ad, { ogeler: [oge(ad)], toplam: 1, uyarilar: [] }]]);
    await kos(manifestler, listeler as never);
    expect(istekler.map((i) => `${i.kaynak}.${i.islem}`)).toEqual([expect.stringMatching(new RegExp(`^${ad}\\.(getir|metin|kalem_getir)$`))]);
    expect(kayit()[ad]!.durum).toBe("iyi");
  });
});
